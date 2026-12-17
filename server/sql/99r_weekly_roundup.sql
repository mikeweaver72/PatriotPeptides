-- 99r (Dec 2026): weekly roundup email.
-- Every week on the set day (Tuesday by default) the ppu-weekly-roundup edge function gathers what changed in the last
-- 7 days (new products, back in stock, new lab results, new promotions, plus current sale prices), emails the owner a
-- preview at 7 AM Pacific with a Skip link, and sends it to every subscribed customer at 10 AM Pacific unless skipped.
-- Weeks with nothing new are not sent. The owner can attach a discount code to the next roundup (used once, then cleared).
-- Safe to re-run.

create table if not exists public.ppu_roundup_settings (
  id                smallint primary key default 1 check (id = 1),
  enabled           boolean  not null default true,
  send_dow          smallint not null default 2 check (send_dow between 0 and 6),   -- 0 = Sunday … 2 = Tuesday
  preview_hour      smallint not null default 7 check (preview_hour between 0 and 23),
  send_hour         smallint not null default 10 check (send_hour between 0 and 23),
  timezone          text     not null default 'America/Los_Angeles',
  next_discount_id  uuid references public.discount_codes(id) on delete set null,      -- feature this code in the next roundup
  updated_at        timestamptz not null default now(),
  check (preview_hour < send_hour)
);
insert into public.ppu_roundup_settings (id) values (1) on conflict (id) do nothing;

-- the shared token the scheduler sends to the edge function; only the service role can read it
create table if not exists public.ppu_roundup_secret (
  id     smallint primary key default 1 check (id = 1),
  token  text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.ppu_roundup_secret (id) values (1) on conflict (id) do nothing;

create table if not exists public.ppu_roundups (
  id              uuid primary key default gen_random_uuid(),
  week_of         date not null unique,                       -- the local send date
  status          text not null default 'pending' check (status in ('pending','sending','sent','skipped','empty','failed')),
  content         jsonb,                                      -- subject, headline, message, feature…, same fields as an email blast
  summary         jsonb,                                      -- counts per section
  discount_id     uuid references public.discount_codes(id) on delete set null,
  send_at         timestamptz,
  preview_sent_at timestamptz,
  sent_at         timestamptz,
  sent_count      integer,
  excluded_count  integer,
  skipped_by      text,
  error           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists ppu_roundups_pending on public.ppu_roundups (send_at) where status = 'pending';

alter table public.ppu_roundup_settings enable row level security;
alter table public.ppu_roundup_secret   enable row level security;
alter table public.ppu_roundups         enable row level security;
revoke all on public.ppu_roundup_settings, public.ppu_roundup_secret, public.ppu_roundups from anon;
revoke all on public.ppu_roundup_secret from authenticated;
grant select, update on public.ppu_roundup_settings to authenticated;
grant select on public.ppu_roundups to authenticated;

drop policy if exists "Owners read roundup settings" on public.ppu_roundup_settings;
create policy "Owners read roundup settings" on public.ppu_roundup_settings for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and coalesce(a.is_active, true)));
drop policy if exists "Owners edit roundup settings" on public.ppu_roundup_settings;
create policy "Owners edit roundup settings" on public.ppu_roundup_settings for update to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and coalesce(a.is_active, true)))
  with check (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and coalesce(a.is_active, true)));
drop policy if exists "Owners read roundups" on public.ppu_roundups;
create policy "Owners read roundups" on public.ppu_roundups for select to authenticated
  using (exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and coalesce(a.is_active, true)));

-- Scheduler: every hour at :05 the edge function checks the clock (in the settings' time zone) and does whatever is due:
-- build + preview at preview_hour on send_dow, send at send_hour. Running hourly keeps it right through daylight saving.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'ppu-weekly-roundup') then perform cron.unschedule('ppu-weekly-roundup'); end if;
end $$;
select cron.schedule('ppu-weekly-roundup', '5 * * * *', $job$
  select net.http_post(
    url     := 'https://aoovvhbjugmqevwvekku.supabase.co/functions/v1/ppu-weekly-roundup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-roundup-token', (select token from public.ppu_roundup_secret where id = 1)),
    body    := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 60000
  );
$job$);
