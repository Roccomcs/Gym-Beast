-- Gift events are written only by the account RPC. The profile carries a read model
-- so existing sync and offline reads get the same cooldown and inventory.
create table public.daily_gift_events (
  owner uuid not null references auth.users on delete cascade,
  id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  event jsonb not null,
  primary key (owner, id)
);
alter table public.daily_gift_events enable row level security;
revoke all on public.daily_gift_events from public, anon, authenticated;
create index daily_gift_events_owner_time on public.daily_gift_events(owner, created_at);

alter table public.pet_purchases drop constraint pet_purchases_price_check;
alter table public.pet_purchases add check (price >= 0);
alter table public.session_rewards drop constraint session_rewards_xp_check;
alter table public.session_rewards drop constraint session_rewards_gold_check;
alter table public.session_rewards add constraint session_rewards_xp_check
  check (xp in (25,30,35,40) or (session_id like 'gift:%' and occurrence is null and xp = 0));
alter table public.session_rewards add constraint session_rewards_gold_check
  check (gold in (0,20,25,30,35) or (session_id like 'gift:%' and occurrence is null and gold = 40));

create function public.stamp_daily_gift_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare history jsonb;
begin
  select jsonb_agg(event order by created_at, id) into history
    from public.daily_gift_events where owner = new.owner;
  new.data := new.data - 'giftEvents';
  if history is not null then
    new.data := new.data || jsonb_build_object('giftEvents', history);
  end if;
  return new;
end;
$$;
create trigger stamp_daily_gift_events before insert or update on public.training_items
for each row when (new.kind = 'profile') execute function public.stamp_daily_gift_events();
revoke all on function public.stamp_daily_gift_events() from public, anon, authenticated;

create function public.daily_gift_action(p_action text, p_companion text, p_potion text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  account jsonb;
  event_id uuid := gen_random_uuid();
  at_time timestamptz;
  result jsonb;
  prize text;
  item text;
  amount integer;
  price integer;
  quantity integer;
begin
  if actor is null then raise exception 'Account required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 0));
  at_time := clock_timestamp();
  select data into account from public.training_items where owner=actor and kind='profile' and id='self' for update;
  if account is null or p_companion is distinct from account->>'companion' then raise exception 'Invalid companion'; end if;

  if p_action = 'claim' then
    if exists(select 1 from public.daily_gift_events
      where owner=actor and created_at > at_time - interval '24 hours'
        and event->>'kind' not in ('heal','potion-buy','potion-xp')) then raise exception 'Gift cooling down'; end if;

    -- Exponential race yields probabilities proportional to the available weights.
    select kind into prize from (values
      ('gold',34),('xp',25),('small',14),('medium',9),('large',6),('life',5),
      ('buddy',3.5),('biome',2.5),('egg',1)
    ) choices(kind, weight)
    where kind not in ('buddy','biome','egg') or exists (
      select 1 from public.pet_goods g where g.slot=kind
        and g.id <> 'egg:' || coalesce(account->>'starter', p_companion)
        and not exists(select 1 from public.pet_purchases p where p.owner=actor and p.good=g.id)
    ) order by -ln(greatest(random(), 0.000000000001)) / weight limit 1;

    if prize in ('buddy','biome','egg') then
      select g.id into item from public.pet_goods g where g.slot=prize
        and g.id <> 'egg:' || coalesce(account->>'starter', p_companion)
        and not exists(select 1 from public.pet_purchases p where p.owner=actor and p.good=g.id)
        order by random() limit 1;
      insert into public.pet_purchases(owner,good,price) values(actor,item,0);
    elsif prize in ('gold','xp') then
      amount := case when prize='gold' then 40 else 25 end;
      insert into public.session_rewards(owner,session_id,xp,gold)
        values(actor,'gift:' || event_id,case when prize='xp' then amount else 0 end,case when prize='gold' then amount else 0 end);
    elsif prize='life' then
      amount := 25;
    end if;
  elsif p_action in ('potion-buy','heal') then
    select dose, cost into amount, price from (values ('small',15,75),('medium',35,150),('large',100,400),
      ('xp-small',25,75),('xp-medium',50,150),('xp-large',150,400)) sizes(sku,dose,cost)
      where sku=p_potion;
    if price is null then raise exception 'Invalid potion'; end if;
    prize := p_action;
    item := p_potion;
    if p_action='potion-buy' then
      if coalesce((select sum(gold) from public.wallet_ledger where owner=actor),0) < price then
        raise exception 'Insufficient balance';
      end if;
      insert into public.pet_purchases(owner,good,price) values(actor,'potion:' || item || ':' || event_id,price);
      amount := price;
    else
      select coalesce(sum(case when event->>'kind'=p_potion or (event->>'kind'='potion-buy' and event->>'item'=p_potion) then 1
        when event->>'kind' in ('heal','potion-xp') and event->>'item'=p_potion then -1 else 0 end),0) into quantity
        from public.daily_gift_events where owner=actor;
      if quantity < 1 then raise exception 'Potion unavailable'; end if;
      if p_potion like 'xp-%' then prize := 'potion-xp'; end if;
    end if;
  else
    raise exception 'Invalid gift action';
  end if;

  result := jsonb_strip_nulls(jsonb_build_object('id',event_id,'at',floor(extract(epoch from at_time)*1000)::bigint,
    'companion',p_companion,'kind',prize,'item',item,'amount',amount));
  insert into public.daily_gift_events(owner,id,created_at,event) values(actor,event_id,at_time,result);
  update public.training_items set version=version+1, updated_at=now()
    where owner=actor and kind='profile' and id='self';
  return result;
end;
$$;
revoke all on function public.daily_gift_action(text,text,text) from public, anon;
grant execute on function public.daily_gift_action(text,text,text) to authenticated;
