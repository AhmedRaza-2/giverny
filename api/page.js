// Server-rendered, crawlable pages: /claude-skills, /claude-skills/:section, /claude-skills/:section/:cat, /skills/:id.
// Real HTML with titles, descriptions, structured data and internal links, so search engines and AI answer
// engines (which often don't run JavaScript) can read and cite every skill. Cached at the edge.
import { SKILLS } from "./_skills.js";
import { search } from "./_search.js";
import { query } from "./_lib.js";
import { guidesHub, guidePage, updatesPage } from "./_guides.js";
import {
  SITE, SECTIONS, SEC_SLUG, SLUG_SEC, SEC_TITLE, SEC_INTRO, COLOR, PAGE_SIZE, GUIDES, url, slug, catSlug, section, catOf,
  esc, fmt, layout, crumbs, faqLd
} from "./_seo.js";

const byId = new Map(SKILLS.map(s => [s.id, s]));
const repoUrl = s => `https://github.com/${s.repo}${s.path ? "/tree/main/" + s.path : ""}`;
const starTxt = s => s.repo === "anthropics/claude-plugins-official" ? "Official plugin directory" : `★ ${fmt(s.stars)}`;
const card = s => `<li><a class="card" href="/skills/${esc(s.id)}" style="--c:${COLOR[s.section]}"><b>${esc(s.name)}</b><small>${esc(s.by)} · ${esc(starTxt(s))}</small><span>${esc(s.desc)}</span></a></li>`;
const itemList = (items, name) => ({ "@type": "ItemList", name, numberOfItems: items.length, itemListElement: items.map((s, i) => ({ "@type": "ListItem", position: i + 1, url: url.skill(s.id), name: s.name })) });
const counts = {};
for (const s of SKILLS) { counts[s.section] = (counts[s.section] || 0) + 1; counts[`${s.section}/${s.cat}`] = (counts[`${s.section}/${s.cat}`] || 0) + 1; }
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
const listNames = arr => arr.length > 1 ? arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1] : arr[0] || "";

function send(res, status, html, cache = true) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", cache ? "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800" : "no-store");
  res.end(html);
}

function notFound(res) {
  return send(res, 404, layout({
    title: "Skill not found | Giverny", description: "This Claude skill isn't in the directory.", canonical: `${SITE}/claude-skills`, noindex: true,
    body: `<div class="page-head"><h1>That skill isn’t here</h1><p>It may have been renamed or removed by its author.</p><div class="page-actions"><a class="btn" href="/claude-skills">Browse all Claude skills</a><a class="btn ghost" href="/">Search</a></div></div>`
  }), false);
}

function hub(res) {
  const total = SKILLS.length;
  const picks = search({ limit: 24 }).results;
  const secs = SECTIONS.map(s => `<li><a href="${url.section(s.id)}" style="--c:${COLOR[s.id]}"><span>${esc(SEC_TITLE[s.id])}</span><small>${fmt(counts[s.id])}</small></a></li>`).join("");
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><span>Claude skills</span></nav>
<div class="page-head"><h1>Claude Skills Directory</h1>
<p>Giverny is an independent, searchable catalog of ${fmt(total)} Claude Code skills and Agent Skills (SKILL.md) from public GitHub repositories. Browse by task, compare sources, and copy install prompts for free without signing in.</p>
<div class="page-actions"><a class="btn" href="/">Search all skills</a><a class="btn ghost" href="/guides">Read skill guides</a><a class="btn ghost" href="/updates">Latest updates</a></div></div>
<ul class="sec-grid">${secs}</ul>
<div class="prose"><h2>What are Claude skills?</h2>
<p>Claude skills are folders of instructions, scripts and resources that Claude loads when a task needs them. Each one has a <code>SKILL.md</code> file with a name and a description. Claude reads the description, and when your request matches, it loads the full instructions, so a skill can teach Claude specialist work like distinctive UI design, video editing, security audits or SEO.</p>
<h2>Where can I find Claude Code skills in one place?</h2><p>Use Giverny to explore public Agent Skills by name or category. The catalog is refreshed weekly but does not include every private or unpublished skill. If you are starting out, see the <a href="/guides/best-claude-code-skills-2027">best Claude Code skills in 2027</a> and <a href="/guides/how-to-install-claude-code-skills">how to install skills</a> guides. Agent Skills can be portable across tools, but commands, permissions and integrations differ; inspect the source before installing.</p><h2>Editor’s picks</h2></div>
<ul class="cards">${picks.map(card).join("")}</ul>
${SECTIONS.map(s => `<div class="prose"><h2><a href="${url.section(s.id)}">${esc(SEC_TITLE[s.id])}</a></h2><p>${esc(SEC_INTRO[s.id])}</p></div>
<ul class="sec-grid">${s.cats.filter(c => counts[`${s.id}/${c.id}`]).map(c => `<li><a href="${url.cat(s.id, c.id)}" style="--c:${COLOR[s.id]}"><span>${esc(c.label)}</span><small>${fmt(counts[`${s.id}/${c.id}`])}</small></a></li>`).join("")}</ul>`).join("")}`;
  send(res, 200, layout({
    title: `Claude Skills Directory: ${fmt(total)} Claude Code Skills by Category | Giverny`,
    description: `Search ${fmt(total)} Claude Code and Agent Skills from public GitHub repositories. Explore software development, design, marketing and more; copy install prompts for free.`,
    canonical: url.hub(), body,
    ld: [{ "@type": "CollectionPage", name: "Claude Skills Directory", url: url.hub(), isPartOf: { "@id": `${SITE}/#website` } }, itemList(picks, "Editor’s picks"), crumbs([{ name: "Home", url: url.home() }, { name: "Claude skills", url: url.hub() }])]
  }));
}

function sectionPage(res, sec) {
  const s = section(sec);
  const top = search({ section: sec, limit: 48 }).results;
  const best = top.slice(0, 3).map(x => x.name);
  const qas = [
    [`What are the best Claude skills for ${lower(s.label)}?`, `Popular picks are ${listNames(best)}. Giverny lists ${fmt(counts[sec])} ${lower(s.label)} skills for Claude Code, ranked by editor picks and GitHub popularity.`],
    [`How do I install a Claude ${lower(s.label)} skill?`, "Open the skill on Giverny, copy its install prompt and paste it into Claude Code. Claude runs the install command and confirms the skill loaded."]
  ];
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/claude-skills">Claude skills</a><span>/</span><span>${esc(s.label)}</span></nav>
<div class="page-head" style="--c:${COLOR[sec]}"><h1>${esc(SEC_TITLE[sec])}</h1><p>${esc(SEC_INTRO[sec])}</p>
<div class="meta-row"><span>${fmt(counts[sec])} skills</span><span>Updated weekly</span></div>
<div class="page-actions"><a class="btn" href="/?tab=${sec}">Search ${esc(lower(s.label))} skills</a></div></div>
<ul class="sec-grid">${s.cats.filter(c => counts[`${sec}/${c.id}`]).map(c => `<li><a href="${url.cat(sec, c.id)}" style="--c:${COLOR[sec]}"><span>${esc(c.label)}</span><small>${fmt(counts[`${sec}/${c.id}`])}</small></a></li>`).join("")}</ul>
${GUIDES.filter(g=>g.section===sec).map(g=>`<div class="prose"><h2>Practical guide</h2><p><a href="${url.guide(g.id)}">${esc(g.title)}</a> — ${esc(g.description)}</p></div>`).join("")}
<div class="prose"><h2>Top Claude skills for ${esc(lower(s.label))}</h2></div>
<ul class="cards">${top.map(card).join("")}</ul>
<div class="prose">${qas.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join("")}</div>`;
  send(res, 200, layout({
    title: `Best ${SEC_TITLE[sec]} (${fmt(counts[sec])}) | Giverny`,
    description: `${fmt(counts[sec])} free ${SEC_TITLE[sec].replace(/^Claude (Code )?Skills/, "Claude skills")}. Top picks: ${listNames(best)}. Install any of them in Claude Code with one prompt.`,
    canonical: url.section(sec), body,
    ld: [{ "@type": "CollectionPage", name: SEC_TITLE[sec], url: url.section(sec), about: SEC_INTRO[sec] }, itemList(top, SEC_TITLE[sec]),
      crumbs([{ name: "Home", url: url.home() }, { name: "Claude skills", url: url.hub() }, { name: s.label, url: url.section(sec) }]), faqLd(qas)]
  }));
}

function catPage(res, sec, cat, pageValue) {
  const s = section(sec), c = catOf(sec, cat);
  const total = counts[`${sec}/${cat}`] || 0;
  const page = pageValue === null ? 1 : Number(pageValue);
  const pages = Math.ceil(total / PAGE_SIZE);
  if (!total || !Number.isSafeInteger(page) || page < 1 || page > pages || (pageValue !== null && String(page) !== pageValue)) return notFound(res);
  const offset = (page - 1) * PAGE_SIZE;
  const entries = search({ section: sec, cat, offset, limit: PAGE_SIZE }).results;
  const label = c.id === "general" ? `general ${lower(s.label)}` : lower(c.label);
  const titleLabel = c.id === "general" ? s.label : c.label;
  const base = url.cat(sec, cat);
  const canonical = url.catPage(sec, cat, page);
  const firstPage = page === 1;
  const qas = [[`What are some useful Claude skills for ${label}?`, `Editorial picks and popular starting points include ${listNames(entries.slice(0, 3).map(x => x.name))}. Giverny lists ${fmt(total)} Claude skills for ${label}. Repository popularity is a discovery signal, not a quality or security rating.`]];
  const pagination = pages > 1 ? `<nav class="pagination" aria-label="Skill category pages">${page > 1 ? `<a rel="prev" href="${url.catPage(sec, cat, page - 1)}">← Previous</a>` : ""}${Array.from({length:pages},(_,i)=>i+1).map(p => p===page ? `<span aria-current="page">${p}</span>` : `<a href="${url.catPage(sec, cat, p)}" aria-label="Page ${p}">${p}</a>`).join("")}${page < pages ? `<a rel="next" href="${url.catPage(sec, cat, page + 1)}">Next →</a>` : ""}</nav>` : "";
  const heading = firstPage ? `Best Claude Skills for ${titleLabel}` : `Claude Skills for ${titleLabel} — Page ${page}`;
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/claude-skills">Claude skills</a><span>/</span><a href="${url.section(sec)}">${esc(s.label)}</a><span>/</span>${firstPage ? `<span>${esc(c.label)}</span>` : `<a href="${base}">${esc(c.label)}</a><span>/</span><span>Page ${page}</span>`}</nav>
<div class="page-head" style="--c:${COLOR[sec]}"><h1>${esc(heading)}</h1>
<p>${fmt(total)} Claude Code skills for ${esc(label)}. Browse the catalog by editorial picks and repository popularity. Showing ${fmt(offset+1)}–${fmt(offset+entries.length)} of ${fmt(total)}.</p>
<div class="page-actions"><a class="btn" href="/?tab=${sec}&amp;cat=${cat}">Search these skills</a><a class="btn ghost" href="${url.section(sec)}">All ${esc(lower(s.label))} skills</a></div></div>
<ul class="cards">${entries.map(card).join("")}</ul>${pagination}
<div class="prose">${firstPage ? qas.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join("") : ""}<h2>More ${esc(lower(s.label))} categories</h2></div>
<ul class="sec-grid">${s.cats.filter(x => x.id !== cat && counts[`${sec}/${x.id}`]).map(x => `<li><a href="${url.cat(sec, x.id)}" style="--c:${COLOR[sec]}"><span>${esc(x.label)}</span><small>${fmt(counts[`${sec}/${x.id}`])}</small></a></li>`).join("")}</ul>`;
  const trail = [{ name: "Home", url: url.home() }, { name: "Claude skills", url: url.hub() }, { name: s.label, url: url.section(sec) }, { name: c.label, url: base }];
  if (!firstPage) trail.push({name:`Page ${page}`,url:canonical});
  send(res, 200, layout({
    title: `${heading} (${fmt(total)}) | Giverny`,
    description: firstPage ? `Explore ${fmt(total)} Claude Code skills for ${label}: ${listNames(entries.slice(0,3).map(x=>x.name))} and more. Find source links and install prompts.` : `Browse Claude Code skills ${fmt(offset+1)}–${fmt(offset+entries.length)} for ${label}, with descriptions and source links. Page ${page} of ${pages}.`,
    canonical, body,
    ld: [{ "@type": "CollectionPage", name: heading, url: canonical }, itemList(entries, heading), crumbs(trail), ...(firstPage ? [faqLd(qas)] : [])]
  }));
}

function skillPage(res, s) {
  const sec = section(s.section), c = catOf(s.section, s.cat);
  const related = search({ section: s.section, cat: s.cat, limit: 13 }).results.filter(x => x.id !== s.id).slice(0, 12);
  const about = (s.about && s.about.length > s.desc.length ? s.about : s.desc).replace(/\s+/g, " ");
  const updated = s.updated || s.added || "";
  const manual = s.path ? `clone <a href="https://github.com/${esc(s.repo)}">${esc(s.repo)}</a> and copy the <code>${esc(s.path)}</code> folder into <code>~/.claude/skills/</code>` : `clone <a href="https://github.com/${esc(s.repo)}">${esc(s.repo)}</a> and follow its README`;
  const qas = [
    [`What is the ${s.name} Claude skill?`, `${s.name} is a Claude skill by ${s.by}. ${s.desc}`],
    [`How do I install ${s.name} in Claude Code?`, `On Giverny, copy the ${s.name} install prompt and paste it into Claude Code; Claude runs the install command from ${s.repo} for you. You can also install it by hand from https://github.com/${s.repo}.`],
    [`Is ${s.name} free?`, `Giverny is free to browse and copy from. The source is public on GitHub (${s.repo}); check its license, dependencies and any provider charges before installing.`]
  ];
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/claude-skills">Claude skills</a><span>/</span><a href="${url.section(s.section)}">${esc(sec.label)}</a><span>/</span><a href="${url.cat(s.section, s.cat)}">${esc(c.label)}</a></nav>
<div class="page-head" style="--c:${COLOR[s.section]}"><h1>${esc(s.name)}</h1><p>${esc(s.desc)}</p>
<div class="meta-row"><span>by ${esc(s.by)}</span><span>${esc(starTxt(s))}</span><a href="${url.cat(s.section, s.cat)}">${esc(c.label)}</a>${s.official ? "<span>Official</span>" : ""}${s.featured ? "<span>Editor’s pick</span>" : ""}${updated ? `<span>Updated ${esc(updated)}</span>` : ""}</div>
<div class="community-skill"><span class="community-controls" data-community-id="${esc(s.id)}" hidden><button type="button" class="community-star" data-community-vote aria-pressed="false" aria-label="Give this skill a Giverny star"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 .9l2.2 4.5 4.9.7-3.6 3.5.9 4.9L8 12.2l-4.4 2.3.9-4.9L.9 6.1l4.9-.7z"/></svg><span>0</span><small>Giverny stars</small></button><small class="community-rank" data-community-rank hidden></small></span></div>
<div class="page-actions"><a class="btn" href="/?skill=${encodeURIComponent(s.id)}#directory">Get the install prompt</a><a class="btn ghost" href="${esc(repoUrl(s))}" rel="noopener">View on GitHub</a></div></div>
<div class="prose">
<h2>What ${esc(s.name)} does</h2><p>${esc(about)}</p>
<h2>How to install ${esc(s.name)} in Claude Code</h2>
${s.cmd ? `<p>Install route listed in the catalog (review the original instructions first):</p><pre class="skill-command"><code>${esc(s.cmd)}</code></pre>` : ""}
<p>Giverny gives you a ready prompt with the exact install command from <a href="${esc(repoUrl(s))}">${esc(s.repo)}</a>. Copy the prompt and paste it into Claude Code; review the proposed actions and confirm it loaded. To install by hand, ${manual}.</p>
<h2>How to use it</h2><p>Once installed, Claude loads ${esc(s.name)} on its own whenever your request matches what the skill does. You can also ask for it by name, for example: “${esc(s.ask || `Use the ${s.skill || s.name} skill on my project.`)}”</p>
<h2>Common questions</h2>${qas.map(([q,a])=>`<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}<p><a href="/guides/how-to-install-claude-code-skills">Read the installation and safety guide</a>.</p>
<h2>More Claude skills for ${esc(lower(c.label))}</h2></div>
<ul class="cards">${related.map(card).join("")}</ul>`;
  send(res, 200, layout({
    title: `${s.name} Claude Skill by ${s.by}: What It Does & How to Install | Giverny`,
    description: `${s.desc} ${s.name} is a Claude Code skill by ${s.by}. See its source, use case and install route.`.slice(0, 300),
    canonical: url.skill(s.id), body,
    ld: [{
      "@type": "SoftwareSourceCode", name: s.name, description: about.slice(0, 500), url: url.skill(s.id), codeRepository: `https://github.com/${s.repo}`,
      keywords: ["Claude skill", "Claude Code", "Agent Skills", c.label, sec.label].join(", "),
      applicationCategory: "DeveloperApplication", runtimePlatform: "Claude Code", ...(updated ? { dateModified: updated } : {})
    }, crumbs([{ name: "Home", url: url.home() }, { name: "Claude skills", url: url.hub() }, { name: sec.label, url: url.section(s.section) }, { name: c.label, url: url.cat(s.section, s.cat) }, { name: s.name, url: url.skill(s.id) }]), faqLd(qas)]
  }));
}

export default function handler(req, res) {
  const q = query(req);
  const type = q.get("type");
  if (type === "hub") return hub(res);
  if (type === "guides") return send(res,200,guidesHub());
  if (type === "guide") { const html = guidePage(q.get("id") || ""); return html ? send(res,200,html) : notFound(res); }
  if (type === "updates") return send(res,200,updatesPage());
  if (type === "skill") { const s = byId.get(q.get("id") || ""); return s ? skillPage(res, s) : notFound(res); }
  const sec = SLUG_SEC[q.get("section") || ""];
  if (!sec) return notFound(res);
  if (type === "section") return sectionPage(res, sec);
  if (type === "cat") {
    const c = section(sec).cats.find(x => catSlug(x) === q.get("cat"));
    return c ? catPage(res, sec, c.id, q.get("page")) : notFound(res);
  }
  notFound(res);
}
