/* Patriot Peptides USA · owner app stage 3 (v5.0), part 1: email blast (= customers.html + email-blast.js),
   catalog ads (= catalog-ads.html), and What's new. Same tables, buckets and edge function as his pages. */
(function () {
  "use strict";
  const P = window.PST, { $$, esc, money } = P;
  const sheet = (html, label) => { const w = P.sheet(html, { label }); w.classList.add("full"); return w; };
  const pick = (o, ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null && String(o[k]).trim() !== "") return o[k]; return ""; };
  const normEmail = v => String(v || "").trim().toLowerCase();
  const yes = v => v === true || ["true", "yes"].includes(String(v).toLowerCase());
  function subscription(p) { // = deriveSubscription
    if (yes(pick(p, ["marketing_opt_out", "email_opt_out", "newsletter_opt_out", "unsubscribe", "unsubscribed", "opted_out"]))) return "opted_out";
    if (yes(pick(p, ["marketing_opt_in", "email_opt_in", "newsletter_opt_in", "subscribed", "email_subscribed", "subscribe"]))) return "subscribed";
    return "unknown";
  }
  const daysSince = d => d ? Math.floor((Date.now() - new Date(d).getTime()) / 864e5) : null;

  /* ================= EMAIL BLAST ================= */
  let people = [];
  async function loadPeople() { // = loadCustomers + buildCustomerRows (only what the blast needs)
    const [pr, mc, od] = await Promise.all([P.client().from("customer_profiles").select("*"), P.client().from("manual_customers").select("*"), P.client().from("orders").select("*")]);
    if (pr.error) throw pr.error; if (mc.error) throw mc.error; if (od.error) throw od.error;
    const byEmail = new Map(), byId = new Map();
    (od.data || []).forEach(o => { const e = normEmail(pick(o, ["customer_email", "email", "billing_email"])), u = String(pick(o, ["user_id", "customer_id", "profile_id"])), t = Number(pick(o, ["total_amount", "grand_total", "order_total", "total", "amount"]) || 0), d = pick(o, ["created_at", "order_date", "placed_at", "updated_at"]), s = String(pick(o, ["status", "order_status"]) || "").toLowerCase();
      const add = (m, k) => { if (!k) return; const x = m.get(k) || { count: 0, spent: 0, last: null }; x.count++; if (!["cancelled", "canceled", "refunded", "void"].includes(s)) x.spent += t; if (d && (!x.last || new Date(d) > new Date(x.last))) x.last = d; m.set(k, x); };
      add(byEmail, e); add(byId, u); });
    const reg = new Set((pr.data || []).map(p => normEmail(p.email)).filter(Boolean));
    people = [...(pr.data || []), ...(mc.data || []).filter(p => !p.email || !reg.has(normEmail(p.email))).map(p => ({ ...p, _manual: true }))].map(p => {
      const email = normEmail(pick(p, ["email", "customer_email"])), uid = String(pick(p, ["user_id", "id", "customer_id", "profile_id"])), s = byEmail.get(email) || byId.get(uid) || { count: 0, spent: 0, last: null };
      const name = pick(p, ["full_name", "name"]) || [pick(p, ["first_name", "firstname", "given_name"]), pick(p, ["last_name", "lastname", "family_name"])].filter(Boolean).join(" ") || "Customer", sub = subscription(p);
      return { email, name, sub, eligible: sub === "subscribed" && !!email, count: s.count, spent: s.spent, last: s.last };
    });
  }
  const SEG = [["all", "Everyone subscribed", () => true], ["repeat", "Repeat", c => c.count >= 2], ["vip", "VIP", c => c.count >= 5 || c.spent >= 500], ["first", "First-time", c => c.count === 1],
    ["none", "No orders yet", c => c.count === 0], ["in60", "Quiet 60+ days", c => { const d = daysSince(c.last); return d !== null && d >= 60; }], ["in90", "Quiet 90+ days", c => { const d = daysSince(c.last); return d !== null && d >= 90; }]];
  async function callBlast(body) {
    const { data: { session } } = await P.client().auth.getSession(); if (!session?.access_token) throw new Error("Your session expired. Sign in again.");
    const r = await fetch(`${P.CFG.url}/functions/v1/send-email-blast`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || `Email service returned ${r.status}.`); return j;
  }
  /* ---- Dec 17 2026 (Jeff): weekly roundup + "Write it for me" (server/functions/ppu-weekly-roundup) ---- */
  async function callRoundup(body) {
    const { data: { session } } = await P.client().auth.getSession(); if (!session?.access_token) throw new Error("Your session expired. Sign in again.");
    const r = await fetch(`${P.CFG.url}/functions/v1/ppu-weekly-roundup`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || (r.status === 404 ? "The weekly roundup isn't installed yet." : `Roundup service returned ${r.status}.`)); return j;
  }
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], hr = h => `${(h % 12) || 12} ${h < 12 ? "AM" : "PM"}`;
  const when = iso => new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  let roundupCfg = null;
  async function roundupBox(box) {
    if (!box) return;
    let j; try { j = await callRoundup({ action: "status" }); } catch (e) { box.innerHTML = `<p class="muted small">Weekly roundup: ${esc(e.message)}</p>`; return; }
    const s = roundupCfg = j.settings, recent = j.recent || [], pend = recent.find(r => r.status === "pending"), last = recent.find(r => r.status === "sent");
    box.innerHTML = `<div class="gbox" style="margin:0 0 14px;padding:12px 14px"><p class="kick" style="margin:0 0 6px">Weekly roundup</p>
<label class="small" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" data-ron${s.enabled ? " checked" : ""} style="width:18px;height:18px;flex:none;margin-top:2px"><span>Every ${DAYS[s.send_dow]}: a preview comes to you at ${hr(s.preview_hour)}, then it goes to subscribers at ${hr(s.send_hour)} Pacific unless you skip it. Weeks with nothing new aren't sent.</span></label>
${pend ? `<p class="small" style="margin:8px 0 0"><b>This week's is ready:</b> “${esc(pend.content?.subject || "")}” goes out ${esc(when(pend.send_at))}. <button type="button" class="linkish" data-rskip="${esc(pend.id)}">Skip this week</button></p>` : ""}
${last ? `<p class="muted small" style="margin:6px 0 0">Last one went to ${last.sent_count} on ${esc(P.fmtDate(last.sent_at))}.</p>` : ""}
<label class="small" style="margin-top:10px">Discount code for the next roundup${pend ? " (after this week's)" : ""}<select data-rcode><option value="">No code this time</option>${(j.codes || []).map(c => `<option value="${esc(c.id)}"${c.id === s.next_discount_id ? " selected" : ""}>${esc(c.code)} · ${esc(c.off)}${c.first_order_only ? " · first order only" : ""}</option>`).join("")}</select></label>
<p class="muted small" style="margin:4px 0 0">Optional. It's featured once, then cleared. A week with a code goes out even if nothing else is new. Make codes on the Discounts page.</p></div>`;
    box.querySelector("[data-ron]").addEventListener("change", async e => { try { await callRoundup({ action: "set_enabled", enabled: e.target.checked }); P.toast(e.target.checked ? "Weekly roundup on" : "Weekly roundup off"); } catch (err) { e.target.checked = !e.target.checked; P.toast(err.message); } });
    box.querySelector("[data-rcode]").addEventListener("change", async e => { try { await callRoundup({ action: "set_discount", discount_id: e.target.value || null }); if (roundupCfg) roundupCfg.next_discount_id = e.target.value || null; P.toast(e.target.value ? "Code added to the next roundup" : "No code in the next roundup"); } catch (err) { P.toast(err.message); roundupBox(box); } });
    box.querySelector("[data-rskip]")?.addEventListener("click", async e => {
      if (!(await window.PSTOps.confirmSheet("Skip this week's roundup?", "It won't go out this week. Next week's is built as usual.", "Skip this week"))) return;
      try { const r = await callRoundup({ action: "skip", id: e.target.dataset.rskip }); P.toast(r.ok ? "Skipped this week" : "Too late, it already went out"); } catch (err) { P.toast(err.message); } roundupBox(box);
    });
  }
  async function blastPane(el) {
    el.innerHTML = `<p class="muted small">Loading customers…</p>`;
    try { await loadPeople(); } catch (e) { el.innerHTML = `<p class="notice err">${esc(e.message)}</p>`; return; }
    const elig = people.filter(c => c.eligible), uniq = [...new Map(elig.map(c => [c.email, c])).values()].sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email)));
    const out = people.filter(c => c.sub === "opted_out").length, unk = people.filter(c => c.sub === "unknown").length;
    let seg = "all", imageUrl = "";
    el.innerHTML = `<div data-rbox></div><div class="tiles otiles"><div class="tile"><small>Subscribed</small><b>${uniq.length}</b></div><div class="tile"><small>Opted out</small><b>${out}</b></div><div class="tile"><small>Never said</small><b>${unk}</b></div></div>
<p class="muted small">Only people who said yes to emails can be picked. Their name, your branding, the research note and an unsubscribe link are added for you.</p>
<form class="osheet bform" data-bf><button class="btn primary wide" type="button" data-bauto style="margin-bottom:6px">Write it for me</button><p class="muted small" style="margin:0 0 12px">Fills everything in from the last 7 days: new products, restocks, sales, lab results, and the discount code above if you picked one. Change anything before you send.</p><label>Subject<input name="subject" maxlength="140" placeholder="What they see in their inbox"></label>
<div class="pm2"><label>Small heading<input name="category" maxlength="80" value="Patriot Peptides USA Update"></label><label>Headline<input name="headline" maxlength="140" placeholder="Main headline"></label></div>
<label>Message<textarea name="message" rows="5" maxlength="3000" placeholder="Write the main message"></textarea></label>
<details class="omore"><summary>Feature box, button, picture (optional)</summary>
<div class="pm2"><label>Feature label<input name="feature_label" maxlength="80"></label><label>Feature title<input name="feature_title" maxlength="160"></label></div>
<label>Feature details<textarea name="feature_body" rows="3" maxlength="3000"></textarea></label>
<div class="pm2"><label>Button text<input name="button_text" maxlength="60" placeholder="Shop now"></label><label>Button link<input name="button_url" type="url" maxlength="500" placeholder="https://www.patriotpeptides-usa.com/catalog.html"></label></div>
<label>Picture (up to 5 MB)<input name="img" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><p class="muted small" data-bimg></p>
<label>Closing note<textarea name="final_note" rows="2" maxlength="1200"></textarea></label></details>
<p class="kick" style="margin:10px 0 4px">Send to</p><div class="chips" data-bseg>${SEG.map(([k, l]) => `<button type="button" class="chip${k === "all" ? " on" : ""}" data-sg="${k}">${l}</button>`).join("")}</div>
<input class="psearch" type="search" data-bq placeholder="Search name or email" aria-label="Search recipients"><div class="austools"><span class="muted small" data-bn></span><button type="button" class="linkish" data-bsv>Select shown</button><button type="button" class="linkish" data-bcv>Clear shown</button></div>
<div class="aulist" data-bl></div>
<div class="obar"><button class="btn ghost wide" type="button" data-bpv>Preview</button><button class="btn primary wide" type="button" data-bsend>Send</button></div><p class="status" data-bs role="status"></p>
<iframe class="eframe" data-bfr title="Email preview" hidden></iframe></form>`;
    const f = el.querySelector("[data-bf]"), st = f.querySelector("[data-bs]"), list = f.querySelector("[data-bl]");
    list.innerHTML = uniq.map(c => `<label class="aurow" data-bk="${esc(`${c.name} ${c.email}`.toLowerCase())}" data-bsg="${SEG.filter(s => s[2](c)).map(s => s[0]).join(" ")}"><input type="checkbox" value="${esc(c.email)}" checked><span><b>${esc(c.name)}</b><small>${esc(c.email)} · ${c.count} order${c.count === 1 ? "" : "s"}${c.last ? ` · last ${P.fmtDate(c.last)}` : ""}</small></span></label>`).join("") || `<p class="muted small" style="padding:10px">No subscribed customers yet.</p>`;
    const inSeg = r => r.dataset.bsg.split(" ").includes(seg), chosen = () => $$(".aurow", list).filter(r => inSeg(r) && r.querySelector("input").checked).map(r => r.querySelector("input").value);
    const count = () => { const all = $$(".aurow", list).filter(inSeg).length, n = chosen().length; f.querySelector("[data-bn]").textContent = `${n} of ${all} will get it`; f.querySelector("[data-bsend]").textContent = n ? `Send to ${n}` : "Send"; return n; };
    const filter = () => { const q = f.querySelector("[data-bq]").value.trim().toLowerCase(); $$(".aurow", list).forEach(r => r.hidden = !inSeg(r) || (!!q && !r.dataset.bk.includes(q))); };
    const body = prev => { const g = n => String(f[n].value || "").trim(); return { preview_only: prev, recipients: chosen(), subject: g("subject"), category: g("category"), headline: g("headline"), message: g("message"), feature_label: g("feature_label"), feature_title: g("feature_title"), feature_body: g("feature_body"), button_text: g("button_text"), button_url: g("button_url"), final_note: g("final_note"), image_url: imageUrl }; };
    const check = (d, need) => { if (!d.subject) return "Add a subject."; if (!d.headline) return "Add a headline."; if (!d.message) return "Write the message."; if (need && !d.recipients.length) return "Pick at least one person."; if (!!d.button_text !== !!d.button_url) return "Fill in both the button text and link, or leave both blank."; return ""; };
    const preview = async () => { const d = body(true), m = check(d, false); if (m) { st.textContent = m; return false; } st.textContent = "Building preview…";
      try { const r = await callBlast(d); const fr = f.querySelector("[data-bfr]"); fr.hidden = false; fr.srcdoc = r.preview?.html || ""; st.textContent = "Preview below. This is what each person gets, with their own name."; return true; } catch (e) { st.textContent = e.message; return false; } };
    count();
    roundupBox(el.querySelector("[data-rbox]"));
    f.querySelector("[data-bauto]").addEventListener("click", async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = "Writing…"; st.textContent = "";
      try {
        const r = await callRoundup({ action: "draft", discount_id: roundupCfg?.next_discount_id || null }), c = r.content || {};
        ["subject", "category", "headline", "message", "feature_label", "feature_title", "feature_body", "button_text", "button_url", "final_note"].forEach(k => { if (f[k]) f[k].value = c[k] || ""; });
        if (c.feature_title || c.feature_body) f.querySelector("details.omore").open = true;
        /* Dec 18 2026 (Jeff): attach the promoted product's picture */
        if (c.image_url) { imageUrl = c.image_url; f.img.value = ""; f.querySelector("[data-bimg]").innerHTML = `Added: picture of ${esc(c.image_alt || "the product")} · <button type="button" class="linkish" data-bix>Remove</button>`; f.querySelector("details.omore").open = true; }
        st.textContent = r.news ? "Filled in from the last 7 days. Change anything you like, then Preview." : "Nothing new in the last 7 days, so this is a general note. Edit it, or pick a discount code above.";
        f.subject.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (err) { st.textContent = err.message; }
      b.disabled = false; b.textContent = "Write it for me";
    });
    f.addEventListener("input", e => { if (e.target.matches("[data-bq]")) { filter(); count(); } });
    f.addEventListener("change", async e => {
      if (e.target.closest("[data-bl]")) { count(); return; }
      if (e.target.name === "img") { const file = e.target.files?.[0], info = f.querySelector("[data-bimg]"); if (!file) return;
        if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > 5242880) { e.target.value = ""; info.textContent = "Pick a PNG, JPEG, WebP or GIF under 5 MB."; return; }
        info.textContent = "Uploading…";
        try { const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(file); });
          const r = await callBlast({ action: "upload_image", image_type: file.type, image_base64: b64 }); if (!r.image_url) throw new Error("Upload didn't return a picture link."); imageUrl = r.image_url; info.innerHTML = `Added: ${esc(file.name)} · <button type="button" class="linkish" data-bix>Remove</button>`; }
        catch (err) { e.target.value = ""; info.textContent = err.message; } }
    });
    f.addEventListener("click", async e => {
      const sg = e.target.closest("[data-sg]"); if (sg) { seg = sg.dataset.sg; $$("[data-sg]", f).forEach(b => b.classList.toggle("on", b === sg)); filter(); count(); return; }
      if (e.target.closest("[data-bsv]")) { $$(".aurow:not([hidden]) input", list).forEach(i => i.checked = true); count(); return; }
      if (e.target.closest("[data-bcv]")) { $$(".aurow:not([hidden]) input", list).forEach(i => i.checked = false); count(); return; }
      if (e.target.closest("[data-bix]")) { imageUrl = ""; f.img.value = ""; f.querySelector("[data-bimg]").textContent = ""; return; }
      if (e.target.closest("[data-bpv]")) { preview(); return; }
      if (e.target.closest("[data-bsend]")) {
        const d = body(false), m = check(d, true); if (m) { st.textContent = m; return; }
        if (!(await preview())) return;
        const ok = await window.PSTOps.confirmSheet(`Send to ${d.recipients.length} ${d.recipients.length === 1 ? "person" : "people"}?`, `<b>${esc(d.subject)}</b><br><br>This can't be unsent. Anyone who unsubscribed since this list loaded is skipped automatically.`, `Send to ${d.recipients.length}`);
        if (!ok) { P.toast("Not sent"); return; }
        P.toast("Sending…");
        try { const r = await callBlast(d); const x = Number(r.excluded_count || 0); P.toast(`Sent to ${r.sent_count}${x ? ` · ${x} skipped (unsubscribed)` : ""}`); blastPane(el); }
        catch (err) { P.toast(err.message); }
      }
    });
  }

  /* ================= CATALOG ADS (= catalog-ads.html) ================= */
  const BUCKET = "catalog-carousel";
  async function adsPane(el) {
    el.innerHTML = `<p class="muted small">Loading…</p>`;
    const { data, error } = await P.client().from("catalog_carousel_ads").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true });
    if (error) { el.innerHTML = `<p class="notice err">${esc(error.message)}</p>`; return; }
    const ads = data || [], url = a => P.client().storage.from(BUCKET).getPublicUrl(a.image_path).data.publicUrl;
    el.innerHTML = `<p class="muted small">The picture carousel on the shop. ${ads.filter(a => a.is_active).length} showing. They rotate in the order below.</p>
<form class="adup" data-adf><label class="btn primary wide adpick">+ Add a picture<input type="file" name="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></label><input name="title" maxlength="120" placeholder="Title (optional)" aria-label="Ad title"><p class="status" data-ads role="status"></p></form>
<div class="adlist">${ads.map((a, i) => `<article class="adcard${a.is_active ? "" : " off"}"><img src="${esc(url(a))}" alt="${esc(a.title || "Ad")}" loading="lazy"><div class="adrow"><b>${esc(a.title || "Untitled")}</b>
<span class="adctl"><button type="button" class="ibtn" data-adup="${a.id}" aria-label="Move up"${i ? "" : " disabled"}>↑</button><button type="button" class="ibtn" data-addn="${a.id}" aria-label="Move down"${i < ads.length - 1 ? "" : " disabled"}>↓</button>
<label class="toggle"><input type="checkbox" data-adon="${a.id}"${a.is_active ? " checked" : ""}> Showing</label><button type="button" class="linkish" data-adx="${a.id}">Remove</button></span></div></article>`).join("") || `<p class="muted small">No pictures yet.</p>`}</div>`;
    const st = el.querySelector("[data-ads]"), f = el.querySelector("[data-adf]");
    f.file.addEventListener("change", async () => { const file = f.file.files[0]; if (!file) return; // = uploadForm submit
      if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 10485760) { st.textContent = "Pick a JPG, PNG, WebP or GIF under 10 MB."; f.file.value = ""; return; }
      st.textContent = "Uploading…"; const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[file.type], path = crypto.randomUUID() + "." + ext;
      const up = await P.client().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false }); if (up.error) { st.textContent = up.error.message; return; }
      const { error: e2 } = await P.client().from("catalog_carousel_ads").insert({ image_path: path, title: f.title.value.trim() || file.name, sort_order: ads.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0) + 1, is_active: true });
      if (e2) { await P.client().storage.from(BUCKET).remove([path]); st.textContent = e2.message; return; }
      P.toast("Picture added and showing"); adsPane(el); });
    el.onclick = async e => {
      const mv = e.target.closest("[data-adup],[data-addn]"); if (mv) { // swap sort_order with the neighbor (his page: type a number)
        const id = mv.dataset.adup || mv.dataset.addn, i = ads.findIndex(a => a.id === id), j = mv.dataset.adup ? i - 1 : i + 1, A = ads[i], B = ads[j]; if (!B) return;
        const ordered = ads.map(a => a.id); [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
        const res = await Promise.all(ordered.map((aid, k) => ads.find(a => a.id === aid).sort_order === k + 1 ? { error: null } : P.client().from("catalog_carousel_ads").update({ sort_order: k + 1 }).eq("id", aid)));
        const bad = res.find(r => r.error); if (bad) { P.toast(bad.error.message); } adsPane(el); void A; return; }
      const x = e.target.closest("[data-adx]"); if (x) { const a = ads.find(v => v.id === x.dataset.adx);
        if (!(await window.PSTOps.confirmSheet("Remove this picture?", "It comes off the shop and the file is deleted.", "Remove", true))) return;
        const { error } = await P.client().from("catalog_carousel_ads").delete().eq("id", a.id); if (error) { P.toast(error.message); return; }
        const { error: fe } = await P.client().storage.from(BUCKET).remove([a.image_path]); P.toast(fe ? "Removed from the shop; the file itself couldn't be deleted" : "Picture removed"); adsPane(el); }
    };
    el.onchange = async e => { const t = e.target.closest("[data-adon]"); if (!t) return;
      const { error } = await P.client().from("catalog_carousel_ads").update({ is_active: t.checked }).eq("id", t.dataset.adon); P.toast(error ? error.message : t.checked ? "Showing" : "Hidden"); if (error) t.checked = !t.checked; adsPane(el); };
  }

  /* ================= WHAT'S NEW ================= */
  const L = (t, h) => ({ t, h });
  const RELEASES = [
    { v: "1.5", d: "Oct 28, 2026", title: "Old customers moved over, easier sign-in, COA preview", items: [
      L("Your old website's customers are here (39 people, 27 past orders). They sign in with an emailed code, no password", "#customers"),
      L("Customers sign in with a 6-digit email code. No password to forget", ""),
      L("COA badge on every product with a lab report: hover to preview it, tap on a phone to open it", ""),
      L("Shop | Owner switch at the top, to flip between your shop and this app", ""),
      L("Arrange More your way: drag the handle on any card", "#more"),
      L("Print or save a purchase order as a PDF", "#stock"),
      L("Live deals show on the home page and product pages", "#promos")] },
    { v: "1.4", d: "Oct 27, 2026", title: "Wholesale picks and light mode", items: [
      L("Products → Wholesale: choose up to 4 products to sell as 10-vial kits, set each kit's price, flip it on or off", "#products"),
      L("Stock never runs out: you don't track inventory, so every product and kit can always be bought"),
      L("Light or dark: tap the sun/moon at the top of the app. Shoppers get the same switch on the website")
    ] },
    { v: "1.3", d: "Oct 27, 2026", title: "Other payment method", items: [
      L("Pick the 5 products in the home page spotlight: Products, open one, Home page spotlight. Spot 1 is the big card", "#products"),
      L("Shipped orders show whether the shipped email went out, with Send shipped email (or Resend) right on the order"),
      L("After you record a shipment, the email asks Send to customer or Not now, and the result says if it was sent"),
      L("Turn on Other payment method for a customer: Customers, open them, flip the switch. Only you can turn it on", "#customers"),
      L("Their checkout picks Other method for them, and their emails say a Patriot team member will contact them for payment"),
      L("No 24-hour hold on those orders. When they've paid, Mark paid like any other order"),
      L("You can also pick Other method on orders you create, and when you mark an order paid")
    ] },
    { v: "1.2", d: "Oct 26, 2026", title: "Updates install themselves", items: [
      L("The app now updates on its own, no tapping Update. If you're in the middle of something, it waits until you're done"),
      L("Opening the app or coming back to it checks for the newest version right away"),
      L("Compare suppliers is under More: every supplier's price side by side, then one-tap purchase orders", "#compare")
    ] },
    { v: "1.1", d: "Oct 26, 2026", title: "Compare suppliers", items: [
      L("Every product with each supplier's 10-vial kit price side by side, the cheapest one marked", "#compare"),
      L("See your margin on each supplier at today's shop price, colour coded, with filters for running low, margin under 85% and no supplier"),
      L("Tick products, pick a supplier, set kits, and tap PO to open a purchase order already filled in, one per supplier", "#compare"),
      L("Your 5 suppliers' price lists are loaded in: Box, Catherin, Chinaman, Cousin Jason and Sophia"),
      L("Build-A-Kit with drag and drop, the Wholesale page, and pull down to refresh are live")
    ] },
    { v: "1.0", d: "Oct 26, 2026", title: "Welcome to your owner app", items: [
      L("Orders: mark paid, packed, shipped and delivered from your phone; customers get an email and an alert at each step", "#orders"),
      L("Payments: Venmo and Cash App, matched to the order by number", "#orders"),
      L("Stock: count and receive inventory with an audit trail; the shop updates instantly", "#stock"),
      L("Products: prices, sale tags, photos, lab reports and what shows on the home page", "#products"),
      L("Customers: look anyone up by name, PP-C number, phone or email; store credit and notes", "#customers"),
      L("Build-A-Kit page for customers: drag any 3 vials (5% off) or 5 vials (10% off) into a kit", ""),
      L("Wholesale page: your 10-vial kits plus the bulk quote form", ""),
      L("Kit savings run automatically: 3 vials 5%, 5 vials 10%", ""),
      L("Take the tour: a two-minute walkthrough of every screen (More → Take the tour)", "#more"),
      L("Pull down from the top of any screen to refresh (it also picks up app updates)", ""),
      L("Shop button, top right: see the site the way customers do; the Owner app chip brings you straight back", ""),
      L("Report a problem from the app with screenshots; fixes arrive as updates you approve here", "#help") ] },
  ];
  const NEXT = ["Text alerts to customers when an order ships (optional, if you turn texts on)", "Running-low reminders by email, not just phone alerts", "Sales and product reports you can download"];
  const SEEN = "pst-owner-seen";
  const unseen = () => { try { return localStorage.getItem(SEEN) !== RELEASES[0].v; } catch { return false; } };
  function whatsNew(el) {
    try { localStorage.setItem(SEEN, RELEASES[0].v); } catch { /* private mode */ }
    el.innerHTML = `${RELEASES.map((r, i) => `<article class="wncard${i ? "" : " now"}"><div class="wnhd"><span class="opill ${i ? "pend" : "ok"}">v${r.v}</span><small class="muted">${r.d}</small></div><h2 class="serif">${esc(r.title)}</h2>
<ul class="wnlist">${r.items.map(x => `<li>${x.h ? `<a href="owner.html${x.h}">${esc(x.t)}</a>` : esc(x.t)}</li>`).join("")}</ul></article>`).join("")}
<article class="wncard"><h2 class="serif">Coming next</h2><ul class="wnlist">${NEXT.map(t => `<li>${esc(t)}</li>`).join("")}</ul></article>`;
  }

  window.PSTOps4 = { blastPane, adsPane, whatsNew, unseen, RELEASES, money };
})();
