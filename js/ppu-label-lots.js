/* Patriot Peptides USA · label maker ↔ site lots (Dec 1 2026). Owners only: the page stays locked until the signed-in account can
   read ppu_lot_settings (owner RLS). "Fill from a lot" lists active lots from ppu_lots; labels.html?lot=PP-… opens filled from that lot.
   Filling sets the designer's Label info fields (name, quantity = strength, lot, expiry MM/YYYY), the same way the old lot book did. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const expLabel = iso => { if (!iso) return ""; const [y, m] = iso.split("-"); return `${m}/${y}`; };
  let lots = [];
  function sendToLabel(l) {
    const set = (id, v) => { const el = $(id); if (el && !el.disabled) { el.value = v || ""; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } };
    set("q_name", l.product_name); set("q_qty", l.strength || ""); set("q_lot", l.lot_number); set("q_exp", expLabel(l.expires_on));
    window.scrollTo(0, 0);
  }
  function fillList() {
    const sel = $("q_fill"); if (!sel) return;
    const act = lots.filter(l => l.status === "active");
    sel.innerHTML = `<option value="">${act.length ? "Choose a lot to fill the label…" : "No active lots yet"}</option>` + act.map(l => `<option value="${esc(l.lot_number)}">${esc(l.lot_number)} · ${esc(l.product_name)} ${esc(l.strength || "")}</option>`).join("");
    sel.onchange = () => { const l = lots.find(x => x.lot_number === sel.value); if (l) sendToLabel(l); sel.value = ""; };
  }
  function lockMsg(html) { $("lmgate").innerHTML = html; document.body.classList.add("lmlocked"); }
  async function start() {
    const P = window.PST; if (!P) return lockMsg("<p>The page didn't load. Reload to try again.</p>");
    const user = await P.getUser().catch(() => null);
    if (!user) return lockMsg(`<p>Sign in to the owner app first.</p><p><a href="owner.html">Open the owner app</a></p>`);
    const s = await P.client().from("ppu_lot_settings").select("id").eq("id", 1).maybeSingle();
    if (s.error || !s.data) return lockMsg(`<p>This page is for shop owners.</p><p><a href="owner.html">Open the owner app</a></p>`);
    document.body.classList.remove("lmlocked"); window.dispatchEvent(new Event("resize"));
    const r = await P.client().from("ppu_lots").select("lot_number,product_name,strength,expires_on,status").order("created_at", { ascending: false }).limit(1000);
    lots = r.data || []; fillList();
    const want = new URLSearchParams(location.search).get("lot");
    if (want) { const l = lots.find(x => x.lot_number.toUpperCase() === want.trim().toUpperCase()); if (l) sendToLabel(l); history.replaceState(null, "", "labels.html"); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
