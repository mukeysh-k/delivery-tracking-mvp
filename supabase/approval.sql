-- Admin approval for new shop accounts (anti-spam).
-- Run once in Supabase SQL Editor. Idempotent.
-- New registrations start 'pending': they can log in but cannot create
-- deliveries until the super admin approves them in /admin.
-- Existing shops are approved so nobody working today is blocked.
-- Shops cannot approve themselves: column grants only allow
-- insert/update of (owner_id, name, mobile) / (name, mobile).

alter table public.shops add column if not exists status text not null default 'pending';

-- One-time: approve shops that already exist when this first runs.
-- (Guarded by a marker so re-running never approves new pending shops.)
do $$
begin
  if not exists (select 1 from public.shops where status <> 'pending') then
    update public.shops set status = 'approved';
  end if;
end $$;

alter table public.shops drop constraint if exists shops_status_check;
alter table public.shops add constraint shops_status_check
  check (status in ('pending', 'approved', 'rejected'));

revoke insert, update on public.shops from authenticated;
grant insert (owner_id, name, mobile) on public.shops to authenticated;
grant update (name, mobile) on public.shops to authenticated;

-- Server-side gate: pending/rejected shops cannot create deliveries,
-- even if they bypass the UI. Admin shop is exempt.
create or replace function public.enforce_shop_approved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_admin boolean;
begin
  select status, coalesce(is_admin, false) into v_status, v_admin
    from public.shops where id = new.shop_id;
  if not v_admin and v_status is distinct from 'approved' then
    raise exception 'SHOP_NOT_APPROVED: account is %', coalesce(v_status, 'pending');
  end if;
  return new;
end;
$$;

drop trigger if exists deliveries_shop_approved on public.deliveries;
create trigger deliveries_shop_approved
  before insert on public.deliveries
  for each row execute function public.enforce_shop_approved();

-- Super admin approves/rejects a shop from /admin.
create or replace function public.set_shop_status(p_shop_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'not super admin';
  end if;
  if p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'bad status';
  end if;
  update public.shops set status = p_status
    where id = p_shop_id and not is_admin;
  return found;
end;
$$;

grant execute on function public.set_shop_status(uuid, text) to authenticated;

-- admin_overview refreshed: adds pending count + shop status/plan.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_super_admin() then
    return null;
  end if;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'shops', (select count(*) from public.shops where not is_admin),
      'pending', (select count(*) from public.shops where not is_admin and status = 'pending'),
      'deliveries', (select count(*) from public.deliveries),
      'deliveries_today', (
        select count(*) from public.deliveries
        where created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata')
                              at time zone 'Asia/Kolkata'
      ),
      'active', (
        select count(*) from public.deliveries
        where status not in ('Delivered', 'Cancelled')
      ),
      'delivered', (
        select count(*) from public.deliveries where status = 'Delivered'
      ),
      'cancelled', (
        select count(*) from public.deliveries where status = 'Cancelled'
      )
    ),
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'mobile', s.mobile,
        'is_admin', s.is_admin,
        'status', s.status,
        'plan', s.plan,
        'created_at', s.created_at,
        'deliveries', (select count(*) from public.deliveries d where d.shop_id = s.id),
        'delivered', (select count(*) from public.deliveries d
                      where d.shop_id = s.id and d.status = 'Delivered'),
        'last_delivery_at', (select max(d.created_at) from public.deliveries d
                             where d.shop_id = s.id)
      ) order by s.created_at desc)
      from public.shops s
      where not s.is_admin
    ), '[]'::jsonb),
    'deliveries', coalesce((
      select jsonb_agg(x order by created_at desc)
      from (
        select jsonb_build_object(
          'id', d.id,
          'shop_name', s.name,
          'customer_name', d.customer_name,
          'rider_name', d.rider_name,
          'status', d.status,
          'order_ref', d.order_ref,
          'created_at', d.created_at,
          'rider_started_at', d.rider_started_at,
          'delivered_at', d.delivered_at
        ) as x, d.created_at
        from public.deliveries d
        join public.shops s on s.id = d.shop_id
        where not s.is_admin
        order by d.created_at desc
        limit 100
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.admin_overview() to authenticated;
