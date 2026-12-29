-- Super admin changes a shop's plan from /admin (no SQL needed per upgrade).
-- Run once in Supabase SQL Editor. Idempotent.
-- Renewal extends from the current expiry if the plan is still active,
-- so paying early never loses days. Free clears the expiry.

create or replace function public.set_shop_plan(
  p_shop_id uuid,
  p_plan text,
  p_months int default 1
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'not super admin';
  end if;
  if p_plan not in ('free', 'starter', 'growth') then
    raise exception 'bad plan';
  end if;
  if p_plan = 'free' then
    update public.shops set plan = 'free', plan_expires_at = null
      where id = p_shop_id and not is_admin;
  else
    update public.shops
      set plan = p_plan,
          plan_expires_at = greatest(coalesce(plan_expires_at, now()), now())
            + make_interval(months => greatest(p_months, 1))
      where id = p_shop_id and not is_admin;
  end if;
  return found;
end;
$$;

grant execute on function public.set_shop_plan(uuid, text, int) to authenticated;

-- admin_overview refreshed: adds plan expiry for the admin list.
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
        'plan_expires_at', s.plan_expires_at,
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
