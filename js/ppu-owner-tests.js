/* Patriot Peptides USA · owner app: partner lab tests (Dec 15 2026). Partners → Tests.
   Jeff posts the week's tests; runners + vendors join or leave in their portal until the join-by time (ppu_test_join). Here: every
   test with who's in and paid, edit / close / post results / cancel, and each partner's joins by month. Tables ppu_tests,
   ppu_test_members (owners only; partners go through ppu_tests_mine / ppu_test_join and never see each other).
   Dec 18 2026: each test gets a sample number (PPT-0001, made by the database). Write it on the vial (or print the label) and
   when Gold Standard publishes the certificate, pst-gsa files it on the test, the product page and the test's batch (ppu_lots) by itself.
   The batch is picked here (or the newest one of that product without a certificate) and printed on the label next to the number. */
(() => {
  const P = window.PST; if (!P) return;
  const esc = P.esc, money = n => `$${Number(n || 0).toFixed(2)}`, db = () => P.client();
  let host = null, tests = [], members = [], partners = [], month = null, prods = [], lots = [];
  const ST = { open: ["Open", "ok"], closed: ["Closed", "pend"], results: ["Results in", "ok"], cancelled: ["Cancelled", ""] };
  const ymd = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const day = d => d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "";
  const when = t => t ? new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const local = t => { if (!t) return ""; const d = new Date(t), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const pname = id => { const p = partners.find(x => x.id === id); return p ? (p.name || p.email) + (p.company ? ` · ${p.company}` : "") : "Partner"; };
  const monthKey = t => ymd(t).slice(0, 7);
  const lotOf = t => lots.find(l => l.id === t?.lot_id);
  const lotOpts = (key, sel) => { const ls = lots.filter(l => l.product_key === key); return `<option value="">${ls.length ? "Newest batch without a certificate (automatic)" : "No batches received for this product yet"}</option>${ls.map(l => `<option value="${esc(l.id)}"${l.id === sel ? " selected" : ""}>${esc(l.lot_number)} · received ${esc(day(l.received_on))}${l.vendor_batch ? ` · vendor ${esc(l.vendor_batch)}` : ""}${l.coa_ref ? " · has a COA" : ""}</option>`).join("")}`; };
  const labelLine = t => [t.sample_code, lotOf(t)?.lot_number].filter(Boolean).join(" · ");
  const prodName = k => { const p = prods.find(x => x.product_key === k); return p ? `${p.display_name}${p.strength ? " " + p.strength : ""}` : k || ""; };

  async function load() {
    const [t, m, p] = await Promise.all([
      db().from("ppu_tests").select("*").order("test_week", { ascending: false }).order("created_at", { ascending: false }).limit(200),
      db().from("ppu_test_members").select("*").order("joined_at", { ascending: false }).limit(5000),
      db().from("ppu_partners").select("id,name,email,company,tier,status").in("tier", [2, 3])]);
    if (t.error) throw t.error;
    tests = t.data || []; members = m.data || []; partners = p.data || [];
    if (!prods.length) prods = await P.products().catch(() => []);
    const lr = await db().from("ppu_lots").select("id,lot_number,product_key,received_on,coa_ref,vendor_batch").order("received_on", { ascending: false }).limit(1000);
    lots = lr.data || [];
    month ||= monthKey(new Date());
  }
  function testCard(t) {
    const ms = members.filter(m => m.test_id === t.id), paid = ms.filter(m => m.paid).length, [sl, sc] = ST[t.status] || [t.status, ""];
    const closedByTime = t.status === "open" && t.join_by && new Date(t.join_by) <= new Date();
    return `<article class="tcard" data-tid="${esc(t.id)}"><header><div><span class="kick">Week of ${esc(day(t.test_week))}</span><b>${esc(t.title)}</b></div><span class="gchip ${sc}">${closedByTime ? "Joining closed" : sl}</span></header>
${t.sample_code ? `<div class="tcode"><span>Sample #</span><b>${esc(t.sample_code)}</b><button class="btn ghost sm" type="button" data-tlabel="${esc(t.id)}">Label</button><button class="gtext" type="button" data-tcopy="${esc(labelLine(t))}">Copy</button></div>` : ""}
<small class="muted">${esc([t.compound && `${t.compound}${t.strength ? " " + t.strength : ""}`, t.lab, t.tests].filter(Boolean).join(" · "))}${t.product_key ? ` · goes on ${esc(prodName(t.product_key))}` : ` · <b>pick the product (Edit)</b>`}${lotOf(t) ? ` · batch ${esc(lotOf(t).lot_number)}` : t.product_key ? " · batch: newest when results come" : ""}</small>
<small class="muted">${[t.cost_each != null ? `${money(t.cost_each)} each` : "", t.join_by ? `join by ${esc(when(t.join_by))}` : "no join-by time", t.max_spots ? `${t.max_spots} spots` : ""].filter(Boolean).join(" · ")}</small>
<details class="tmem"${ms.length && t.status === "open" ? " open" : ""}><summary><b>${ms.length}</b> joined${t.cost_each != null && ms.length ? ` · ${paid} paid · ${money(t.cost_each * ms.length)} total` : ""}</summary>
${ms.length ? ms.map(m => `<label class="tmrow"><span>${esc(pname(m.partner_id))}<small>${esc(when(m.joined_at))}</small></span>${t.cost_each != null ? `<span class="tpaid"><input type="checkbox" data-tpaid="${esc(t.id)}|${esc(m.partner_id)}"${m.paid ? " checked" : ""}> Paid</span>` : ""}<button class="gtext" type="button" data-tdrop="${esc(t.id)}|${esc(m.partner_id)}">Remove</button></label>`).join("") : `<p class="muted small">Nobody yet.</p>`}</details>
${t.results_url ? `<p class="small"><a href="${esc(t.results_url)}" target="_blank" rel="noopener">Results</a>${t.results_note ? ` · ${esc(t.results_note)}` : ""}${t.accession ? ` · filed by itself (${esc(t.accession)})` : ""}</p>` : ""}
<div class="tact"><button class="btn ghost sm" type="button" data-tedit="${esc(t.id)}">Edit</button>${t.status === "open" ? `<button class="btn ghost sm" type="button" data-tset="closed" data-t="${esc(t.id)}">Close joining</button>` : ""}${t.status !== "cancelled" ? `<button class="btn ghost sm" type="button" data-tres="${esc(t.id)}">${t.results_url ? "Edit results" : "Post results"}</button>` : ""}${t.status === "closed" ? `<button class="btn ghost sm" type="button" data-tset="open" data-t="${esc(t.id)}">Reopen</button>` : ""}${t.status !== "cancelled" ? `<button class="gtext" type="button" data-tset="cancelled" data-t="${esc(t.id)}">Cancel test</button>` : ""}</div></article>`;
  }
  function tally() {
    const months = [...new Set([monthKey(new Date()), ...members.map(m => monthKey(m.joined_at))])].sort().reverse();
    const inM = members.filter(m => monthKey(m.joined_at) === month), by = {};
    inM.forEach(m => { (by[m.partner_id] ||= []).push(m); });
    const rows = Object.entries(by).sort((a, b) => b[1].length - a[1].length);
    const lbl = k => new Date(`${k}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    return `<section class="gbox ttally"><div class="tth"><h3>Tests joined by partner</h3><select data-tmonth aria-label="Month">${months.map(k => `<option value="${k}"${k === month ? " selected" : ""}>${lbl(k)}</option>`).join("")}</select></div>
${rows.length ? rows.map(([pid, ms]) => `<div class="tmrow"><span>${esc(pname(pid))}<small>${ms.map(m => esc(tests.find(t => t.id === m.test_id)?.title || "Test")).join(", ")}</small></span><b>${ms.length}</b></div>`).join("") : `<p class="muted small">No one joined a test in ${lbl(month)}.</p>`}
<p class="muted small" style="margin:6px 0 0">${inM.length} join${inM.length === 1 ? "" : "s"} across ${rows.length} partner${rows.length === 1 ? "" : "s"} · ${partners.filter(p => p.status === "active").length} active runners and vendors</p></section>`;
  }
  function draw() {
    const live = tests.filter(t => t.status === "open" || t.status === "closed"), done = tests.filter(t => !live.includes(t));
    host.innerHTML = `<style>.tcode{display:flex;align-items:center;gap:8px;margin:6px 0;padding:8px 10px;border:1px dashed var(--line);border-radius:6px}.tcode span{font-size:.8rem;color:var(--muted)}.tcode b{font-size:1.25rem;letter-spacing:.04em;flex:1}</style>
<p class="muted small" style="margin:0 0 8px">Post the week's tests. Runners and vendors join from their partner page until the join-by time, and only see their own tests. Each test gets a sample number: write it on the vial (or tap Label) and the certificate files itself on the test, the product page and the lot when Gold Standard publishes it.</p>
<button class="btn primary wide" type="button" data-tnew>+ Post a test</button>
${live.length ? live.map(testCard).join("") : `<p class="muted small" style="margin:12px 0">No open tests.</p>`}
${tally()}
${done.length ? `<details class="gbmore"><summary>${done.length} finished or cancelled</summary>${done.map(testCard).join("")}</details>` : ""}`;
  }

  function edit(t) {
    const nextFri = (() => { const d = new Date(); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7)); d.setHours(17, 0, 0, 0); return d; })();
    const w = P.sheet(`<form class="osheet" data-tform><h2 class="serif">${t ? "Edit test" : "Post a test"}</h2>
<label>Title<input name="title" required maxlength="120" value="${esc(t?.title || "")}" placeholder="e.g. BPC-157 10mg purity + endotoxin"></label>
<div class="lot2"><label>Compound<input name="compound" value="${esc(t?.compound || "")}"></label><label>Strength<input name="strength" value="${esc(t?.strength || "")}"></label></div>
<label>Product the certificate goes on<select name="product_key"><option value="">Pick from the title (automatic)</option>${[...prods].sort((a, b) => prodName(a.product_key).localeCompare(prodName(b.product_key))).map(p => `<option value="${esc(p.product_key)}"${t?.product_key === p.product_key ? " selected" : ""}>${esc(prodName(p.product_key))} · ${esc(p.product_key)}</option>`).join("")}</select></label>
<label>Batch being tested<select name="lot_id">${lotOpts(t?.product_key || "", t?.lot_id || "")}</select></label>
<div class="lot2"><label>Lab<input name="lab" value="${esc(t?.lab || (t ? "" : "GSA"))}" placeholder="e.g. GSA"></label><label>What's tested<input name="tests" value="${esc(t?.tests || "")}" placeholder="Purity, ID, endotoxin"></label></div>
<div class="lot2"><label>Week of<input name="test_week" type="date" required value="${esc(t?.test_week || ymd(new Date()))}"></label><label>Join by<input name="join_by" type="datetime-local" value="${esc(t ? local(t.join_by) : local(nextFri))}"></label></div>
<div class="lot2"><label>Cost per person (optional)<input name="cost_each" type="number" min="0" step="0.01" inputmode="decimal" value="${t?.cost_each ?? ""}"></label><label>Spots (blank = no limit)<input name="max_spots" type="number" min="1" step="1" inputmode="numeric" value="${t?.max_spots ?? ""}"></label></div>
<label>Note for partners<textarea name="note" rows="2">${esc(t?.note || "")}</textarea></label>
<p class="status" data-tst role="status"></p><button class="btn primary wide">${t ? "Save" : "Post it"}</button>${t ? "" : `<p class="muted small">Partners see it on their partner page right away.</p>`}</form>`, t ? "Edit test" : "Post a test");
    w.querySelector("[name=product_key]").addEventListener("change", e => { w.querySelector("[name=lot_id]").innerHTML = lotOpts(e.target.value, ""); });
    w.querySelector("[data-tform]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target, v = k => f[k].value.trim() || null, st = f.querySelector("[data-tst]");
      const row = { title: f.title.value.trim(), compound: v("compound"), strength: v("strength"), lab: v("lab"), tests: v("tests"), note: v("note"), product_key: f.product_key.value || null, lot_id: f.lot_id.value || null, test_week: f.test_week.value,
        join_by: f.join_by.value ? new Date(f.join_by.value).toISOString() : null, cost_each: f.cost_each.value === "" ? null : Number(f.cost_each.value), max_spots: f.max_spots.value === "" ? null : parseInt(f.max_spots.value, 10), updated_at: new Date().toISOString() };
      if (!row.title) { st.textContent = "Give the test a title."; return; }
      const u = await P.getUser().catch(() => null);
      const r = t ? await db().from("ppu_tests").update(row).eq("id", t.id) : await db().from("ppu_tests").insert({ ...row, created_by: u?.id || null });
      if (r.error) { st.textContent = r.error.message; return; }
      P.closeSheet(); await refresh();
      if (!t) { const made = tests.find(x => x.title === row.title && !members.some(m => m.test_id === x.id)) || tests[0]; P.toast(made?.sample_code ? `Test posted · Sample # ${made.sample_code}` : "Test posted"); if (made) label(made); }
      else P.toast("Test saved");
    });
  }
  function results(t) {
    const w = P.sheet(`<form class="osheet" data-trform><h2 class="serif">Results · ${esc(t.title)}</h2>
<label>Link to the results (COA page, PDF, lab report)<input name="url" type="url" value="${esc(t.results_url || "")}" placeholder="https://"></label>
<label>Short note (optional)<input name="note" value="${esc(t.results_note || "")}" placeholder="e.g. 99.2% purity, endotoxin pass"></label>
<p class="status" data-trs role="status"></p><button class="btn primary wide">Save results</button><p class="muted small">Only partners who joined this test see the link, on their partner page.</p></form>`, "Results");
    w.querySelector("[data-trform]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target, url = f.url.value.trim();
      if (url && !/^https:\/\//i.test(url)) { f.querySelector("[data-trs]").textContent = "Use a link that starts with https://"; return; }
      const { error } = await db().from("ppu_tests").update({ results_url: url || null, results_note: f.note.value.trim() || null, status: url ? "results" : t.status === "results" ? "closed" : t.status, updated_at: new Date().toISOString() }).eq("id", t.id);
      if (error) { f.querySelector("[data-trs]").textContent = error.message; return; }
      P.closeSheet(); P.toast(url ? "Results posted" : "Results removed"); await refresh();
    });
  }
  // sample label: 2.25 x 1.25 in (fits common thermal / Dymo labels); PDF so it prints from the iPhone app too
  const loadJs = src => new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
  function label(t) {
    const prod = prodName(t.product_key), today = new Date().toLocaleDateString("en-US");
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Sample label</h2><p class="muted small">Write this number on the sample, or print the label and stick it on. When Gold Standard publishes the certificate it files itself on this test, the product page and the lot.</p>
<div style="border:2px solid var(--ink);border-radius:8px;padding:14px;text-align:center;margin:10px 0"><div style="font-size:2rem;font-weight:700;letter-spacing:.06em">${esc(t.sample_code)}</div><div>${esc(prod || t.title)}</div>${lotOf(t) ? `<div><b>Batch ${esc(lotOf(t).lot_number)}</b></div>` : ""}<small class="muted">Patriot Peptides USA · ${esc(today)}</small></div>
<p class="small">If you send it some other way (their website or a phone order), type <b>${esc(labelLine(t))}</b> in the lot field.</p>
<div class="hask"><button class="btn primary sm" type="button" data-lpdf>Print label</button><button class="btn ghost sm" type="button" data-lcopy>Copy number</button></div><p class="status" data-lst role="status"></p></div>`, "Sample label");
    w.querySelector("[data-lcopy]").onclick = () => navigator.clipboard?.writeText(labelLine(t)).then(() => P.toast("Copied"), () => P.toast(labelLine(t)));
    w.querySelector("[data-lpdf]").onclick = async () => {
      const st = w.querySelector("[data-lst]"); st.textContent = "Making the label…";
      try {
        if (!window.jspdf?.jsPDF) await loadJs("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");
        const doc = new window.jspdf.jsPDF({ unit: "in", format: [2.25, 1.25], orientation: "landscape" });
        doc.setFont("helvetica", "bold"); doc.setFontSize(22); doc.text(t.sample_code, 1.125, 0.55, { align: "center" });
        doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(String(prod || t.title).slice(0, 34) + (lotOf(t) ? `  ·  ${lotOf(t).lot_number}` : ""), 1.125, 0.82, { align: "center" });
        doc.setFontSize(7); doc.text(`Patriot Peptides USA · ${today}`, 1.125, 1.05, { align: "center" });
        const name = `${t.sample_code}-label.pdf`, blob = doc.output("blob"), file = new File([blob], name, { type: "application/pdf" });
        if (navigator.standalone === true && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); }
        else { const u = URL.createObjectURL(blob), win = window.open(u, "_blank"); if (!win) doc.save(name); }
        st.textContent = "";
      } catch (er) { st.textContent = er?.name === "AbortError" ? "" : "Couldn't make the label. Write the number on the vial instead."; }
    };
  }
  async function refresh() { await load(); draw(); }

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    if (!el.dataset.tbound) { el.dataset.tbound = "1";
      el.addEventListener("click", async e => {
        const b = s => e.target.closest(s);
        if (b("[data-tnew]")) return edit(null);
        if (b("[data-tedit]")) return edit(tests.find(t => t.id === b("[data-tedit]").dataset.tedit));
        if (b("[data-tres]")) return results(tests.find(t => t.id === b("[data-tres]").dataset.tres));
        if (b("[data-tlabel]")) return label(tests.find(t => t.id === b("[data-tlabel]").dataset.tlabel));
        if (b("[data-tcopy]")) { const c = b("[data-tcopy]").dataset.tcopy; return navigator.clipboard?.writeText(c).then(() => P.toast(`Copied ${c}`), () => P.toast(c)); }
        const s = b("[data-tset]"); if (s) {
          const to = s.dataset.tset, t = tests.find(x => x.id === s.dataset.t);
          if (to === "cancelled" && !confirm(`Cancel "${t.title}"? Partners who joined will see it disappear.`)) return;
          const { error } = await db().from("ppu_tests").update({ status: to, updated_at: new Date().toISOString() }).eq("id", t.id);
          if (error) return P.toast(error.message); P.toast({ closed: "Joining closed", open: "Reopened", cancelled: "Test cancelled" }[to]); return refresh();
        }
        const d = b("[data-tdrop]"); if (d) {
          const [tid, pid] = d.dataset.tdrop.split("|"); if (!confirm(`Take ${pname(pid)} off this test?`)) return;
          const { error } = await db().from("ppu_test_members").delete().eq("test_id", tid).eq("partner_id", pid);
          if (error) return P.toast(error.message); P.toast("Removed"); return refresh();
        }
      });
      el.addEventListener("change", async e => {
        if (e.target.matches("[data-tmonth]")) { month = e.target.value; return draw(); }
        const p = e.target.closest("[data-tpaid]"); if (p) {
          const [tid, pid] = p.dataset.tpaid.split("|");
          const { error } = await db().from("ppu_test_members").update({ paid: p.checked }).eq("test_id", tid).eq("partner_id", pid);
          if (error) { p.checked = !p.checked; return P.toast(error.message); }
          const m = members.find(x => x.test_id === tid && x.partner_id === pid); if (m) m.paid = p.checked; draw();
        }
      }); }
    try { await refresh(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
  }
  window.PPUTestsOwner = { pane };
})();
