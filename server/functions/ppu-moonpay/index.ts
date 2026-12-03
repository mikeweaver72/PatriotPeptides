// ppu-moonpay (Dec 3 2026): signed MoonPay "buy" link to pay a supplier PO with crypto, straight to the vendor's wallet.
//   POST {po_number}  owner signed in -> { url, amount_usd, currency, wallet, vendor, payment_id }
// The PO total is worked out here from incoming_inventory (open + received lines, not cancelled), never taken from the browser.
// Wallet + coin come from the PO's vendor (vendors.crypto_wallet / crypto_currency, a MoonPay currency code such as usdt_trx, btc).
// Secrets (Supabase Edge Function secrets, never in the repo): MOONPAY_PUBLISHABLE_KEY (pk_live_/pk_test_), MOONPAY_SECRET_KEY (sk_...).
// pk_test_ keys use MoonPay's sandbox. Stablecoins are bought by crypto amount (vendor gets the PO total, fees on top); other coins by
// dollar amount. Each link is logged in ppu_po_crypto_payments. Deploy with verify_jwt off (checks the owner itself).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const SB = Deno.env.get("SUPABASE_URL") || "", SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const PK = Deno.env.get("MOONPAY_PUBLISHABLE_KEY") || "", SK = Deno.env.get("MOONPAY_SECRET_KEY") || "";
const SITE = Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database error (${r.status})`); return d;
}
async function owner(req: Request) {
  const a = req.headers.get("Authorization") || ""; if (!a.startsWith("Bearer ")) return null;
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: a } }); const u = await r.json().catch(() => null);
  if (!r.ok || !/^[0-9a-f-]{36}$/i.test(String(u?.id || ""))) return null;
  const ok = await rest(`admin_users?select=user_id&is_active=eq.true&user_id=eq.${u.id}&limit=1`);
  return ok.length ? u : null;
}
async function sign(query: string) { // HMAC-SHA256 of "?a=b&c=d" with the secret key, base64
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SK), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(query));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
const STABLE = /^(usdt|usdc|pyusd|dai|eurc)(_|$)/i;

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const u = await owner(req); if (!u) return json({ ok: false, error: "Owners only." }, 403);
    if (!PK || !SK) return json({ ok: false, error: "MoonPay isn't connected yet. Add the MoonPay keys in Supabase first." }, 400);
    const b = await req.json().catch(() => ({})), po = String(b.po_number || "").trim();
    if (!/^[\w.\- ]{1,40}$/.test(po)) return json({ ok: false, error: "Unknown PO." }, 400);
    const lines = await rest(`incoming_inventory?po_number=ilike.${encodeURIComponent(po)}&select=total_cost,status,vendor_id,vendor_name,supplier_name`) as Rec[];
    const live = lines.filter(l => String(l.status || "").toLowerCase() !== "cancelled");
    if (!live.length) return json({ ok: false, error: "This PO has no lines to pay for." }, 400);
    const amount = Math.round(live.reduce((s, l) => s + Number(l.total_cost || 0), 0) * 100) / 100;
    if (!(amount > 0)) return json({ ok: false, error: "This PO's total is $0." }, 400);
    const vid = live.find(l => l.vendor_id)?.vendor_id;
    if (!vid) return json({ ok: false, error: "This PO has no vendor. Pick a vendor on the PO first." }, 400);
    const v = (await rest(`vendors?id=eq.${vid}&select=id,company_name,crypto_wallet,crypto_currency`))?.[0];
    const wallet = String(v?.crypto_wallet || "").trim(), cur = String(v?.crypto_currency || "").trim().toLowerCase();
    if (!wallet || !cur) return json({ ok: false, error: `Add ${v?.company_name || "the vendor"}'s crypto wallet and coin first (Vendors → edit).` }, 400);
    if (!/^[A-Za-z0-9:_.\-]{20,120}$/.test(wallet) || !/^[a-z0-9_]{2,30}$/.test(cur)) return json({ ok: false, error: "The vendor's wallet or coin doesn't look right. Check it under Vendors." }, 400);
    const pay = (await rest("ppu_po_crypto_payments", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ po_number: po, vendor_id: v.id, vendor_name: v.company_name, amount_usd: amount, currency: cur, wallet, created_by: u.id }) }))?.[0];
    const p: [string, string][] = [["apiKey", PK], ["currencyCode", cur], ["walletAddress", wallet], ["baseCurrencyCode", "usd"]];
    if (STABLE.test(cur)) p.push(["quoteCurrencyAmount", amount.toFixed(2)]); else p.push(["baseCurrencyAmount", amount.toFixed(2)]);
    p.push(["externalTransactionId", `${po}-${String(pay?.id || "").slice(0, 8)}`], ["redirectURL", `${SITE}/owner.html#po=${encodeURIComponent(po)}`]);
    const query = "?" + p.map(([k, val]) => `${k}=${encodeURIComponent(val)}`).join("&");
    const host = PK.startsWith("pk_test") ? "https://buy-sandbox.moonpay.com" : "https://buy.moonpay.com";
    const url = `${host}${query}&signature=${encodeURIComponent(await sign(query))}`;
    return json({ ok: true, url, amount_usd: amount, currency: cur, wallet, vendor: v.company_name, payment_id: pay?.id, sandbox: PK.startsWith("pk_test") });
  } catch (e) { return json({ ok: false, error: (e as Error).message }, 400); }
});
