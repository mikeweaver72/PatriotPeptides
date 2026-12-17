-- 99o (Nov 29 2026): PepHouse partner code PEPHOUSE40 + partner hand-off tracking + owner report and margin alert.
-- Applied as migration ppu_pephouse_partner_code (approved by Mike, Nov 29 2026).
--   * discount_codes.free_shipping: a code can make standard shipping free (Express still charges). Returned by validate_cart_discount_code.
--   * PEPHOUSE40: 40% off retail + free standard shipping, not advertised. Stacking policy (existing, unchanged): a discount code never
--     combines with a payment-method %; Build-A-Kit savings come off first and the code applies to what's left (owner report flags these).
--   * Attribution: orders.utm_* (written at checkout from the landing's UTM tags), pst_web_events.utm_content, ppu_partner_referrals.
--   * ppu_partner_code_report(): owner-only report. ppu_partner_code_alert(): daily, bell alert when a week crosses a threshold.

alter table public.discount_codes add column if not exists free_shipping boolean not null default false;
alter table public.orders add column if not exists utm_source text, add column if not exists utm_medium text,
  add column if not exists utm_campaign text, add column if not exists utm_content text;
alter table public.pst_web_events add column if not exists utm_content text;

-- validate: also say whether the code gives free shipping
do $m$ declare d text; n text;
begin
  d := pg_get_functiondef('public.validate_cart_discount_code(text)'::regprocedure);
  n := replace(d, $x$'amount_off',coalesce(v_discount.amount_off,0));$x$, $x$'amount_off',coalesce(v_discount.amount_off,0),'free_shipping',coalesce(v_discount.free_shipping,false));$x$);
  if n = d then raise exception 'validate: pattern not found'; end if; execute n;
  d := pg_get_functiondef('public.pst_track(jsonb)'::regprocedure);
  n := replace(replace(d, $x$utm_source, utm_medium, utm_campaign, device, app)$x$, $x$utm_source, utm_medium, utm_campaign, utm_content, device, app)$x$),
    $x$left(p->>'utm_campaign',80),$x$, $x$left(p->>'utm_campaign',80), left(p->>'utm_content',80),$x$);
  if n = d then raise exception 'pst_track: pattern not found'; end if; execute n;
end $m$;

-- the code (leave an existing row's code alone; only make sure it's 40% off + free shipping)
insert into public.discount_codes (code, discount_type, percent_off, amount_off, active, audience, one_time_use, free_shipping, created_by, promotion_title)
select 'PEPHOUSE40', 'percent', 40, 0, true, 'all', false, true, 'pephouse-handoff', 'PepHouse partner code'
where not exists (select 1 from public.discount_codes where lower(trim(code)) = 'pephouse40');
update public.discount_codes set discount_type = 'percent', percent_off = 40, amount_off = 0, free_shipping = true, updated_at = now()
 where lower(trim(code)) = 'pephouse40' and (coalesce(percent_off, 0) <> 40 or free_shipping is not true or lower(coalesce(discount_type, '')) <> 'percent');

-- partner hand-off log (landing, sku added/rejected, code applied/rejected)
create table if not exists public.ppu_partner_referrals (
  id bigint generated always as identity primary key,
  partner text not null, event text not null check (event in ('landing', 'sku_added', 'sku_rejected', 'code_applied', 'code_rejected')),
  session text, visitor text, sku text, qty int, code text,
  utm_source text, utm_medium text, utm_campaign text, utm_content text,
  user_id uuid, created_at timestamptz not null default now()
);
create index if not exists ppu_partner_referrals_at on public.ppu_partner_referrals (partner, created_at desc);
alter table public.ppu_partner_referrals enable row level security;
drop policy if exists "owners read referrals" on public.ppu_partner_referrals;
create policy "owners read referrals" on public.ppu_partner_referrals for select to authenticated using (public.ppu_is_owner());

create or replace function public.ppu_log_referral(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_s text := left(coalesce(p->>'session', ''), 40); n int;
begin
  if (p->>'event') not in ('landing', 'sku_added', 'sku_rejected', 'code_applied', 'code_rejected') then return; end if;
  if coalesce(p->>'partner', '') !~ '^[a-z0-9_-]{2,30}$' then return; end if;
  select count(*) into n from public.ppu_partner_referrals where session = v_s and created_at > now() - interval '1 day';
  if n >= 60 then return; end if;
  insert into public.ppu_partner_referrals (partner, event, session, visitor, sku, qty, code, utm_source, utm_medium, utm_campaign, utm_content, user_id)
  values (p->>'partner', p->>'event', nullif(v_s, ''), left(p->>'visitor', 40), left(p->>'sku', 60),
    case when (p->>'qty') ~ '^\d{1,3}$' then (p->>'qty')::int end, upper(left(p->>'code', 30)),
    left(lower(p->>'utm_source'), 60), left(lower(p->>'utm_medium'), 60), left(p->>'utm_campaign', 80), left(p->>'utm_content', 80), auth.uid());
exception when others then null;
end $$;
grant execute on function public.ppu_log_referral(jsonb) to anon, authenticated;

-- alert thresholds per code (editable in the owner report)
create table if not exists public.ppu_partner_code_settings (
  code text primary key,
  partner text not null,
  min_margin_pct numeric not null default 50,    -- alert when a week's margin after discount falls below this % of what customers paid
  max_week_discount numeric not null default 500, -- alert when a week's code discount passes this many dollars
  last_alert_week date,
  updated_at timestamptz not null default now()
);
alter table public.ppu_partner_code_settings enable row level security;
drop policy if exists "owners manage code settings" on public.ppu_partner_code_settings;
create policy "owners manage code settings" on public.ppu_partner_code_settings for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
insert into public.ppu_partner_code_settings (code, partner) values ('PEPHOUSE40', 'pephouse') on conflict (code) do nothing;

-- the report. Margin = what the customer paid (order total, discount already taken off) − item cost (product cost per unit × qty)
-- − postage on labels bought in the app. Orders count when they used the code or arrived with utm_source = partner.
create or replace function public.ppu_partner_code_report(p_code text default 'PEPHOUSE40', p_weeks int default 8)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.ppu_partner_code_settings; v_from timestamptz; tz text := 'America/Chicago'; r jsonb;
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.'; end if;
  select * into s from public.ppu_partner_code_settings where code = upper(p_code);
  if s.code is null then raise exception 'Unknown partner code.'; end if;
  v_from := (date_trunc('week', now() at time zone tz) - make_interval(weeks => greatest(1, least(p_weeks, 52)) - 1)) at time zone tz;
  with o as (
    select o.id, o.order_number, o.created_at, o.total, coalesce(o.vial_discount_amount, 0) kit,
      case when upper(coalesce(o.ppu_code, '')) = s.code then coalesce(o.discount_code_amount, 0) else 0 end disc,
      upper(coalesce(o.ppu_code, '')) = s.code used_code, lower(coalesce(o.payment_status, '')) = 'paid' paid,
      date_trunc('week', o.created_at at time zone tz)::date wk, o.utm_content
    from public.orders o
    where o.created_at >= v_from and (upper(coalesce(o.ppu_code, '')) = s.code or lower(coalesce(o.utm_source, '')) = s.partner)
      and lower(coalesce(o.order_status, o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded')),
  c as (select i.order_id, sum(i.quantity * pi.cost_per_unit) cost, count(*) filter (where pi.cost_per_unit is null or pi.cost_per_unit <= 0) unknown
        from public.order_items i left join public.product_inventory pi on pi.product_key = i.product_key where i.order_id in (select id from o) group by 1),
  l as (select order_id, sum(amount) post from public.ppu_shipping_labels where order_id in (select id from o) and status <> 'voided' and test_mode is not true group by 1),
  om as (select o.*, coalesce(c.cost, 0) cost, coalesce(c.unknown, 0) unknown, coalesce(l.post, 0) post,
           o.total - coalesce(c.cost, 0) - coalesce(l.post, 0) margin from o left join c on c.order_id = o.id left join l on l.order_id = o.id),
  v as (select date_trunc('week', at at time zone tz)::date wk, session, coalesce(nullif(utm_content, ''), '(none)') content from public.pst_web_events
        where at >= v_from and lower(coalesce(utm_source, '')) = s.partner and event = 'page_view'),
  rf as (select date_trunc('week', created_at at time zone tz)::date wk, session, event, coalesce(nullif(utm_content, ''), '(none)') content from public.ppu_partner_referrals
        where created_at >= v_from and partner = s.partner),
  sess as (select wk, session, content from v union select wk, session, content from rf where event = 'landing'),
  weeks as (select generate_series(date_trunc('week', v_from at time zone tz)::date, date_trunc('week', now() at time zone tz)::date, interval '1 week')::date wk),
  wkly as (select w.wk,
      (select count(distinct session) from sess where sess.wk = w.wk) visits,
      (select count(*) from om where om.wk = w.wk) orders,
      (select count(*) from om where om.wk = w.wk and paid) paid_orders,
      (select coalesce(sum(total), 0) from om where om.wk = w.wk and paid) revenue,
      (select coalesce(sum(disc), 0) from om where om.wk = w.wk and paid) discount,
      (select coalesce(sum(margin), 0) from om where om.wk = w.wk and paid) margin
    from weeks w)
  select jsonb_build_object(
    'code', s.code, 'partner', s.partner, 'since', v_from,
    'settings', jsonb_build_object('min_margin_pct', s.min_margin_pct, 'max_week_discount', s.max_week_discount),
    'code_info', (select jsonb_build_object('percent_off', percent_off, 'free_shipping', free_shipping, 'active', active) from public.discount_codes where upper(trim(code)) = s.code limit 1),
    'totals', jsonb_build_object(
      'visits', (select count(distinct session) from sess),
      'code_applied', (select count(*) from rf where event = 'code_applied'),
      'code_checkouts', (select count(*) from om where used_code),
      'orders', (select count(*) from om), 'paid_orders', (select count(*) from om where paid),
      'revenue', (select coalesce(sum(total), 0) from om where paid), 'discount', (select coalesce(sum(disc), 0) from om where paid),
      'item_cost', (select coalesce(sum(cost), 0) from om where paid), 'postage', (select coalesce(sum(post), 0) from om where paid),
      'margin', (select coalesce(sum(margin), 0) from om where paid), 'cost_unknown_lines', (select coalesce(sum(unknown), 0) from om where paid)),
    'weeks', (select coalesce(jsonb_agg(to_jsonb(wkly) order by wk), '[]'::jsonb) from wkly),
    'by_content', (select coalesce(jsonb_agg(x order by (x->>'visits')::int desc), '[]'::jsonb) from (
       select jsonb_build_object('content', ss.content, 'visits', count(distinct ss.session),
         'orders', (select count(*) from om where coalesce(nullif(om.utm_content, ''), '(none)') = ss.content)) x
       from sess ss group by ss.content) q),
    'stacked', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'order_number', order_number, 'kit', kit, 'discount', disc, 'total', total, 'created_at', created_at) order by created_at desc), '[]'::jsonb)
                from om where used_code and kit > 0),
    'orders_list', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'order_number', order_number, 'created_at', created_at, 'total', total, 'discount', disc, 'kit', kit, 'cost', cost, 'postage', post, 'margin', margin, 'paid', paid, 'unknown', unknown, 'content', utm_content) order by created_at desc), '[]'::jsonb) from (select * from om order by created_at desc limit 50) z)
  ) into r;
  return r;
end $$;
grant execute on function public.ppu_partner_code_report(text, int) to authenticated;

-- daily check: one bell alert per code per week when the current week crosses a threshold (never disables the code)
create or replace function public.ppu_partner_code_alert() returns void language plpgsql security definer set search_path to '' as $$
declare s record; tz text := 'America/Chicago'; wk date := date_trunc('week', now() at time zone tz)::date; v_rev numeric; v_disc numeric; v_margin numeric; v_pct numeric; why text;
begin
  for s in select * from public.ppu_partner_code_settings loop
    if s.last_alert_week = wk then continue; end if;
    select coalesce(sum(o.total), 0), coalesce(sum(case when upper(coalesce(o.ppu_code, '')) = s.code then o.discount_code_amount else 0 end), 0),
           coalesce(sum(o.total - coalesce((select sum(i.quantity * pi.cost_per_unit) from public.order_items i left join public.product_inventory pi on pi.product_key = i.product_key where i.order_id = o.id), 0)
             - coalesce((select sum(amount) from public.ppu_shipping_labels sl where sl.order_id = o.id and sl.status <> 'voided' and sl.test_mode is not true), 0)), 0)
      into v_rev, v_disc, v_margin
      from public.orders o
     where (o.created_at at time zone tz) >= wk and lower(coalesce(o.payment_status, '')) = 'paid'
       and (upper(coalesce(o.ppu_code, '')) = s.code or lower(coalesce(o.utm_source, '')) = s.partner)
       and lower(coalesce(o.order_status, o.status, '')) not in ('cancelled', 'canceled', 'rejected', 'refunded');
    v_pct := case when v_rev > 0 then round(v_margin / v_rev * 100, 1) end;
    why := concat_ws(' · ', case when v_pct is not null and v_pct < s.min_margin_pct then 'margin ' || v_pct || '% (alert below ' || s.min_margin_pct || '%)' end,
                            case when v_disc > s.max_week_discount then '$' || to_char(v_disc, 'FM999,990.00') || ' discount (alert above $' || to_char(s.max_week_discount, 'FM999,990') || ')' end);
    if coalesce(why, '') = '' then continue; end if;
    insert into public.pst_inbox (user_id, role, kind, title, body, url)
    values (null, 'owner', 'partner_margin', left(s.code || ' this week: ' || why, 160), 'Paid ' || '$' || to_char(v_rev, 'FM999,990.00') || ' · margin $' || to_char(v_margin, 'FM999,990.00') || '. Tap to see the partner code report.', 'owner.html#partnercode');
    update public.ppu_partner_code_settings set last_alert_week = wk where code = s.code;
  end loop;
end $$;
revoke all on function public.ppu_partner_code_alert() from public, anon, authenticated;
select cron.schedule('ppu-partner-code-alert', '17 * * * *', $c$ select public.ppu_partner_code_alert(); $c$);
