/* Patriot Peptides USA · partner hand-off page (partner-<name>.html).
   ?sku=PRODUCT_KEY&qty=N&code=CODE&utm_*=…  → checks the vial against the live shelf (exact product_key only, never a neighbouring
   strength), adds it to the bag, remembers the code (applied in the bag once the shopper is signed in), logs each step for the
   owner's partner code report, then continues to the bag with the UTM tags kept. */
(function () {
  "use strict";
  const P = window.PST, { $, esc } = P;
  document.addEventListener("DOMContentLoaded", async () => {
    const el = $("[data-partnerlink]"); if (!el) return;
    const partner = el.dataset.partner, defCode = el.dataset.code || "";
    const q = new URLSearchParams(location.search);
    const sku = String(q.get("sku") || "").trim(), qty = Math.min(20, Math.max(1, Math.floor(Number(q.get("qty")) || 1)));
    // core already stored ?code= and removed it from the address; fall back to this partner's code
    let code = P.pendingCode.get();
    if (!code && defCode) { try { localStorage.setItem("ppu_pending_code", JSON.stringify({ code: defCode, at: Date.now() })); } catch {} code = defCode; }
    try { sessionStorage.setItem("ppu_ref_land_" + (q.get("utm_source") || partner), "1"); } catch {} // the bag page doesn't log a second landing
    P.logReferral("landing", { partner, sku: sku || null, code });
    const show = (h) => { el.innerHTML = h; };
    const go = (href, ms) => setTimeout(() => { location.href = P.withUtm(href); }, ms);
    if (!sku || !/^[\w.+\- ]{1,60}$/.test(sku)) { show(`<h1 class="serif">Welcome</h1><p class="muted">Browse the collection and add what you need${code ? `. Your ${esc(code)} partner code applies in the bag once you're signed in` : ""}.</p><a class="btn primary" href="${esc(P.withUtm("catalog.html"))}">Browse the collection</a>`); return; }
    let all = [];
    try { all = await P.allProducts(); } catch {}
    const p = all.find(x => x.product_key === sku);
    if (!p || P.qty(p) <= 0) {
      P.logReferral("sku_rejected", { partner, sku, qty });
      const to = p ? P.productUrl(p) : "catalog.html";
      show(`<h1 class="serif">We couldn't add that vial</h1><p class="muted">${p ? "It's sold out right now." : "It isn't on the shelf right now."} Taking you to ${p ? "its page" : "the collection"}${code ? `; your ${esc(code)} code still applies in the bag` : ""}.</p><a class="btn primary" href="${esc(P.withUtm(to))}">Continue</a>`);
      go(to, 2600); return;
    }
    const n = Math.min(qty, Math.max(1, P.qty(p)));
    const have = (P.readCart().find(i => i.key === sku) || {}).quantity || 0;
    if (have < n) P.addToCart(sku, n - have);
    P.logReferral("sku_added", { partner, sku, qty: n });
    const user = await P.getUser().catch(() => null), t = P.titleParts(p);
    show(`<div class="okc">${P.icon("check", 30)}</div><h1 class="serif">In your bag</h1>
<p><b>${esc(t.main)}</b> ${esc(p.strength || "")} × ${n}</p>
${code ? `<p class="muted">${user ? `Your <b>${esc(code)}</b> partner code is applied in the bag.` : `Sign in and your <b>${esc(code)}</b> partner code applies automatically.`}</p>` : ""}
<a class="btn primary" href="${esc(P.withUtm("cart.html"))}">Go to my bag</a>`);
    P.refreshCount?.();
    go("cart.html", 1600);
  });
})();
