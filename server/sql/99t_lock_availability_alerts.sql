-- Dec 17 2026 (Jeff's security check): pst_claim_availability_admin_alerts() could be called by anyone (anon) through the API and
-- returned back-in-stock requests, names and emails included. It is only meant for the server's alert job, which runs as the
-- service role. Run this once in Supabase → SQL Editor. Safe to run again.
--
-- What it does:
--   1. Only the service role can run the function (anon and signed-in users can't).
--   2. The function also refuses anyone else from the inside, in case a grant is ever added back by mistake.
-- Nothing on the site calls this function from the browser, so customers and the owner app are not affected.

revoke all on function public.pst_claim_availability_admin_alerts() from public, anon, authenticated;
grant execute on function public.pst_claim_availability_admin_alerts() to service_role;

create or replace function public.pst_claim_availability_admin_alerts()
 returns setof public.product_availability_requests
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service access required'; end if;
  return query
  update public.product_availability_requests p set admin_alert_claimed_at = now()
  where p.id in (
    select id from public.product_availability_requests
    where admin_alert_sent_at is null and created_at >= now() - interval '7 days'
      and (admin_alert_claimed_at is null or admin_alert_claimed_at < now() - interval '10 minutes')
    order by created_at asc limit 20 for update skip locked
  ) returning p.*;
end $function$;

-- create or replace keeps the grants above, but restate them so the end state is clear
revoke all on function public.pst_claim_availability_admin_alerts() from public, anon, authenticated;
grant execute on function public.pst_claim_availability_admin_alerts() to service_role;

-- Check (should return false, false, true):
-- select has_function_privilege('anon', 'public.pst_claim_availability_admin_alerts()', 'execute'),
--        has_function_privilege('authenticated', 'public.pst_claim_availability_admin_alerts()', 'execute'),
--        has_function_privilege('service_role', 'public.pst_claim_availability_admin_alerts()', 'execute');
