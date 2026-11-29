/* Patriot Peptides USA · Contact page form (Nov 28 2026). Sends to the ppu-contact edge function, which saves the message for the
   owner app (More → Messages), alerts the owners and emails them a copy they can reply to, and sends the customer a confirmation. */
(() => {
  const P = window.PST, $ = s => document.querySelector(s), t0 = Date.now();
  async function boot() {
    const f = $("[data-contact]"); if (!f) return;
    const msg = $("[data-cmsg]", f) || f.querySelector("[data-cmsg]"), say = (t, k) => { msg.textContent = t; msg.className = `status ${k || ""}`; };
    try { const u = await P.getUser(); if (u?.email && !f.email.value) f.email.value = u.email; const prof = u && (await P.client().from("customer_profiles").select("first_name,last_name").eq("user_id", u.id).maybeSingle()).data; if (prof && !f.name.value) f.name.value = [prof.first_name, prof.last_name].filter(Boolean).join(" "); } catch {}
    const q = new URLSearchParams(location.search); if (q.get("order")) { f.order_number.value = q.get("order").slice(0, 20); f.topic.value = "order"; }
    f.addEventListener("submit", async e => {
      e.preventDefault(); const b = f.querySelector("[type=submit]");
      if (!f.name.value.trim()) return say("Add your name.", "bad"), f.name.focus();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) return say("Check your email address.", "bad"), f.email.focus();
      if (f.message.value.trim().length < 2) return say("Write a message first.", "bad"), f.message.focus();
      b.disabled = true; b.textContent = "Sending…"; say("");
      try {
        const { data, error } = await P.client().functions.invoke("ppu-contact", { body: { name: f.name.value, email: f.email.value, topic: f.topic.value, order_number: f.order_number.value, message: f.message.value, website: f.website.value, elapsed_ms: Date.now() - t0 } });
        let err = data?.ok ? null : (data?.error || null); if (error && !err) { try { err = (await error.context.json()).error; } catch { err = "Couldn't send right now. Please email us instead."; } }
        if (err) throw new Error(err);
        f.innerHTML = `<div class="notice ok"><b>Message sent.</b> Thanks! We'll reply to ${P.esc(f.email.value)} soon, and a copy of your message is on its way to your inbox.</div>`;
      } catch (err) { say(err.message || "Couldn't send right now. Please email us instead.", "bad"); b.disabled = false; b.textContent = "Send message"; }
    });
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
