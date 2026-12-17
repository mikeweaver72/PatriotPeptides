-- Dec 15 2026 (Jeff):
-- (a) group orders carry the supplier's tracking for the whole block; partners see it (and their own order's tracking) on the group card.
-- (b) weekly lab tests: Jeff posts tests, runners + vendors join or leave before the join-by time, monthly counts kept per partner.
alter table public.ppu_group_orders add column if not exists tracking_number text, add column if not exists tracking_carrier text,
  add column if not exists tracking_note text, add column if not exists tracking_updated_at timestamptz, add column if not exists tracking_emailed_at timestamptz;

create or replace function public.ppu_group_mine() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare me public.ppu_partners;
begin
  me := public.ppu_group_me();
  if me.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(g order by g->>'order_date') from (
    select jsonb_build_object('id', o.id, 'title', o.title, 'order_date', o.order_date, 'cutoff_at', o.cutoff_at, 'note', o.note,
      'status', o.status, 'open', o.status = 'open' and now() < o.cutoff_at,
      'saved_at', m.saved_at, 'payment_method', m.payment_method, 'notes', m.notes, 'order_id', m.order_id,
      'order_number', x.order_number, 'order_total', x.total,
      'tracking_number', o.tracking_number, 'tracking_carrier', o.tracking_carrier, 'tracking_note', o.tracking_note, 'tracking_updated_at', o.tracking_updated_at,
      'my_tracking_number', x.tracking_number, 'my_tracking_carrier', x.tracking_carrier,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('price_id', l.price_id, 'qty', l.qty, 'name', pr.name, 'amount', pr.amount, 'pack', pr.pack, 'price', pr.price) order by pr.sort, pr.name)
        from public.ppu_group_lines l join public.ppu_partner_prices pr on pr.id = l.price_id and pr.tier = me.tier
        where l.group_id = o.id and l.partner_id = me.id), '[]'::jsonb)) g
    from public.ppu_group_orders o left join public.ppu_group_members m on m.group_id = o.id and m.partner_id = me.id
      left join public.orders x on x.id = m.order_id
    where (o.status = 'open' and now() < o.cutoff_at + interval '7 days')
       or (o.status = 'submitted' and m.order_id is not null and o.submitted_at > now() - interval '45 days')
  ) s), '[]'::jsonb);
end $function$;

create table if not exists public.ppu_tests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  compound text, strength text, lab text, tests text, note text,
  cost_each numeric(10,2) check (cost_each is null or cost_each >= 0),
  test_week date not null default ((now() at time zone 'America/Chicago')::date),
  join_by timestamptz,
  max_spots int check (max_spots is null or max_spots > 0),
  status text not null default 'open' check (status in ('open', 'closed', 'results', 'cancelled')),
  results_url text, results_note text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.ppu_test_members (
  test_id uuid not null references public.ppu_tests(id) on delete cascade,
  partner_id uuid not null references public.ppu_partners(id) on delete cascade,
  joined_at timestamptz not null default now(), paid boolean not null default false, note text,
  primary key (test_id, partner_id)
);
create index if not exists ppu_test_members_partner on public.ppu_test_members (partner_id, joined_at desc);
alter table public.ppu_tests enable row level security;
alter table public.ppu_test_members enable row level security;
drop policy if exists "owners manage tests" on public.ppu_tests;
create policy "owners manage tests" on public.ppu_tests for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
drop policy if exists "owners manage test members" on public.ppu_test_members;
create policy "owners manage test members" on public.ppu_test_members for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());

-- partner view: open + recent tests, whether I'm in, spots left, my joins this month and last month (never who else joined)
create or replace function public.ppu_tests_mine() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me public.ppu_partners; tz text := 'America/Chicago'; m0 timestamptz := date_trunc('month', now() at time zone tz) at time zone tz;
begin
  me := public.ppu_group_me();
  if me.id is null then return jsonb_build_object('tests', '[]'::jsonb); end if;
  return jsonb_build_object(
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'compound', t.compound, 'strength', t.strength, 'lab', t.lab, 'tests', t.tests,
        'note', t.note, 'cost_each', t.cost_each, 'test_week', t.test_week, 'join_by', t.join_by, 'status', t.status,
        'open', t.status = 'open' and (t.join_by is null or now() < t.join_by),
        'spots_left', case when t.max_spots is null then null else greatest(t.max_spots - (select count(*) from public.ppu_test_members x where x.test_id = t.id), 0) end,
        'joined', mm.test_id is not null, 'joined_at', mm.joined_at, 'paid', mm.paid,
        'results_url', case when mm.test_id is not null then t.results_url end, 'results_note', case when mm.test_id is not null then t.results_note end)
      order by t.test_week desc, t.created_at desc)
      from public.ppu_tests t left join public.ppu_test_members mm on mm.test_id = t.id and mm.partner_id = me.id
      where t.status <> 'cancelled' and (t.status = 'open' or mm.test_id is not null) and t.created_at > now() - interval '120 days'), '[]'::jsonb),
    'this_month', (select count(*) from public.ppu_test_members x where x.partner_id = me.id and x.joined_at >= m0),
    'last_month', (select count(*) from public.ppu_test_members x where x.partner_id = me.id and x.joined_at >= m0 - interval '1 month' and x.joined_at < m0));
end $$;
grant execute on function public.ppu_tests_mine() to authenticated;

create or replace function public.ppu_test_join(p_test uuid, p_join boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
declare me public.ppu_partners; t public.ppu_tests; n int;
begin
  me := public.ppu_group_me();
  if me.id is null then raise exception 'Only runners and vendors can join tests.' using errcode = 'P0001'; end if;
  select * into t from public.ppu_tests where id = p_test for update;
  if not found or t.status <> 'open' or (t.join_by is not null and now() >= t.join_by) then raise exception 'This test is closed.' using errcode = 'P0001'; end if;
  if p_join then
    if t.max_spots is not null then
      select count(*) into n from public.ppu_test_members where test_id = t.id and partner_id <> me.id;
      if n >= t.max_spots then raise exception 'This test is full.' using errcode = 'P0001'; end if;
    end if;
    insert into public.ppu_test_members (test_id, partner_id) values (t.id, me.id) on conflict do nothing;
  else
    delete from public.ppu_test_members where test_id = t.id and partner_id = me.id and not paid;
  end if;
  return jsonb_build_object('ok', true, 'joined', exists (select 1 from public.ppu_test_members where test_id = t.id and partner_id = me.id));
end $$;
grant execute on function public.ppu_test_join(uuid, boolean) to authenticated;
