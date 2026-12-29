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
