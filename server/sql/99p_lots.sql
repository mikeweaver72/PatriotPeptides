-- Dec 1 2026: PP lot numbers. Receiving a store PO line makes a lot (default PP-{YY}{MM}-{SEQ}, running number restarts each month,
-- same format and blocks as the Patriot Label Maker). Lots keep the vendor, PO, the supplier's own batch #, purity, COA reference,
-- quantity, received date, expiry and a status (active / quarantine / used up). Owners only. The label maker reads them to fill labels.

create table if not exists public.ppu_lot_settings (
  id int primary key default 1 check (id = 1),
  format text not null default 'PP-{YY}{MM}-{SEQ}' check (format like '%{SEQ}%' and length(format) <= 60),
  digits int not null default 3 check (digits between 2 and 5),
  exp_months int not null default 24 check (exp_months between 1 and 120),
  updated_at timestamptz not null default now()
);
insert into public.ppu_lot_settings (id) values (1) on conflict do nothing;

create table if not exists public.ppu_lot_codes (
  product_key text primary key,
  code text not null unique check (length(code) between 1 and 40),
  updated_at timestamptz not null default now()
);

create table if not exists public.ppu_lots (
  id uuid primary key default gen_random_uuid(),
  lot_number text not null unique check (length(lot_number) between 1 and 60),
  seq int, seq_month text,
  product_key text, product_name text not null, strength text, code text,
  incoming_id text unique, po_number text, vendor_id uuid, vendor_name text,
  vendor_batch text, purity text, coa_ref text,
  qty int, received_on date, expires_on date,
  status text not null default 'active' check (status in ('active', 'quarantine', 'depleted')),
  notes text, source text not null default 'po' check (source in ('po', 'manual', 'import')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists ppu_lots_product on public.ppu_lots (product_key);
create index if not exists ppu_lots_po on public.ppu_lots (lower(po_number));
create index if not exists ppu_lots_month on public.ppu_lots (seq_month, seq);

alter table public.ppu_lot_settings enable row level security;
alter table public.ppu_lot_codes enable row level security;
alter table public.ppu_lots enable row level security;
drop policy if exists "owners manage lot settings" on public.ppu_lot_settings;
create policy "owners manage lot settings" on public.ppu_lot_settings for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
drop policy if exists "owners manage lot codes" on public.ppu_lot_codes;
create policy "owners manage lot codes" on public.ppu_lot_codes for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
drop policy if exists "owners manage lots" on public.ppu_lots;
create policy "owners manage lots" on public.ppu_lots for all to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());

-- product code for {CODE}: kept per product, made the first time it's needed (PP-BPC157-10 style), owners can change it
create or replace function public.ppu_lot_code(p_key text, p_name text, p_strength text) returns text
language plpgsql security definer set search_path to '' as $$
declare c text; base text; num text; i int := 2;
begin
  if p_key is not null then select code into c from public.ppu_lot_codes where product_key = p_key; if c is not null then return c; end if; end if;
  base := coalesce(nullif(left(regexp_replace(upper(coalesce(p_name, '')), '[^A-Z0-9]', '', 'g'), 6), ''), 'ITEM');
  num := replace(coalesce(substring(coalesce(p_strength, '') from '[0-9.]+'), ''), '.', 'P');
  base := 'PP-' || base || case when num <> '' then '-' || num else '' end;
  c := base;
  while exists (select 1 from public.ppu_lot_codes where code = c) loop c := base || '-' || i; i := i + 1; end loop;
  if p_key is not null then insert into public.ppu_lot_codes (product_key, code) values (p_key, c) on conflict (product_key) do nothing; end if;
  return c;
end $$;

create or replace function public.ppu_build_lot(p_fmt text, p_day date, p_seq int, p_digits int, p_code text, p_vendor text) returns text
language sql immutable set search_path to '' as $$
  select replace(replace(replace(replace(replace(replace(replace(p_fmt,
    '{YYYY}', to_char(p_day, 'YYYY')), '{YY}', to_char(p_day, 'YY')), '{MM}', to_char(p_day, 'MM')), '{DD}', to_char(p_day, 'DD')),
    '{SEQ}', lpad(p_seq::text, p_digits, '0')), '{CODE}', coalesce(p_code, '')),
    '{VEN}', left(regexp_replace(upper(coalesce(p_vendor, '')), '[^A-Z0-9]', '', 'g'), 3))
$$;

-- makes one lot with the next running number for that month. p = {product_key, product_name, strength, received_on, vendor_name,
-- vendor_id, po_number, incoming_id, qty, vendor_batch, purity, coa_ref, expires_on, notes, source}
create or replace function public.ppu_make_lot(p jsonb) returns public.ppu_lots
language plpgsql security definer set search_path to '' as $$
declare s public.ppu_lot_settings; d date := coalesce(nullif(p->>'received_on', '')::date, (now() at time zone 'America/Chicago')::date);
  mk text := to_char(d, 'YYYY-MM'); n int; code text; lot text; r public.ppu_lots;
  pk text := nullif(p->>'product_key', ''); nm text := nullif(btrim(p->>'product_name'), ''); st text := nullif(btrim(p->>'strength'), '');
begin
  perform pg_advisory_xact_lock(hashtext('ppu_lots_seq'));
  select * into s from public.ppu_lot_settings where id = 1;
  if pk is not null then
    select coalesce(pi.display_name, nm), coalesce(pi.strength, st) into nm, st from public.product_inventory pi where lower(pi.product_key) = lower(pk) limit 1;
    if not found then nm := nullif(btrim(p->>'product_name'), ''); st := nullif(btrim(p->>'strength'), ''); end if;
  end if;
  if nm is null then raise exception 'A lot needs a product name.'; end if;
  code := public.ppu_lot_code(pk, nm, st);
  select coalesce(max(seq), 0) + 1 into n from public.ppu_lots where seq_month = mk;
  lot := public.ppu_build_lot(s.format, d, n, s.digits, code, p->>'vendor_name');
  while exists (select 1 from public.ppu_lots where lot_number = lot) loop n := n + 1; lot := public.ppu_build_lot(s.format, d, n, s.digits, code, p->>'vendor_name'); end loop;
  insert into public.ppu_lots (lot_number, seq, seq_month, product_key, product_name, strength, code, incoming_id, po_number, vendor_id, vendor_name,
    vendor_batch, purity, coa_ref, qty, received_on, expires_on, notes, source)
  values (lot, n, mk, pk, nm, st, code, nullif(p->>'incoming_id', ''), nullif(btrim(p->>'po_number'), ''), nullif(p->>'vendor_id', '')::uuid, nullif(btrim(p->>'vendor_name'), ''),
    nullif(btrim(p->>'vendor_batch'), ''), nullif(btrim(p->>'purity'), ''), nullif(btrim(p->>'coa_ref'), ''),
    case when (p->>'qty') ~ '^\d{1,6}$' then (p->>'qty')::int end, d,
    coalesce(nullif(p->>'expires_on', '')::date, (d + make_interval(months => s.exp_months))::date),
    nullif(btrim(p->>'notes'), ''), coalesce(nullif(p->>'source', ''), 'po'))
  returning * into r;
  return r;
end $$;
revoke all on function public.ppu_make_lot(jsonb) from public, anon, authenticated;

-- owners add a lot by hand (stock that didn't come through a PO)
create or replace function public.ppu_add_lot(p jsonb) returns public.ppu_lots
language plpgsql security definer set search_path to '' as $$
begin
  if not public.ppu_is_owner() then raise exception 'Owners only.'; end if;
  return public.ppu_make_lot((p - 'incoming_id') || jsonb_build_object('source', 'manual'));
end $$;
grant execute on function public.ppu_add_lot(jsonb) to authenticated;

-- receiving a PO line makes its lot (never blocks the receive; a failure goes to the owner bell instead)
create or replace function public.ppu_lot_on_receive() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if lower(coalesce(new.status, '')) <> 'received' or lower(coalesce(old.status, '')) = 'received' then return new; end if;
  if exists (select 1 from public.ppu_lots where incoming_id = new.id) then return new; end if;
  begin
    perform public.ppu_make_lot(jsonb_build_object('product_key', new.product_key, 'product_name', regexp_replace(coalesce(new.product_name, ''), '\s*[—-]\s*PSTP\d+\s*$', '', 'i'),
      'received_on', ((coalesce(new.received_at, now())) at time zone 'America/Chicago')::date, 'vendor_name', coalesce(new.vendor_name, new.supplier_name),
      'vendor_id', new.vendor_id, 'po_number', new.po_number, 'incoming_id', new.id, 'qty', coalesce(new.received_quantity, new.ordered_quantity), 'source', 'po'));
  exception when others then
    insert into public.pst_inbox (user_id, role, kind, title, body, url)
    values (null, 'owner', 'lot', left('No lot number made for ' || coalesce(new.product_name, 'a PO line'), 160), left('PO ' || coalesce(new.po_number, '') || ': ' || sqlerrm, 400), 'owner.html#lots');
  end;
  return new;
end $$;
drop trigger if exists ppu_lot_on_receive on public.incoming_inventory;
create trigger ppu_lot_on_receive after update of status on public.incoming_inventory for each row execute function public.ppu_lot_on_receive();
