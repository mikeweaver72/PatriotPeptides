-- Dec 18 2026 (Jeff): a switched-off owner login (admin_users.is_active = false) must not see customer data
-- or get owner alerts. Applied to the live database as migrations owner_checks_respect_inactive and
-- owner_push_only_for_active_owners.

-- 1. These rules checked only that an admin_users row existed; now they require an active owner.
drop policy if exists "Admins can read all customer profiles" on public.customer_profiles;
create policy "Admins can read all customer profiles" on public.customer_profiles for select to authenticated using (public.ppu_is_owner());
drop policy if exists "Admins can update customer profiles" on public.customer_profiles;
create policy "Admins can update customer profiles" on public.customer_profiles for update to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());
drop policy if exists "Admins can read store credit" on public.store_credit_transactions;
create policy "Admins can read store credit" on public.store_credit_transactions for select to authenticated using (public.ppu_is_owner());
drop policy if exists "Admin users can delete vendors" on public.vendors;
create policy "Admin users can delete vendors" on public.vendors for delete to authenticated using (public.ppu_is_owner());
drop policy if exists "Admin users can insert vendors" on public.vendors;
create policy "Admin users can insert vendors" on public.vendors for insert to authenticated with check (public.ppu_is_owner());
drop policy if exists "Admin users can read vendors" on public.vendors;
create policy "Admin users can read vendors" on public.vendors for select to authenticated using (public.ppu_is_owner());
drop policy if exists "Admin users can update vendors" on public.vendors;
create policy "Admin users can update vendors" on public.vendors for update to authenticated using (public.ppu_is_owner()) with check (public.ppu_is_owner());

-- 2. Only an active owner can sign a device up for owner alerts (pst-push also accepted a switched-off owner).
create or replace function public.ppu_owner_push_guard()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.role = 'owner' and not exists (
    select 1 from public.admin_users a where a.user_id = new.user_id and a.is_active is true
  ) then
    raise exception 'Owner alerts are for active owners only.';
  end if;
  return new;
end $$;
revoke all on function public.ppu_owner_push_guard() from public, anon, authenticated;
drop trigger if exists ppu_owner_push_guard on public.pst_push_subscriptions;
create trigger ppu_owner_push_guard before insert or update on public.pst_push_subscriptions
for each row execute function public.ppu_owner_push_guard();
delete from public.pst_push_subscriptions s where s.role = 'owner'
  and not exists (select 1 from public.admin_users a where a.user_id = s.user_id and a.is_active is true);
