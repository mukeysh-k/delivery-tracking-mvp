-- AayaKya super admin dashboard (read-only).
-- Run once in Supabase SQL Editor. Safe to re-run.
--
-- After running, make YOUR shop the super admin (replace the mobile):
--   update public.shops set is_admin = true where mobile = '98XXXXXXXX';
-- Only that account can open /admin. Shops cannot promote themselves:
-- column grants below stop the app role writing is_admin at all.

alter table public.shops
  add column if not exists is_admin boolean not null default false;

-- Lock is_admin away from the app role: shops may insert/update only
-- their normal fields, never the admin flag.
revoke insert, update on public.shops from authenticated;
grant insert (owner_id, name, mobile) on public.shops to authenticated;
grant update (name, mobile) on public.shops to authenticated;

create or replace function public.is_super_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.shops
    where owner_id = auth.uid() and is_admin
  );
$$;

grant execute on function public.is_super_admin() to authenticated;

-- One read-only overview for the super admin: stats, all client shops
-- with delivery counts, and recent deliveries across all shops.
-- Returns null for anyone who is not super admin.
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
