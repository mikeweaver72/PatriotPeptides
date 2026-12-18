-- Dec 18 2026 (Jeff): linking a partner's order to a group order makes that partner part of the group order.
-- Applied to the live database as migration group_linked_order_joins_partner.
-- The member row gets no order_id: the linked order is not billed again (ppu_group_submit only creates orders for
-- members with kits in the group, and the "placed" payment email only goes to members whose order_id it created).

create or replace function public.ppu_group_partner_for_order(p_order uuid)
returns uuid language sql stable security definer set search_path to '' as $$
  select p.id from public.orders o
  join public.ppu_partners p on p.status = 'active'
   and (p.user_id = coalesce(o.customer_id, o.user_id)
        or (p.user_id is null and lower(p.email) = lower(coalesce(o.customer_email, o.shipping_email))))
  where o.id = p_order
  order by (p.user_id = coalesce(o.customer_id, o.user_id)) desc nulls last
  limit 1
$$;
revoke all on function public.ppu_group_partner_for_order(uuid) from public, anon, authenticated;

create or replace function public.ppu_group_linked_member()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_partner uuid;
begin
  if tg_op = 'INSERT' then
    v_partner := public.ppu_group_partner_for_order(new.order_id);
    if v_partner is not null then
      insert into public.ppu_group_members (group_id, partner_id, payment_method, saved_at)
      select new.group_id, v_partner, o.payment_method, now() from public.orders o where o.id = new.order_id
      on conflict (group_id, partner_id) do nothing;
    end if;
    return new;
  end if;
  -- unlink: drop the partner again only if the link was their only part in this group order
  v_partner := public.ppu_group_partner_for_order(old.order_id);
  if v_partner is not null then
    delete from public.ppu_group_members m
     where m.group_id = old.group_id and m.partner_id = v_partner and m.order_id is null
       and not exists (select 1 from public.ppu_group_lines l where l.group_id = old.group_id and l.partner_id = v_partner)
       and not exists (select 1 from public.ppu_group_linked k where k.group_id = old.group_id and k.order_id <> old.order_id
                        and public.ppu_group_partner_for_order(k.order_id) = v_partner);
  end if;
  return old;
end $$;
revoke all on function public.ppu_group_linked_member() from public, anon, authenticated;

drop trigger if exists ppu_group_linked_member on public.ppu_group_linked;
create trigger ppu_group_linked_member after insert or delete on public.ppu_group_linked
for each row execute function public.ppu_group_linked_member();

-- repair: group orders still open that already have linked orders
insert into public.ppu_group_members (group_id, partner_id, payment_method, saved_at)
select distinct on (k.group_id, public.ppu_group_partner_for_order(k.order_id))
       k.group_id, public.ppu_group_partner_for_order(k.order_id), o.payment_method, now()
from public.ppu_group_linked k
join public.ppu_group_orders g on g.id = k.group_id and g.status = 'open'
join public.orders o on o.id = k.order_id
where public.ppu_group_partner_for_order(k.order_id) is not null
on conflict (group_id, partner_id) do nothing;
