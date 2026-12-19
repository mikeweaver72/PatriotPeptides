/* Patriot Peptides USA · wholesale application (Dec 18 2026). Signed-in businesses apply (ppu_wholesale_apply);
   Jeff approves or declines in the owner app (Partners → Applications), which makes their partner account. */
(() => {
  const P = window.PST; if (!P) return;
  const esc = P.esc, $ = s => document.querySelector(s);
  const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
  async function run() {
    const box = $("[data-wsa]"); if (!box) return;
    const user = await P.getUser().catch(() => null);
    if (!user) { box.innerHTML = `<div class="notice"><p><b>Sign in or create an account first.</b> Your wholesale account is tied to the email you sign in with.</p><a class="btn primary" href="login.html?redirect=${encodeURIComponent("wholesale-apply.html")}">Sign in to apply</a></div>`; return; }
    const partner = await P.client().rpc("ppu_my_partner").then(r => r.data, () => null);
    if (partner && partner.has_prices) { box.innerHTML = `<div class="notice ok"><p>You already have a wholesale account.</p><a class="btn primary" href="vendor.html">Open my partner page</a></div>`; return; }
    const mine = await P.client().rpc("ppu_wholesale_mine").then(r => r.data, () => null);
    if (mine && mine.status === "pending") { box.innerHTML = `<div class="notice"><p><b>Your application for ${esc(mine.business_name)} is in.</b> Jeff reviews every application by hand and will get back to you, usually within 2 business days.</p></div>`; return; }
    const prof = await P.getProfile(user).catch(() => null) || {};
    box.innerHTML = `${mine && mine.status === "declined" ? `<p class="notice err">Your last application wasn't approved. You're welcome to apply again with more detail, or <a href="contact.html">contact us</a>.</p>` : ""}
<form class="osheet" data-wsaf style="display:grid;gap:12px">
<label>Business name<input name="business_name" required maxlength="120" autocomplete="organization"></label>
<label>Your name<input name="contact_name" required maxlength="120" value="${esc([prof.first_name, prof.last_name].filter(Boolean).join(" "))}" autocomplete="name"></label>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label>Phone<input name="phone" type="tel" maxlength="40" value="${esc(prof.phone || "")}" autocomplete="tel"></label>
<label>State<select name="state"><option value="">Choose…</option>${STATES.map(s => `<option${(prof.shipping_state || "") === s ? " selected" : ""}>${s}</option>`).join("")}</select></label></div>
<label>Website or social page (optional)<input name="website" maxlength="200" placeholder="https://"></label>
<label>What kind of business?<select name="business_type"><option>Online research supply store</option><option>Retail or local reseller</option><option>Research lab or university</option><option>Clinic research program</option><option>Other</option></select></label>
<label>How much do you expect to order each month?<select name="monthly_volume"><option>5 to 10 kits</option><option>10 to 25 kits</option><option>25+ kits</option><option>$1,000 to $5,000</option><option>$5,000+</option></select></label>
<label>Which products are you most interested in?<input name="interests" maxlength="500" placeholder="e.g. PP-2-TZ, PP-3-RT, PP-BPC-157"></label>
<label>Anything else we should know? (optional)<textarea name="notes" rows="3" maxlength="1000"></textarea></label>
<label style="display:flex;gap:10px;align-items:flex-start;font-size:14px"><input type="checkbox" name="agrees_ruo" required style="margin-top:4px"><span>I understand every product is sold for <b>research use only</b>, not for human or veterinary use. If I resell, I will keep research-use-only labeling and will not make health or treatment claims.</span></label>
<button class="btn primary wide" type="submit">Send my application</button><p class="status" role="status" data-wsast></p></form>`;
    box.querySelector("[data-wsaf]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target, st = f.querySelector("[data-wsast]"), btn = f.querySelector("button[type=submit]");
      const p = Object.fromEntries(["business_name", "contact_name", "phone", "state", "website", "business_type", "monthly_volume", "interests", "notes"].map(k => [k, f[k].value.trim()]));
      p.agrees_ruo = f.agrees_ruo.checked; btn.disabled = true; st.textContent = "Sending…"; st.className = "status";
      const r = await P.client().rpc("ppu_wholesale_apply", { p });
      if (r.error) { st.textContent = r.error.message; st.className = "status bad"; btn.disabled = false; return; }
      box.innerHTML = `<div class="notice ok"><p><b>Thanks, your application is in.</b> Jeff reviews every one by hand and will get back to you, usually within 2 business days. Once approved, your partner page shows your wholesale pricing.</p><a class="btn ghost" href="catalog.html">Browse the collection</a></div>`;
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
