/* Patriot Peptides USA · owner app: PepHouse partner code report (Nov 29 2026). More → PepHouse partner code (#partnercode).
   Reads ppu_partner_code_report (owners only). Alert thresholds live in ppu_partner_code_settings; an hourly check puts a bell
   alert in the owner inbox once a week when a threshold is crossed. The code is never switched off automatically. */
(() => {
  const P = window.PST, esc = P.esc, money = P.money, db = () => P.client();
  let host = null, code = "PEPHOUSE40", weeks = 8, rep = null;
  const pct = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : null;
  const wkLabel = d => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const when = t => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  async function load() {
    const { data, error } = await db().rpc("ppu_partner_code_report", { p_code: code, p_weeks: weeks });
    if (error) throw error; rep = data;
  }
  function kpi(label, val, sub, warn) { return `<div class="pckpi${warn ? " warn" : ""}"><small>${esc(label)}</small><b>${val}</b>${sub ? `<span>${sub}</span>` : ""}</div>`; }
  function draw() {
    const t = rep.totals, s = rep.settings, ci = rep.code_info || {}, mp = pct(t.margin, t.revenue);
    const cur = rep.weeks[rep.weeks.length - 1] || {}, curPct = pct(cur.margin, cur.revenue);
    const alerts = [];
    if (curPct != null && curPct < s.min_margin_pct) alerts.push(`This week's margin is ${curPct}% (alert below ${s.min_margin_pct}%).`);
    if ((cur.discount || 0) > s.max_week_discount) alerts.push(`This week's code discount is ${money(cur.discount)} (alert above ${money(s.max_week_discount)}).`);
    const maxRev = Math.max(1, ...rep.weeks.map(w => Number(w.revenue) || 0));
    host.innerHTML = `<p class="muted small">Orders that used <b>${esc(rep.code)}</b> or arrived from a PepHouse link, the last ${weeks} weeks. ${ci.active === false ? `<span class="gchip warn">Code switched off</span>` : `<span class="gchip ok">${esc(String(ci.percent_off ?? 40))}% off${ci.free_shipping ? " · free standard shipping" : ""}</span>`}</p>
<div class="oseg" role="tablist" style="margin:10px 0">${[4, 8, 26].map(n => `<button type="button" class="${weeks === n ? "on" : ""}" data-pcw="${n}">${n} weeks</button>`).join("")}</div>
${alerts.length ? `<p class="notice err">${alerts.map(esc).join("<br>")}</p>` : ""}
<div class="pckpis">
${kpi("Link visits", t.visits, `${t.code_applied} code applied in the bag`)}
${kpi("Orders", t.orders, `${t.paid_orders} paid · ${t.code_checkouts} used the code`)}
${kpi("Revenue (paid)", money(t.revenue), "what customers paid")}
${kpi("Code discount given", money(t.discount), "")}
${kpi("Margin after discount", money(t.margin), mp != null ? `${mp}% of revenue` : "", mp != null && mp < s.min_margin_pct)}
</div>
<p class="muted small">Margin = what the customer paid (order total, with the code, kit savings and shipping already counted) − item cost (cost per unit on each product × quantity) − postage on labels bought in the app. Item cost ${money(t.item_cost)} · postage ${money(t.postage)}.${t.cost_unknown_lines ? ` <b>${t.cost_unknown_lines} order line${t.cost_unknown_lines === 1 ? " has" : "s have"} no cost set</b>, so margin reads high; add costs under Products.` : ""}</p>
<h3 class="kick" style="margin-top:18px">Week by week</h3>
<div class="gbox"><table class="pctab"><thead><tr><th>Week of</th><th>Visits</th><th>Orders</th><th>Revenue</th><th>Discount</th><th>Margin</th></tr></thead><tbody>
${rep.weeks.slice().reverse().map(w => { const m = pct(w.margin, w.revenue); return `<tr><td>${esc(wkLabel(w.wk))}</td><td>${w.visits}</td><td>${w.orders}${w.paid_orders !== w.orders ? ` <small class="muted">(${w.paid_orders} paid)</small>` : ""}</td><td><span class="pcbar" style="--w:${Math.round((Number(w.revenue) || 0) / maxRev * 100)}%"></span>${money(w.revenue)}</td><td>${money(w.discount)}</td><td${m != null && m < s.min_margin_pct ? ' class="bad"' : ""}>${money(w.margin)}${m != null ? ` <small class="muted">${m}%</small>` : ""}</td></tr>`; }).join("")}
</tbody></table></div>
<h3 class="kick" style="margin-top:18px">By PepHouse product link</h3>
${rep.by_content.length ? `<div class="gbox"><table class="pctab"><thead><tr><th>Link (utm_content)</th><th>Visits</th><th>Orders</th><th>Converted</th></tr></thead><tbody>${rep.by_content.map(c => `<tr><td>${esc(c.content)}</td><td>${c.visits}</td><td>${c.orders}</td><td>${c.visits ? Math.round(c.orders / c.visits * 100) + "%" : "—"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted small">No PepHouse link visits yet.</p>`}
<h3 class="kick" style="margin-top:18px">Code + kit savings on the same order</h3>
<p class="muted small">Current rule (since Dec 17 2026): a code only comes off items that aren't already discounted, so kit-priced and sale items get no extra code discount. A code never combines with a payment-method % off.</p>
${rep.stacked.length ? `<div class="gbox"><table class="pctab"><thead><tr><th>Order</th><th>Kit savings</th><th>Code</th><th>Paid</th></tr></thead><tbody>${rep.stacked.map(o => `<tr><td><button type="button" class="linkish" data-ord="${esc(o.id)}">${esc(o.order_number)}</button> <small class="muted">${esc(when(o.created_at))}</small></td><td>${money(o.kit)}</td><td>${money(o.discount)}</td><td>${money(o.total)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted small">None yet.</p>`}
<h3 class="kick" style="margin-top:18px">Orders</h3>
${rep.orders_list.length ? `<div class="gbox"><table class="pctab"><thead><tr><th>Order</th><th>Paid</th><th>Code</th><th>Cost</th><th>Margin</th></tr></thead><tbody>${rep.orders_list.map(o => `<tr><td><button type="button" class="linkish" data-ord="${esc(o.id)}">${esc(o.order_number)}</button> <small class="muted">${esc(when(o.created_at))}${o.content ? ` · ${esc(o.content)}` : ""}</small>${o.paid ? "" : ` <span class="gchip pend">Unpaid</span>`}</td><td>${money(o.total)}</td><td>${money(o.discount)}</td><td>${money(o.cost)}${o.unknown ? ` <small class="muted">(${o.unknown} no cost)</small>` : ""}</td><td>${money(o.margin)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted small">No orders yet.</p>`}
<h3 class="kick" style="margin-top:18px">Alert me when</h3>
<form class="gbox pcset" data-pcset><label>A week's margin falls below <input name="m" type="number" min="0" max="100" step="1" value="${esc(String(s.min_margin_pct))}" inputmode="decimal"> % of revenue</label>
<label>A week's code discount passes $ <input name="d" type="number" min="0" step="10" value="${esc(String(s.max_week_discount))}" inputmode="decimal"></label>
<button class="btn primary sm">Save</button><p class="muted small" style="margin:6px 0 0">You get one bell alert per week when either is crossed. The code keeps working; nothing is switched off automatically. Defaults: 50% and $500.</p></form>`;
  }
  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    if (!el.dataset.pcbound) { el.dataset.pcbound = "1";
      el.addEventListener("click", async e => {
        const w = e.target.closest("[data-pcw]"); if (w) { weeks = Number(w.dataset.pcw); el.innerHTML = `<p class="muted small">Loading…</p>`; try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; } return; }
      });
      el.addEventListener("submit", async e => {
        if (!e.target.matches("[data-pcset]")) return; e.preventDefault();
        const m = Number(e.target.m.value), d = Number(e.target.d.value);
        if (!(m >= 0 && m <= 100) || !(d >= 0)) return P.toast("Enter a margin from 0 to 100 and a dollar amount.");
        const { error } = await db().from("ppu_partner_code_settings").update({ min_margin_pct: m, max_week_discount: d, last_alert_week: null, updated_at: new Date().toISOString() }).eq("code", code);
        if (error) return P.toast(error.message);
        rep.settings = { min_margin_pct: m, max_week_discount: d }; draw(); P.toast("Alert levels saved");
      }); }
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
  }
  window.PPUPartnerCodeOwner = { pane };
})();
