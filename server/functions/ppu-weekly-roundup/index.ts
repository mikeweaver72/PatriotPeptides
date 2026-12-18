// ppu-weekly-roundup (Dec 2026): the weekly roundup email, and "Write it for me" on the owner app's Email page.
//
// Every week on the set day (ppu_roundup_settings, Tuesday by default, Pacific time):
//   preview_hour (7 AM): gather what changed in the last 7 days. Nothing new -> no email that week.
//                        Otherwise save the roundup and email the owner(s) a preview with a Skip link.
//   send_hour (10 AM):   send it to every subscribed customer, unless it was skipped.
// A discount code the owner attached (settings.next_discount_id) is featured, then cleared once the roundup is sent.
//
// Deploy with JWT verification OFF. Callers:
//   pg_cron (hourly)  POST { action: "tick" }                     header x-roundup-token (ppu_roundup_secret)
//                     POST { action: "test_preview" }             same header: email the owner a preview now, nothing saved
//   owner app         POST { action: "draft", discount_id? }      -> blast form fields (Write it for me)
//                     POST { action: "status" }                   -> settings, recent roundups, codes that can be featured
//                     POST { action: "skip", id } | { action: "set_discount", discount_id|null } | { action: "set_enabled", enabled }
//   owner's email     GET  ?skip=<id>&t=<signature>               -> skips that week's roundup
// Uses the same RESEND_API_KEY / FROM_EMAIL / REPLY_TO_EMAIL / SITE_URL / LOGO_URL secrets as send-email-blast,
// and its unsubscribe links (same signing key), so unsubscribing works exactly as it does for blasts.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY_TO_EMAIL = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE_URL = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const LOGO_URL = Deno.env.get("LOGO_URL") || `${SITE_URL}/img/patriot-lockup.png`;
const FN_URL = `${SUPABASE_URL}/functions/v1/ppu-weekly-roundup`;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-roundup-token", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
type Rec = Record<string, any>;
const LIST_MAX = 8;          // items shown per section before "and N more"
const STALE_HOURS = 6;       // a roundup that missed its send time by more than this is not sent late

const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const html = (body: string, s = 200) => new Response(`<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Weekly roundup</title></head><body style="margin:0;background:#f4f2ed;font-family:Arial,Helvetica,sans-serif;color:#24303b"><main style="max-width:560px;margin:60px auto;background:#fff;border:1px solid #C7CCD4;padding:34px;text-align:center">${body}</main></body></html>`, { status: s, headers: { ...cors, "Content-Type": "text/html; charset=utf-8" } });
const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const emailOk = (v: any) => { const s = String(v ?? "").trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : ""; };
const money = (n: any) => { const v = Number(n || 0); return `$${Number.isInteger(v) ? v : v.toFixed(2)}`; };
const label = (p: Rec) => [p.display_name, p.strength].filter(Boolean).join(" ").trim();

async function rest(path: string, options: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...options, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message || data?.error || `Database request failed (${r.status}).`);
  return data;
}
async function hmac(text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// identical to send-email-blast, so its unsubscribe page accepts these links
const unsubscribeUrl = async (address: string) => `${SUPABASE_URL}/functions/v1/send-email-blast?email=${encodeURIComponent(address)}&token=${await hmac(address)}`;

/* ---------- time in the shop's time zone ---------- */
function localParts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const p: Rec = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
function localToUtc(date: string, hour: number, tz: string) { // e.g. ("2026-12-22", 10, "America/Los_Angeles") -> that instant
  const [y, m, d] = date.split("-").map(Number);
  let t = Date.UTC(y, m - 1, d, hour, 0, 0);
  for (let i = 0; i < 2; i++) { const lp = localParts(new Date(t), tz); const [ly, lm, ld] = lp.date.split("-").map(Number); t -= Date.UTC(ly, lm - 1, ld, lp.hour, lp.minute) - Date.UTC(y, m - 1, d, hour, 0); }
  return new Date(t);
}
const prettyDate = (iso: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(new Date(iso));

/* ---------- what changed ---------- */
async function discountRow(id: string | null) {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = await rest(`discount_codes?id=eq.${id}&select=*`);
  const d = Array.isArray(rows) ? rows[0] : null;
  return d && featurable(d) ? d : null;
}
function featurable(d: Rec) { // a code everybody on the list can actually use
  if (!d || d.active !== true || !String(d.code || "").trim()) return false;
  if (d.expires_at && new Date(d.expires_at) < new Date()) return false;
  if ((d.audience || "all") !== "all" || String(d.assigned_email || "").trim()) return false;
  if (d.max_uses && Math.max(Number(d.times_used || 0), Number(d.uses || 0)) >= Number(d.max_uses)) return false;
  return !!(Number(d.percent_off) > 0 || Number(d.amount_off) > 0 || d.free_shipping);
}
const offText = (d: Rec) => Number(d.percent_off) > 0 ? `${Number(d.percent_off)}% off` : Number(d.amount_off) > 0 ? `${money(d.amount_off)} off` : "free shipping";

// Dec 17 2026 (Jeff): announce date-run sales (ppu_auto_promos: WEEKEND10 every first weekend, NEWYEAR15 Jan 1-4)
// that are on now or start within the next 7 days. Same calendar rules as ppu_auto_promos_tick() in the database.
const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function firstFriday(year: number, month: number) { const dow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); return `${year}-${String(month).padStart(2, "0")}-${String(1 + ((5 - dow + 7) % 7)).padStart(2, "0")}`; }
async function upcomingSales(tz: string) {
  const rows = await rest("ppu_auto_promos?select=rule,start_date,end_date,enabled,discount_codes(code,percent_off,amount_off,free_shipping)&enabled=eq.true").catch(() => []);
  if (!Array.isArray(rows) || !rows.length) return [];
  const today = localParts(new Date(), tz).date, horizon = addDays(today, 7);
  const dated = rows.filter((r: Rec) => r.rule === "dates" && r.start_date && r.end_date);
  const out: Rec[] = [];
  for (const r of rows) {
    const d = r.discount_codes; if (!d?.code) continue;
    let start = "", end = "";
    if (r.rule === "dates") { start = r.start_date; end = r.end_date; }
    else if (r.rule === "first_weekend") {
      const [y, m] = today.split("-").map(Number);
      start = firstFriday(y, m); if (addDays(start, 2) < today) { const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; start = firstFriday(ny, nm); }
      end = addDays(start, 2);
      if (dated.some((x: Rec) => x.start_date <= end && x.end_date >= start)) continue; // a dated sale takes that weekend
    } else continue;
    if (end < today || start > horizon) continue;
    out.push({ code: String(d.code).toUpperCase(), off: offText(d), start, end, live: start <= today });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
const saleDates = (s: Rec) => { const f = (d: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" }).format(new Date(`${d}T12:00:00Z`)); return s.start === s.end ? f(s.start) : `${f(s.start)} to ${f(s.end)}`; };

async function gather(since: Date, discountId: string | null, tz = "America/Los_Angeles") {
  const iso = since.toISOString();
  const [products, moves, coas, promos, discount] = await Promise.all([
    rest("product_catalog?select=product_key,display_name,strength,category,price,sale_enabled,sale_price,current_inventory,coming_soon,merch_retired,created_at&is_active=eq.true&order=sort_name.asc.nullslast,display_name.asc"),
    rest(`inventory_movements?select=product_key,previous_quantity,new_quantity,created_at&created_at=gte.${encodeURIComponent(iso)}&order=created_at.asc&limit=5000`),
    rest(`coa_records?select=peptide_name,strength,lot_number,product_key,created_at&is_published=eq.true&created_at=gte.${encodeURIComponent(iso)}&order=created_at.desc`),
    rest("site_promotions?select=title,body,button_text,button_link,starts_at,ends_at,created_at&is_active=eq.true&order=sort_order.asc.nullslast"),
    discountRow(discountId),
  ]);
  const sales = await upcomingSales(tz);
  // Dec 18 2026 (Jeff): every product has a share picture (img/share/<slug>.jpg, rebuilt hourly when a name or strength changes)
  const shareIdx: Rec = await fetch(`${SITE_URL}/img/share/index.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const live = (Array.isArray(products) ? products : []).filter((p: Rec) => !p.coming_soon && !p.merch_retired);
  const byKey = new Map(live.map((p: Rec) => [p.product_key, p]));
  const fresh = live.filter((p: Rec) => p.created_at && new Date(p.created_at) >= since);
  const freshKeys = new Set(fresh.map((p: Rec) => p.product_key));
  const restockKeys = new Set((Array.isArray(moves) ? moves : []).filter((m: Rec) => Number(m.previous_quantity || 0) <= 0 && Number(m.new_quantity || 0) > 0).map((m: Rec) => m.product_key));
  const restocked = [...restockKeys].map(k => byKey.get(k)).filter((p: any) => p && Number(p.current_inventory || 0) > 0 && !freshKeys.has(p.product_key));
  const onSale = live.filter((p: Rec) => p.sale_enabled && Number(p.sale_price) > 0 && Number(p.sale_price) < Number(p.price) && Number(p.current_inventory || 0) > 0);
  const now = new Date();
  const newPromos = (Array.isArray(promos) ? promos : []).filter((p: Rec) => {
    const start = new Date(p.starts_at || p.created_at || 0);
    return start >= since && start <= now && (!p.ends_at || new Date(p.ends_at) > now) && String(p.title || "").trim();
  });
  const labs = Array.isArray(coas) ? coas : [];
  // sale prices alone don't make a week "new": they can run for weeks. They ride along when something else is new.
  const news = fresh.length + restocked.length + labs.length + newPromos.length + (discount ? 1 : 0) + sales.length;
  return { fresh, restocked, onSale, labs, newPromos, discount, sales, news, shareIdx, summary: { new_products: fresh.length, back_in_stock: restocked.length, on_sale: onSale.length, lab_results: labs.length, promotions: newPromos.length, discount_code: discount?.code || null, sales: sales.map(x => x.code) } };
}

function compose(g: Rec, tz: string) {
  const price = (p: Rec) => p.sale_enabled && Number(p.sale_price) > 0 && Number(p.sale_price) < Number(p.price) ? `${money(p.sale_price)} (was ${money(p.price)})` : money(p.price);
  const list = (items: Rec[], fmt: (x: Rec) => string) => [...items.slice(0, LIST_MAX).map(x => `• ${fmt(x)}`), ...(items.length > LIST_MAX ? [`…and ${items.length - LIST_MAX} more in the shop`] : [])];
  // Dec 18 2026 (Jeff): wholesale kits get their own heading ("Wholesale products"), and the email shows a picture
  // of the product it's promoting.
  const isWh = (p: Rec) => /wholesale/i.test(String(p.category || ""));
  const freshWh = g.fresh.filter(isWh), freshRetail = g.fresh.filter((p: Rec) => !isWh(p));
  const news = [...g.fresh, ...g.restocked], allWh = news.length > 0 && news.every(isWh);
  const star: Rec | undefined = freshRetail[0] || freshWh[0] || g.restocked[0] || g.onSale[0];
  const shareSlug = star ? g.shareIdx?.[star.product_key]?.slug : "";
  const image_url = !star ? "" : shareSlug ? `${SITE_URL}/img/share/${shareSlug}.jpg?v=${encodeURIComponent(String(star.strength || "").replace(/[^a-z0-9]/gi, ""))}` : `${SITE_URL}/img/email/vials/${encodeURIComponent(star.product_key)}.png`;
  const lines: string[] = [allWh ? "Here's what's new on our Wholesale page this week." : g.news ? "Here's a quick look at what's new in the shop this week." : "Here's a quick look at the shop this week."];
  if (freshRetail.length) lines.push("NEW THIS WEEK", ...list(freshRetail, p => `${label(p)} · ${price(p)}`));
  if (freshWh.length) lines.push("NEW WHOLESALE PRODUCTS", ...list(freshWh, p => `${label(p)} · ${price(p)}`), "10-vial kits at wholesale pricing, on our Wholesale page.");
  if (g.restocked.length) lines.push("BACK IN STOCK", ...list(g.restocked, p => `${label(p)} · ${price(p)}`));
  if (g.onSale.length) lines.push("ON SALE NOW", ...list(g.onSale, p => `${label(p)} · ${price(p)}`));
  if (g.labs.length) lines.push("NEW LAB RESULTS", ...list(g.labs, c => [c.peptide_name, c.strength].filter(Boolean).join(" ") + (c.lot_number ? ` · lot ${c.lot_number}` : "")), "Every report is on its product page.");
  const d = g.discount, promo = g.newPromos[0], sale = g.sales?.[0];
  if (g.sales?.length && (d || g.sales.length > 1)) lines.push("SALES", ...g.sales.map((x: Rec) => `• ${x.off} with code ${x.code} · ${saleDates(x)}`));
  if (d && g.newPromos.length) lines.push("PROMOTIONS", ...g.newPromos.slice(0, 3).map((p: Rec) => `• ${p.title}`));
  let message = lines.join("\n");
  if (message.length > 2900) message = message.slice(0, 2900).replace(/\n[^\n]*$/, "") + "\n…and more in the shop";

  const parts = [freshRetail.length && `${freshRetail.length} new`, freshWh.length && `${freshWh.length} new wholesale`, g.restocked.length && `${g.restocked.length} back in stock`, g.labs.length && "new lab results", g.onSale.length && "sale prices"].filter(Boolean) as string[];
  const subject = (!d && sale ? `${sale.live ? "On now" : "Coming up"}: ${sale.off} with code ${sale.code}${parts.length ? ` + ${parts.slice(0, 2).join(", ")}` : ""}` : d ? `${offText(d)} with code ${String(d.code).toUpperCase()}${parts.length ? ` + ${parts.slice(0, 2).join(", ")}` : ""}` : allWh ? `New wholesale products: ${freshWh.length ? freshWh.slice(0, 2).map(label).join(", ") : g.restocked.slice(0, 2).map(label).join(", ")}` : `This week at Patriot Peptides USA${parts.length ? `: ${parts.join(", ")}` : ""}`).slice(0, 140);
  const headline = !d && sale ? `${sale.off[0].toUpperCase()}${sale.off.slice(1)} ${sale.live ? "this weekend" : "is coming"}, plus what's new` : d ? `${offText(d)[0].toUpperCase()}${offText(d).slice(1)} this week, plus what's new` : allWh ? "New wholesale products this week" : g.fresh.length ? "New in the shop this week" : g.restocked.length ? "Back in stock this week" : "Your weekly roundup";
  const feature: Rec = d ? {
    feature_label: "This week's code",
    feature_title: `Use code ${String(d.code).toUpperCase()} for ${offText(d)}`,
    feature_body: [d.promotion_description || "", d.free_shipping && !(Number(d.percent_off) > 0 || Number(d.amount_off) > 0) ? "" : "Comes off items that aren't already on sale or kit-priced.", d.first_order_only ? "First order only." : "", d.expires_at ? `Good through ${prettyDate(d.expires_at, tz)}.` : ""].filter(Boolean).join("\n"),
  } : sale ? {
    feature_label: sale.live ? "On now" : "Coming up",
    feature_title: `${sale.off[0].toUpperCase()}${sale.off.slice(1)} with code ${sale.code}`,
    feature_body: `${saleDates(sale)} only. Enter ${sale.code} in your bag.\nComes off items that aren't already on sale or kit-priced.`,
  } : promo ? { feature_label: "Promotion", feature_title: String(promo.title).slice(0, 160), feature_body: String(promo.body || "").slice(0, 1500) } : {};
  const code = d ? String(d.code).toUpperCase() : sale?.live ? sale.code : "";
  return {
    subject, category: allWh ? "Wholesale Products" : "Weekly Roundup", headline, message, ...feature,
    button_text: allWh ? "Shop wholesale" : "Shop now", button_url: `${SITE_URL}/${allWh ? "wholesale.html" : "catalog.html"}${code ? `?code=${encodeURIComponent(code)}` : ""}`,
    image_url, image_alt: star ? label(star) : "",
    final_note: "Every lot is third-party tested before it ships. Products are for research use only.",
  };
}

/* ---------- email (same look as send-email-blast) ---------- */
function paras(v: any) { return esc(v).split(/\r?\n/).filter(Boolean).map(l => /^[A-Z][A-Z ]+$/.test(l.trim())
  ? `<p style="margin:20px 0 8px;color:#C8102E;font-size:12px;font-weight:700;letter-spacing:.14em">${l}</p>`
  : `<p style="margin:0 0 ${l.startsWith("•") ? 6 : 13}px;color:#24303b;font-size:16px;line-height:1.6">${l}</p>`).join(""); }
function buildEmail(c: Rec, firstName: string, unsub: string, banner = "") {
  const name = String(firstName || "").trim() || "there";
  const feature = c.feature_title || c.feature_body ? `<div style="margin:24px 0;padding:24px;border:1px solid #e8e3da;border-radius:8px;background:#faf9f6">${c.feature_label ? `<p style="margin:0 0 8px;color:#C8102E;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${esc(c.feature_label)}</p>` : ""}${c.feature_title ? `<h2 style="margin:0 0 12px;color:#12266E;font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.25;font-weight:500">${esc(c.feature_title)}</h2>` : ""}${paras(c.feature_body)}</div>` : "";
  const button = c.button_text && c.button_url ? `<p style="margin:26px 0"><a href="${esc(c.button_url)}" style="display:inline-block;padding:13px 22px;border-radius:5px;background:#12266E;color:#fff;text-decoration:none;font-weight:700">${esc(c.button_text)}</a></p>` : "";
  const body = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f2ed">${banner}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f4f2ed"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;border-collapse:collapse;background:#fff;border:1px solid #e3ded3;border-radius:12px;overflow:hidden"><tr><td align="center" style="padding:28px 24px 24px;border-bottom:1px solid #C7CCD4"><a href="${esc(SITE_URL)}"><img src="${esc(LOGO_URL)}" width="245" alt="Patriot Peptides USA" style="display:block;width:245px;max-width:72%;height:auto;border:0"></a></td></tr><tr><td style="padding:36px 34px 38px;font-family:Arial,Helvetica,sans-serif"><p style="margin:0 0 12px;color:#C8102E;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">${esc(c.category)}</p><h1 style="margin:0 0 18px;color:#12266E;font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:1.12;font-weight:500">${esc(c.headline)}</h1><p style="margin:0 0 15px;color:#24303b;font-size:16px;line-height:1.7">Hi ${esc(name)},</p>${paras(c.message)}${c.image_url ? `<p style="margin:22px 0"><img src="${esc(c.image_url)}" alt="${esc(c.image_alt || "Product")}" width="560" style="display:block;width:560px;max-width:100%;height:auto;border:0;border-radius:8px"></p>` : ""}${feature}${button}${c.final_note ? `<div style="margin-top:20px;color:#66717d;font-size:13px;line-height:1.65">${esc(c.final_note)}</div>` : ""}</td></tr><tr><td style="padding:24px 34px 26px;background:#12266E;font-family:Arial,Helvetica,sans-serif"><p style="margin:0 0 8px;color:#fff;font-size:14px;font-weight:700">Patriot Peptides USA</p><p style="margin:0 0 14px;color:#C7CCD4;font-size:13px;line-height:1.6">Products and information are provided for research purposes only. Not for human consumption.</p><p style="margin:0;color:#c9d1d9;font-size:12px;line-height:1.7"><a href="${esc(SITE_URL)}" style="color:#fff;text-decoration:none">patriotpeptides-usa.com</a> &nbsp;|&nbsp; <a href="mailto:${esc(REPLY_TO_EMAIL)}" style="color:#fff;text-decoration:none">${esc(REPLY_TO_EMAIL)}</a></p><p style="margin:14px 0 0;color:#9eabb7;font-size:11px;line-height:1.6">You are receiving this email because you subscribed to Patriot Peptides USA updates. <a href="${esc(unsub)}" style="color:#C7CCD4">Unsubscribe</a></p></td></tr></table></td></tr></table></body></html>`;
  const text = [c.headline, `Hi ${name},`, c.message, c.feature_title, c.feature_body, c.button_text && c.button_url ? `${c.button_text}: ${c.button_url}` : "", c.final_note, `Unsubscribe: ${unsub}`].filter(Boolean).join("\n\n");
  return { html: body, text };
}
async function subscribers() { // same rule as send-email-blast: opted in, and not opted out anywhere
  const [a, b] = await Promise.all([rest("customer_profiles?select=email,first_name,marketing_opt_in,marketing_opt_out"), rest("manual_customers?select=email,first_name,marketing_opt_in,marketing_opt_out")]);
  const all = [...(Array.isArray(b) ? b : []), ...(Array.isArray(a) ? a : [])];
  const blocked = new Set(all.filter(r => r.marketing_opt_out === true && emailOk(r.email)).map(r => emailOk(r.email)));
  const byEmail = new Map(all.filter(r => r.marketing_opt_in === true && r.marketing_opt_out !== true && emailOk(r.email)).map(r => [emailOk(r.email), r]));
  return [...byEmail.entries()].filter(([e]) => !blocked.has(e)).map(([e, r]) => ({ email: e, first_name: r.first_name || "" }));
}
async function owners() {
  const rows = await rest("admin_users?select=email,is_active&is_active=eq.true");
  return [...new Set((Array.isArray(rows) ? rows : []).map(r => emailOk(r.email)).filter(Boolean))];
}
async function sendAll(messages: Rec[]) {
  if (!RESEND_API_KEY) throw new Error("Email provider is not configured.");
  for (let i = 0; i < messages.length; i += 100) {
    const r = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(messages.slice(i, i + 100)) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`${d?.message || d?.error || `Email provider rejected a batch (${r.status})`} after ${i} sent.`); }
  }
}
async function emailPreview(c: Rec, opts: { skipUrl?: string; sendAt?: string; count: number; tz: string; test?: boolean }) {
  const to = await owners(); if (!to.length) throw new Error("No active owner email to send the preview to.");
  const when = opts.sendAt ? new Intl.DateTimeFormat("en-US", { timeZone: opts.tz, weekday: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(opts.sendAt)) : "";
  const banner = `<div style="background:#fff8e6;border-bottom:2px solid #c9a45c;padding:16px 20px;font-family:Arial,Helvetica,sans-serif;text-align:center;color:#24303b">${opts.test
    ? `<b>Test preview.</b> Nothing is scheduled. This is what the weekly roundup would look like right now.`
    : `<b>Preview of this week's roundup.</b> It goes to ${opts.count} subscriber${opts.count === 1 ? "" : "s"} ${esc(when)}.${opts.skipUrl ? `<br><a href="${esc(opts.skipUrl)}" style="display:inline-block;margin-top:10px;padding:10px 18px;background:#C8102E;color:#fff;text-decoration:none;border-radius:5px;font-weight:700">Skip this week</a>` : ""}`}</div>`;
  const built = buildEmail(c, "Jeff", `${SITE_URL}/account.html`, banner);
  await sendAll(to.map(addr => ({ from: FROM_EMAIL, to: [addr], reply_to: REPLY_TO_EMAIL, subject: `[Preview] ${c.subject}`.slice(0, 160), html: built.html, text: built.text, tags: [{ name: "message_type", value: "roundup_preview" }] })));
  return to.length;
}

/* ---------- the weekly clock ---------- */
async function settings() { const r = await rest("ppu_roundup_settings?id=eq.1&select=*"); const s = Array.isArray(r) ? r[0] : null; if (!s) throw new Error("Roundup settings are missing (run 99r_weekly_roundup.sql)."); return s; }

async function sendRoundup(row: Rec) {
  // claim it, so two overlapping runs can't both send
  const claimed = await rest(`ppu_roundups?id=eq.${row.id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "sending", updated_at: new Date().toISOString() }) });
  if (!Array.isArray(claimed) || !claimed.length) return { id: row.id, skipped: "already handled" };
  try {
    const people = await subscribers();
    const messages = [];
    for (const p of people) { const u = await unsubscribeUrl(p.email); const b = buildEmail(row.content, p.first_name, u); messages.push({ from: FROM_EMAIL, to: [p.email], reply_to: REPLY_TO_EMAIL, subject: row.content.subject, html: b.html, text: b.text, headers: { "List-Unsubscribe": `<${u}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, tags: [{ name: "message_type", value: "weekly_roundup" }] }); }
    await sendAll(messages);
    await rest(`ppu_roundups?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "sent", sent_at: new Date().toISOString(), sent_count: messages.length, updated_at: new Date().toISOString() }) });
    if (row.discount_id) await rest(`ppu_roundup_settings?id=eq.1&next_discount_id=eq.${row.discount_id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ next_discount_id: null, updated_at: new Date().toISOString() }) });
    return { id: row.id, sent: messages.length };
  } catch (e) {
    await rest(`ppu_roundups?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "failed", error: String((e as Error)?.message || e).slice(0, 500), updated_at: new Date().toISOString() }) });
    throw e;
  }
}

async function tick() {
  const s = await settings(), now = new Date(), out: Rec = { checked_at: now.toISOString() };
  // 1. send anything due (a missed send more than STALE_HOURS late is marked failed instead of going out late)
  const due = await rest(`ppu_roundups?status=eq.pending&send_at=lte.${encodeURIComponent(now.toISOString())}&select=*`);
  out.sent = [];
  for (const row of Array.isArray(due) ? due : []) {
    if (!s.enabled) continue;
    if (now.getTime() - new Date(row.send_at).getTime() > STALE_HOURS * 36e5) { await rest(`ppu_roundups?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "failed", error: "Missed its send time.", updated_at: now.toISOString() }) }); continue; }
    out.sent.push(await sendRoundup(row));
  }
  // 2. build this week's roundup at preview time on the send day
  const lp = localParts(now, s.timezone);
  if (!s.enabled || lp.dow !== s.send_dow || lp.hour < s.preview_hour || lp.hour >= s.send_hour) return json({ ok: true, ...out, built: null });
  const existing = await rest(`ppu_roundups?week_of=eq.${lp.date}&select=id`);
  if (Array.isArray(existing) && existing.length) return json({ ok: true, ...out, built: "already" });
  const g = await gather(new Date(now.getTime() - 7 * 864e5), s.next_discount_id, s.timezone);
  const sendAt = localToUtc(lp.date, s.send_hour, s.timezone).toISOString();
  if (!g.news) {
    await rest("ppu_roundups", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify({ week_of: lp.date, status: "empty", summary: g.summary }) });
    return json({ ok: true, ...out, built: "empty" });
  }
  const content = compose(g, s.timezone);
  const ins = await rest("ppu_roundups?on_conflict=week_of", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ week_of: lp.date, status: "pending", content, summary: g.summary, discount_id: g.discount?.id || null, send_at: sendAt }) });
  const row = Array.isArray(ins) ? ins[0] : null; if (!row) return json({ ok: true, ...out, built: "already" });
  try {
    const count = (await subscribers()).length;
    await emailPreview(content, { skipUrl: `${FN_URL}?skip=${row.id}&t=${await hmac(`skip:${row.id}`)}`, sendAt, count, tz: s.timezone });
    await rest(`ppu_roundups?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ preview_sent_at: new Date().toISOString() }) });
  } catch (e) { // no preview, no send: the owner never got the chance to skip
    await rest(`ppu_roundups?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "failed", error: `Preview email failed: ${String((e as Error)?.message || e).slice(0, 400)}` }) });
    throw e;
  }
  return json({ ok: true, ...out, built: row.id, summary: g.summary });
}

/* ---------- owner app ---------- */
async function requireAdmin(req: Request) {
  const auth = req.headers.get("Authorization") || ""; if (!auth.startsWith("Bearer ")) throw new Error("Owner sign-in required.");
  const ur = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth } });
  const user = await ur.json().catch(() => null); if (!ur.ok || !user?.id) throw new Error("Your sign-in expired. Sign in again.");
  const q = new URLSearchParams({ select: "user_id,email", is_active: "eq.true", limit: "1", or: `(user_id.eq.${user.id},email.ilike.${user.email || ""})` });
  const rows = await rest(`admin_users?${q}`); if (!Array.isArray(rows) || !rows.length) throw new Error("Only the shop owner can do that.");
  return user;
}
async function skip(id: string, by: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Unknown roundup.");
  const r = await rest(`ppu_roundups?id=eq.${id}&status=eq.pending`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "skipped", skipped_by: by, updated_at: new Date().toISOString() }) });
  return Array.isArray(r) && r.length > 0;
}
async function roundupStatus() {
  const [s, recent, codes] = await Promise.all([settings(), rest("ppu_roundups?select=id,week_of,status,summary,content,send_at,sent_at,sent_count,error,discount_id&order=week_of.desc&limit=6"), rest("discount_codes?select=*&active=eq.true&order=created_at.desc&limit=100")]);
  return json({ ok: true, settings: s, recent, codes: (Array.isArray(codes) ? codes : []).filter(featurable).map(d => ({ id: d.id, code: d.code, off: offText(d), expires_at: d.expires_at, first_order_only: !!d.first_order_only })) });
}

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  try {
    if (req.method === "GET" && url.searchParams.has("skip")) {
      const id = String(url.searchParams.get("skip") || ""), t = String(url.searchParams.get("t") || "");
      if (!t || !same(t, await hmac(`skip:${id}`))) return html(`<h1 style="font-family:Georgia,serif;color:#12266E;font-weight:500">That link isn't valid</h1>`, 400);
      const ok = await skip(id, "email link");
      const rows = await rest(`ppu_roundups?id=eq.${id}&select=status`); const st = Array.isArray(rows) && rows[0]?.status;
      return html(ok || st === "skipped" ? `<h1 style="font-family:Georgia,serif;color:#12266E;font-weight:500">Skipped</h1><p>This week's roundup won't go out. Next week's will be built as usual.</p>` : `<h1 style="font-family:Georgia,serif;color:#12266E;font-weight:500">Too late to skip</h1><p>This roundup was already ${esc(st || "handled")}.</p>`);
    }
    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
    const payload = await req.json().catch(() => ({}));
    const token = req.headers.get("x-roundup-token") || "";
    if (token) { // the scheduler
      const r = await rest("ppu_roundup_secret?id=eq.1&select=token"); const real = Array.isArray(r) ? String(r[0]?.token || "") : "";
      if (!real || !same(token, real)) return json({ ok: false, error: "Bad token." }, 401);
      if (payload.action === "tick") return await tick();
      if (payload.action === "test_preview") { const s = await settings(); const g = await gather(new Date(Date.now() - 7 * 864e5), payload.discount_id ?? s.next_discount_id, s.timezone); const c = compose(g, s.timezone); await emailPreview(c, { count: (await subscribers()).length, tz: s.timezone, test: true }); return json({ ok: true, summary: g.summary, content: c }); }
      return json({ ok: false, error: "Unknown action." }, 400);
    }
    const user = await requireAdmin(req);
    switch (payload.action) {
      case "draft": { const s = await settings(); const g = await gather(new Date(Date.now() - 7 * 864e5), payload.discount_id || null, s.timezone); return json({ ok: true, summary: g.summary, news: g.news, content: compose(g, s.timezone) }); }
      case "status": return await roundupStatus();
      case "skip": return json({ ok: await skip(String(payload.id || ""), user.email || "owner app") });
      case "set_discount": {
        const id = payload.discount_id ? String(payload.discount_id) : null;
        if (id && !(await discountRow(id))) throw new Error("That code can't be featured: it must be active, unexpired and open to everyone.");
        await rest("ppu_roundup_settings?id=eq.1", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ next_discount_id: id, updated_at: new Date().toISOString() }) });
        return json({ ok: true });
      }
      case "set_enabled": await rest("ppu_roundup_settings?id=eq.1", { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ enabled: !!payload.enabled, updated_at: new Date().toISOString() }) }); return json({ ok: true });
      default: return json({ ok: false, error: "Unknown action." }, 400);
    }
  } catch (e) {
    return json({ ok: false, error: (e as Error)?.message || "Something went wrong." }, 400);
  }
});
