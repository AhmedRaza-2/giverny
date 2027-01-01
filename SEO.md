# Giverny search and AI discovery playbook

This is an organic growth plan. No hidden text, fake backlinks, keyword stuffing, manufactured reviews or fabricated traffic. Search engines and AI answer services decide what to index, rank and cite.

## Search intent map (January 2027)

These are qualitative search-result and intent observations, not measured monthly search volumes. The public search check already surfaced Giverny's home, directory and coding pages for relevant queries. Use Search Console data to prioritize terms as impressions become available.

| Search intent | Target page | What a visitor gets |
|---|---|---|
| Claude Code skills directory, Agent Skills directory, free Claude Code skills, Claude skills marketplace, where to find Claude skills, list of Claude skills | /claude-skills and / | Searchable directory with scope, free access, independent-vs-official distinction, source and install routes |
| best Claude Code skills 2027, top Claude skills by task | /guides/best-claude-code-skills-2027 | Editorial picks, a use-case comparison, examples and checks |
| how to install Claude Code skills, SKILL.md, npx skills add, Claude skills vs plugins vs MCP | /guides/how-to-install-claude-code-skills | Three install approaches, scope, safety and official references |
| Claude UI design skills, frontend skills, coding skills, DevOps and cloud skills, SEO skills | /claude-skills/<section>/<category> | Actual categorized skills, crawlable numbered pages and source links |
| specific skill name + Claude Code install | /skills/<id> | Original source, public command, example and context |
| new Claude Code skills, updated agent skills | /updates | Dated index change counts and named examples |

## Additional query research

January 1 search-result review found the official Claude unified directory, independent Agent Skills directories, cross-agent SKILL.md installation resources, and editorial 2027 lists. These show four distinct intents: discovery, official marketplace navigation, compatibility/installation, and editorial selection. The homepage answers discovery directly, distinguishes Giverny from Anthropic, and links to the two practical guides. Avoid unsupported “all skills”, “largest”, or “best” claims about coverage or performance; users can verify the current count and original source. No reliable query volumes are available without a keyword-planning account.

## Long-tail content expansion
Qualitative SERP review on Jan 1 found dedicated comparison guides for frontend design/UI work, engineering workflows and SEO-specific skills. Three additional guides target distinct user intents rather than duplicating the general 2027 list:
- /guides/best-claude-code-skills-for-ui-design: Claude Code UI design skills, frontend design skills, landing page and React UI review.
- /guides/claude-code-skills-for-developers: Claude Code skills for developers, TDD, debugging, code review and QA.
- /guides/claude-code-skills-for-seo-and-ai-search: Claude Code SEO skills, AEO/GEO workflow, technical audit and content.
Each provides task selection, upstream documentation, example requests, acceptance checks and category links. No fake testing claims, invented keyword volumes or promises of citations. Evaluate using observed Search Console queries after the crawl.

## Search readiness

- Server-rendered HTML, consistent self-canonical URL, title, human-readable answers and internal links on every article/category.
- Category pages use real numbered links and distinct canonicals, so the full catalog can be traversed without JavaScript. The interactive search remains for visitors.
- The sitemap index joins the catalog sitemap and supplemental guide/pagination sitemap. `lastmod` comes from actual catalog, meaningful template and guide dates. Robots allows public pages and OAI-SearchBot, while excluding API endpoints.
- Article and breadcrumb structured data reflect visible content; do not promise rich results. Existing llms.txt is a convenience for consumers that read it, not a ranking switch.
- The scheduled workflow retains index refresh and IndexNow notifications. IndexNow is a hint for participating engines, not a guarantee or a Google sitemap submission.

## Measure results (requires owner's search platform access)

1. In [Google Search Console](https://search.google.com/search-console), verify the **URL prefix** property for `https://giverny-two.vercel.app/` and submit `https://giverny-two.vercel.app/sitemap-index.xml`. Check Indexing > Pages and URL Inspection for the two guides. Re-crawl requests cannot guarantee indexing.
2. In [Bing Webmaster Tools](https://www.bing.com/webmasters/), verify the same site and submit the sitemap. IndexNow automatically notifies participating engines after catalog updates.
3. Compare impressions, clicks, CTR and indexed canonical pages each week. Group queries by guide, category and skill detail; compare 28-day periods only once enough data exists.
4. In Vercel Analytics compare referral traffic from search and AI services, and use the optional support/copy event instrumentation when configured. Referrer observations are not comprehensive citation counts; direct traffic is ambiguous.
5. Share useful, transparent guides with relevant developer communities, respecting their posting rules. Earn links by providing a useful resource, not by buying links or gaming stars.

## Future custom domain

Keep one canonical host. When changing domains, configure the verified domain, set `GIVERNY_SITE_URL`, rebuild generated content, audit canonical/OG links on all static pages, then redirect old URLs one-for-one with 301s. Submit the new sitemap and monitor both properties. Do not buy or switch a domain until the owner requests it.

## Primary guidance

- Google: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- Google sitemap: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- Google spam policies: https://developers.google.com/search/docs/essentials/spam-policies
- OpenAI crawler controls: https://developers.openai.com/api/docs/bots
