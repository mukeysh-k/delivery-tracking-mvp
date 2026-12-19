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
