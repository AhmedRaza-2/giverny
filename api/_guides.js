import { SKILLS, UPDATED } from "./_skills.js";
import { SITE, REPO, url, GUIDES, esc, fmt, layout, crumbs } from "./_seo.js";
import changes from "../data/changes.json" with { type: "json" };

const byId = new Map(SKILLS.map(s => [s.id, s]));
const sources = new Set(SKILLS.map(s => s.repo.toLowerCase())).size;
const docUrl = "https://code.claude.com/docs/en/skills";
const cliUrl = "https://github.com/vercel-labs/skills";
const standardUrl = "https://agentskills.io/home";
const skillLink = id => {
  const s = byId.get(id);
  return s ? `<a href="${url.skill(id)}">${esc(s.name)}</a>` : esc(id);
};
const cite = (href, label) => `<a href="${esc(href)}" rel="noopener">${esc(label)}</a>`;
const nav = (label, href) => `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/guides">Guides</a><span>/</span><span>${esc(label)}</span></nav>`;
const guideCards = () => GUIDES.map(g => `<li><a class="card" href="${url.guide(g.id)}"><b>${esc(g.title)}</b><small>Guide · ${esc(g.date)}</small><span>${esc(g.description)}</span></a></li>`).join("");
const readMore = () => `<h2>Explore next</h2><ul><li><a href="/claude-skills">Browse the complete Claude skills directory</a></li><li><a href="/guides/best-claude-code-skills-2027">Best Claude Code skills by task</a></li><li><a href="/guides/how-to-install-claude-code-skills">How to install and review Claude Code skills</a></li><li><a href="/updates">Latest catalog changes</a></li></ul>`;

export function guidesHub() {
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><span>Guides</span></nav>
<div class="page-head"><h1>Claude Code Skills Guides</h1><p>Find a starting set of skills, understand installation, and see the source before you run a command. Free, without sign-in.</p>
<div class="meta-row"><span>${fmt(SKILLS.length)} catalog entries</span><span>${fmt(sources)} public repositories</span></div><div class="page-actions"><a class="btn" href="/">Search skills</a><a class="btn ghost" href="/updates">Latest updates</a></div></div>
<ul class="cards">${guideCards()}</ul>
<div class="prose guide-copy"><h2>How we choose recommendations</h2><p>Our guides group skills by the job they solve rather than claiming one universal ranking. We prefer clear upstream documentation, specific workflows and visible source links, and consider popularity a discovery signal, not proof of quality or safety. Individual entries are indexed from public repositories; we do not run or certify every third-party skill.</p><p>Giverny is an independent open-source directory, not an official Anthropic service. ${cite("https://github.com/"+REPO,"View how the catalog works on GitHub")}.</p></div>`;
  return layout({title:"Claude Code Skills Guides & Tutorials | Giverny",description:"Learn which Claude Code skills to choose, how to install Agent Skills, and how Giverny refreshes its public catalog.",canonical:url.guides(),body,active:"guides",ld:[{"@type":"CollectionPage",name:"Claude Code Skills Guides",url:url.guides()}, crumbs([{name:"Home",url:url.home()},{name:"Guides",url:url.guides()}])]});
}

const rows = [
  ["frontend-design","New landing page or UI","Describe audience, goal and visual references; ask for a first design.","Use an accessibility and responsive review afterwards."],
  ["impeccable","Polish an existing interface","Give it the current page and ask for a focused critique.","Apply a small set of changes; verify the rendered result."],
  ["superpowers","A multi-step coding feature","Ask for a plan and tests before implementation.","Read the plan and keep permission boundaries intact."],
  ["mattpocock-skills","Requirements and engineering workflow","Ask Claude to question an underspecified feature or review a PR.","Keep the actual project acceptance criteria explicit."],
  ["react-best-practices","Slow React or Next.js page","Ask for a review of fetch waterfalls, rendering or bundle size.","Measure before/after, and don't assume a pass improves performance."],
  ["webapp-testing","Browser verification","Ask it to test a known local page or supported demo flow.","Use synthetic inputs, not production account credentials."],
  ["claude-seo","SEO and content audit","Ask it to check a canonical URL, indexable content and structured data.","Use Search Console for real impressions, not invented search volume."],
  ["hyperframes","Video or motion design","Ask for a short clip from an original brief and available assets.","Review the licensing and source assets before publishing."],
  ["document-skills","Reports or spreadsheets","Ask for a document or workbook with a clear deliverable format.","Review calculations, citations and the exported result."]
];
function bestGuide() {
  const table=rows.filter(([id])=>byId.has(id)).map(([id,job,example,check])=>`<tr><td>${skillLink(id)}</td><td>${esc(job)}</td><td>${esc(example)}</td><td>${esc(check)}</td></tr>`).join("");
  return `<h2>What are the best Claude Code skills in 2027?</h2><p>If you're starting with Claude Code, choose one skill for your job: Frontend Design for building an interface, Superpowers for structured coding work, Webapp Testing for browser checks, or React Best Practices for a React performance review. All four have separate weaknesses and use cases; the right choice depends on what you want Claude to do.</p>
<h2>9 useful skills to start with</h2><p>These are editorial starting points from the Giverny catalog, not benchmark winners or paid placements. Click each name to inspect its source and install route. The list was prepared on January 1, 2027; catalog details can change independently.</p>
<div class="guide-table-wrap"><table class="guide-table"><thead><tr><th>Skill</th><th>Best starting task</th><th>Example prompt or request</th><th>What to check</th></tr></thead><tbody>${table}</tbody></table></div>
<h2>Choose skills by your workflow</h2><ul><li><strong>Frontend and UX:</strong> use a design skill to specify the look and feel, then a review or testing skill to validate it. Browse <a href="/claude-skills/design">design and UI skills</a>.</li><li><strong>Software engineering:</strong> start with requirements and tests; add stack-specific instructions only when the task needs them. Browse <a href="/claude-skills/coding">coding skills</a>.</li><li><strong>Marketing:</strong> pick a skill for a concrete audit or campaign instead of loading every content tool. Browse <a href="/claude-skills/marketing/seo-and-ai-search">SEO and AI search skills</a>.</li><li><strong>Cloud and deployment:</strong> find provider-specific guides for CI, serverless and infrastructure rather than assuming every skill works on every platform. Explore <a href="/claude-skills/coding/devops-and-cloud">DevOps and cloud skills</a>.</li></ul>
<h2>How to use these picks</h2><ol><li>Open a skill, review the author repository and any required scripts or permissions.</li><li>Copy the install prompt from Giverny or use the author's documented installation command.</li><li>Test it on a small non-production task with a clear success criterion. Keep it only if it actually improves the result.</li></ol>
<h2>Are more skills always better?</h2><p>No. Skills can include instructions and executable scripts, so install from sources you trust. A few relevant, reviewed skills are often easier to maintain than a large collection. A GitHub star count reflects interest in a repository, not a quality or security certification. For the official loading behavior, see ${cite(docUrl,"Claude Code skills documentation")}; the ${cite(standardUrl,"Agent Skills format")} explains how compatible agents discover skills.</p>
<h2>Where can I find more Claude Code skills?</h2><p>Giverny currently lists ${fmt(SKILLS.length)} entries across ${fmt(sources)} public repositories, with search by intent and categories for design, video, coding, marketing and productivity. The catalog is refreshed weekly. Search and copy are free without creating a Giverny account. Check upstream licenses and tool charges separately.</p>${readMore()}`;
}

function installGuide() {
  return `<h2>How do I install a Claude Code skill?</h2><p>The easiest way is to open a skill in Giverny, click Copy prompt, and paste it into Claude Code. The generated prompt gives Claude the intended install route and a sample task. You should inspect the source and review proposed commands before authorizing execution. To install manually, follow the repository’s instructions or use the skills CLI for compatible Agent Skills.</p>
<div class="guide-callout"><strong>Quick answer:</strong> a skill is a folder containing a <code>SKILL.md</code> file. Claude Code discovers its name and description, then loads relevant instructions when needed. Some packages also contain scripts, assets or references.</div>
<h2>Method 1: Use Giverny's copy prompt</h2><ol><li>Search for the job, such as <a href="/?q=improve%20my%20site%20design">improve my site design</a> or <a href="/?q=write%20unit%20tests">write unit tests</a>.</li><li>Open a result and follow its GitHub source link. Review the README, license, requirements and the skill files.</li><li>Copy the prompt and paste it into your Claude Code session. Inspect commands, permission requests and output before accepting changes.</li><li>Ask Claude to list or use the skill for a small test task.</li></ol>
<h2>Method 2: Install a supported skill using the CLI</h2><p>For example, the skills CLI documents installing Vercel’s web-design guidelines skill specifically for Claude Code:</p><pre><code>npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a claude-code</code></pre>
<p>The CLI installs to the current project by default; add <code>-g</code> only if you intentionally want user-wide installation. Node.js and the CLI's current requirements apply. The ${cite(cliUrl,"official skills CLI README")} documents commands, target agents and options. Check that the skill is installed in the scope you expect.</p>
<h2>Method 3: Create or copy a SKILL.md folder</h2><p>For a project-only skill, create a folder under <code>.claude/skills/</code> in the project root; personal skills can live under <code>~/.claude/skills/</code>. Put a <code>SKILL.md</code> file inside it with a name and a description. For example:</p><pre><code>---
name: review-small-change
description: Review a small code change and suggest focused tests.
---
Read the changed files. Summarize the intended behavior.
List edge cases and propose tests before editing files.</code></pre><p>Invoke it with <code>/review-small-change</code> if available, or ask Claude to apply that workflow. See the ${cite(docUrl,"official Claude Code skills guide")} for discovery, scope and invocation details.</p>
<h2>Claude skills vs plugins vs MCP</h2><div class="guide-table-wrap"><table class="guide-table"><thead><tr><th>Feature</th><th>What it adds</th><th>Example</th></tr></thead><tbody><tr><td>Skill</td><td>Reusable instructions and optional supporting files</td><td>Review code or design a landing page</td></tr><tr><td>Plugin</td><td>A distributable package that can include skills and other Claude Code extensions</td><td>A team’s collection of coding workflows</td></tr><tr><td>MCP server</td><td>A connection to external tools or data, using authorized access</td><td>Read a permitted database or use a design tool</td></tr></tbody></table></div>
<h2>How do I know the skill works?</h2><p>Start with a non-production example, inspect which files and commands are used, and check the result yourself. Not every public skill is reviewed for security; avoid granting broad permissions or sharing API keys. Review updates before changing a trusted project workflow. See ${cite(standardUrl,"the Agent Skills format")} and the source repository for compatibility and licensing.</p>${readMore()}`;
}
export function guidePage(id) {
  const guide = GUIDES.find(g=>g.id===id);
  if (!guide) return null;
  const article = id==="best-claude-code-skills-2027" ? bestGuide() : installGuide();
  const body = `${nav(guide.title)}<div class="page-head"><h1>${esc(guide.title)}</h1><p>${esc(guide.description)}</p><div class="meta-row"><span>Giverny editorial guide</span><span>Published <time datetime="${guide.date}">${guide.date}</time></span></div><div class="page-actions"><a class="btn" href="/">Search the catalog</a><a class="btn ghost" href="/guides">All guides</a></div></div><article class="prose guide-copy">${article}</article>`;
  return layout({title:`${guide.title} | Giverny`,description:guide.description,canonical:url.guide(id),body,active:"guides",ld:[
    {"@type":"Article",headline:guide.title,description:guide.description,datePublished:guide.date,dateModified:guide.date,mainEntityOfPage:url.guide(id),author:{"@id":SITE+"/#org"},publisher:{"@id":SITE+"/#org"},image:SITE+"/og.png"},
    crumbs([{name:"Home",url:url.home()},{name:"Guides",url:url.guides()},{name:guide.title,url:url.guide(id)}])]});
}

export function updatesPage() {
  const date=changes.date || UPDATED;
  const added=changes.added||[], updated=changes.updated||[], removed=changes.removed||[], failed=changes.failed||[];
  const display = ids => ids.filter(id=>byId.has(id)).slice(0,18).map(id=>`<li>${skillLink(id)} <small>· ${esc(byId.get(id).by)}</small></li>`).join("");
  const lists = (title,ids) => `<h2>${title} (${fmt(ids.length)})</h2>${ids.length ? `<p>Examples from this refresh; see the linked change record for every indexed ID.</p><ul class="update-list">${display(ids)}</ul>` : "<p>No entries in this category in the last recorded refresh.</p>"}`;
  const body=`<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><span>Catalog updates</span></nav><div class="page-head"><h1>Claude Skills: What's New</h1><p>Last recorded catalog refresh: <time datetime="${esc(date)}">${esc(date)}</time>. See what was added, changed or removed in the public source index.</p><div class="meta-row"><span>${fmt(added.length)} new</span><span>${fmt(updated.length)} updated</span><span>${fmt(removed.length)} removed</span><span>${fmt(failed.length)} source failures</span></div><div class="page-actions"><a class="btn" href="/">Explore skills</a><a class="btn ghost" href="https://github.com/${REPO}/blob/main/data/changes.json">Full change record</a></div></div><div class="prose guide-copy"><p>These figures count the last automated index run's entries, including the indexer’s addition and change detection, not all Claude skills published worldwide. Some hand-picked entries are maintained separately. A source failure is not proof a skill has been deleted.</p>${lists("Newly indexed skills",added)}${lists("Changed skills",updated)}<h2>How the update works</h2><p>The GitHub Actions workflow is scheduled weekly, Monday at 05:17 UTC (10:17 in Pakistan). It reads public source repositories, compares the hash of each SKILL.md with the previous index, updates catalog entries and star counts, rebuilds crawlable pages and flags candidate repositories for review. When changes are committed, Vercel redeploys. Explore the ${cite("https://github.com/"+REPO+"/blob/main/.github/workflows/update-index.yml","workflow source")} and <a href="/guides">skill guides</a>.</p></div>`;
  return layout({title:"New and Updated Claude Code Skills | Giverny",description:"See the latest catalog refresh with new, updated and removed skill counts and examples from the automated weekly index.",canonical:url.updates(),body,active:"guides",ld:[{"@type":"CollectionPage",name:"Claude Skills Catalog Updates",url:url.updates(),dateModified:date},crumbs([{name:"Home",url:url.home()},{name:"Catalog updates",url:url.updates()}])]});
}
