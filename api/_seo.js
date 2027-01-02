// Shared SEO pieces: canonical URLs, page copy and the HTML shell used by server-rendered pages
// (api/page.js) and by the build script that writes sitemap.xml, llms.txt and the home page's static content.
import { TAX } from "./_taxonomy.js";
import { SKILLS } from "./_skills.js";

export const SITE = (process.env.GIVERNY_SITE_URL || "https://giverny-two.vercel.app").replace(/\/$/, "");
export const OWNER = process.env.GIVERNY_OWNER || "AhmedRaza-2";
export const REPO = process.env.GIVERNY_REPO || "AhmedRaza-2/giverny";

export const PAGE_SIZE = 100;
export const CONTENT_UPDATED = "2027-01-01";
export const GUIDES = [
  { id: "best-claude-code-skills-2027", title: "Best Claude Code Skills in 2027: 9 Picks by Task", description: "Find nine useful Claude Code skills for design, coding, testing, SEO, video and documents. Compare what each does, how to use it and what to verify.", date: "2027-01-01" },
  { id: "how-to-install-claude-code-skills", title: "How to Install Claude Code Skills: A Practical Guide", description: "Install Claude Code skills with a copy prompt, the skills CLI or SKILL.md. Learn project vs personal scope, plugins, MCP and safe verification.", date: "2027-01-01" },
  { id: "best-claude-code-skills-for-ui-design", title: "Best Claude Code Skills for UI and Frontend Design", description: "Compare six useful design and frontend skills for landing pages, redesigns, React UI, accessibility and browser testing, with a practical review checklist.", date: "2027-01-01", section: "design" },
  { id: "claude-code-skills-for-developers", title: "Claude Code Skills for Developers: Planning, Testing and Code Review", description: "Build a small Claude Code workflow for software engineering, debugging, TDD, React performance and browser QA. Find skills by task with practical examples.", date: "2027-01-01", section: "coding" },
  { id: "claude-code-skills-for-seo-and-ai-search", title: "Claude Code Skills for SEO, AEO and AI Search (GEO)", description: "Choose Claude skills for technical SEO audits, structured content, conversion and AI search visibility. Includes a measurable checklist and limitations.", date: "2027-01-01", section: "marketing" }
];
export const SECTIONS = TAX.sections;
export const SEC_SLUG = { design: "design", media: "video", coding: "coding", marketing: "marketing", productivity: "productivity" };
export const SLUG_SEC = Object.fromEntries(Object.entries(SEC_SLUG).map(([k, v]) => [v, k]));
export const slug = s => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const catSlug = c => slug(c.label);
export const section = id => SECTIONS.find(s => s.id === id);
export const catOf = (sec, id) => section(sec)?.cats.find(c => c.id === id);
export const COLOR = { design: "#FF5C8A", media: "#FFB020", coding: "#3DD6F5", marketing: "#34D399", productivity: "#9B87FF" };

export const url = {
  home: () => `${SITE}/`,
  hub: () => `${SITE}/claude-skills`,
  section: sec => `${SITE}/claude-skills/${SEC_SLUG[sec]}`,
  cat: (sec, cat) => `${SITE}/claude-skills/${SEC_SLUG[sec]}/${catSlug(catOf(sec, cat))}`,
  skill: id => `${SITE}/skills/${id}`,
  catPage: (sec, cat, page) => `${SITE}/claude-skills/${SEC_SLUG[sec]}/${catSlug(catOf(sec, cat))}${page > 1 ? `?page=${page}` : ""}`,
  guides: () => `${SITE}/guides`,
  guide: id => `${SITE}/guides/${id}`,
  updates: () => `${SITE}/updates`
};

// What people search for, per section (used in titles and headings).
export const SEC_TITLE = {
  design: "Claude Skills for Design and UI",
  media: "Claude Skills for Video, Images and Audio",
  coding: "Claude Code Skills for Developers",
  marketing: "Claude Skills for Marketing and SEO",
  productivity: "Claude Skills for Documents and Productivity"
};
export const SEC_INTRO = {
  design: "Claude design skills teach Claude to build interfaces with real taste: a committed aesthetic instead of a template, solid design systems, motion that feels hand-made, accessibility checks, and platform rules for iOS, Android and the web. Use them in Claude Code whenever you build or polish UI.",
  media: "Claude video and media skills let Claude edit footage with FFmpeg, build motion graphics in code with Remotion and HyperFrames, generate images, video and music with models from fal.ai, MiniMax and others, and handle voice and audio with ElevenLabs.",
  coding: "Claude Code skills for developers add proven engineering workflows (planning, test-driven development, debugging, code review) and deep knowledge of specific stacks: security audits, performance, authentication, databases, cloud and mobile. Many come straight from the teams behind the tools, like Stripe, Supabase, Cloudflare, Sentry and Vercel.",
  marketing: "Claude marketing skills cover SEO and AI search (GEO), copywriting, conversion rate optimisation, paid ads, email, social media and growth strategy, so Claude can audit pages, write campaigns and plan launches like a seasoned marketer.",
  productivity: "Claude productivity skills handle Word, Excel, PowerPoint and PDF files, product management, research, writing, notes and business analysis, so Claude turns raw material into finished deliverables."
};

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = n => Number(n || 0).toLocaleString("en-US");
export const jsonld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

export const ORG = { "@type": "Organization", "@id": `${SITE}/#org`, name: "Giverny", url: `${SITE}/`, logo: `${SITE}/assets/brand/giverny-icon-square.png`, sameAs: [`https://github.com/${REPO}`] };
export const WEBSITE = {
  "@type": "WebSite", "@id": `${SITE}/#website`, name: "Giverny", alternateName: "Giverny Claude Skills Directory", url: `${SITE}/`, publisher: { "@id": `${SITE}/#org` },
  potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${SITE}/?q={search_term_string}` }, "query-input": "required name=search_term_string" }
};
export const crumbs = items => ({ "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })) });
export const faqLd = qas => ({ "@type": "FAQPage", mainEntity: qas.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });


export function footLinks() {
  return SECTIONS.map(s => `<div><h3><a href="${url.section(s.id)}">${esc(SEC_TITLE[s.id])}</a></h3><ul>${s.cats.filter(c => c.id !== "general").map(c => `<li><a href="${url.cat(s.id, c.id)}">${esc(c.label)}</a></li>`).join("")}</ul></div>`).join("");
}

export function layout({ title, description, canonical, body, ld = [], image = `${SITE}/og.png?v=wordmark`, noindex = false, active = "skills" }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1"}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Giverny">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0A0F1F">
<link rel="icon" href="/favicon.svg?v=wordmark" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=wordmark">
<link rel="alternate" type="text/plain" href="/llms.txt" title="LLM-readable summary">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css?v=compact-nav">
${jsonld({ "@context": "https://schema.org", "@graph": [ORG, WEBSITE, ...ld] })}
<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<div class="site-shell">
<header class="top compact-top">
  <a class="brand" href="/" aria-label="Giverny home"><img class="brand-wordmark" src="/assets/brand/giverny-wordmark-ink.svg" alt="Giverny" width="145" height="42"></a>
  <nav class="top-nav compact-nav" aria-label="Primary navigation">
      <div class="nav-primary"><a href="/" class="nav-link" ${active==="skills" ? 'data-active="true"' : ""}>Skills</a><details class="nav-drop" data-nav-disclosure><summary class="nav-link" aria-controls="nav-tools">Tools<svg class="nav-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><div class="nav-panel" id="nav-tools"><a href="/pdf-editor">PDF editor</a><a href="/video-downloader">Video downloader</a></div></details><details class="nav-drop" data-nav-disclosure ${active==="guides" ? 'data-active="true"' : ""}><summary class="nav-link" aria-controls="nav-resources">Resources<svg class="nav-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><div class="nav-panel" id="nav-resources"><a href="/claude-skills">Browse skills</a><a href="/guides" ${active==="guides" ? 'data-active="true"' : ""}>Guides</a><a href="/updates">Catalog updates</a><a href="/#faq">What are skills?</a><a href="https://github.com/${REPO}/issues/new?title=Add%20skill%3A%20&amp;body=Repo%20URL%3A%0AInstall%20command%3A%0AWhat%20it%20makes%20Claude%20do%20%28one%20sentence%29%3A%0A" id="submit-link" data-nav-submit>Add a skill</a></div></details></div>
      <div class="nav-actions"><a class="star-btn" id="star-btn" data-nav-star data-support-target="github_star" href="https://github.com/${REPO}" target="_blank" rel="noopener">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 .9l2.2 4.5 4.9.7-3.6 3.5.9 4.9L8 12.2l-4.4 2.3.9-4.9L.9 6.1l4.9-.7z"/></svg>
        <span>Star</span>
      </a><span class="creator-links" aria-label="Meet the maker"><a class="creator-icon" data-support-target="github_profile" href="https://github.com/AhmedRaza-2" target="_blank" rel="noopener" aria-label="Ahmed Raza on GitHub" title="Ahmed Raza on GitHub"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.03-.7.08-.69.08-.69 1.13.08 1.73 1.16 1.73 1.16 1.01 1.72 2.63 1.22 3.27.93.1-.73.4-1.22.72-1.5-2.5-.29-5.13-1.25-5.13-5.56 0-1.23.44-2.24 1.16-3.03-.12-.29-.5-1.43.11-2.98 0 0 .94-.3 3.1 1.15a10.8 10.8 0 0 1 5.64 0c2.15-1.45 3.09-1.15 3.09-1.15.62 1.55.23 2.69.12 2.98.72.79 1.16 1.8 1.16 3.03 0 4.32-2.64 5.26-5.15 5.55.4.35.76 1.04.76 2.1v3.09c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z"/></svg></a><a class="creator-linkedin" data-support-target="linkedin_profile" href="https://www.linkedin.com/in/ahmed-r-43b6a1266/" target="_blank" rel="noopener" aria-label="Ahmed Raza on LinkedIn" title="Connect with Ahmed on LinkedIn"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M20.45 2H3.55C2.69 2 2 2.68 2 3.52v16.96c0 .84.69 1.52 1.55 1.52h16.9c.86 0 1.55-.68 1.55-1.52V3.52C22 2.68 21.31 2 20.45 2ZM8.08 19H5.1V9.45h2.98V19ZM6.59 8.14a1.73 1.73 0 1 1 0-3.46 1.73 1.73 0 0 1 0 3.46ZM19 19h-2.98v-4.65c0-1.11-.02-2.54-1.55-2.54-1.56 0-1.8 1.21-1.8 2.46V19H9.7V9.45h2.85v1.3h.04a3.12 3.12 0 0 1 2.81-1.55c3 0 3.6 1.97 3.6 4.53V19Z"/></svg></a></span>
        <details class="nav-drop nav-mobile" data-nav-disclosure>
          <summary class="nav-link nav-menu-toggle" aria-controls="nav-mobile-panel"><svg class="nav-menu-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M4 10h12M4 14h12"/></svg><span>Menu</span></summary>
          <div class="nav-panel" id="nav-mobile-panel"><a href="/">Search skills</a><a href="/claude-skills">Browse skills</a><a href="/pdf-editor">PDF editor</a><a href="/video-downloader">Video downloader</a><a href="/guides">Guides</a><a href="/updates">Catalog updates</a><a href="/#faq">What are skills?</a><a href="https://github.com/${REPO}/issues/new?title=Add%20skill%3A%20&amp;body=Repo%20URL%3A%0AInstall%20command%3A%0AWhat%20it%20makes%20Claude%20do%20%28one%20sentence%29%3A%0A" data-nav-submit>Add a skill</a><a href="https://github.com/${REPO}" data-nav-star data-support-target="github_star" target="_blank" rel="noopener">Star on GitHub</a></div>
        </details>
      </div>
    </nav>
</header>
</div>
<main class="page">
${body}
</main>
<footer class="foot"><div class="foot-grid"><div>
<a class="brand" href="/" aria-label="Giverny home"><img class="brand-wordmark" src="/assets/brand/giverny-wordmark.svg" alt="Giverny" width="145" height="42"></a>
<p>The open directory of Claude skills. Search ${fmt(SKILLS.length)} Claude Code skills and copy an install prompt for free.</p>
<p class="fine">Independent and open source. Not affiliated with Anthropic. Every skill belongs to its author.</p>
<p class="fine"><a href="/guides">Guides</a> · <a href="/updates">Catalog updates</a> · <a href="https://github.com/${REPO}">Source on GitHub</a> · <a href="/llms.txt">llms.txt</a> · <a href="/sitemap-index.xml">Sitemap</a> · <a data-feedback-open href="https://github.com/AhmedRaza-2/giverny/issues/new">Feedback</a></p>
</div><nav class="foot-links" aria-label="Skill categories">${footLinks()}</nav></div></footer>
<script src="/assets/config.js"></script><script src="/assets/analytics.js"></script><script src="/assets/community.js"></script><script src="/assets/nav.js?v=compact-nav"></script>
</body>
</html>`;
}
