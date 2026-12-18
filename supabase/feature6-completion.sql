-- Feature 6 — Status + delivery code proof (run once in Supabase SQL Editor)
-- Adds completion proof fields + code-verified completion door.
-- Safe to re-run.

alter table public.deliveries
  add column if not exists delivered_at timestamptz,
  add column if not exists final_lat double precision
    check (final_lat between -90 and 90),
  add column if not exists final_lng double precision
    check (final_lng between -180 and 180),
  add column if not exists code_attempts integer not null default 0;

-- Rider completes ONLY with the customer's 4-digit code. Wrong code counts
-- as an attempt; after 5 wrong attempts completion locks (shop must help).
-- On success: status Delivered, sharing off, proof time + final location.
create or replace function public.complete_delivery(
  p_token text,
  p_code text,
  p_lat double precision default null,
  p_lng double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.deliveries%rowtype;
begin
  if p_token is null or char_length(p_token) < 20 then
    return null;
  end if;

  select * into d from public.deliveries where rider_token = p_token;
  if not found then
    return null;
  end if;

  if d.status = 'Delivered' then
    return jsonb_build_object('id', d.id, 'status', d.status,
      'delivered_at', d.delivered_at, 'already', true);
  end if;
  if d.status = 'Cancelled' then
    raise exception 'This delivery was cancelled by the shop.';
  end if;
  if d.code_attempts >= 5 then
    raise exception 'Too many wrong code attempts. Please ask the shop for help.';
  end if;

  if p_code is null or p_code <> d.code then
    update public.deliveries
       set code_attempts = code_attempts + 1
     where id = d.id;
    raise exception 'Wrong delivery code. Please check with the customer and try again.';
  end if;

  update public.deliveries
     set status = 'Delivered',
         delivered_at = now(),
         rider_sharing = false,
         final_lat = coalesce(p_lat, rider_lat),
         final_lng = coalesce(p_lng, rider_lng),
         rider_lat = coalesce(p_lat, rider_lat),
         rider_lng = coalesce(p_lng, rider_lng),
         rider_location_updated_at = now()
   where id = d.id
  returning * into d;

  return jsonb_build_object(
    'id', d.id,
    'status', d.status,
    'delivered_at', d.delivered_at,
    'final_lat', d.final_lat,
    'final_lng', d.final_lng
  );
end;
$$;

comment on function public.complete_delivery(text, text, double precision, double precision) is
  'Rider completes delivery only with customer 4-digit code; records proof time + final location, stops sharing.';

revoke all on function public.complete_delivery(text, text, double precision, double precision) from public;
grant execute on function public.complete_delivery(text, text, double precision, double precision) to anon, authenticated;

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
      'code', d.code, 'status', d.status, 'created_at', d.created_at,
      'customer_lat', d.customer_lat, 'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat, 'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing,
      'delivered_at', d.delivered_at,
      'final_lat', d.final_lat, 'final_lng', d.final_lng
    );
  else
    return jsonb_build_object(
      'id', d.id, 'shop_name', v_shop_name, 'customer_name', d.customer_name,
      'pickup_note', d.pickup_note, 'drop_note', d.drop_note,
      'order_ref', d.order_ref, 'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat, 'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat, 'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing,
      'delivered_at', d.delivered_at,
      'final_lat', d.final_lat, 'final_lng', d.final_lng
    );
  end if;
end;
$$;

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;
