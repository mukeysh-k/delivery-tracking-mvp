-- Names in token views (run once in Supabase SQL Editor)
-- Customer link gets customer_name, rider link gets rider_name,
-- so each page can greet its owner by name. Safe to re-run.

-- Refresh get_delivery_by_token: both views carry completion proof.
-- Rider result still never includes the delivery code.
create or replace function public.get_delivery_by_token(p_role text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.deliveries%rowtype;
  v_shop_name text;
begin
  if p_token is null or char_length(p_token) < 20 then
    return null;
  end if;

  if p_role = 'customer' then
    select * into d from public.deliveries where customer_token = p_token;
  elsif p_role = 'rider' then
    select * into d from public.deliveries where rider_token = p_token;
  else
    return null;
  end if;

  if not found then
    return null;
  end if;

  select name into v_shop_name from public.shops where id = d.shop_id;

  if p_role = 'customer' then
    return jsonb_build_object(
      'id', d.id, 'shop_name', v_shop_name, 'rider_name', d.rider_name,
      'customer_name', d.customer_name,
      'code', d.code, 'status', d.status, 'created_at', d.created_at,
      'customer_lat', d.customer_lat, 'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat, 'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing,
      'rider_started_at', d.rider_started_at,
      'delivered_at', d.delivered_at,
      'final_lat', d.final_lat, 'final_lng', d.final_lng
    );
  else
    return jsonb_build_object(
      'id', d.id, 'shop_name', v_shop_name, 'customer_name', d.customer_name,
      'rider_name', d.rider_name,
      'pickup_note', d.pickup_note, 'drop_note', d.drop_note,
      'order_ref', d.order_ref, 'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat, 'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat, 'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing,
      'rider_started_at', d.rider_started_at,
      'delivered_at', d.delivered_at,
      'final_lat', d.final_lat, 'final_lng', d.final_lng
    );
  end if;
end;
$$;

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;
