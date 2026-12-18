/* Patriot Peptides USA · owner app: "Running low soon" (Dec 18 2026, Jeff).
   Today shows one button instead of the whole list. It opens a list of people (one row each, everything they're low on),
   and tapping a person shows who it is and the message before Messages opens. Nothing is ever sent from here.
   The estimates come from due() in pst-owner.js, which hands its rows to show(). */
(function () {
  "use strict";
  const P = window.PST, { $, esc } = P;
  // styles live here so the shared stylesheet (loaded on every shop page) doesn't have to change
  document.head.insertAdjacentHTML("beforeend", `<style>.duelist{display:grid;gap:8px;margin-top:12px}
.duep,.duewho{display:flex;align-items:center;gap:12px;width:100%;text-align:left;color:inherit}
.duep{border:1px solid var(--line);background:var(--card);border-radius:14px;padding:12px;min-height:64px}.duep>svg{flex:none;color:var(--gold2)}.duep:disabled{opacity:.6}
.dueav{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:var(--card2);color:var(--gold2);font-weight:700}
.duetx{flex:1;min-width:0;overflow-wrap:anywhere}.duetx b{display:block;font-size:17px}.duetx h2{margin:0}.duetx small{display:block;color:var(--muted);font-size:13.5px}
.duemsg{display:block;margin:16px 0 12px}.duemsg textarea{width:100%;margin-top:6px;font-size:16px}</style>`);
  let people = [], smsLink = null;
  const when = d => d <= 0 ? "probably out now" : `in about ${d} day${d === 1 ? "" : "s"}`;
  const item = r => `${r.i.product_name || ""} ${r.i.product_strength || ""}`.trim();
  const join = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
  const initials = n => n.split(/\s+/).filter(x => /^\p{L}/u.test(x)).slice(0, 2).map(x => x[0]).join("").toUpperCase() || "?";
  const nicePhone = v => { const m = String(v).replace(/\D/g, "").match(/^1?(\d{3})(\d{3})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : v; };

  // one entry per person, soonest first (rows arrive sorted by date)
  function group(rows, phoneOf) {
    const by = new Map();
    for (const r of rows) {
      const o = r.o, key = String(o.customer_email || o.customer_id || o.customer_name || o.id).toLowerCase();
      if (!by.has(key)) by.set(key, { key, name: "", email: "", phoneOrder: null, rows: [] });
      const p = by.get(key); p.rows.push(r);
      p.name ||= String(o.customer_name || o.shipping_name || "").trim();
      p.email ||= o.customer_email || "";
      if (!p.phoneOrder && phoneOf(o)) { p.phoneOrder = o; p.phone = phoneOf(o); }
    }
    return [...by.values()];
  }
  const label = p => p.name || p.email || (p.phone ? nicePhone(p.phone) : "Customer");
  // Dec 18 2026 (Jeff): a friendly check-in, not a sales push; RETURN10 is his returning-customer code (10% off)
  const message = p => { const items = [...new Set(p.rows.map(item))]; return `Hi ${p.name ? p.name.split(/\s+/)[0] : "there"}, just checking in. Your ${join(items)} might be getting low soon. If you'd like a refill, code RETURN10 takes 10% off as a thank-you for coming back. No rush at all! - Jeff, Patriot Peptides USA`; };

  function show(el, rows, { phoneOf, sms }) {
    people = group(rows, phoneOf); smsLink = sms;
    const n = people.length, out = people.filter(p => p.rows[0].days <= 0).length;
    el.innerHTML = `<button type="button" class="mcard" data-due-open${n ? "" : " disabled"}><span class="mic">${P.icon("users", 20)}</span><span><b>Running low soon</b><small>${n ? `${n} ${n === 1 ? "person" : "people"}${out ? ` · ${out} probably out now` : ""}` : "Nobody's due in the next 10 days"}</small></span>${n ? P.icon("next", 18) : ""}</button>`;
  }
  function list() {
    P.sheet(`<h2 class="serif">Running low soon</h2><p class="muted small">Likely to run low in the next 10 days, based on their own reorder rhythm. Tap a person to text them.</p><div class="duelist">${people.map(p =>
      `<button type="button" class="duep" data-due-who="${esc(p.key)}"${p.phone ? "" : " disabled"}><span class="dueav" aria-hidden="true">${esc(initials(label(p)))}</span><span class="duetx"><b>${esc(label(p))}</b>${p.rows.map(r => `<small>${esc(item(r))} · ${when(r.days)}</small>`).join("")}${p.phone ? "" : `<small>No phone number on file</small>`}</span>${p.phone ? P.icon("chat", 18) : ""}</button>`).join("")}</div>`, { label: "Customers running low" });
  }
  function person(key) {
    const p = people.find(x => x.key === key); if (!p || !p.phone) return;
    P.sheet(`<button class="oback" type="button" data-due-open>${P.icon("back", 18)} Everyone</button><div class="duewho"><span class="dueav" aria-hidden="true">${esc(initials(label(p)))}</span><span class="duetx"><h2 class="serif">${esc(label(p))}</h2><small>${esc(nicePhone(p.phone))}</small></span></div>
<label class="duemsg"><span class="muted small">Your message</span><textarea rows="5" data-due-msg>${esc(message(p))}</textarea></label>
<a class="btn primary wide" data-due-send href="${esc(smsLink(p.phoneOrder, message(p)))}">Open text to ${esc(label(p))}</a><p class="muted small">Opens Messages with this filled in. It isn't sent until you press send there.</p>`, { label: `Text ${label(p)}` });
    const box = $("[data-due-msg]"), a = $("[data-due-send]");
    box?.addEventListener("input", () => { a.href = smsLink(p.phoneOrder, box.value); });
  }
  document.addEventListener("click", e => {
    const w = e.target.closest("[data-due-who]"); if (w) { person(w.dataset.dueWho); return; }
    if (e.target.closest("[data-due-open]")) list();
  });
  window.PPUDueOwner = { show };
})();
