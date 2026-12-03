-- Dec 3 2026 (Jeff): flat $25 shipping on every vendor/partner order. Applied as migrations ppu_partner_flat_shipping and
-- ppu_group_mine_order_total: public.ppu_partner_ship_fee() returns 25.00; ppu_partner_place_order sets shipping to it and the
-- order note reads "Shipping: flat $25.00 · <state>"; ppu_group_submit adds it to each partner's order (shipping + total);
-- ppu_group_mine returns order_total so the portal's Pay button shows the real amount. To change the fee, replace ppu_partner_ship_fee().
create or replace function public.ppu_partner_ship_fee() returns numeric language sql immutable set search_path to '' as $$ select 25.00::numeric $$;
-- Dec 3 2026 (later): migration ppu_partner_ship_fee_setting. The fee now lives in ppu_partner_settings.ship_fee (owner app >
-- Partners > Prices, "Shipping per vendor order"); ppu_partner_ship_fee() reads it (security definer, stable). Single orders can be
-- changed by hand in the order screen: More actions > Change shipping (before paid/packed; total moves with it; audit note added).
