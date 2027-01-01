#!/usr/bin/env node
// Notify IndexNow-participating search engines of new, updated or removed URLs.
// Submission is a discovery hint, not a guarantee of crawling, indexing, or ranking.
// Usage: node scripts/indexnow.mjs            (pings pages from data/changes.json plus the main pages)
//        node scripts/indexnow.mjs --all      (pings the main pages and every featured skill)
// The key is public by design; build-public.mjs publishes it at /<key>.txt.
export const INDEXNOW_KEY = "ee22b168a363112d6794a18f46a3467b";

if (import.meta.url === `file://${process.argv[1]}`) {
  const seo = await import("../api/_seo.js");
  const { readFile } = await import("node:fs/promises");
  const { SKILLS } = await import("../api/_skills.js");
  const changes = JSON.parse(await readFile(new URL("../data/changes.json", import.meta.url), "utf8").catch(() => "{}"));
  const ids = process.argv.includes("--all") ? SKILLS.filter(s => s.featured).map(s => s.id) : [...(changes.added || []), ...(changes.updated || []), ...(changes.removed || [])];
  const urlList = [...new Set([seo.url.home(), seo.url.hub(), seo.url.guides(), seo.url.updates(), ...seo.GUIDES.map(g=>seo.url.guide(g.id)), ...seo.SECTIONS.map(s => seo.url.section(s.id)), ...seo.SECTIONS.flatMap(s => s.cats.filter(c=>SKILLS.some(k=>k.section===s.id && k.cat===c.id)).map(c => seo.url.cat(s.id,c.id))), ...ids.slice(0, 9000).map(seo.url.skill)])];
  const extra = seo.SECTIONS.flatMap(s=>s.cats.flatMap(c=>{ const count=SKILLS.filter(k=>k.section===s.id&&k.cat===c.id).length; return Array.from({length:Math.max(0,Math.ceil(count/seo.PAGE_SIZE)-1)},(_,i)=>seo.url.catPage(s.id,c.id,i+2)); }));
  urlList.push(...extra);
  if(process.argv.includes("--dry-run")) { console.log(`IndexNow dry run: ${urlList.length} URLs, including ${extra.length} paginated pages`); process.exit(0); }
  const host = new URL(seo.SITE).host;
  const r = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${seo.SITE}/${INDEXNOW_KEY}.txt`, urlList })
  });
  console.log(`IndexNow: ${urlList.length} URLs -> HTTP ${r.status}`);
  if (!r.ok) process.exitCode = 1;
}
