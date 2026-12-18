// ppu-review-thanks (Dec 17 2026, Jeff): "rate your order + 10% off your next one with THANKYOU10".
// POST { action: "blast", dry?: true }  -> every past paying retail customer (not opted out), once, linked to their latest shipped order
// POST { action: "weekly", dry?: true } -> orders shipped 7-21 days ago that were never asked (pg_cron, Tuesdays)
// Header x-roundup-token (same secret as ppu-weekly-roundup). Each order asked is kept in ppu_review_asks, so nobody is asked twice.
// Unsubscribe links are send-email-blast's (same signing key); anyone opted out is skipped.
const SB = Deno.env.get("SUPABASE_URL") || "", SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>", REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE = "https://www.patriotpeptides-usa.com", CODE = "THANKYOU10";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database request failed (${r.status})`); return d;
}
async function hmac(t: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SR), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("");
}
const unsub = async (e: string) => `${SB}/functions/v1/send-email-blast?email=${encodeURIComponent(e)}&token=${await hmac(e)}`;
const SHIPPED = ["shipped", "delivered", "complete", "completed"];

function email(first: string, order: string, u: string) {
  const link = `${SITE}/rate.html?order=${encodeURIComponent(order)}`, shop = `${SITE}/catalog.html?code=${CODE}`, hi = first ? `Hi ${esc(first)},` : "Hi there,";
  const p = (t: string) => `<p style="margin:0 0 14px;color:#24303b;font-size:16px;line-height:1.6">${t}</p>`;
  const btn = (href: string, t: string, bg: string) => `<a href="${esc(href)}" style="display:inline-block;margin:4px 6px 4px 0;padding:13px 22px;border-radius:5px;background:${bg};color:#fff;text-decoration:none;font-weight:700">${t}</a>`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f2ed"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ed"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #e3ded3;border-radius:12px;overflow:hidden">
<tr><td align="center" style="padding:26px 24px;border-bottom:1px solid #C7CCD4"><img src="${SITE}/img/patriot-lockup.png" width="230" alt="Patriot Peptides USA" style="display:block;width:230px;max-width:72%;height:auto;border:0"></td></tr>
<tr><td style="padding:32px 32px 34px;font-family:Arial,Helvetica,sans-serif">
<p style="margin:0 0 10px;color:#C8102E;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">Thank you</p>
<h1 style="margin:0 0 18px;color:#12266E;font-family:Georgia,'Times New Roman',serif;font-size:32px;line-height:1.15;font-weight:500">A quick favor, and 10% off your next order</h1>
${p(hi)}${p("Thank you for ordering from Patriot Peptides USA. If you have 20 seconds, would you rate your order? It's four quick star ratings: order accuracy, shipping, packaging and communication.")}
<p style="margin:8px 0 20px">${btn(link, "Rate my order", "#12266E")}</p>
<div style="margin:6px 0 22px;padding:20px 22px;border:1px solid #e8e3da;border-radius:8px;background:#faf9f6"><p style="margin:0 0 6px;color:#C8102E;font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">Our thank-you</p>
<h2 style="margin:0 0 8px;color:#12266E;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:500">10% off with code ${CODE}</h2>
<p style="margin:0 0 12px;color:#24303b;font-size:15px;line-height:1.6">Enter it in your bag on your next order. It comes off items that aren't already on sale or kit-priced.</p>${btn(shop, "Shop now", "#C8102E")}</div>
${p("Anything we could do better? Just reply to this email.")}${p("Thank you,<br>Jeff")}
</td></tr><tr><td style="padding:22px 32px;background:#12266E;font-family:Arial,Helvetica,sans-serif"><p style="margin:0 0 8px;color:#C7CCD4;font-size:13px;line-height:1.6">Products and information are provided for research purposes only. Not for human consumption.</p>
<p style="margin:0;color:#9eabb7;font-size:11px;line-height:1.6">You're receiving this because you ordered from Patriot Peptides USA. <a href="${esc(u)}" style="color:#C7CCD4">Unsubscribe</a></p></td></tr></table></td></tr></table></body></html>`;
  const text = [hi, "Thank you for ordering from Patriot Peptides USA. If you have 20 seconds, would you rate your order? Four quick star ratings: order accuracy, shipping, packaging and communication.", `Rate my order: ${link}`, `Our thank-you: 10% off your next order with code ${CODE}. It comes off items that aren't already on sale or kit-priced. Shop: ${shop}`, "Anything we could do better? Just reply to this email.", "Thank you,\nJeff", "Products are for research use only. Not for human consumption.", `Unsubscribe: ${u}`].join("\n\n");
  return { html, text, subject: `${first ? `${first}, a` : "A"} quick favor + 10% off your next order` };
}

async function candidates(kind: "blast" | "weekly") {
  const sel = "order_number,customer_email,customer_id,shipping_name,status,order_status,payment_status,storefront,shipped_at,created_at";
  let q = `orders?select=${sel}&payment_status=in.(paid,completed,confirmed,PAID,Paid)&customer_email=like.*@*&order=created_at.desc&limit=2000`;
  if (kind === "weekly") { const from = new Date(Date.now() - 21 * 864e5).toISOString(), to = new Date(Date.now() - 7 * 864e5).toISOString(); q += `&shipped_at=gte.${from}&shipped_at=lte.${to}`; }
  const [orders, asked, p1, p2] = await Promise.all([rest(q), rest("ppu_review_asks?select=order_number,email&limit=10000"), rest("customer_profiles?select=email,first_name,marketing_opt_out&limit=10000"), rest("manual_customers?select=email,first_name,marketing_opt_out&limit=10000")]);
  const out = new Set([...p1, ...p2].filter((r: Rec) => r.marketing_opt_out === true).map((r: Rec) => String(r.email || "").trim().toLowerCase()));
  const firsts = new Map([...p2, ...p1].filter((r: Rec) => r.first_name).map((r: Rec) => [String(r.email || "").trim().toLowerCase(), String(r.first_name).trim()]));
  const askedOrders = new Set(asked.map((a: Rec) => a.order_number)), askedEmails = new Set(asked.map((a: Rec) => String(a.email).toLowerCase()));
  const byEmail = new Map<string, Rec>();
  for (const o of orders) {
    const st = String(o.order_status || o.status || "").toLowerCase(), em = String(o.customer_email || "").trim().toLowerCase();
    if (o.storefront === "partner_portal" || /cancel|reject/.test(st) || !SHIPPED.includes(String(o.status || "").toLowerCase())) continue;
    if (out.has(em) || askedOrders.has(o.order_number)) continue;
    if (kind === "blast" && askedEmails.has(em)) continue;
    if (!byEmail.has(em)) byEmail.set(em, o); // newest shipped order per customer
  }
  return [...byEmail.entries()].map(([em, o]) => ({ email: em, order: o.order_number, first: firsts.get(em) || String(o.shipping_name || "").trim().split(/\s+/)[0] || "" }));
}

Deno.serve(async req => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    const tok = req.headers.get("x-roundup-token") || "", real = String((await rest("ppu_roundup_secret?id=eq.1&select=token"))[0]?.token || "");
    if (!real || tok !== real) return json({ ok: false, error: "Bad token" }, 401);
    const b = await req.json().catch(() => ({})), kind = b.action === "weekly" ? "weekly" : b.action === "blast" ? "blast" : "";
    if (!kind) return json({ ok: false, error: "Unknown action" }, 400);
    const list = await candidates(kind);
    if (b.dry) return json({ ok: true, dry: true, count: list.length, sample: list.slice(0, 3).map(x => ({ first: x.first, order: x.order })) });
    if (!RESEND) throw new Error("Email provider is not configured.");
    let sent = 0;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100), msgs = [];
      for (const x of chunk) { const u = await unsub(x.email), m = email(x.first, x.order, u); msgs.push({ from: FROM, to: [x.email], reply_to: REPLY, subject: m.subject, html: m.html, text: m.text, headers: { "List-Unsubscribe": `<${u}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, tags: [{ name: "message_type", value: `review_${kind}` }] }); }
      const r = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify(msgs) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`${d?.message || `Email provider said no (${r.status})`} after ${sent} sent.`); }
      await rest("ppu_review_asks?on_conflict=order_number", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(chunk.map(x => ({ order_number: x.order, email: x.email, kind: kind === "blast" ? "thank_you_blast" : "weekly" }))) });
      sent += chunk.length;
    }
    return json({ ok: true, sent });
  } catch (e) { return json({ ok: false, error: (e as Error)?.message || "Something went wrong." }, 400); }
});
