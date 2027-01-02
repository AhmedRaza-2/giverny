(() => {
  "use strict";
  const $ = (s, parent = document) => parent.querySelector(s);
  let state = { available: false, feedback: false, scores: {}, ranks: {}, selected: [] };
  let ready = false;
  const pending = new Set();
  const controls = () => document.querySelectorAll("[data-community-id]");
  const fmt = n => Number(n || 0).toLocaleString();
  let dialog = null;
  const update = next => {
    state = { scores: {}, ranks: {}, selected: [], ...next };
    ready = true;
    render();
    document.dispatchEvent(new CustomEvent("giverny-community-ready", { detail: { available: state.available } }));
  };
  async function request(body) {
    const r = await fetch("/api/community", {
      method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: { Accept: "application/json", ...(body ? {"Content-Type":"application/json"} : {}) },
      ...(body ? {body: JSON.stringify(body)} : {})
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "unknown");
    return data;
  }
  function render() {
    for (const el of controls()) {
      const id = el.dataset.communityId;
      el.hidden = !state.available;
      const s = state.selected.includes(id), count = state.scores[id] || 0, rank = state.ranks[id];
      const b = $("button",el);
      b.disabled = pending.size > 0;
      b.setAttribute("aria-pressed", String(s));
      b.setAttribute("aria-label", s ? "Remove your Giverny star" : "Give this skill a Giverny star");
      b.title = "Community votes on Giverny, separate from GitHub repository stars";
      $("span",b).textContent = fmt(count);
      const tag = $("[data-community-rank]",el);
      tag.hidden = !rank;
      tag.textContent = rank ? "#" + fmt(rank) : "";
      tag.title = "Community rank across Giverny skills (ties share a rank)";
    }
    const sort = $("#community-sort");
    if (sort) {
      sort.hidden = !state.available;
      if (!state.available) sort.value = "default";
    }
    const note = $("#community-note");
    if (note) {
      note.hidden = !ready;
      note.textContent = state.available
        ? "Giverny stars are community votes, not GitHub stars. Try a skill before voting; one vote per browser per skill."
        : "Community voting is not available yet.";
    }
    if (dialog) {
      const form = $("#community-feedback-form",dialog), fallback = $("#community-feedback-fallback",dialog);
      form.hidden = !state.feedback;
      $("#community-feedback-privacy",dialog).textContent = state.feedbackEmail
        ? "Your message is stored privately for the maintainer and forwarded by email. Don’t include passwords or other sensitive information."
        : "Your message is stored privately for the maintainer. Don’t include passwords or other sensitive information.";
      fallback.hidden = state.feedback;
    }
  }
  function mount() { render(); }
  function toast(msg) {
    let status = $("#community-status");
    if (!status) {
      status = document.createElement("p");
      status.id = "community-status"; status.className = "community-status";
      status.setAttribute("role","status"); status.setAttribute("aria-live","polite");
      document.body.append(status);
    }
    status.textContent = msg; status.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { status.hidden = true; },4000);
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-community-vote]");
    if (b) {
      e.preventDefault();
      const id = b.closest("[data-community-id]")?.dataset.communityId;
      if (!state.available || !id || pending.size) return;
      pending.add(id); render();
      const desired = !state.selected.includes(id);
      try {
        update(await request({ action:"vote", id, star:desired }));
        toast(desired ? "Thanks for your community star!" : "Your community star was removed.");
      } catch (error) {
        toast(error.message === "rate_limit" ? "Too many votes today. Try again tomorrow." : "Couldn’t update your star. Try again shortly.");
        // The write may have succeeded while its response failed. Refresh actual state.
        try { update(await request()); } catch {}
      } finally { pending.delete(id); render(); }
      return;
    }
    const f = e.target.closest("[data-feedback-open]");
    if (f) { e.preventDefault(); openFeedback(); }
  });
  async function openFeedback() {
    if (!ready) { try { update(await request()); } catch { update({available:false,feedback:false}); } }
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "gate community-dialog"; dialog.setAttribute("aria-labelledby","community-feedback-title");
      dialog.innerHTML = `<form method="dialog" class="gate-close-form"><button class="icon-btn" aria-label="Close feedback" value="close">×</button></form>
<h2 id="community-feedback-title">Share your feedback</h2>
<p class="gate-lede">What worked? What should Giverny do better?</p>
<form id="community-feedback-form" hidden>
<label>Category <select name="category"><option>Suggestion</option><option>Bug</option><option>Missing skill</option><option>Other</option></select></label>
<label>Your feedback <textarea name="message" placeholder="Tell us about your experience…" rows="5" minlength="10" maxlength="3000" required></textarea></label>
<div class="community-honeypot" aria-hidden="true"><label>Website<input name="website" autocomplete="off" tabindex="-1"></label></div>
<p class="gate-fine" id="community-feedback-privacy"></p>
<button type="submit" class="btn btn-primary btn-wide">Send feedback</button>
<p id="community-feedback-result" role="status" aria-live="polite"></p>
</form><div id="community-feedback-fallback">
<p>Direct email feedback isn’t enabled right now. You can message the maker privately on LinkedIn or open a public GitHub issue.</p>
<div class="community-feedback-links"><a class="btn" href="https://www.linkedin.com/in/ahmed-r-43b6a1266/" target="_blank" rel="noopener">Message on LinkedIn</a>
<a class="btn" href="https://github.com/AhmedRaza-2/giverny/issues/new" target="_blank" rel="noopener">Open a public issue</a></div></div>`;
      document.body.append(dialog);
      const form = $("#community-feedback-form",dialog);
      form.addEventListener("submit",async e => {
        e.preventDefault();
        if (!state.feedback) return;
        const data = new FormData(form), button = $("button[type=submit]",form), result = $("#community-feedback-result",form);
        button.disabled = true; result.textContent = "Sending…";
        try {
          const sent = await request({action:"feedback",category:data.get("category"),message:data.get("message"),website:data.get("website")});
          if (!sent.accepted) throw Error("not_accepted");
          form.reset(); result.textContent = sent.emailAccepted ? "Thanks! Your feedback was stored and accepted for email delivery." : "Thanks! Your feedback was stored in the private maintainer inbox.";
        } catch (err) {
          result.textContent = err.message === "rate_limit" ? "Feedback limit reached. Try tomorrow or message on LinkedIn." : "Couldn’t send feedback. Your text is still here; try again or message on LinkedIn.";
        } finally { button.disabled = false; }
      });
    }
    render(); dialog.showModal();
  }
  window.GivernyCommunity = { mount, available: () => state.available };
  if (controls().length || $("#community-sort")) request().then(update).catch(() => update({available:false, feedback:false}));
})();
