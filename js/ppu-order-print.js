/* Patriot Peptides USA · owner app: print (or save as PDF) one order (Dec 17 2026, Jeff: "a print option on every partner's order").
   Uses the printable purchase order's look (#poprint styles in css/patriot.css, print + .pdfmode), titled "Partner Order" for
   partner portal orders. Print opens the browser's print sheet in the same tap (Safari blocks a delayed print());
   PDF makes the file directly, which is the way to print from the iPhone home-screen app (it ignores print()). */
(function () {
  "use strict";
  const P = window.PST; if (!P) return;
  const esc = P.esc, usd = n => `$${Number(n || 0).toFixed(2)}`;
  const SYS = /^(Partner order|Group order|Shipping|Delivery|Wholesale shipping|Kit savings|Payment discount|Reorder reminder|Backorder):/i;
  const word = s => String(s || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  function build(o, items) {
    const notes = String(o.customer_notes || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const partner = o.storefront === "partner_portal";
    const pLine = notes.find(l => /^Partner order:/i.test(l)) || "", gLine = notes.find(l => /^Group order:/i.test(l)) || "";
    const tier = (pLine.match(/Tier\s+(\d+[^·]*)/i) || [])[1]?.trim() || "", company = pLine.split("·").slice(1).join("·").trim();
    const hand = notes.some(l => /HAND DELIVERY/i.test(l)) || /^hand delivered$/i.test(String(o.tracking_number || ""));
    const pickup = /pickup/i.test(String(o.delivery_method || "")) || notes.some(l => /^Delivery method:\s*Local pickup/i.test(l));
    const extra = notes.filter(l => !SYS.test(l) && !/^Delivery method:/i.test(l) && !/^No shipping address/i.test(l));
    const name = o.shipping_name || o.customer_name || o.customer_email || "Customer";
    const email = o.customer_email || o.shipping_email || "", phone = o.customer_phone || o.shipping_phone || "";
    const addr = [o.shipping_address_line1 || o.shipping_address, o.shipping_address_line2, [o.shipping_city, o.shipping_state, o.shipping_zip].filter(Boolean).join(" ")].filter(Boolean);
    const live = (items || []).filter(i => Number(i.quantity || 0) > 0);
    const sub = Number(o.subtotal ?? live.reduce((s, i) => s + Number(i.line_total || 0), 0)), ship = Number(o.shipping || 0), disc = Number(o.discount_amount || 0), credit = Number(o.store_credit_applied || 0);
    const qty = live.reduce((s, i) => s + Number(i.quantity || 0), 0);
    const ost = String(o.order_status || o.status || "pending").toLowerCase(), pst = String(o.payment_status || "pending").toLowerCase();
    const stCls = /cancel|reject/.test(ost) ? "cancelled" : /deliver|complete|shipped/.test(ost) ? "received" : "";
    const no = o.order_number || String(o.id).slice(0, 8);
    const d = document.createElement("div"); d.id = "poprint";
    d.innerHTML = `<div class="ppw"><header class="pph"><img class="pplogo" src="img/po-lockup.jpg" alt="Patriot Peptides USA"><div class="ppt"><h1>${partner ? "Partner Order" : "Order"}</h1><div class="ppno"><small>Order number</small><b>${esc(no)}</b></div></div></header>
<div class="ppstripe"><i></i><i></i><i></i></div>
<section class="ppm"><div class="ppc"><small>${partner ? "Partner" : "Customer"}</small><b>${esc(name)}</b>${company ? `<span>${esc(company)}</span>` : ""}${email ? `<span>${esc(email)}</span>` : ""}${phone ? `<span>${esc(phone)}</span>` : ""}</div>
<div class="ppc"><small>${hand ? "Delivery" : pickup ? "Pickup" : "Ship to"}</small>${hand ? `<b>Hand delivery by Jeff</b><span>No shipping</span>` : pickup ? `<b>Local pickup</b>` : addr.length ? `<b>${esc(name)}</b>${addr.map(a => `<span>${esc(a)}</span>`).join("")}` : `<b>No address on file</b>`}</div>
<div class="ppc ppd"><small>Order details</small><dl><dt>Date</dt><dd>${esc(new Date(o.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))}</dd>
<dt>Status</dt><dd><em class="pps ${stCls}">${esc(word(ost))}</em></dd><dt>Payment</dt><dd>${esc(o.payment_method || "Not chosen")}</dd><dt>Paid</dt><dd>${esc(/paid|complete|confirm/.test(pst) ? "Yes" : word(pst))}</dd>
${tier ? `<dt>Tier</dt><dd>${esc(tier)}</dd>` : ""}${gLine ? `<dt>Group</dt><dd>${esc(gLine.replace(/^Group order:\s*/i, ""))}</dd>` : ""}${o.tracking_number && !hand ? `<dt>Tracking</dt><dd>${esc([o.tracking_carrier, o.tracking_number].filter(Boolean).join(" "))}</dd>` : ""}</dl></div></section>
<table class="ppl"><thead><tr><th>#</th><th>Item</th><th>Size</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${live.map((i, n) => `<tr><td class="n">${n + 1}</td><td>${esc(i.product_name || "Item")}${Number(i.backorder_quantity) ? `<small>${Number(i.backorder_quantity)} on backorder</small>` : ""}</td><td>${esc(i.product_strength || "")}</td><td>${Number(i.quantity)}</td><td>${Number(i.unit_price) ? usd(i.unit_price) : "Free"}</td><td>${Number(i.line_total) ? usd(i.line_total) : "Free"}</td></tr>`).join("") || `<tr><td colspan="6" style="text-align:center;color:#888;padding:16px">No items on this order.</td></tr>`}</tbody></table>
<div class="ppbot"><div class="ppnote">${extra.length ? `<small>Notes</small><ul>${extra.map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}${partner ? `<small style="margin-top:${extra.length ? 10 : 0}px">Thank you</small><ul><li>Questions about this order: info@patriotpeptides-usa.com</li><li>Products are for research use only.</li></ul>` : ""}</div>
<table class="ppx"><tr><td>Subtotal <small>${qty} item${qty === 1 ? "" : "s"}</small></td><td>${usd(sub)}</td></tr>${disc > 0.004 ? `<tr><td>Discount</td><td>−${usd(disc)}</td></tr>` : ""}<tr><td>${hand ? "Hand delivery" : pickup ? "Pickup" : "Shipping"}</td><td>${ship > 0.004 ? usd(ship) : "Free"}</td></tr>${credit > 0.004 ? `<tr><td>Store credit</td><td>−${usd(credit)}</td></tr>` : ""}<tr class="g"><td>Total</td><td>${usd(Number(o.total || 0) - credit)}</td></tr></table></div>
<footer class="ppf"><span>Patriot Peptides USA · patriotpeptides-usa.com</span><span>${esc(no)} · Printed ${new Date().toLocaleDateString()}</span></footer></div>`;
    return { d, no };
  }


  /* Dec 18 2026 (Jeff): the owner app saved to an iPhone home screen ignores window.print(), so there Print and
     Download PDF make the PDF and hand it to the phone's share sheet (Print, AirPrint, Save to Files, Messages…). */
  const iosApp = () => navigator.standalone === true;
  function sharePdf(doc, name) {
    let file = null;
    try { file = new File([doc.output("blob")], name, { type: "application/pdf" }); } catch {}
    if (!file || !(navigator.canShare && navigator.canShare({ files: [file] }))) { doc.save(name); return; }
    document.getElementById("ppushare")?.remove();
    const w = document.createElement("div"); w.id = "ppushare";
    w.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(10,20,40,.55);display:grid;place-items:center;padding:20px";
    w.innerHTML = `<div style="background:#fff;border-radius:12px;padding:22px;max-width:340px;width:100%;text-align:center;color:#24303b"><b style="display:block;font-size:17px;margin-bottom:6px">Your PDF is ready</b><p style="margin:0 0 16px;font-size:14px;color:#66717d">Tap <b>Print or share</b>, then choose <b>Print</b>. You can also save it or send it.</p><button type="button" data-go class="btn wide" style="width:100%;margin-bottom:8px">Print or share</button><button type="button" data-x class="btn ghost wide" style="width:100%">Close</button></div>`;
    w.addEventListener("click", async e => {
      if (e.target.closest("[data-go]")) { try { await navigator.share({ files: [file], title: name }); } catch (err) { if (err?.name !== "AbortError") doc.save(name); } w.remove(); }
      else if (e.target.closest("[data-x]") || e.target === w) w.remove();
    });
    document.body.appendChild(w);
  }
  function print(o, items) {
    if (iosApp()) return pdf(o, items); // iPhone app: print() does nothing there
    document.getElementById("poprint")?.remove();
    const { d, no } = build(o, items); document.body.appendChild(d);
    const prev = document.title; document.title = `${no} · Patriot Peptides USA`; // the file name if they save as PDF
    const restore = () => { document.title = prev; window.removeEventListener("focus", restore); };
    window.addEventListener("focus", restore); setTimeout(restore, 4000);
    void d.offsetHeight; window.print(); // same tap: Safari blocks print() after a delay
  }

  const loadJs = src => new Promise((ok, no) => { const had = document.querySelector(`script[src="${src}"]`); if (had?.dataset.ok) return ok(); const s = document.createElement("script"); s.src = src; s.onload = () => { s.dataset.ok = "1"; ok(); }; s.onerror = () => no(new Error("Couldn't load the PDF maker. Check your connection.")); document.head.appendChild(s); });
  async function pdf(o, items) {
    document.getElementById("poprint")?.remove();
    const { d, no } = build(o, items); d.classList.add("pdfmode"); document.body.appendChild(d);
    try {
      P.toast("Making the PDF…");
      await Promise.all([window.jspdf?.jsPDF ? 0 : loadJs("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js"), window.html2canvas ? 0 : loadJs("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js")]);
      await Promise.all([...d.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
      try { await document.fonts?.ready; } catch {}
      const c = await window.html2canvas(d, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
      const doc = new window.jspdf.jsPDF({ unit: "pt", format: "letter" }), W = 612 - 80, H = 792 - 80, pxPerPt = c.width / W, pageH = Math.floor(H * pxPerPt);
      for (let y = 0, n = 0; y < c.height; y += pageH, n++) { // long orders run onto more pages
        const part = document.createElement("canvas"); part.width = c.width; part.height = Math.min(pageH, c.height - y);
        part.getContext("2d").drawImage(c, 0, y, c.width, part.height, 0, 0, c.width, part.height);
        if (n) doc.addPage();
        doc.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", 40, 40, W, part.height / pxPerPt);
      }
      { const nm = `${String(no).replace(/[^\w.-]+/g, "_")}.pdf`; iosApp() ? sharePdf(doc, nm) : doc.save(nm); }
    } catch (err) { P.toast(err.message || "Couldn't make the PDF."); }
    finally { d.classList.remove("pdfmode"); }
  }

  window.PPUOrderPrint = { print, pdf };
})();
