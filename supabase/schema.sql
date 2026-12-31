-- Delivery Tracking MVP — Supabase schema (Feature 1, ready for Features 2-3)
-- ============================================================================
-- How to use (when Mukeysh creates the free Supabase project):
--   1. Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
--   2. Copy the project URL + anon key into .env.local (see .env.example).
--   3. The app then swaps its demo store for Supabase (same interface).
--
-- Login decision (flagged for Mukeysh, not silently changed):
--   User story says "create my shop account with my mobile number".
--   Supabase phone-OTP login needs a paid SMS provider, which breaks
--   free-first. Recommended: mobile number as the shop identity +
--   password via Supabase Auth. The mobile column below stays unique
--   either way.
--
-- Security model:
--   * Row Level Security is ON for every table. No public table access.
--   * A logged-in shop owner can only see/change their own shop + deliveries.
--   * Customer/rider links work WITHOUT login through one narrow door:
--     the get_delivery_by_token() RPC below. It checks the unguessable
--     token and returns only the fields that role may see.
--     The rider result NEVER includes the delivery code.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- shops ----
create table if not exists public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references auth.users (id) on delete cascade,
  name        text not null check (char_length(trim(name)) > 0),
  mobile      text not null unique check (mobile ~ '^[6-9][0-9]{9}$'),
  created_at  timestamptz not null default now()
);

comment on table public.shops is
  'One row per shop. owner_id is the Supabase Auth user who owns the shop.';

-- ------------------------------------------------------------ deliveries ----
create table if not exists public.deliveries (
  id                text primary key check (id ~ '^DLV-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$'),
  shop_id           uuid not null references public.shops (id) on delete cascade,
  customer_name     text not null check (char_length(trim(customer_name)) > 0),
  customer_mobile   text not null check (customer_mobile ~ '^[6-9][0-9]{9}$'),
  rider_name        text not null check (char_length(trim(rider_name)) > 0),
  rider_mobile      text not null check (rider_mobile ~ '^[6-9][0-9]{9}$'),
  pickup_note       text not null check (char_length(trim(pickup_note)) > 0),
  drop_note         text not null check (char_length(trim(drop_note)) > 0),
  order_ref         text not null default '',
  -- 4-digit proof code. Shown only on the customer link; rider enters it
  -- on arrival (Feature 6). Never returned to the rider role.
  code              text not null check (code ~ '^[0-9]{4}$'),
  -- Unguessable link tokens (32 URL-safe chars, 192 bits of randomness).
  customer_token    text not null unique check (char_length(customer_token) >= 32),
  rider_token       text not null unique check (char_length(rider_token) >= 32),
  status            text not null default 'Created'
                    check (status in ('Created', 'Location shared', 'Rider started',
                                      'On the way', 'Delivered', 'Cancelled')),
  created_at        timestamptz not null default now(),
  -- Feature 2: customer-shared pin.
  customer_lat      double precision check (customer_lat between -90 and 90),
  customer_lng      double precision check (customer_lng between -180 and 180),
  -- Feature 3: rider live GPS (updated every 5-10 s while active).
  rider_lat                 double precision check (rider_lat between -90 and 90),
  rider_lng                 double precision check (rider_lng between -180 and 180),
  rider_location_updated_at timestamptz
);

create index if not exists deliveries_shop_created_idx
  on public.deliveries (shop_id, created_at desc);

comment on table public.deliveries is
  'One row per delivery tracking. Tokens are the only credential for customer/rider link pages.';

-- ------------------------------------------------------- table grants ----
-- RLS policies below decide WHICH rows; these grants let the authenticated
-- role reach the tables at all (without them PostgREST returns
-- "permission denied for table ..."). No grants for anon: customer/rider
-- links use only the token RPC.
grant select, insert, update, delete on public.shops to authenticated;
grant select, insert, update, delete on public.deliveries to authenticated;

-- ------------------------------------------------------------------- RLS ----
alter table public.shops enable row level security;
alter table public.deliveries enable row level security;

-- No policies for anon: direct table access from the browser is denied.
-- (The token RPC below is the only anonymous door, and it is narrow.)

-- Shop owner: full control of their own shop row only.
drop policy if exists "owner manages own shop" on public.shops;
create policy "owner manages own shop"
  on public.shops
  for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Shop owner: full control of deliveries belonging to their shop only.
drop policy if exists "owner manages own deliveries" on public.deliveries;
create policy "owner manages own deliveries"
  on public.deliveries
  for all
  to authenticated
  using (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  )
  with check (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  );

-- ------------------------------------------------- token lookup (no login) --
-- Returns one delivery as JSON, with role-appropriate fields only.
--   role = 'customer' -> includes code, rider name, shop name.
--   role = 'rider'    -> pickup/drop notes etc., and NO code, ever.
-- Returns null when the token does not match that role (tampered links,
-- customer token on rider page, etc.), so the app shows "Link not found".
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
      'id', d.id,
      'shop_name', v_shop_name,
      'rider_name', d.rider_name,
      'code', d.code,
      'status', d.status,
      'created_at', d.created_at,
      'rider_lat', d.rider_lat,
      'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at
    );
  else
    -- Rider view: deliberately no 'code' key.
    return jsonb_build_object(
      'id', d.id,
      'shop_name', v_shop_name,
      'customer_name', d.customer_name,
      'pickup_note', d.pickup_note,
      'drop_note', d.drop_note,
      'order_ref', d.order_ref,
      'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat,
      'customer_lng', d.customer_lng
    );
  end if;
end;
$$;

comment on function public.get_delivery_by_token(text, text) is
  'Anonymous customer/rider link lookup by unguessable token. Rider result never includes the delivery code.';

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;

-- --------------------------------------------------------------- Realtime ---
-- Features 3-4 and 7 stream rider location / status / chat via Supabase
-- Realtime. Uncomment when those features are built (RLS still applies):
-- alter publication supabase_realtime add table public.deliveries;

-- ------------------------------------------------ Feature 2: customer pin --
-- (Same as supabase/feature2-location.sql, kept here so a fresh project
-- gets everything from this one file. Idempotent.)
-- Feature 2 — Customer shares location (run once in Supabase SQL Editor)
-- Adds the customer-location write door + returns the pin on the customer
-- link too. Safe to re-run.

alter table public.deliveries
  add column if not exists customer_location_updated_at timestamptz;

-- Customer link (no login) saves/updates their pin. Token is the credential;
-- only the delivery matching the customer token can be touched, and only
-- its location + status (Created -> Location shared).
create or replace function public.set_customer_location(
  p_token text,
  p_lat double precision,
  p_lng double precision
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
  if p_lat is null or p_lat < -90 or p_lat > 90
     or p_lng is null or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid location';
  end if;

  update public.deliveries
     set customer_lat = p_lat,
         customer_lng = p_lng,
         customer_location_updated_at = now(),
         status = case when status = 'Created'
                       then 'Location shared' else status end
   where customer_token = p_token
  returning * into d;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'status', d.status,
    'customer_lat', d.customer_lat,
    'customer_lng', d.customer_lng,
    'customer_location_updated_at', d.customer_location_updated_at
  );
end;
$$;

comment on function public.set_customer_location(text, double precision, double precision) is
  'Customer link saves their pin by unguessable token. Only location + Created->Location shared status change.';

revoke all on function public.set_customer_location(text, double precision, double precision) from public;
grant execute on function public.set_customer_location(text, double precision, double precision) to anon, authenticated;

-- Refresh get_delivery_by_token so the CUSTOMER view also returns their pin
-- (rider view already did). Rider result still never includes the code.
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
      'id', d.id,
      'shop_name', v_shop_name,
      'rider_name', d.rider_name,
      'code', d.code,
      'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat,
      'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat,
      'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at
    );
  else
    return jsonb_build_object(
      'id', d.id,
      'shop_name', v_shop_name,
      'customer_name', d.customer_name,
      'pickup_note', d.pickup_note,
      'drop_note', d.drop_note,
      'order_ref', d.order_ref,
      'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat,
      'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at
    );
  end if;
end;
$$;

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;

-- ------------------------------------------------- Feature 3: rider GPS --
-- (Same as supabase/feature3-rider-gps.sql, kept here so a fresh project
-- gets everything from this one file. Idempotent.)
-- Feature 3 — Rider live GPS (run once in Supabase SQL Editor)
-- Adds the rider-location write doors + rider fields on both link views.
-- Safe to re-run.

alter table public.deliveries
  add column if not exists rider_sharing boolean not null default false;

-- Rider link (no login) streams GPS. Token is the credential; only the
-- delivery matching the rider token can be touched, only its rider
-- location/sharing/status, and never once Delivered/Cancelled.
create or replace function public.set_rider_location(
  p_token text,
  p_lat double precision,
  p_lng double precision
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
  if p_lat is null or p_lat < -90 or p_lat > 90
     or p_lng is null or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid location';
  end if;

  update public.deliveries
     set rider_lat = p_lat,
         rider_lng = p_lng,
         rider_location_updated_at = now(),
         rider_sharing = true,
         status = case when status in ('Created', 'Location shared')
                       then 'Rider started' else status end
   where rider_token = p_token
     and status not in ('Delivered', 'Cancelled')
  returning * into d;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'status', d.status,
    'rider_lat', d.rider_lat,
    'rider_lng', d.rider_lng,
    'rider_location_updated_at', d.rider_location_updated_at,
    'rider_sharing', d.rider_sharing
  );
end;
$$;

comment on function public.set_rider_location(text, double precision, double precision) is
  'Rider link streams live GPS by unguessable token. Blocked after Delivered/Cancelled.';

revoke all on function public.set_rider_location(text, double precision, double precision) from public;
grant execute on function public.set_rider_location(text, double precision, double precision) to anon, authenticated;

-- Rider stops sharing (delivery end / pause). Last pin stays for viewers,
-- clearly marked not-live via rider_sharing = false + stale timestamp.
create or replace function public.stop_rider_sharing(p_token text)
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

  update public.deliveries
     set rider_sharing = false
   where rider_token = p_token
  returning * into d;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'status', d.status,
    'rider_sharing', d.rider_sharing,
    'rider_location_updated_at', d.rider_location_updated_at
  );
end;
$$;

comment on function public.stop_rider_sharing(text) is
  'Rider link stops live GPS sharing by unguessable token.';

revoke all on function public.stop_rider_sharing(text) from public;
grant execute on function public.stop_rider_sharing(text) to anon, authenticated;

-- Refresh get_delivery_by_token: both views now carry rider live fields.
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
      'id', d.id,
      'shop_name', v_shop_name,
      'rider_name', d.rider_name,
      'code', d.code,
      'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat,
      'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat,
      'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing
    );
  else
    return jsonb_build_object(
      'id', d.id,
      'shop_name', v_shop_name,
      'customer_name', d.customer_name,
      'pickup_note', d.pickup_note,
      'drop_note', d.drop_note,
      'order_ref', d.order_ref,
      'status', d.status,
      'created_at', d.created_at,
      'customer_lat', d.customer_lat,
      'customer_lng', d.customer_lng,
      'customer_location_updated_at', d.customer_location_updated_at,
      'rider_lat', d.rider_lat,
      'rider_lng', d.rider_lng,
      'rider_location_updated_at', d.rider_location_updated_at,
      'rider_sharing', d.rider_sharing
    );
  end if;
end;
$$;

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;

-- ------------------------------------------- Feature 6: code completion --
-- (Same as supabase/feature6-completion.sql. Idempotent.)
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


-- ------------------------------------------- Rider start time --
-- (Same as supabase/rider-started-at.sql. Idempotent.)
-- Rider start time (run once in Supabase SQL Editor)
-- Delivery time = rider tapped Start -> delivered (not delivery created).
-- Safe to re-run.

alter table public.deliveries
  add column if not exists rider_started_at timestamptz;

-- First GPS point stamps rider_started_at; later points never move it.
create or replace function public.set_rider_location(
  p_token text,
  p_lat double precision,
  p_lng double precision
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
  if p_lat is null or p_lat < -90 or p_lat > 90
     or p_lng is null or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid location';
  end if;

  update public.deliveries
     set rider_lat = p_lat,
         rider_lng = p_lng,
         rider_location_updated_at = now(),
         rider_sharing = true,
         rider_started_at = coalesce(rider_started_at, now()),
         status = case when status in ('Created', 'Location shared')
                       then 'Rider started' else status end
   where rider_token = p_token
     and status not in ('Delivered', 'Cancelled')
  returning * into d;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', d.id,
    'status', d.status,
    'rider_lat', d.rider_lat,
    'rider_lng', d.rider_lng,
    'rider_location_updated_at', d.rider_location_updated_at,
    'rider_sharing', d.rider_sharing,
    'rider_started_at', d.rider_started_at
  );
end;
$$;

revoke all on function public.set_rider_location(text, double precision, double precision) from public;
grant execute on function public.set_rider_location(text, double precision, double precision) to anon, authenticated;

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
      'rider_started_at', d.rider_started_at,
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
      'rider_started_at', d.rider_started_at,
      'delivered_at', d.delivered_at,
      'final_lat', d.final_lat, 'final_lng', d.final_lng
    );
  end if;
end;
$$;

revoke all on function public.get_delivery_by_token(text, text) from public;
grant execute on function public.get_delivery_by_token(text, text) to anon, authenticated;


-- ------------------------------------------- Names in token views --
-- (Same as supabase/names-in-token-views.sql. Idempotent.)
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
-- AayaKya Feature 7: in-delivery chat.
-- Run once in Supabase SQL Editor. Safe to re-run.
-- Customer/rider use token RPCs only (no direct table access, no phone
-- numbers exposed). Shop reads/sends via RLS on its own deliveries.
-- Chat closes when the delivery is Delivered/Cancelled; shop keeps history.

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  delivery_id text not null references public.deliveries (id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'rider', 'shop')),
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  created_at  timestamptz not null default now()
);

create index if not exists messages_delivery_created_idx
  on public.messages (delivery_id, created_at);

alter table public.messages enable row level security;

grant select, insert on public.messages to authenticated;

drop policy if exists "shop reads own delivery messages" on public.messages;
create policy "shop reads own delivery messages"
  on public.messages for select to authenticated
  using (
    delivery_id in (
      select d.id from public.deliveries d
      join public.shops s on s.id = d.shop_id
      where s.owner_id = auth.uid()
    )
  );

drop policy if exists "shop sends on own active deliveries" on public.messages;
create policy "shop sends on own active deliveries"
  on public.messages for insert to authenticated
  with check (
    sender_role = 'shop'
    and delivery_id in (
      select d.id from public.deliveries d
      join public.shops s on s.id = d.shop_id
      where s.owner_id = auth.uid()
        and d.status not in ('Delivered', 'Cancelled')
    )
  );

-- Read messages with a customer or rider token.
create or replace function public.get_messages_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delivery_id text;
begin
  select id into v_delivery_id
  from public.deliveries
  where customer_token = p_token or rider_token = p_token;
  if v_delivery_id is null then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id,
      'sender_role', m.sender_role,
      'body', m.body,
      'created_at', m.created_at
    ) order by m.created_at)
    from public.messages m
    where m.delivery_id = v_delivery_id
  ), '[]'::jsonb);
end;
$$;

-- Send a message with a customer or rider token. Role comes from which
-- token matched, never from the caller. Blocked after completion.
create or replace function public.send_message_by_token(p_token text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delivery public.deliveries%rowtype;
  v_role text;
  v_recent int;
  v_msg public.messages%rowtype;
begin
  if char_length(btrim(coalesce(p_body, ''))) < 1
     or char_length(btrim(p_body)) > 500 then
    raise exception 'Message must be 1-500 characters.';
  end if;
  select * into v_delivery
  from public.deliveries
  where customer_token = p_token or rider_token = p_token;
  if not found then
    return null;
  end if;
  if v_delivery.status in ('Delivered', 'Cancelled') then
    raise exception 'Chat is closed for this delivery.';
  end if;
  v_role := case when v_delivery.customer_token = p_token
                 then 'customer' else 'rider' end;
  select count(*) into v_recent
  from public.messages
  where delivery_id = v_delivery.id
    and sender_role = v_role
    and created_at > now() - interval '1 minute';
  if v_recent >= 20 then
    raise exception 'Too many messages. Please wait a minute.';
  end if;
  insert into public.messages (delivery_id, sender_role, body)
  values (v_delivery.id, v_role, btrim(p_body))
  returning * into v_msg;
  return jsonb_build_object(
    'id', v_msg.id,
    'sender_role', v_msg.sender_role,
    'body', v_msg.body,
    'created_at', v_msg.created_at
  );
end;
$$;

grant execute on function public.get_messages_by_token(text) to anon, authenticated;
grant execute on function public.send_message_by_token(text, text) to anon, authenticated;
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

-- --------------------------------------------------------------- Plans --
-- Plans: Free 3/day, Starter 15/day, Growth unlimited.
-- Run once in Supabase SQL Editor. Idempotent.
-- Shop owners cannot change their own plan: column grants below only
-- allow insert/update of (owner_id, name, mobile) / (name, mobile),
-- same protection as is_admin. Admin sets plan via SQL, e.g.:
--   update public.shops set plan='starter',
--     plan_expires_at = now() + interval '1 month'
--   where mobile = '98XXXXXXXX';

alter table public.shops add column if not exists plan text not null default 'free';
alter table public.shops add column if not exists plan_expires_at timestamptz;

-- Re-assert column grants so plan/is_admin stay admin-only writes.
revoke insert, update on public.shops from authenticated;
grant insert (owner_id, name, mobile) on public.shops to authenticated;
grant update (name, mobile) on public.shops to authenticated;

create or replace function public.enforce_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_expires timestamptz;
  v_admin boolean;
  v_limit int;
  v_used int;
begin
  select plan, plan_expires_at, coalesce(is_admin, false)
    into v_plan, v_expires, v_admin
    from public.shops where id = new.shop_id;
  if v_admin then
    return new;
  end if;
  if v_plan is null or (v_expires is not null and v_expires < now()) then
    v_plan := 'free';
  end if;
  v_limit := case v_plan
    when 'growth' then null
    when 'starter' then 15
    else 3
  end;
  if v_limit is null then
    return new;
  end if;
  select count(*) into v_used
    from public.deliveries
    where shop_id = new.shop_id
      and (created_at at time zone 'Asia/Kolkata')::date
        = (now() at time zone 'Asia/Kolkata')::date;
  if v_used >= v_limit then
    raise exception 'PLAN_LIMIT: daily delivery limit reached for % plan', v_plan;
  end if;
  return new;
end;
$$;

drop trigger if exists deliveries_plan_limit on public.deliveries;
create trigger deliveries_plan_limit
  before insert on public.deliveries
  for each row execute function public.enforce_plan_limit();

-- ------------------------------------------------------------ Approval --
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

-- ---------------------------------------------------------- Admin plan --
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


-- ------------------------------------------------ Feature 9 API ----
-- (Same as supabase/feature9-api.sql. Idempotent.)
-- AayaKya Feature 9: API keys + idempotent delivery API + signed webhooks
-- ============================================================================
-- Run ONCE in Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run (idempotent). No secrets are created by this file; API keys
-- and webhook secrets are generated later from the shop's /integration page
-- and shown exactly once.
--
-- Security model (same pattern as the rest of the app):
--   * No service-role key anywhere. The Next.js API routes call narrow
--     SECURITY DEFINER RPCs with the public anon key; all auth/validation
--     happens inside Postgres.
--   * API keys are stored ONLY as SHA-256 hashes. Plaintext is returned once
--     at creation and can never be read back.
--   * api_keys / webhook_configs / webhook_outbox / api_rate_events have RLS
--     on and NO grants for anon/authenticated: direct table access is denied.
--   * Only approved shops on an active 'api' plan (admin exempt) can use the
--     API. Admin grants the plan (trial month possible) from /admin.
--   * Create is idempotent on (shop_id, external_id): retries return the
--     existing delivery instead of duplicating it.
--   * Webhook events are queued in an outbox in the SAME transaction as the
--     status change, then dispatched with HMAC-SHA256 signatures and
--     backoff retries (pg_net + pg_cron when available; see bottom).
-- ============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------- deliveries --
alter table public.deliveries
  add column if not exists external_id text;

create unique index if not exists deliveries_shop_external_id_uidx
  on public.deliveries (shop_id, external_id)
  where external_id is not null;

-- ---------------------------------------------------------------- tables ---
create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops (id) on delete cascade,
  name         text not null default 'Default'
               check (char_length(btrim(name)) between 1 and 60),
  key_prefix   text not null,
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists api_keys_shop_idx
  on public.api_keys (shop_id, created_at desc);

create table if not exists public.api_rate_events (
  id         bigint generated always as identity primary key,
  api_key_id uuid not null references public.api_keys (id) on delete cascade,
  action     text not null,
  created_at timestamptz not null default now()
);
create index if not exists api_rate_events_key_time_idx
  on public.api_rate_events (api_key_id, action, created_at desc);

create table if not exists public.webhook_configs (
  shop_id    uuid primary key references public.shops (id) on delete cascade,
  url        text not null check (char_length(url) between 12 and 500),
  -- Signing secret must be stored to HMAC-sign payloads. It is only ever
  -- read inside SECURITY DEFINER functions; no role has table access.
  secret     text not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.webhook_outbox (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops (id) on delete cascade,
  delivery_id     text not null references public.deliveries (id) on delete cascade,
  event_type      text not null,
  payload         jsonb not null,
  payload_text    text not null,
  target_url      text not null,
  signing_secret  text not null,
  status          text not null default 'pending'
                  check (status in ('pending', 'sending', 'delivered', 'failed')),
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  request_id      bigint,
  last_status_code int,
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  delivered_at    timestamptz,
  unique (delivery_id, event_type)
);
create index if not exists webhook_outbox_due_idx
  on public.webhook_outbox (status, next_attempt_at, created_at);

alter table public.api_keys        enable row level security;
alter table public.api_rate_events enable row level security;
alter table public.webhook_configs enable row level security;
alter table public.webhook_outbox  enable row level security;

revoke all on public.api_keys        from public, anon, authenticated;
revoke all on public.api_rate_events from public, anon, authenticated;
revoke all on public.webhook_configs from public, anon, authenticated;
revoke all on public.webhook_outbox  from public, anon, authenticated;

-- --------------------------------------------------------------- helpers ---
-- Indian mobile normalisation: +91 / 91 / 0 prefixes stripped.
create or replace function public.api_normalize_mobile(p_raw text)
returns text
language plpgsql
immutable
set search_path = public, extensions
as $$
declare v text;
begin
  v := regexp_replace(coalesce(p_raw, ''), '\D', '', 'g');
  if char_length(v) = 12 and left(v, 2) = '91' then v := substr(v, 3); end if;
  if char_length(v) = 11 and left(v, 1) = '0'  then v := substr(v, 2); end if;
  return v;
end;
$$;

create or replace function public.api_status_key(p_status text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select case p_status
    when 'Created' then 'created'
    when 'Location shared' then 'location_shared'
    when 'Rider started' then 'rider_started'
    when 'On the way' then 'on_the_way'
    when 'Delivered' then 'delivered'
    when 'Cancelled' then 'cancelled'
    else lower(replace(coalesce(p_status, ''), ' ', '_'))
  end;
$$;

-- Public-HTTPS-only webhook URL check (blocks localhost/private/metadata).
create or replace function public.api_webhook_url_ok(p_url text)
returns boolean
language plpgsql
immutable
set search_path = public, extensions
as $$
declare v_host text;
begin
  if p_url is null or char_length(p_url) > 500 or p_url ~ '\s' then
    return false;
  end if;
  if p_url !~ '^https://[^/@:?#]+(:[0-9]{1,5})?(/[^?#]*)?(\?[^#]*)?$' then
    return false;
  end if;
  v_host := lower(substring(p_url from '^https://([^/:?#]+)'));
  if v_host is null or v_host = 'localhost'
     or v_host like '%.localhost' or v_host like '%.local'
     or v_host like '%.internal' or v_host = 'metadata.google.internal' then
    return false;
  end if;
  -- IPv4 literals: only allow clearly public ranges.
  if v_host ~ '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' then
    if v_host ~ '^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|22[4-9]\.|2[3-5][0-9]\.)' then
      return false;
    end if;
  end if;
  if position(':' in v_host) > 0 then return false; end if; -- no IPv6 literals
  return position('.' in v_host) > 0;
end;
$$;

-- Delivery JSON for the shop-side API. Includes tokens (the API route turns
-- them into links and strips the raw fields) and the delivery code (shop
-- side only; docs say never forward it to the rider).
create or replace function public.api_delivery_json(d public.deliveries)
returns jsonb
language sql
stable
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id', d.id,
    'external_id', d.external_id,
    'status', d.status,
    'status_key', public.api_status_key(d.status),
    'customer', jsonb_build_object('name', d.customer_name, 'mobile', d.customer_mobile),
    'rider', jsonb_build_object('name', d.rider_name, 'mobile', d.rider_mobile),
    'pickup_note', d.pickup_note,
    'drop_note', d.drop_note,
    'order_ref', d.order_ref,
    'delivery_code', d.code,
    'customer_lat', d.customer_lat,
    'customer_lng', d.customer_lng,
    'rider_lat', d.rider_lat,
    'rider_lng', d.rider_lng,
    'rider_sharing', coalesce(d.rider_sharing, false),
    'created_at', d.created_at,
    'rider_started_at', d.rider_started_at,
    'delivered_at', d.delivered_at,
    'customer_token', d.customer_token,
    'rider_token', d.rider_token
  );
$$;

-- Authenticate an API key + enforce plan/approval + per-key rate limit.
-- Raises API_UNAUTHORIZED / API_FORBIDDEN / API_RATE_LIMITED; the API route
-- maps these to 401 / 403 / 429. Errors are deliberately generic.
create or replace function public.api_auth(
  p_api_key text,
  p_action text,
  p_limit_per_minute int
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key public.api_keys%rowtype;
  v_shop public.shops%rowtype;
  v_used int;
begin
  if p_api_key is null or p_api_key !~ '^ak_live_[A-Za-z0-9_-]{32,}$' then
    raise exception 'API_UNAUTHORIZED';
  end if;

  select * into v_key from public.api_keys
   where key_hash = encode(sha256(convert_to(p_api_key, 'UTF8')), 'hex')
     and revoked_at is null;
  if not found then
    raise exception 'API_UNAUTHORIZED';
  end if;

  select * into v_shop from public.shops where id = v_key.shop_id;
  if not found then
    raise exception 'API_UNAUTHORIZED';
  end if;

  if not coalesce(v_shop.is_admin, false) then
    if v_shop.status is distinct from 'approved'
       or v_shop.plan is distinct from 'api'
       or (v_shop.plan_expires_at is not null and v_shop.plan_expires_at < now()) then
      raise exception 'API_FORBIDDEN';
    end if;
  end if;

  -- Serialize per key so rate counting + idempotent create are race-safe.
  perform pg_advisory_xact_lock(hashtextextended(v_key.id::text, 9));

  select count(*) into v_used
    from public.api_rate_events
   where api_key_id = v_key.id
     and action = p_action
     and created_at > now() - interval '1 minute';
  if v_used >= p_limit_per_minute then
    raise exception 'API_RATE_LIMITED';
  end if;

  insert into public.api_rate_events (api_key_id, action)
  values (v_key.id, p_action);
  delete from public.api_rate_events
   where api_key_id = v_key.id and created_at < now() - interval '2 days';

  update public.api_keys set last_used_at = now()
   where id = v_key.id
     and (last_used_at is null or last_used_at < now() - interval '1 minute');

  return jsonb_build_object(
    'api_key_id', v_key.id,
    'shop_id', v_shop.id,
    'shop_name', v_shop.name,
    'shop_mobile', v_shop.mobile
  );
end;
$$;

-- ------------------------------------------------- plan limit + set plan ---
-- 'api' plan = unlimited deliveries (same as growth).
create or replace function public.enforce_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_plan text;
  v_expires timestamptz;
  v_admin boolean;
  v_limit int;
  v_used int;
begin
  select plan, plan_expires_at, coalesce(is_admin, false)
    into v_plan, v_expires, v_admin
    from public.shops where id = new.shop_id;
  if v_admin then
    return new;
  end if;
  if v_plan is null or (v_expires is not null and v_expires < now()) then
    v_plan := 'free';
  end if;
  v_limit := case v_plan
    when 'growth' then null
    when 'api' then null
    when 'starter' then 15
    else 3
  end;
  if v_limit is null then
    return new;
  end if;
  select count(*) into v_used
    from public.deliveries
    where shop_id = new.shop_id
      and (created_at at time zone 'Asia/Kolkata')::date
        = (now() at time zone 'Asia/Kolkata')::date;
  if v_used >= v_limit then
    raise exception 'PLAN_LIMIT: daily delivery limit reached for % plan', v_plan;
  end if;
  return new;
end;
$$;

drop trigger if exists deliveries_plan_limit on public.deliveries;
create trigger deliveries_plan_limit
  before insert on public.deliveries
  for each row execute function public.enforce_plan_limit();

-- Admin can now also grant the 'api' plan (e.g. a free trial month).
create or replace function public.set_shop_plan(
  p_shop_id uuid,
  p_plan text,
  p_months int default 1
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not public.is_super_admin() then
    raise exception 'not super admin';
  end if;
  if p_plan not in ('free', 'starter', 'growth', 'api') then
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

-- ------------------------------------------------------- owner (shop) RPCs --
create or replace function public.api_owner_shop()
returns public.shops
language plpgsql
security definer
set search_path = public, extensions
stable
as $$
declare v_shop public.shops%rowtype;
begin
  select * into v_shop from public.shops where owner_id = auth.uid();
  if not found then
    raise exception 'API_NOT_LOGGED_IN';
  end if;
  return v_shop;
end;
$$;

create or replace function public.api_plan_active(p_shop public.shops)
returns boolean
language sql
stable
set search_path = public, extensions
as $$
  select coalesce(p_shop.is_admin, false)
      or (p_shop.status = 'approved'
          and p_shop.plan = 'api'
          and (p_shop.plan_expires_at is null or p_shop.plan_expires_at >= now()));
$$;

create or replace function public.get_integration_status()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
stable
as $$
declare v_shop public.shops%rowtype;
begin
  v_shop := public.api_owner_shop();
  return jsonb_build_object(
    'shop_name', v_shop.name,
    'plan', v_shop.plan,
    'plan_expires_at', v_shop.plan_expires_at,
    'status', v_shop.status,
    'is_admin', coalesce(v_shop.is_admin, false),
    'api_enabled', public.api_plan_active(v_shop),
    'keys', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name, 'key_prefix', k.key_prefix,
        'created_at', k.created_at, 'last_used_at', k.last_used_at,
        'revoked_at', k.revoked_at
      ) order by k.created_at desc)
      from public.api_keys k where k.shop_id = v_shop.id
    ), '[]'::jsonb),
    'webhook', (
      select jsonb_build_object(
        'url', w.url, 'active', w.active, 'updated_at', w.updated_at)
      from public.webhook_configs w where w.shop_id = v_shop.id
    ),
    'recent_webhooks', coalesce((
      select jsonb_agg(x order by created_at desc)
      from (
        select jsonb_build_object(
          'event_type', o.event_type, 'delivery_id', o.delivery_id,
          'status', o.status, 'attempts', o.attempts,
          'last_status_code', o.last_status_code,
          'created_at', o.created_at, 'delivered_at', o.delivered_at
        ) as x, o.created_at
        from public.webhook_outbox o
        where o.shop_id = v_shop.id
        order by o.created_at desc
        limit 10
      ) recent
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_api_key(p_name text default 'Default')
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_shop public.shops%rowtype;
  v_name text := left(btrim(coalesce(p_name, 'Default')), 60);
  v_plain text;
  v_row public.api_keys%rowtype;
  v_active int;
begin
  v_shop := public.api_owner_shop();
  if not public.api_plan_active(v_shop) then
    raise exception 'API_PLAN_REQUIRED';
  end if;
  if v_name = '' then v_name := 'Default'; end if;

  select count(*) into v_active from public.api_keys
   where shop_id = v_shop.id and revoked_at is null;
  if v_active >= 10 then
    raise exception 'API_KEY_LIMIT';
  end if;

  -- ak_live_ + 48 hex chars (192 bits) from pgcrypto.
  v_plain := 'ak_live_' || encode(gen_random_bytes(24), 'hex');

  insert into public.api_keys (shop_id, name, key_prefix, key_hash)
  values (
    v_shop.id, v_name, left(v_plain, 16),
    encode(sha256(convert_to(v_plain, 'UTF8')), 'hex')
  )
  returning * into v_row;

  -- Plaintext is returned here and NOWHERE else, ever.
  return jsonb_build_object(
    'id', v_row.id, 'name', v_row.name, 'key_prefix', v_row.key_prefix,
    'api_key', v_plain, 'created_at', v_row.created_at
  );
end;
$$;

create or replace function public.revoke_api_key(p_key_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_shop public.shops%rowtype;
begin
  v_shop := public.api_owner_shop();
  update public.api_keys set revoked_at = now()
   where id = p_key_id and shop_id = v_shop.id and revoked_at is null;
  return found;
end;
$$;

-- Set/replace webhook URL. Rotates the signing secret; returned once.
-- Pass empty/null URL to disable webhooks.
create or replace function public.set_webhook(p_url text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_shop public.shops%rowtype;
  v_url text := btrim(coalesce(p_url, ''));
  v_secret text;
begin
  v_shop := public.api_owner_shop();
  if not public.api_plan_active(v_shop) then
    raise exception 'API_PLAN_REQUIRED';
  end if;

  if v_url = '' then
    delete from public.webhook_configs where shop_id = v_shop.id;
    return jsonb_build_object('url', null, 'active', false);
  end if;

  if not public.api_webhook_url_ok(v_url) then
    raise exception 'API_BAD_WEBHOOK_URL';
  end if;

  v_secret := 'whsec_' || encode(gen_random_bytes(24), 'hex');
  insert into public.webhook_configs (shop_id, url, secret, active, updated_at)
  values (v_shop.id, v_url, v_secret, true, now())
  on conflict (shop_id) do update
    set url = excluded.url, secret = excluded.secret,
        active = true, updated_at = now();

  return jsonb_build_object('url', v_url, 'active', true, 'secret', v_secret);
end;
$$;

revoke all on function public.get_integration_status() from public;
revoke all on function public.create_api_key(text) from public;
revoke all on function public.revoke_api_key(uuid) from public;
revoke all on function public.set_webhook(text) from public;
grant execute on function public.get_integration_status() to authenticated;
grant execute on function public.create_api_key(text) to authenticated;
grant execute on function public.revoke_api_key(uuid) to authenticated;
grant execute on function public.set_webhook(text) to authenticated;

-- ------------------------------------------------------------ API RPCs -----
create or replace function public.api_create_delivery(
  p_api_key text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth jsonb;
  v_shop_id uuid;
  v_external_id text;
  v_customer_name text;
  v_customer_mobile text;
  v_rider_name text;
  v_rider_mobile text;
  v_pickup text;
  v_drop text;
  v_order_ref text;
  v_lat double precision;
  v_lng double precision;
  v_existing public.deliveries%rowtype;
  v_row public.deliveries%rowtype;
  v_id text;
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  i int;
begin
  v_auth := public.api_auth(p_api_key, 'create', 60);
  v_shop_id := (v_auth->>'shop_id')::uuid;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'API_VALIDATION: body must be a JSON object';
  end if;

  v_external_id := btrim(coalesce(p_payload->>'external_id', ''));
  if v_external_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$' then
    raise exception 'API_VALIDATION: external_id is required (your order id, max 128 chars)';
  end if;

  -- Idempotent fast path: same order id -> same delivery, no duplicate.
  select * into v_existing from public.deliveries
   where shop_id = v_shop_id and external_id = v_external_id;
  if found then
    return jsonb_build_object(
      'created', false, 'delivery', public.api_delivery_json(v_existing));
  end if;

  v_customer_name := left(btrim(coalesce(p_payload->>'customer_name', '')), 80);
  if v_customer_name = '' then
    raise exception 'API_VALIDATION: customer_name is required';
  end if;

  v_customer_mobile := public.api_normalize_mobile(p_payload->>'customer_mobile');
  if v_customer_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'API_VALIDATION: customer_mobile must be a valid Indian mobile';
  end if;

  v_rider_name := left(btrim(coalesce(nullif(p_payload->>'rider_name', ''), 'Rider')), 80);
  v_rider_mobile := public.api_normalize_mobile(
    coalesce(nullif(p_payload->>'rider_mobile', ''), v_auth->>'shop_mobile'));
  if v_rider_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'API_VALIDATION: rider_mobile must be a valid Indian mobile';
  end if;

  v_pickup := left(btrim(coalesce(
    nullif(p_payload->>'pickup_note', ''),
    'Pickup from ' || (v_auth->>'shop_name'))), 300);
  v_drop := left(btrim(coalesce(
    nullif(p_payload->>'drop_note', ''),
    nullif(p_payload->>'drop_address', ''),
    nullif(p_payload->>'address', ''),
    'Customer address (see shared location)')), 300);
  v_order_ref := left(btrim(coalesce(
    nullif(p_payload->>'order_ref', ''), v_external_id)), 80);

  if (p_payload ? 'customer_lat') <> (p_payload ? 'customer_lng') then
    raise exception 'API_VALIDATION: customer_lat and customer_lng must be sent together';
  end if;
  if p_payload ? 'customer_lat' then
    if jsonb_typeof(p_payload->'customer_lat') <> 'number'
       or jsonb_typeof(p_payload->'customer_lng') <> 'number' then
      raise exception 'API_VALIDATION: customer_lat/customer_lng must be numbers';
    end if;
    v_lat := (p_payload->>'customer_lat')::double precision;
    v_lng := (p_payload->>'customer_lng')::double precision;
    if v_lat < -90 or v_lat > 90 or v_lng < -180 or v_lng > 180 then
      raise exception 'API_VALIDATION: customer_lat/customer_lng out of range';
    end if;
  end if;

  -- Generate a DLV-XXXXXX id, retrying on the (rare) collision.
  for attempt in 1..10 loop
    v_id := 'DLV-';
    for i in 1..6 loop
      v_id := v_id || substr(v_alphabet, 1 + floor(random() * 31)::int, 1);
    end loop;
    begin
      insert into public.deliveries (
        id, shop_id, external_id, customer_name, customer_mobile,
        rider_name, rider_mobile, pickup_note, drop_note, order_ref,
        code, customer_token, rider_token, status,
        customer_lat, customer_lng, customer_location_updated_at
      ) values (
        v_id, v_shop_id, v_external_id, v_customer_name, v_customer_mobile,
        v_rider_name, v_rider_mobile, v_pickup, v_drop, v_order_ref,
        lpad((floor(random() * 10000))::int::text, 4, '0'),
        translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_'),
        translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_'),
        case when v_lat is not null then 'Location shared' else 'Created' end,
        v_lat, v_lng,
        case when v_lat is not null then now() else null end
      )
      on conflict (shop_id, external_id) where external_id is not null
      do nothing
      returning * into v_row;
      exit;
    exception when unique_violation then
      v_row := null; -- id/token collision: try a fresh id
    end;
  end loop;

  if v_row.id is null then
    -- Lost a concurrent race on external_id: return the winner's delivery.
    select * into v_existing from public.deliveries
     where shop_id = v_shop_id and external_id = v_external_id;
    if found then
      return jsonb_build_object(
        'created', false, 'delivery', public.api_delivery_json(v_existing));
    end if;
    raise exception 'API_CONFLICT: could not create delivery, please retry';
  end if;

  return jsonb_build_object(
    'created', true, 'delivery', public.api_delivery_json(v_row));
end;
$$;

create or replace function public.api_get_delivery(
  p_api_key text,
  p_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth jsonb;
  v_row public.deliveries%rowtype;
begin
  v_auth := public.api_auth(p_api_key, 'get', 300);
  if p_id is null or char_length(btrim(p_id)) = 0 or char_length(p_id) > 128 then
    raise exception 'API_NOT_FOUND';
  end if;
  select * into v_row from public.deliveries
   where shop_id = (v_auth->>'shop_id')::uuid
     and (id = btrim(p_id) or external_id = btrim(p_id))
   order by (id = btrim(p_id)) desc
   limit 1;
  if not found then
    raise exception 'API_NOT_FOUND';
  end if;
  return jsonb_build_object('delivery', public.api_delivery_json(v_row));
end;
$$;

create or replace function public.api_cancel_delivery(
  p_api_key text,
  p_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_auth jsonb;
  v_shop_id uuid;
  v_row public.deliveries%rowtype;
begin
  v_auth := public.api_auth(p_api_key, 'cancel', 120);
  v_shop_id := (v_auth->>'shop_id')::uuid;
  if p_id is null or char_length(btrim(p_id)) = 0 or char_length(p_id) > 128 then
    raise exception 'API_NOT_FOUND';
  end if;

  update public.deliveries
     set status = 'Cancelled', rider_sharing = false
   where shop_id = v_shop_id
     and (id = btrim(p_id) or external_id = btrim(p_id))
     and status not in ('Delivered', 'Cancelled')
  returning * into v_row;

  if found then
    return jsonb_build_object('delivery', public.api_delivery_json(v_row));
  end if;

  select * into v_row from public.deliveries
   where shop_id = v_shop_id
     and (id = btrim(p_id) or external_id = btrim(p_id))
   order by (id = btrim(p_id)) desc
   limit 1;
  if not found then
    raise exception 'API_NOT_FOUND';
  end if;
  if v_row.status = 'Delivered' then
    raise exception 'API_CONFLICT: delivery already delivered';
  end if;
  -- Already cancelled: idempotent success.
  return jsonb_build_object('delivery', public.api_delivery_json(v_row));
end;
$$;

revoke all on function public.api_create_delivery(text, jsonb) from public;
revoke all on function public.api_get_delivery(text, text) from public;
revoke all on function public.api_cancel_delivery(text, text) from public;
grant execute on function public.api_create_delivery(text, jsonb) to anon, authenticated;
grant execute on function public.api_get_delivery(text, text) to anon, authenticated;
grant execute on function public.api_cancel_delivery(text, text) to anon, authenticated;

-- Internal helpers are not public API surface.
revoke all on function public.api_auth(text, text, int) from public, anon, authenticated;
revoke all on function public.api_owner_shop() from public, anon, authenticated;
revoke all on function public.api_delivery_json(public.deliveries) from public, anon, authenticated;

-- ------------------------------------------------------------- webhooks ----
-- Enqueue transactionally with the status change: an event can never be
-- lost because the receiver (or dispatcher) was down at that moment.
create or replace function public.enqueue_webhook_event()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cfg public.webhook_configs%rowtype;
  v_events text[] := '{}';
  v_event text;
  v_payload jsonb;
  v_event_id uuid;
begin
  select * into v_cfg from public.webhook_configs
   where shop_id = new.shop_id and active;
  if not found then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_events := array_append(v_events, 'delivery.created');
    if new.status = 'Location shared' then
      v_events := array_append(v_events, 'delivery.location_shared');
    end if;
  elsif new.status is distinct from old.status then
    v_event := case new.status
      when 'Location shared' then 'delivery.location_shared'
      when 'Rider started' then 'delivery.rider_started'
      when 'On the way' then 'delivery.on_the_way'
      when 'Delivered' then 'delivery.delivered'
      when 'Cancelled' then 'delivery.cancelled'
      else null
    end;
    if v_event is not null then
      v_events := array_append(v_events, v_event);
    end if;
  end if;

  foreach v_event in array v_events loop
    v_event_id := gen_random_uuid();
    v_payload := jsonb_build_object(
      'id', v_event_id,
      'type', v_event,
      'created_at', now(),
      'data', jsonb_build_object(
        'delivery', jsonb_build_object(
          'id', new.id,
          'external_id', new.external_id,
          'status', new.status,
          'status_key', public.api_status_key(new.status),
          'order_ref', new.order_ref,
          'customer_lat', new.customer_lat,
          'customer_lng', new.customer_lng,
          'rider_lat', new.rider_lat,
          'rider_lng', new.rider_lng,
          'created_at', new.created_at,
          'rider_started_at', new.rider_started_at,
          'delivered_at', new.delivered_at
        )
      )
    );
    insert into public.webhook_outbox (
      id, shop_id, delivery_id, event_type, payload, payload_text,
      target_url, signing_secret
    ) values (
      v_event_id, new.shop_id, new.id, v_event, v_payload, v_payload::text,
      v_cfg.url, v_cfg.secret
    )
    on conflict (delivery_id, event_type) do nothing;
  end loop;

  return new;
end;
$$;

drop trigger if exists deliveries_webhook_enqueue on public.deliveries;
create trigger deliveries_webhook_enqueue
  after insert or update of status on public.deliveries
  for each row execute function public.enqueue_webhook_event();

-- Retry delay after attempt N (1-based): 1m, 5m, 15m, 1h, 3h, 6h, 12h.
create or replace function public.webhook_retry_delay(p_attempts int)
returns interval
language sql
immutable
set search_path = public, extensions
as $$
  select case p_attempts
    when 1 then interval '1 minute'
    when 2 then interval '5 minutes'
    when 3 then interval '15 minutes'
    when 4 then interval '1 hour'
    when 5 then interval '3 hours'
    when 6 then interval '6 hours'
    else interval '12 hours'
  end;
$$;

-- Collect pg_net responses + time out stuck sends. Max 8 attempts.
create or replace function public.collect_webhook_responses()
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_count int := 0;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return 0;
  end if;

  update public.webhook_outbox o
     set status = case
           when r.status_code between 200 and 299 then 'delivered'
           when o.attempts >= 8 then 'failed'
           else 'pending' end,
         delivered_at = case
           when r.status_code between 200 and 299 then now() else null end,
         last_status_code = r.status_code,
         last_error = case
           when r.status_code between 200 and 299 then null
           else 'HTTP ' || coalesce(r.status_code::text, 'error') end,
         next_attempt_at = now() + public.webhook_retry_delay(o.attempts),
         request_id = null,
         updated_at = now()
    from net._http_response r
   where o.status = 'sending' and o.request_id = r.id;
  get diagnostics v_count = row_count;

  -- No response after 3 minutes: treat as a failed attempt and retry later.
  update public.webhook_outbox
     set status = case when attempts >= 8 then 'failed' else 'pending' end,
         last_error = 'timeout waiting for receiver response',
         next_attempt_at = now() + public.webhook_retry_delay(attempts),
         request_id = null,
         updated_at = now()
   where status = 'sending'
     and updated_at < now() - interval '3 minutes';

  return v_count;
end;
$$;

-- Dispatch due webhook events via pg_net. Callable anonymously on purpose:
-- it only sends already-queued, signed events to the shop's own configured
-- URL, so the API routes can nudge it after create/cancel for low latency.
-- pg_cron also calls it every minute (below) so events flow even when no
-- API traffic happens (e.g. rider taps Delivered on their link).
create or replace function public.dispatch_webhooks(p_limit int default 20)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.webhook_outbox%rowtype;
  v_ts text;
  v_sig text;
  v_req bigint;
  v_sent int := 0;
  v_queued int;
begin
  perform public.collect_webhook_responses();

  select count(*) into v_queued from public.webhook_outbox
   where status in ('pending', 'sending');

  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return jsonb_build_object('enabled', false, 'sent', 0, 'queued', v_queued);
  end if;

  for v_row in
    update public.webhook_outbox
       set status = 'sending', attempts = attempts + 1, updated_at = now()
     where id in (
       select id from public.webhook_outbox
        where status = 'pending'
          and next_attempt_at <= now()
          and attempts < 8
        order by created_at
        limit greatest(1, least(coalesce(p_limit, 20), 100))
        for update skip locked
     )
    returning *
  loop
    v_ts := floor(extract(epoch from now()))::bigint::text;
    v_sig := encode(
      hmac(v_ts || '.' || v_row.payload_text, v_row.signing_secret, 'sha256'),
      'hex');
    begin
      select net.http_post(
        url := v_row.target_url,
        body := v_row.payload_text,
        params := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'User-Agent', 'AayaKya-Webhooks/1.0',
          'X-AayaKya-Event-Id', v_row.id::text,
          'X-AayaKya-Event-Type', v_row.event_type,
          'X-AayaKya-Timestamp', v_ts,
          'X-AayaKya-Signature', 'sha256=' || v_sig
        ),
        timeout_milliseconds := 10000
      ) into v_req;
      update public.webhook_outbox
         set request_id = v_req, updated_at = now()
       where id = v_row.id;
      v_sent := v_sent + 1;
    exception when others then
      update public.webhook_outbox
         set status = case when attempts >= 8 then 'failed' else 'pending' end,
             last_error = left(sqlerrm, 300),
             next_attempt_at = now() + public.webhook_retry_delay(attempts),
             updated_at = now()
       where id = v_row.id;
    end;
  end loop;

  return jsonb_build_object('enabled', true, 'sent', v_sent, 'queued', v_queued);
end;
$$;

revoke all on function public.dispatch_webhooks(int) from public;
grant execute on function public.dispatch_webhooks(int) to anon, authenticated;
revoke all on function public.collect_webhook_responses() from public, anon, authenticated;
revoke all on function public.enqueue_webhook_event() from public, anon, authenticated;

-- ------------------------------------------- pg_net + pg_cron (guarded) ----
-- Webhook dispatch needs pg_net (HTTP from Postgres) + pg_cron (every
-- minute). Both are free on Supabase. If this block cannot enable them,
-- the migration still succeeds and events queue safely in the outbox;
-- enable them in Supabase dashboard -> Database -> Extensions
-- (pg_net and pg_cron), then re-run this file once to schedule the job.
do $$
begin
  begin
    create extension if not exists pg_net;
  exception when others then
    raise notice 'pg_net not enabled (%). Enable it in Database -> Extensions, then re-run this file.', sqlerrm;
  end;
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron not enabled (%). Enable it in Database -> Extensions, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'aayakya-webhooks') then
      perform cron.unschedule('aayakya-webhooks');
    end if;
    perform cron.schedule(
      'aayakya-webhooks', '* * * * *',
      'select public.dispatch_webhooks(50)');
    raise notice 'Webhook cron scheduled: aayakya-webhooks (every minute).';
  else
    raise notice 'pg_cron missing: webhooks will queue in the outbox until pg_cron + pg_net are enabled and this file is re-run.';
  end if;
end $$;

-- Quick self-check output for the SQL Editor.
select
  (select count(*) from public.api_keys) as api_keys,
  (select count(*) from public.webhook_outbox) as webhook_events_queued,
  exists (select 1 from pg_extension where extname = 'pg_net') as pg_net_enabled,
  exists (select 1 from pg_extension where extname = 'pg_cron') as pg_cron_enabled;
