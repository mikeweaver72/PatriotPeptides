// ppu-contact (Nov 28 2026): the Contact page form. Saves the message (ppu_contact_messages), puts it in the owner bell with a push
// (ppu-owner-push, pst_notify_prefs.messages), emails the owners a copy with Reply-To set to the customer, and sends the customer a
// short "we got your message". Spam guards: hidden honeypot field, at least 3 s on the page, 3 per hour per email or IP, 40 per hour overall.
// Owner copies go to ADMIN_ALERT_EMAILS if set, else every active admin_users email. Deploy with verify_jwt off (public form).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

type Rec = Record<string, any>;
const SB = Deno.env.get("SUPABASE_URL") || "", SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "", SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const ASSET = (Deno.env.get("ASSET_URL") || "https://mikeweaver72.github.io/PatriotPeptides").replace(/\/$/, "");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database error (${r.status})`); return d;
}
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const TOPICS: Rec = { order: "An order", product: "A product question", partner: "Partner / wholesale", general: "Something else" };
async function sha(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32); }
async function send(to: string[], subject: string, html: string, text: string, replyTo?: string) {
  if (!RESEND || !to.length) return { ok: false, skipped: true };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to, subject, html, text, ...(replyTo ? { reply_to: replyTo } : REPLY ? { reply_to: REPLY } : {}) }) });
  return { ok: r.ok };
}
const shell = (inner: string) => `<!doctype html><html><body style="margin:0;padding:0;background:#eef1f5"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f5"><tr><td align="center" style="padding:18px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#24303b">
<tr><td bgcolor="#0A1020" align="center" style="background:#0A1020;padding:16px"><img src="${ASSET}/img/email/emblem-96.png" alt="" width="36" height="36" style="vertical-align:middle;border:0"> <span style="vertical-align:middle;font-size:18px;font-weight:800;letter-spacing:.08em;color:#fff">PATRIOT PEPTIDES</span></td></tr>
<tr><td style="padding:24px 22px 18px">${inner}</td></tr>
<tr><td bgcolor="#0A1020" style="background:#0A1020;padding:14px;text-align:center;font-size:12px;color:#a9b3c7">For research use only. Not for human consumption.</td></tr></table></td></tr></table></body></html>`;

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    if (clean(b.website, 200)) return json({ ok: true }); // honeypot filled: pretend it worked
    if (Number(b.elapsed_ms || 0) < 3000) return json({ ok: false, error: "That was quick. Please try again." }, 400);
    const name = clean(b.name, 80), email = clean(b.email, 160).toLowerCase(), phone = clean(b.phone, 30) || null;
    const order = clean(b.order_number, 20).toUpperCase() || null, topic = TOPICS[b.topic] ? String(b.topic) : "general", message = clean(b.message, 4000);
    if (!name) return json({ ok: false, error: "Add your name." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, error: "Check your email address." }, 400);
    if (message.length < 2) return json({ ok: false, error: "Write a message first." }, 400);
    if (order && !/^(PP-O)?\d{4,9}$/i.test(order)) return json({ ok: false, error: "Order numbers look like PP-O100123." }, 400);
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim(), ipHash = ip ? await sha(`ppu-contact:${ip}`) : null;
    const since = new Date(Date.now() - 36e5).toISOString();
    const mine = await rest(`ppu_contact_messages?select=id&created_at=gte.${since}&or=(email.eq.${encodeURIComponent(email)}${ipHash ? `,ip_hash.eq.${ipHash}` : ""})`) as Rec[];
    if (mine.length >= 3) return json({ ok: false, error: "You've sent a few messages already. We'll get back to you soon." }, 429);
    const all = await rest(`ppu_contact_messages?select=id&created_at=gte.${since}`) as Rec[];
    if (all.length >= 40) return json({ ok: false, error: "Messages are busy right now. Please email us instead." }, 429);
    let user_id: string | null = null; // signed-in customer, if any
    const auth = req.headers.get("Authorization") || "";
    if (auth.startsWith("Bearer ") && !auth.endsWith(ANON)) { const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: auth } }); const u = await r.json().catch(() => null); if (r.ok && u?.id) user_id = u.id; }
    const row = (await rest("ppu_contact_messages", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ name, email, phone, order_number: order, topic, message, user_id, ip_hash: ipHash }) }))?.[0];
    const title = `Message · ${name}${order ? ` · ${order}` : ""}`.slice(0, 160), preview = `${TOPICS[topic]}: ${message.replace(/\s+/g, " ")}`.slice(0, 200);
    // owner bell + push (never blocks the reply to the customer)
    try {
      await rest("pst_inbox", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ role: "owner", user_id: null, kind: "message", title, body: preview, url: "owner.html#messages" }) });
      const hk = (await rest("pst_app_secrets?select=value&key=eq.hook_key"))?.[0]?.value || "";
      await fetch(`${SB}/functions/v1/ppu-owner-push`, { method: "POST", headers: { "Content-Type": "application/json", "x-hook-key": hk }, body: JSON.stringify({ field: "messages", title, body: preview, url: "owner.html#messages", tag: `msg-${row?.id || ""}` }) });
    } catch (e) { console.log("notify", (e as Error).message); }
    // owner email copy: Reply goes straight to the customer
    try {
      const env = (Deno.env.get("ADMIN_ALERT_EMAILS") || "").split(/[,;\s]+/).filter(e => e.includes("@"));
      const owners = env.length ? env : ((await rest("admin_users?select=email&is_active=eq.true")) as Rec[]).map(r => String(r.email || "").trim()).filter(e => e.includes("@"));
      const rows = [["From", `${name} <${email}>`], ["Phone", phone || ""], ["About", TOPICS[topic]], ["Order", order || ""]].filter(r => r[1]);
      await send([...new Set(owners)], `New message from ${name}${order ? ` · ${order}` : ""}`, shell(`<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#C8102E">Contact page</p><h1 style="margin:0 0 12px;font-size:22px;color:#0A1020">New message from ${esc(name)}</h1><table style="font-size:14px;margin:0 0 12px">${rows.map(r => `<tr><td style="padding:2px 12px 2px 0;color:#6b7385">${r[0]}</td><td>${esc(r[1])}</td></tr>`).join("")}</table><div style="padding:14px;border-radius:10px;background:#f6f8fb;border:1px solid #e3e8ef;white-space:pre-wrap;font-size:15px;line-height:1.5">${esc(message)}</div><p style="margin:14px 0 0;font-size:13px;color:#6b7385">Hit Reply to answer ${esc(name)} directly. It's also in your owner app under More → Messages.</p>`), `New message from ${name} <${email}>${phone ? `\nPhone: ${phone}` : ""}\nAbout: ${TOPICS[topic]}${order ? `\nOrder: ${order}` : ""}\n\n${message}\n\nReply to this email to answer them. Owner app: ${SITE}/owner.html#messages`, email);
    } catch (e) { console.log("owner email", (e as Error).message); }
    // customer confirmation
    try {
      await send([email], "We got your message", shell(`<h1 style="margin:0 0 10px;font-size:22px;color:#0A1020">Thanks, ${esc(name.split(/\s+/)[0])}. We got your message.</h1><p style="margin:0 0 12px;font-size:15px;line-height:1.55">We'll reply to this email address soon. Here's what you sent:</p><div style="padding:14px;border-radius:10px;background:#f6f8fb;border:1px solid #e3e8ef;white-space:pre-wrap;font-size:14px;line-height:1.5;color:#3a4356">${esc(message)}</div>${order ? `<p style="margin:12px 0 0;font-size:14px">You can also check ${esc(order)} anytime in <a href="${SITE}/account.html#orders" style="color:#12266E">My orders</a>.</p>` : ""}`), `Thanks, ${name.split(/\s+/)[0]}. We got your message and will reply to this email address soon.\n\nYou wrote:\n${message}`);
    } catch (e) { console.log("customer email", (e as Error).message); }
    return json({ ok: true });
  } catch (e) { return json({ ok: false, error: "Couldn't send right now. Please email us instead." }, 500); }
});
