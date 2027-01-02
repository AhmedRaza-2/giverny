(() => {
  "use strict";

  const CFG = window.GIVERNY_CONFIG;
  const OWNER = CFG.owner;
  const REPO = CFG.repo;
  const OFFICIAL_DIR = "anthropics/claude-plugins-official";
  const IDEAS = ["Optimize my app", "Edit a video", "Write landing page copy", "Add login to my app", "Improve my SEO", "Make my site beautiful", "Find security bugs", "Make a pitch deck"];

  const $ = (s, el = document) => el.querySelector(s);
  const track = (name, props) => { try { window.giverny && window.giverny.track(name, props); } catch {} };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const params = new URLSearchParams(location.search);

  // Section and category names come from data/taxonomy.json (shared with the indexer and the search engine).
  let SECTIONS = [];
  const secLabel = {}, catLabel = {};
  const byId = new Map(); // every skill shown so far, for copy and details

  // Install commands are retrieved from the public reveal API.
  const shown = new Map();

  async function api(path) {
    let r;
    try { r = await fetch(path, { cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" } }); }
    catch { const e = new Error("network"); e.status = 0; throw e; }
    let body = null;
    try { body = await r.json(); } catch {}
    if (!r.ok) {
      const e = new Error((body && body.error) || (r.status === 404 ? "no_api" : "error"));
      e.status = r.status; e.body = body; throw e;
    }
    return body;
  }

  /* ---------------- formatting ---------------- */
  const fmtStars = n => n >= 1000 ? (n >= 100000 ? Math.round(n / 1000) : (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")) + "k" : String(n);
  const repoUrl = s => `https://github.com/${s.repo}${s.path ? "/tree/main/" + s.path : ""}`;

  /* ---------------- rendering ---------------- */
  const listEl = $("#list");
  const filtersEl = $("#filters");
  const tabsEl = $("#tabs");
  const qEl = $("#q");
  const PAGE = 40;
  const view = { sort: "default", tab: params.get("tab") || "all", cat: params.get("cat") || "all", results: [], total: 0, all: 0, repos: 0, facets: { sections: {}, cats: {} }, loading: false, error: null };
  let openId = null;

  const icon = {
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/></svg>',
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7"/></svg>',
    star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 .9l2.2 4.5 4.9.7-3.6 3.5.9 4.9L8 12.2l-4.4 2.3.9-4.9L.9 6.1l4.9-.7z"/></svg>'
  };
  const fmtNum = n => Number(n || 0).toLocaleString();
  const recent = d => d && (Date.now() - new Date(d + "T00:00:00").getTime()) < 14 * 864e5;

  function renderTabs() {
    const f = view.facets.sections || {};
    const all = Object.values(f).reduce((a, b) => a + b, 0);
    const tabs = [{ id: "all", label: "All", n: all }, ...SECTIONS.map(s => ({ id: s.id, label: s.label, n: f[s.id] || 0 }))];
    tabsEl.innerHTML = '<span class="tab-ink" id="tab-ink" aria-hidden="true"></span>' + tabs.map(t =>
      `<button class="tab" role="tab" type="button" data-tab="${t.id}" aria-selected="${t.id === view.tab}" style="--c: var(--c-${t.id})">${t.id === "all" ? "" : "<i></i>"}${esc(t.label)}<span class="n">${fmtNum(t.n)}</span></button>`).join("");
    moveInk(false);
  }
  function moveInk(animate) {
    const ink = $("#tab-ink"), cur = tabsEl.querySelector('[aria-selected="true"]');
    if (!ink || !cur) return;
    if (!animate) ink.style.transition = "none";
    ink.style.width = cur.offsetWidth + "px";
    ink.style.transform = `translateX(${cur.offsetLeft}px)`;
    if (!animate) requestAnimationFrame(() => { ink.style.transition = ""; });
  }
  window.addEventListener("resize", () => moveInk(false));

  function renderFilters() {
    if (view.tab === "all") { filtersEl.innerHTML = ""; filtersEl.hidden = true; return; }
    const sec = SECTIONS.find(s => s.id === view.tab);
    const counts = view.facets.cats || {};
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const chips = [{ id: "all", label: "Everything", n: total }, ...sec.cats.map(c => ({ id: c.id, label: c.label, n: counts[c.id] || 0 })).filter(c => c.n > 0 || c.id === view.cat)];
    filtersEl.hidden = false;
    filtersEl.innerHTML = chips.map(c =>
      `<button class="chip" type="button" data-cat="${c.id}" aria-pressed="${c.id === view.cat}" style="--c: var(--c-${view.tab})">${esc(c.label)} <span class="n">${fmtNum(c.n)}</span></button>`).join("");
  }

  function cmdBlock(text, label, kind, state) {
    const loading = state === "loading";
    return `<div class="cmd"><code class="${loading ? "loading" : ""}">${esc(text)}</code>` +
      (loading ? "" : `<button type="button" data-copy="${kind}" aria-label="Copy ${esc(label)}">Copy</button>`) + `</div>`;
  }

  function detailHtml(s) {
    const blocks = [];
    const title = s.kind === "file" ? "Download command" : "Install command";
    const r = shown.get(s.id);
    if (r && r.error) {
      blocks.push(`<p class="d-ask">Couldn’t load the install command just now. Close this row and open it again to retry.</p>`);
    } else if (!r) {
      blocks.push(`<div><h4>${title}</h4>${cmdBlock("Loading install command…", "command", "cmd", "loading")}</div>`);
    } else {
      blocks.push(`<div><h4>${title}</h4>${cmdBlock(r.cmd, "command", "cmd")}</div>`);
      if (r.slash) blocks.push(`<div><h4>Or inside Claude Code</h4>${cmdBlock(r.slash, "plugin commands", "slash")}</div>`);
      if (r.alt) blocks.push(`<div><h4>Alternative</h4>${cmdBlock(r.alt, "alternative command", "alt")}</div>`);
      if (r.note) blocks.push(`<p class="d-ask">${esc(r.note)}</p>`);
      blocks.push(`<p class="d-ask">Then try: <q>${esc(r.ask)}</q></p>`);
    }
    const where = [secLabel[s.section], catLabel[`${s.section}/${s.cat}`]].filter(Boolean).join(", ");
    blocks.push(`<p class="d-links"><a href="/skills/${encodeURIComponent(s.id)}">Skill page</a><a href="${repoUrl(s)}" target="_blank" rel="noopener">View on GitHub</a><span>${esc(where)}</span></p>`);
    return `<div class="row-detail" id="d-${s.id}">${blocks.join("")}</div>`;
  }

  function rowHtml(s) {
    const open = openId === s.id;
    const stars = s.repo === OFFICIAL_DIR
      ? `<span class="r-stars dir" title="Listed in Anthropic's official plugin directory">Official directory</span>`
      : `<span class="r-stars" title="${fmtNum(s.stars)} GitHub stars on ${esc(s.repo)}">${icon.star}${fmtStars(s.stars)}</span>`;
    const primary = `<button type="button" class="btn" data-act="prompt">${icon.copy}<span>Copy<span class="label-long"> prompt</span></span></button>`;
    const badges = [
      s.official ? '<span class="badge off" title="Made by the company behind the tool">Official</span>' : "",
      s.featured ? '<span class="badge pick" title="Hand-picked, with a checked install command">Pick</span>' : "",
      recent(s.added) ? '<span class="badge new" title="Added in the last two weeks">New</span>' : recent(s.updated) ? '<span class="badge upd" title="Changed by its author in the last two weeks">Updated</span>' : ""
    ].join("");
    return `<li class="row" data-id="${esc(s.id)}" style="--c: var(--c-${s.section})">
      <div class="row-head">
        <div class="r-name">
          <button type="button" class="r-title" aria-expanded="${open}" aria-controls="d-${esc(s.id)}"><span class="dot" aria-hidden="true"></span><span class="t">${esc(s.name)}</span></button>
          <div class="r-by"><span>${esc(s.by)}</span>${s.best ? '<span class="badge best">Best match</span>' : ""}${badges}</div>
        </div>
        <p class="r-desc">${esc(s.desc)}</p>
        <div class="r-score">${stars}<span class="community-controls" data-community-id="${esc(s.id)}" hidden><button type="button" class="community-star" data-community-vote aria-pressed="false" aria-label="Give this skill a Giverny star">${icon.star}<span>0</span><small>Giverny</small></button><small class="community-rank" data-community-rank hidden></small></span></div>
        <div class="r-act">${primary}</div>
      </div>${open ? detailHtml(s) : ""}
    </li>`;
  }

  function render() {
    listEl.innerHTML = view.results.map(rowHtml).join("");
    window.GivernyCommunity?.mount();
    if (freshList) { listEl.classList.remove("fresh"); void listEl.offsetWidth; listEl.classList.add("fresh"); freshList = false; }
    const q = qEl.value.trim();
    const where = view.tab === "all" ? "" : ` in ${secLabel[view.tab]}${view.cat !== "all" ? ", " + catLabel[`${view.tab}/${view.cat}`] : ""}`;
    const single = $("#result-line").dataset.single;
    if (single) { delete $("#result-line").dataset.single; $("#result-line").innerHTML = `Showing one skill. <a href="/" data-clear>See all ${fmtNum(view.all)}</a>`; }
    else $("#result-line").textContent = view.error ? "" : q
      ? `${fmtNum(view.total)} skills match “${q}”${where}. ${view.sort === "community" ? "Community stars first." : "Best matches first."}`
      : `${fmtNum(view.total)} skills${where}. ${view.sort === "community" ? "Community stars first." : "Picks first."}`;
    $("#empty").hidden = view.loading || view.error || view.results.length > 0;
    $("#empty-q").textContent = q;
    $("#more").hidden = view.results.length >= view.total || !view.results.length;
    if (openId && !shown.has(openId) && byId.has(openId)) loadDetail(openId);
    if (!openId) for (const [k, v] of shown) if (v.error) shown.delete(k);
  }

  let reqSeq = 0, freshList = false, deepSkill = params.get("skill");
  async function load(append) {
    const seq = ++reqSeq;
    const q = qEl.value.trim();
    const qs = new URLSearchParams({ q, section: view.tab, cat: view.cat, offset: append ? view.results.length : 0, limit: PAGE });
    if (view.sort === "community") qs.set("sort", "community");
    const wanted = !append && !q && deepSkill;
    if (wanted) { qs.set("id", deepSkill); deepSkill = null; }
    view.loading = true; listEl.classList.add("loading");
    try {
      const r = await fetch(`/api/search?${qs}`, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(r.status === 404 ? "no_api" : "error");
      const data = await r.json();
      if (seq !== reqSeq) return;
      if (view.sort === "community" && data.communitySort !== true) {
        view.sort = "default"; $("#community-sort").value = "default";
        if (append) { load(false); return; }
      }
      data.results.forEach(s => byId.set(s.id, s));
      view.results = append ? view.results.concat(data.results) : data.results;
      Object.assign(view, { total: data.total, all: data.all, repos: data.repos || view.repos, totals: data.totals || view.totals, facets: data.facets, error: null });
      if (!append) { openId = wanted && data.results[0] ? data.results[0].id : null; freshList = true; }
      if (wanted && data.results[0]) $("#result-line").dataset.single = "1";
    } catch (e) {
      if (seq !== reqSeq) return;
      view.error = e.message;
      view.results = [];
      $("#result-line").textContent = e.message === "no_api" ? "The skill index runs on the live site, giverny-two.vercel.app." : "Couldn’t load skills. Check your connection and try again.";
    } finally {
      if (seq === reqSeq) { view.loading = false; listEl.classList.remove("loading"); renderTabs(); renderFilters(); render(); renderMeta(); syncUrl(); field.update(); }
    }
  }

  function syncUrl() {
    const p = new URLSearchParams();
    if (qEl.value.trim()) p.set("q", qEl.value.trim());
    if (view.tab !== "all") p.set("tab", view.tab);
    if (view.cat !== "all") p.set("cat", view.cat);
    history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
  }

  let loadingId = null;
  async function loadDetail(id) {
    if (loadingId === id) return;
    loadingId = id;
    try {
      const r = await api(`/api/reveal?id=${encodeURIComponent(id)}`);
      shown.set(id, r);
    } catch (e) {
      shown.set(id, { error: true });
    } finally {
      loadingId = null;
      if (openId === id) render();
    }
  }

  let counted = false;
  function renderMeta() {
    if (!view.all || counted) return;
    counted = true;
    const el = $("#kicker"), target = view.all, repos = view.repos;
    const text = n => `${fmtNum(n)} Claude skills from ${fmtNum(repos)} repos, updated weekly`;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = text(target); return; }
    const t0 = performance.now(), dur = 1400;
    const tick = now => { const p = Math.min(1, (now - t0) / dur); el.textContent = text(Math.round(target * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  /* ---------------- copy (always asks the server first) ---------------- */
  const toastEl = $("#toast");
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove("show"), 3000);
  }
  async function writeText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch {}
      ta.remove(); return ok;
    }
  }
  function flash(btn, label) {
    const prev = btn.innerHTML;
    btn.classList.add("done");
    btn.innerHTML = btn.classList.contains("btn") ? `${icon.check}<span>${label}</span>` : label;
    setTimeout(() => { btn.classList.remove("done"); btn.innerHTML = prev; }, 1800);
  }

  const manual = $("#manual");
  function showManual(text) {
    $("#manual-text").value = text;
    manual.showModal();
    $("#manual-text").select();
  }
  $("#manual-copy").addEventListener("click", async () => {
    if (await writeText($("#manual-text").value)) { toast("Copied. Paste it into Claude Code."); manual.close(); track("copy_manual", {}); showSupport("manual"); }
    else $("#manual-text").select();
  });

  function copyError(e) {
    toast(e.message === "no_api" ? "Copying works on the live site, giverny-two.vercel.app." : "Couldn’t load the prompt. Check your connection and try again.");
  }

  // Ask for support only once per browser session, after a verified copy.
  const support = $("#support-card");
  const supportKey = "giverny.support_seen";
  let supportSeen = (() => { try { return sessionStorage.getItem(supportKey) === "1"; } catch { return false; } })();
  function showSupport(kind) {
    if (supportSeen) return;
    supportSeen = true;
    try { sessionStorage.setItem(supportKey, "1"); } catch {}
    support.hidden = false;
    track("support_prompt_shown", { kind });
  }
  function closeSupport() {
    support.hidden = true;
    track("support_prompt_dismissed", {});
  }
  $("#support-close").addEventListener("click", closeSupport);
  $("#support-skip").addEventListener("click", closeSupport);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !support.hidden) closeSupport();
  });

  const copyLabels = { prompt: "Prompt copied. Paste it into Claude Code.", cmd: "Command copied.", slash: "Plugin commands copied. Paste them into Claude Code.", alt: "Command copied." };

  async function copyFromServer(s, kind, btn) {
    btn.setAttribute("aria-busy", "true");
    const req = api(`/api/reveal?id=${encodeURIComponent(s.id)}`).then(r => {
      const text = r[kind];
      if (!text) throw Object.assign(new Error("error"), { status: 500 });
      return r;
    });
    req.catch(() => {}); // handled below
    // Write to the clipboard inside the click, with the text arriving from the server (needed by Safari).
    let copied = false;
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      try {
        const item = new ClipboardItem({ "text/plain": req.then(r => new Blob([r[kind]], { type: "text/plain" })) });
        await navigator.clipboard.write([item]);
        copied = true;
      } catch { /* fall back below */ }
    }
    let r;
    try { r = await req; }
    catch (e) { btn.removeAttribute("aria-busy"); copyError(e); return; }
    btn.removeAttribute("aria-busy");
    shown.set(s.id, r);
    if (!copied) copied = await writeText(r[kind]);
    if (!copied) { showManual(r[kind]); return; }
    flash(btn, "Copied");
    toast(copyLabels[kind]);
    track(kind === "prompt" ? "copy_prompt" : "copy_command", { skill: s.id, category: s.cat, kind, searched: !!qEl.value.trim() });
    showSupport(kind);
  }

  listEl.addEventListener("click", e => {
    const row = e.target.closest(".row");
    if (!row) return;
    const s = byId.get(row.dataset.id);
    if (!s) return;
    const title = e.target.closest(".r-title");
    if (title) {
      openId = openId === s.id ? null : s.id;
      if (openId) track("skill_open", { skill: s.id, category: s.cat });
      render();
      const t = listEl.querySelector(`.row[data-id="${s.id}"] .r-title`);
      if (t) t.focus({ preventScroll: true });
      return;
    }
    const act = e.target.closest("[data-act], [data-copy]");
    if (!act || act.getAttribute("aria-busy")) return;
    copyFromServer(s, act.dataset.act === "prompt" ? "prompt" : act.dataset.copy, act);
  });

  filtersEl.addEventListener("click", e => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    view.cat = chip.dataset.cat;
    track("filter", { section: view.tab, category: view.cat });
    load(false);
  });
  tabsEl.addEventListener("click", e => {
    const tab = e.target.closest(".tab");
    if (!tab || tab.dataset.tab === view.tab) return;
    view.tab = tab.dataset.tab; view.cat = "all";
    tabsEl.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", t === tab));
    moveInk(true);
    track("tab", { section: view.tab });
    load(false);
  });
  tabsEl.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = [...tabsEl.querySelectorAll(".tab")];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    next.click(); setTimeout(() => { const t = tabsEl.querySelector(`[data-tab="${next.dataset.tab}"]`); if (t) t.focus(); }, 250);
  });
  $("#more-btn").addEventListener("click", () => load(true));
  $("#community-sort").addEventListener("change", e => {
    view.sort = e.target.value === "community" && window.GivernyCommunity?.available() ? "community" : "default";
    load(false);
  });
  $("#search-form").addEventListener("submit", e => {
    e.preventDefault(); clearTimeout(qT); load(false);
    document.getElementById("directory").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  // The placeholder types out example requests until someone focuses the box.
  (function typer() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const base = "What do you want Claude to do?";
    const lines = ["optimize my React app", "edit a video with captions", "write landing page copy", "add login to my app", "find security bugs", "make a pitch deck"];
    let li = 0, ci = 0, dir = 1, wait = 1800;
    const step = () => {
      if (document.activeElement === qEl || qEl.value) { qEl.placeholder = base; return setTimeout(step, 1000); }
      const word = lines[li];
      if (wait > 0) { const w = wait; wait = 0; return setTimeout(step, w); }
      ci += dir;
      qEl.placeholder = "Try: " + word.slice(0, ci) + (dir > 0 ? "▍" : "");
      if (dir > 0 && ci >= word.length) { dir = -1; wait = 1600; }
      else if (dir < 0 && ci <= 0) { dir = 1; li = (li + 1) % lines.length; wait = 300; }
      setTimeout(step, dir > 0 ? 55 : 25);
    };
    setTimeout(step, 2200);
  })();
  $("#ideas").innerHTML = IDEAS.map(t => `<button type="button" class="idea">${esc(t)}</button>`).join("");
  $("#ideas").addEventListener("click", e => {
    const b = e.target.closest(".idea");
    if (!b) return;
    qEl.value = b.textContent;
    track("idea_click", { idea: b.textContent });
    load(false);
    document.getElementById("directory").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
  filtersEl.addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const chips = [...filtersEl.querySelectorAll(".chip")];
    const i = chips.indexOf(document.activeElement);
    if (i < 0) return;
    const next = chips[(i + (e.key === "ArrowRight" ? 1 : chips.length - 1)) % chips.length];
    next.click(); setTimeout(() => { const c = filtersEl.querySelector(`[data-cat="${next.dataset.cat}"]`); if (c) c.focus(); }, 250);
  });

  let qT, qTrackT;
  qEl.addEventListener("input", () => {
    clearTimeout(qT); qT = setTimeout(() => load(false), 220);
    clearTimeout(qTrackT);
    qTrackT = setTimeout(() => {
      const q = qEl.value.trim().toLowerCase();
      if (q.length >= 2) track("search", { query: q.slice(0, 60), results: view.total, tab: view.tab });
    }, 1200);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !/input|textarea/i.test(document.activeElement.tagName) && !$("#gate").open && !manual.open) {
      e.preventDefault(); qEl.focus();
    }
  });
  if (params.get("q")) qEl.value = params.get("q");

  /* ---------------- GitHub links ---------------- */
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href^='https://github.com']");
    if (!a) return;
    const row = a.closest(".row");
    track("github_click", { target: a.id || (row ? "skill_repo" : "link"), skill: row ? row.dataset.id : undefined });
  });
  const ownerUrl = `https://github.com/${OWNER}`;
  const repoHome = `https://github.com/${REPO}`;
  const submitUrl = `${repoHome}/issues/new?title=${encodeURIComponent("Add skill: ")}&body=${encodeURIComponent("Repo URL:\nInstall command:\nWhat it makes Claude do (one sentence):\n")}`;
  $("#star-btn").href = repoHome;
  $("#submit-link").href = submitUrl;
  $("#empty-submit").href = submitUrl;
  $("#foot-repo").href = repoHome;
  const footOwner = $("#foot-owner");
  footOwner.href = ownerUrl; footOwner.textContent = `Made by @${OWNER}`;
  (async function starCount() {
    const KEY = "giverny.stars";
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
    let n = cached && Date.now() - cached.t < 600000 ? cached.n : null;
    if (n == null) {
      try {
        const r = await fetch(`https://api.github.com/repos/${REPO}`);
        if (!r.ok) return;
        n = (await r.json()).stargazers_count;
        try { sessionStorage.setItem(KEY, JSON.stringify({ n, t: Date.now() })); } catch {}
      } catch { return; }
    }
    const el = $("#star-count");
    el.textContent = fmtStars(n); el.hidden = false;
  })();

  /* ---------------- the skill field: sampled category dots, lit by your search ---------------- */
  const field = (() => {
    const cv = $("#field"), labelsEl = $("#field-labels"), hero = cv.parentElement;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const COLOR = { design: "#FF5C8A", media: "#FFB020", coding: "#3DD6F5", marketing: "#34D399", productivity: "#9B87FF" };
    const WIDE = { design: [.115, .23], productivity: [.11, .55], media: [.13, .86], coding: [.885, .36], marketing: [.875, .81] };
    const TALL = { design: [.09, .12], productivity: [.91, .10], media: [.12, .92], coding: [.55, .98], marketing: [.92, .9] };
    let W = 0, H = 0, dpr = 1, ctx, dots = [], clusters = {}, totals = null, t0 = 0, raf = 0, visible = true, mx = 0, my = 0, built = false, lastFrame = 0;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    function size() {
      const r = hero.getBoundingClientRect();
      W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function build() {
      if (!totals) return;
      size();
      const tall = W < 760, A = tall ? TALL : WIDE;
      const sum = Object.values(totals).reduce((a, b) => a + b, 0);
      const cap = tall ? 620 : 2250, scale = Math.min(1, cap / sum);
      const k = Math.min(W, H) / (tall ? 105 : 150);
      dots = []; clusters = {}; seed = 7;
      for (const [sec, count] of Object.entries(totals)) {
        const n = Math.max(1, Math.round(count * scale)), R = Math.min(Math.sqrt(n) * k * (tall ? .75 : 1), tall ? Math.min(W * .19, 70) : Math.min(W * .145, H * .225));
        clusters[sec] = { x: A[sec][0] * W, y: A[sec][1] * H, R, n, count };
        for (let i = 0; i < n; i++) {
          const u = rnd(), r = R * Math.pow(u, .49), accent = rnd();
          dots.push({ sec, r, a: rnd() * Math.PI * 2, w: (.006 + rnd() * .022) * (rnd() < .5 ? -1 : 1) / (.7 + r / R),
            s: .55 + rnd() * 1.35, ring: accent > .972, mint: accent < .045, rank: rnd(), lit: 0, tl: 0, d: rnd() * .55 });
        }
      }
      dots.sort((a, b) => a.sec < b.sec ? -1 : 1);
      labels();
      built = true;
      if (!t0) t0 = performance.now();
      if (reduce) draw(performance.now() + 1e5); else if (!raf) loop();
    }
    function labels() {
      labelsEl.innerHTML = Object.entries(clusters).map(([sec, c]) =>
        `<button type="button" class="field-label" data-tab="${sec}" style="left:${c.x}px; top:${Math.max(24, c.y - c.R - 27)}px; --c:${COLOR[sec]}"><i></i>${esc(secLabel[sec] || sec)} <b data-n="${sec}">${fmtNum(c.count)}</b></button>`).join("");
      setTimeout(() => labelsEl.querySelectorAll(".field-label").forEach(l => l.classList.add("show")), reduce ? 0 : 1200);
    }
    function draw(now) {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      const searching = !!qEl.value.trim();
      for (const d of dots) {
        const c = clusters[d.sec];
        d.lit += (d.tl - d.lit) * (reduce ? 1 : .16);
        const intro = reduce ? 1 : Math.min(1, Math.max(0, (t - d.d) / 1.15));
        const e = 1 - Math.pow(1 - intro, 3), ang = d.a + (reduce ? 0 : d.w * t);
        const px = (mx * 6) * (.3 + d.r / (c.R + 1)), py = (my * 6) * (.3 + d.r / (c.R + 1));
        const tx = c.x + Math.cos(ang) * d.r + px, ty = c.y + Math.sin(ang) * d.r * .83 + py;
        const x = W / 2 + (tx - W / 2) * e, y = H / 2 + (ty - H / 2) * e;
        // Calm, rounded particles and a few larger outline bubbles. Preserve each
        // category's distinctive colour and use mint only as a sparse brand accent.
        const base = searching ? .075 : .18 + d.rank * .29;
        const alpha = Math.min(.92, (base + d.lit * .7) * intro);
        const color = d.mint ? "#B7FFAC" : COLOR[d.sec];
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, (d.ring ? d.s * 2.5 : d.s) * (1 + d.lit * .45), 0, Math.PI * 2);
        if (d.ring) { ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke(); }
        else { ctx.fillStyle = color; ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    }
    function loop() {
      raf = requestAnimationFrame(now => {
        raf = 0;
        if (visible && !document.hidden && now - lastFrame >= 33) { lastFrame = now; draw(now); }
        if (visible) loop();
      });
    }
    function update() {
      if (view.totals && !totals) { totals = view.totals; build(); }
      if (!built) return;
      const q = qEl.value.trim(), f = view.facets.sections || {};
      for (const [sec, c] of Object.entries(clusters)) {
        const m = q ? (f[sec] || 0) : 0;
        const frac = m ? Math.min(1, Math.max(m / c.count, 18 / c.n)) : 0;
        for (const d of dots) if (d.sec === sec) d.tl = d.rank < frac ? 1 : 0;
        const b = labelsEl.querySelector(`[data-n="${sec}"]`);
        if (b) b.textContent = q ? `${fmtNum(m)} match` : fmtNum(c.count);
      }
      if (reduce) draw(performance.now() + 1e5);
    }
    labelsEl.addEventListener("click", e => {
      const b = e.target.closest(".field-label");
      if (!b) return;
      const tab = tabsEl.querySelector(`[data-tab="${b.dataset.tab}"]`);
      if (tab) tab.click();
      document.getElementById("directory").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
    hero.addEventListener("pointermove", e => { const r = hero.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - .5; my = (e.clientY - r.top) / r.height - .5; });
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && built && !reduce && !raf) loop(); }).observe(hero);
    let rt;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (totals) { build(); update(); } }, 200); });
    return { update };
  })();

  /* ---------------- boot ---------------- */
  (async () => {
    try {
      const tax = await (await fetch("/data/taxonomy.json")).json();
      SECTIONS = tax.sections;
      SECTIONS.forEach(sec => { secLabel[sec.id] = sec.label; sec.cats.forEach(c => { catLabel[`${sec.id}/${c.id}`] = c.label; }); });
    } catch { /* labels fall back to ids */ }
    if (view.tab !== "all" && !SECTIONS.some(s => s.id === view.tab)) view.tab = "all";
    load(false);
  })();

})();
