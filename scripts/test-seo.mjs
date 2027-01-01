#!/usr/bin/env node
// Exercises server-rendered SEO pages without Chromium or network requests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SKILLS } from "../api/_skills.js";
import { SECTIONS, PAGE_SIZE, SITE, url, catSlug, SEC_SLUG, GUIDES } from "../api/_seo.js";
import handler from "../api/page.js";
const root = new URL("..", import.meta.url);
const get = q => {
  let body, status, headers={};
  handler({url:"/api/page?"+new URLSearchParams(q)}, {setHeader(k,v){headers[k]=v;},set statusCode(v){status=v;},end(html){body=html;}});
  return {body,status,headers};
};
const canon = (html,expected) => assert.ok(html.includes(`<link rel="canonical" href="${expected}">`), expected);
const jsonld = html => {
  const matches=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.ok(matches.length);
  return matches.map(m=>JSON.parse(m[1]));
};
const extractLocations = filename => [...readFileSync(new URL(filename,root),"utf8").matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,"&"));
const mainSitemap=extractLocations("sitemap.xml");
const extraSitemap=extractLocations("sitemap-content.xml");
const sitemap=new Set([...mainSitemap,...extraSitemap]);
assert.equal(sitemap.size,mainSitemap.length+extraSitemap.length,"duplicate sitemap URLs");
assert.deepEqual(extractLocations("sitemap-index.xml"),[SITE+"/sitemap.xml",SITE+"/sitemap-content.xml"]);
assert.match(readFileSync(new URL("robots.txt",root),"utf8"),/Sitemap: .*\/sitemap-index\.xml/);
assert.match(readFileSync(new URL("robots.txt",root),"utf8"),/User-agent: OAI-SearchBot\nAllow: \//);

const indexed = new Set();
let categories=0,pages=0;
for (const sec of SECTIONS) for(const cat of sec.cats) {
  const expected=SKILLS.filter(s=>s.section===sec.id&&s.cat===cat.id);
  if(!expected.length)continue;
  categories++;
  const found=new Set();
  for(let n=1;n<=Math.ceil(expected.length/PAGE_SIZE);n++){
    pages++;
    const q={type:"cat", section:SEC_SLUG[sec.id],cat:catSlug(cat)};
    if(n>1)q.page=String(n);
    const {status,body}=get(q);
    assert.equal(status,200);
    const canonical=url.catPage(sec.id,cat.id,n);
    canon(body,canonical);
    assert.ok(sitemap.has(canonical),canonical);
    jsonld(body);
    const ids=[...body.matchAll(/class="card" href="\/skills\/([^"]+)"/g)].map(m=>m[1]);
    assert.equal(ids.length,Math.min(PAGE_SIZE,expected.length-(n-1)*PAGE_SIZE));
    for(const id of ids) {
      assert.ok(!found.has(id),`duplicate across category pages: ${id}`);
      found.add(id);indexed.add(id);
    }
    if(n<Math.ceil(expected.length/PAGE_SIZE))assert.ok(body.includes(url.catPage(sec.id,cat.id,n+1)),"next page link missing");
  }
  assert.deepEqual([...found].sort(),expected.map(x=>x.id).sort());
}
assert.equal(indexed.size,SKILLS.length,"one or more skills lack crawlable category links");
for(const id of indexed)assert.ok(sitemap.has(url.skill(id)),id);
console.log(`PASS: ${indexed.size} unique skill links across ${pages} crawlable category pages in ${categories} categories; ${sitemap.size} canonical sitemap URLs`);

for(const id of ["frontend-design","impeccable","webapp-testing"]){
  const {status,body}=get({type:"skill",id});assert.equal(status,200);canon(body,url.skill(id));assert.match(body,/class="skill-command"/);assert.match(body,/id=|Get the install prompt/);assert.doesNotMatch(body,/Sign in with GitHub/);jsonld(body);
}
for(const guide of GUIDES){
  const {status,body}=get({type:"guide",id:guide.id});assert.equal(status,200);canon(body,url.guide(guide.id));assert.ok(sitemap.has(url.guide(guide.id)));assert.ok(body.includes("Editorial")||body.includes("editorial"));assert.match(body,/<article/);
  assert.ok(jsonld(body)[0]["@graph"].some(x=>x["@type"]==="Article"));
  assert.ok(body.includes("code.claude.com/docs/en/skills"));
  if(guide.section) {
    const sectionPage=get({type:"section",section:SEC_SLUG[guide.section]});
    assert.equal(sectionPage.status,200);
    assert.ok(sectionPage.body.includes(url.guide(guide.id)));
    const skillIds=[...new Set([...body.matchAll(/href="https:\/\/giverny-two\.vercel\.app\/skills\/([^"]+)"/g)].map(m=>m[1]))];
    assert.ok(skillIds.length>=3,guide.id+" requires at least three valid skills");
    for(const id of skillIds) assert.ok(indexed.has(id),id);
    assert.match(body,/Upstream source/);
    assert.match(body,/Example request/);
    assert.match(body,/Check the result/);
  }
}
for(const [type,canonical] of [["guides",url.guides()],["updates",url.updates()]]){
  const {status,body}=get({type});assert.equal(status,200);canon(body,canonical);assert.ok(sitemap.has(canonical));jsonld(body);
}
const update=get({type:"updates"}).body;
const changes=JSON.parse(readFileSync(new URL("data/changes.json",root),"utf8"));
assert.ok(update.includes(changes.date));assert.ok(update.includes(`${changes.added.length} new`));
for(const page of ["0","-1","999999","1.5","abc"]){
  assert.equal(get({type:"cat",section:"coding",cat:"general",page}).status,404);
}
assert.equal(get({type:"guide",id:"bad"}).status,404);
const home=readFileSync(new URL("index.html",root),"utf8");assert.ok(home.includes('href="/guides/best-claude-code-skills-2027"'));assert.ok(home.includes('href="/guides/how-to-install-claude-code-skills"'));
console.log("PASS: public install instructions, all article guides, update counts, structured data, crawler rules and invalid routes");
