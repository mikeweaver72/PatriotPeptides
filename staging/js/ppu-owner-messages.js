/* Patriot Peptides USA · owner app: Messages (Nov 28 2026). More → Messages.
   What customers send from the Contact page (ppu_contact_messages, written by the ppu-contact edge function).
   Reply opens your mail app addressed to the customer; Mark replied / Done keep the list tidy (owners-only update policy). */
(() => {
  const P = window.PST, esc = P.esc, db = () => P.client();
  const TOPIC = { order: "Order", product: "Product question", partner: "Partner / wholesale", general: "General" };
  let host = null, rows = [], view = "open";
  const when = t => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const chip = s => s === "new" ? `<span class="gchip warn">New</span>` : s === "replied" ? `<span class="gchip pend">Replied</span>` : `<span class="gchip ok">Done</span>`;
  async function load() {
    const { data, error } = await db().from("ppu_contact_messages").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) throw error; rows = data || [];
  }
  function draw() {
    const open = rows.filter(r => r.status !== "done"), list = view === "open" ? open : rows;
    host.innerHTML = `<p class="muted small">Messages from your Contact page. You also get an email copy you can reply to, and a bell alert.</p>
<div class="oseg two" role="tablist" style="margin:10px 0"><button type="button" class="${view === "open" ? "on" : ""}" data-mview="open">Open (${open.length})</button><button type="button" class="${view === "all" ? "on" : ""}" data-mview="all">All (${rows.length})</button></div>
${list.length ? `<div class="gbox">${list.map(r => `<article class="msgcard${r.status === "new" ? " new" : ""}" data-mid="${esc(r.id)}">
<header><div><b>${esc(r.name)}</b>${chip(r.status)}<small>${esc(when(r.created_at))} · ${esc(TOPIC[r.topic] || "General")}${r.order_number ? ` · ${esc(r.order_number)}` : ""}</small></div></header>
<p class="msgbody">${esc(r.message)}</p>
<p class="small muted" style="margin:0"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a>${r.phone ? ` · <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>` : ""}</p>
<div class="msgact"><a class="btn primary sm" href="mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Re: your message to Patriot Peptides USA${r.order_number ? ` (${r.order_number})` : ""}`)}&body=${encodeURIComponent(`Hi ${String(r.name).split(/\s+/)[0]},\n\n\n\n---\nYou wrote:\n${r.message}`)}" data-mreply="${esc(r.id)}">Reply</a>${r.status !== "replied" && r.status !== "done" ? `<button class="btn ghost sm" type="button" data-mset="replied" data-id="${esc(r.id)}">Mark replied</button>` : ""}${r.status !== "done" ? `<button class="btn ghost sm" type="button" data-mset="done" data-id="${esc(r.id)}">Done</button>` : `<button class="btn ghost sm" type="button" data-mset="new" data-id="${esc(r.id)}">Reopen</button>`}</div>
</article>`).join("")}</div>` : `<div class="nalbox"><p class="muted small" style="margin:0">${view === "open" ? "No open messages. You're all caught up." : "No messages yet."}</p></div>`}`;
  }
  async function setStatus(id, status) {
    const u = await P.getUser().catch(() => null);
    const patch = { status, handled_at: status === "new" ? null : new Date().toISOString(), handled_by: status === "new" ? null : (u?.id || null) };
    const { error } = await db().from("ppu_contact_messages").update(patch).eq("id", id);
    if (error) return P.toast(error.message);
    const r = rows.find(x => x.id === id); if (r) Object.assign(r, patch); draw();
  }
  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    if (!el.dataset.mbound) { el.dataset.mbound = "1";
      el.addEventListener("click", e => {
        const v = e.target.closest("[data-mview]"); if (v) { view = v.dataset.mview; return draw(); }
        const s = e.target.closest("[data-mset]"); if (s) return setStatus(s.dataset.id, s.dataset.mset);
        const r = e.target.closest("[data-mreply]"); if (r) { const x = rows.find(y => y.id === r.dataset.mreply); if (x?.status === "new") setTimeout(() => setStatus(x.id, "replied"), 400); } // opening Reply marks it replied
      }); }
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
  }
  window.PPUMessagesOwner = { pane };
})();
