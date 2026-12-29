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
