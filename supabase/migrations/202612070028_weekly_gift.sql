alter table public.session_rewards drop constraint session_rewards_gold_check;
alter table public.session_rewards add constraint session_rewards_gold_check
  check (gold in (0,20,25,30,35) or (session_id like 'gift:%' and occurrence is null and gold in (40,80,160)));

create or replace function public.daily_gift_action(p_action text, p_companion text, p_potion text default null)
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
      where owner=actor and created_at > at_time - interval '168 hours'
        and event->>'kind' not in ('heal','potion-buy','potion-xp','potion-gold')) then raise exception 'Gift cooling down'; end if;

    -- Exponential race yields probabilities proportional to the available weights.
    select kind into prize from (values
      ('gold-small',13),('gold-medium',9),('gold-large',4),
      ('xp-small',13),('xp-medium',8),('xp-large',4),('life',4),
      ('buddy',15),('biome',15),('egg',15)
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
      ('xp-small',25,75),('xp-medium',50,150),('xp-large',150,400),('gold-small',40,0),('gold-medium',80,0),('gold-large',160,0)) sizes(sku,dose,cost)
      where sku=p_potion;
    if price is null then raise exception 'Invalid potion'; end if;
    prize := p_action;
    item := p_potion;
    if p_action='potion-buy' then
      if price = 0 then raise exception 'Invalid potion'; end if;
      if coalesce((select sum(gold) from public.wallet_ledger where owner=actor),0) < price then
        raise exception 'Insufficient balance';
      end if;
      insert into public.pet_purchases(owner,good,price) values(actor,'potion:' || item || ':' || event_id,price);
      amount := price;
    else
      select coalesce(sum(case when event->>'kind'=p_potion or (event->>'kind'='potion-buy' and event->>'item'=p_potion) then 1
        when event->>'kind' in ('heal','potion-xp','potion-gold') and event->>'item'=p_potion then -1 else 0 end),0) into quantity
        from public.daily_gift_events where owner=actor;
      if quantity < 1 then raise exception 'Potion unavailable'; end if;
      if p_potion like 'xp-%' then prize := 'potion-xp'; end if;
      if p_potion like 'gold-%' then
        prize := 'potion-gold';
        insert into public.session_rewards(owner,session_id,xp,gold)
          values(actor,'gift:' || event_id,0,amount);
      end if;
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

