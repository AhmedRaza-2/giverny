#!/usr/bin/env node
// End-to-end test of public copying and optional support: real API handlers and browser.
// Usage: node scripts/test-gate.mjs   (needs Playwright with Chromium)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const SITE_PORT = 3011, SITE = `http://localhost:${SITE_PORT}`;
const site = spawn(process.execPath, ["scripts/dev.mjs", String(SITE_PORT)], {
  cwd: root, stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, GITHUB_CLIENT_ID: "", GITHUB_CLIENT_SECRET: "", SESSION_SECRET: "", GIVERNY_COMMUNITY_SECRET: "", GIVERNY_REDIS_REST_URL: "", UPSTASH_REDIS_REST_URL: "", KV_REST_API_URL: "" }
});
await new Promise(r => site.stdout.once("data", r));

let failures = 0;
const step = async (name, fn) => {
  try { await fn(); console.log("  ✓", name); }
  catch (e) { failures++; console.log("  ✗", name, "\n     ", e.message.split("\n")[0]); }
};

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
await ctx.route("https://api.github.com/**", r => r.fulfill({ status: 404, body: "" }));
await ctx.route("**/fonts.googleapis.com/**", r => r.fulfill({ status: 200, contentType: "text/css", body: "" }));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const reveal = async id => page.evaluate(async id => { const r = await fetch(`/api/reveal?id=${id}`); return { status: r.status, body: await r.json() }; }, id);
const clip = () => page.evaluate(() => navigator.clipboard.readText());
const QUERY = { "frontend-design": "frontend design", impeccable: "impeccable", gsap: "gsap skills", "taste-skill": "taste skill" };
const showRow = async id => { await page.fill("#q", QUERY[id] || id); await page.waitForSelector(`.row[data-id="${id}"]`, { timeout: 5000 }); };
const clickCopy = async id => { await showRow(id); await page.click(`.row[data-id="${id}"] [data-act="prompt"]`); await page.waitForTimeout(400); };
console.log("Public copy and optional support tests");

await step("search results never include install commands", async () => {
  for (const q of ["", "edit a video", "stripe payments", "impeccable"]) {
    const txt = await (await fetch(`${SITE}/api/search?q=${encodeURIComponent(q)}&limit=100`)).text();
    assert.ok(!/"cmd"|"alt"|"plugin"|plugin install|"prompt"/.test(txt), `commands leaked for "${q}"`);
  }
  assert.equal((await fetch(`${SITE}/data/skills.json`)).status, 404);
});
await step("search understands intent", async () => {
  const top = async q => (await (await fetch(`${SITE}/api/search?q=${encodeURIComponent(q)}`)).json()).results.slice(0, 5).map(r => r.section + "/" + r.cat);
  assert.ok((await top("edit a video")).some(c => c.startsWith("media/")), "video");
  assert.ok((await top("add login to my app")).includes("coding/auth"), "login");
  assert.ok((await top("improve my seo")).includes("marketing/seo"), "seo");
});
await step("server-only files are not reachable", async () => {
  for (const p of ["/api/_skills", "/api/_lib", "/api/_index", "/api/_featured", "/api/_skills.js", "/api/_index.js"]) assert.equal((await fetch(SITE + p)).status, 404, p);
});
await step("unconfigured community is honest and feedback has a public fallback", async () => {
  await page.goto(SITE + "/");
  await page.waitForSelector("#community-note");
  assert.match(await page.locator("#community-note").textContent(),/not available/);
  assert.equal(await page.locator("#community-sort").isVisible(),false);
  await page.locator("[data-feedback-open]").first().click();
  assert.equal(await page.locator("#community-feedback-form").isVisible(),false);
  assert.equal(await page.locator("#community-feedback-fallback").isVisible(),true);
  assert.equal(await page.locator("#community-feedback-fallback a").nth(0).getAttribute("href"),"https://www.linkedin.com/in/ahmed-r-43b6a1266/");
  assert.equal(await page.locator("#community-feedback-fallback a").nth(1).getAttribute("href"),"https://github.com/AhmedRaza-2/giverny/issues/new");
  await page.locator(".community-dialog [aria-label='Close feedback']").click();
});
await step("signed-out: public reveal works without OAuth credentials", async () => {
  await page.goto(SITE + "/");
  const result = await reveal("frontend-design");
  assert.equal(result.status, 200);
  assert.match(result.body.prompt, /frontend-design/);
  assert.equal(await page.locator("#support-card").isVisible(), false);
});
await step("copy succeeds and only then opens an optional support message", async () => {
  await page.evaluate(() => navigator.clipboard.writeText("EMPTY"));
  await clickCopy("impeccable");
  const text = await clip();
  assert.match(text, /npx impeccable install/);
  assert.match(text, /Found on Giverny: http:\/\/localhost:3011/);
  assert.ok(await page.locator("#support-card").isVisible());
  assert.equal(await page.locator("#support-card [data-support-target='github_star']").getAttribute("href"), "https://github.com/AhmedRaza-2/giverny");
  assert.equal(await page.locator("#support-card [data-support-target='linkedin_profile']").getAttribute("href"), "https://www.linkedin.com/in/ahmed-r-43b6a1266/");
  assert.equal(await page.locator(".btn.locked").count(), 0);
  await page.click("#support-skip");
  assert.equal(await page.locator("#support-card").isVisible(), false);
  await clickCopy("taste-skill");
  assert.match(await clip(), /taste-skill/);
  assert.equal(await page.locator("#support-card").isVisible(), false, "support prompt repeated");
});
await step("new browser session: support can be dismissed with Escape", async () => {
  await page.evaluate(() => sessionStorage.removeItem("giverny.support_seen"));
  await page.reload();
  await clickCopy("frontend-design");
  assert.ok(await page.locator("#support-card").isVisible());
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#support-card").isVisible(), false);
});
await step("expanding a row shows real commands without sign-in", async () => {
  await showRow("gsap"); await page.click('.row[data-id="gsap"] .r-title');
  await page.waitForFunction(() => document.querySelector('.row[data-id="gsap"] .row-detail')?.textContent.includes("greensock/gsap-skills"));
  assert.match(await page.textContent('.row[data-id="gsap"] .row-detail'), /greensock\/gsap-skills/);
});
await step("selected wordmark renders on all layouts and has no flower spin", async () => {
  for (const theme of ["light", "dark"]) {
    const branded = await browser.newContext({colorScheme:theme,viewport:{width:390,height:844}});
    await branded.route("https://fonts.googleapis.com/**", r=>r.fulfill({status:200,contentType:"text/css",body:""}));
    const p = await branded.newPage();
    for (const path of ["/","/skills/frontend-design","/guides","/pdf-editor","/video-downloader"]) {
      await p.goto(SITE+path);
      const head=p.locator(".top .brand-wordmark"), foot=p.locator(".foot .brand-wordmark");
      await head.waitFor({state:"visible"});
      assert.equal(await head.getAttribute("alt"),"Giverny");
      assert.equal(await foot.getAttribute("src"),"/assets/brand/giverny-wordmark.svg");
      assert.equal(await p.locator(".brand-mark, symbol#mark").count(),0);
      const mark=await head.evaluate(img=>({loaded:img.complete&&img.naturalWidth>0, content:getComputedStyle(img).content, width:img.getBoundingClientRect().width}));
      assert.ok(mark.loaded);
      assert.ok(mark.width>=100);
      assert.match(mark.content,/giverny-wordmark-ink\.svg/);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"horizontal overflow "+path);
    }
    await p.setViewportSize({width:1280,height:900});
    await p.goto(SITE+"/");
    assert.ok((await p.locator(".top .brand-wordmark").boundingBox()).width>130);
    await p.locator(".top .brand").hover();
    assert.equal(await p.locator(".top .brand-wordmark").evaluate(el=>getComputedStyle(el).transform),"none");
    await branded.close();
  }
  for (const path of ["/favicon.svg","/apple-touch-icon.png","/assets/brand/giverny-icon-square.png","/assets/brand/giverny-wordmark.svg","/og.png"]) {
    assert.equal((await fetch(SITE+path)).status,200,path);
  }
});
await step("white outer frame surrounds the original dark hero at both viewport sizes", async () => {
  for(const theme of ["dark","light"]){
    const context=await browser.newContext({colorScheme:theme,reducedMotion:"reduce",viewport:{width:390,height:844}});
    await context.route("https://fonts.googleapis.com/**",r=>r.fulfill({status:200,contentType:"text/css",body:""}));
    const p=await context.newPage();
    for(const width of [390,1440]) {
      await p.setViewportSize({width,height:900});
      await p.goto(SITE+"/");
      const styles=await p.evaluate(()=>{
        const shell=document.querySelector(".site-shell"), frame=document.querySelector(".hero-frame"), hero=document.querySelector(".hero"), line=document.querySelector(".hero h1 .line:last-child");
        return {shell:getComputedStyle(shell).backgroundColor,frame:getComputedStyle(frame).backgroundColor,hero:getComputedStyle(hero).backgroundImage,radius:getComputedStyle(hero).borderRadius,left:hero.getBoundingClientRect().left,right:innerWidth-hero.getBoundingClientRect().right,gradient:getComputedStyle(line).backgroundImage,search:getComputedStyle(document.querySelector(".search")).backgroundColor};
      });
      assert.equal(styles.shell,"rgb(248, 248, 245)");assert.equal(styles.frame,"rgb(248, 248, 245)");
      assert.ok(styles.left>=12&&styles.right>=12);assert.ok(parseInt(styles.radius)>0);
      assert.match(styles.hero,/rgb\(24, 33, 74\)/);
      assert.match(styles.gradient,/rgb\(61, 214, 245\)/);
      assert.match(styles.gradient,/rgb\(155, 135, 255\)/);
      assert.equal(styles.search,"rgba(255, 255, 255, 0.97)");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    await context.close();
  }
});
await step("header social icons are visible without the profile photo on mobile and desktop", async () => {
  for (const size of [{width: 1280,height: 800}, {width: 360,height: 800}]) {
    await page.setViewportSize(size);
    for (const path of ["/", "/skills/frontend-design", "/claude-skills", "/pdf-editor", "/video-downloader"]) {
      await page.goto(SITE + path);
      const nav = page.locator(".creator-links");
      assert.ok(await nav.isVisible(), path);
      assert.equal(await nav.locator("[data-support-target='github_profile']").getAttribute("href"), "https://github.com/AhmedRaza-2");
      assert.ok(await nav.locator("[data-support-target='linkedin_profile']").isVisible());
      assert.equal(await nav.locator("img").count(),0);
      assert.equal(await nav.locator("[data-support-target='linkedin_profile']").getAttribute("href"),"https://www.linkedin.com/in/ahmed-r-43b6a1266/");
      const rect = await nav.boundingBox();
      assert.ok(rect.x + rect.width <= size.width + 1, path + " header overflow");
    }
  }
  await page.setViewportSize({width: 1280,height: 800});
});
await step("compact navigation stays in one row; desktop disclosures and touch menu expose all links", async () => {
  for(const width of [1440,1024,900,768,390,320]){
    await page.setViewportSize({width,height:850});
    await page.goto(SITE+"/");
    const logo=await page.locator(".top .brand").boundingBox(), actions=await page.locator(".nav-actions").boundingBox();
    assert.ok(Math.abs((logo.y+logo.height/2)-(actions.y+actions.height/2))<5,"single row at "+width);
    assert.equal(await page.locator(".site-tabs").count(),0);
    assert.equal(await page.locator(".top .creator-avatar").count(),0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow at "+width);
    const mobile=width<=900;
    assert.equal(await page.locator(".nav-primary").isVisible(),!mobile);
    assert.equal(await page.locator(".nav-mobile").isVisible(),mobile);
    const activating=mobile?page.locator(".nav-mobile summary"):page.locator('summary[aria-controls="nav-tools"]');
    await activating.focus(); await page.keyboard.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-expanded")==="true");
    const panel=page.locator(mobile?"#nav-mobile-panel":"#nav-tools");
    assert.ok(await panel.locator('a[href="/pdf-editor"]').isVisible());assert.ok(await panel.locator('a[href="/video-downloader"]').isVisible());
    if(mobile){for(const path of ["/","/claude-skills","/guides","/updates","/#faq"])assert.ok(await panel.locator('a[href="'+path+'"]').isVisible());}
    await page.keyboard.press("Tab");
    assert.ok(await panel.evaluate(el=>el.contains(document.activeElement)));
    await page.keyboard.press("Escape");
    assert.equal(await activating.getAttribute("aria-expanded"),"false");
    assert.ok(await activating.evaluate(el=>el===document.activeElement));
    await activating.click(); await panel.waitFor({state:"visible"}); await page.mouse.click(4,110); await panel.waitFor({state:"hidden"});
    if(!mobile){
      const resources=page.locator('summary[aria-controls="nav-resources"]');
      await resources.click();
      assert.ok(await page.locator('#nav-resources a[href="/guides"]').isVisible());
      assert.ok(await page.locator('#nav-resources a[data-nav-submit]').isVisible());
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({width:390,height:844});await page.goto(SITE+"/");
  await page.locator(".nav-mobile summary").click();await page.locator('#nav-mobile-panel a[href="/pdf-editor"]').click();
  await page.waitForURL("**/pdf-editor");
  assert.ok(await page.locator(".nav-mobile summary").isVisible());
  await page.setViewportSize({width:1280,height:800});
});
await step("unknown skill id returns 404", async () => {
  assert.equal((await reveal("not-a-skill")).status, 404);
});
await step("SEO: skill, category, section and directory pages render real HTML with valid JSON-LD", async () => {
  for (const [path, h1] of [["/skills/frontend-design", "Frontend Design"], ["/claude-skills/coding/security", "Best Claude Skills for Security"], ["/claude-skills/video", "Claude Skills for Video"], ["/claude-skills", "Claude Skills Directory"]]) {
    const r = await fetch(SITE + path); const html = await r.text();
    assert.equal(r.status, 200, path);
    assert.match(html, new RegExp(`<h1>${h1}`), `${path} h1`);
    assert.match(html, /<link rel="canonical" href="https:\/\/[^"]+">/, `${path} canonical`);
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
    if (path.startsWith("/skills/")) assert.match(html, /class="skill-command"/, "public install route missing");
  }
  assert.equal((await fetch(SITE + "/skills/not-a-real-skill")).status, 404);
});
await step("SEO: home page has skills, FAQ and structured data without JavaScript", async () => {
  const html = await (await fetch(SITE + "/")).text();
  assert.ok((html.match(/class="row"/g) || []).length >= 20, "pre-rendered rows");
  assert.match(html, /"@type":"FAQPage"/); assert.match(html, /"@type":"SearchAction"/);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
});
await step("SEO: sitemap, robots and llms.txt are published", async () => {
  const sm = await (await fetch(SITE + "/sitemap.xml")).text();
  assert.ok((sm.match(/<url>/g) || []).length > 10000, "sitemap size");
  assert.match(await (await fetch(SITE + "/robots.txt")).text(), /GPTBot[\s\S]*Sitemap:/);
  assert.match(await (await fetch(SITE + "/llms.txt")).text(), /^# Giverny/);
});
await step("deep link /?skill=id opens that skill", async () => {
  await page.goto(SITE + "/?skill=impeccable"); await page.waitForSelector('.row[data-id="impeccable"] .row-detail', { timeout: 8000 });
});
await step("tool pages: PDF editor and video downloader are served, crawlable and linked from every compact navigation", async () => {
  for (const [path, h1] of [["/pdf-editor", "Edit any PDF"], ["/video-downloader", "Download videos and audio"]]) {
    const r = await fetch(SITE + path); const html = await r.text(); assert.equal(r.status, 200, path);
    assert.match(html, new RegExp(h1)); assert.match(html, /<link rel="canonical" href="https:\/\/[^"]+">/); assert.match(html, /class="top-nav compact-nav"/);
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }
  for (const path of ["/", "/claude-skills", "/skills/frontend-design"]) assert.match(await (await fetch(SITE + path)).text(), /href="\/pdf-editor"[^>]*>PDF editor/, path + " lacks the PDF editor tab");
  for (const f of ["/assets/vendor/pdf-lib.min.js", "/assets/vendor/fontkit.umd.min.js", "/assets/vendor/mux.min.js", "/assets/vendor/pdfjs/pdf.min.mjs", "/assets/vendor/pdfjs/pdf.worker.min.mjs", "/assets/pdf-editor.js", "/assets/video-downloader.js"]) assert.equal((await fetch(SITE + f)).status, 200, f);
  const sm = await (await fetch(SITE + "/sitemap.xml")).text(); assert.match(sm, /\/pdf-editor</); assert.match(sm, /\/video-downloader</);
});
await step("PDF editor opens a document in the browser and edits export", async () => {
  await page.goto(SITE + "/pdf-editor"); await page.click("#pe-sample"); await page.waitForSelector(".orig", { timeout: 15000 });
  await page.locator(".orig").nth(2).click(); await page.waitForSelector(".it.txt.editing"); await page.keyboard.type("Edited in test"); await page.keyboard.press("Escape");
  const n = await page.evaluate(async () => (await window.__pe.buildPdf()).length); assert(n > 1000, "exported PDF too small");
});
await step("video downloader explains that YouTube links can't be downloaded and offers nothing for them", async () => {
  await page.goto(SITE + "/video-downloader"); await page.fill("#vd-input", "https://www.youtube.com/watch?v=abc"); await page.click("#vd-go"); await page.waitForSelector("#vd-list .vi-help");
  assert.equal(await page.locator("#vd-list .opt").count(), 0); assert.match(await page.textContent("#vd-list .vi-help"), /can’t be downloaded here/);
});
await step("SEO: guides, update report, pagination and canonicals", async () => {
  for (const p of ["/guides","/guides/best-claude-code-skills-2027","/guides/how-to-install-claude-code-skills","/updates","/claude-skills/coding/general?page=2"]) {
    const r=await fetch(SITE+p); const html=await r.text(); assert.equal(r.status,200,p);
    assert.ok(html.includes("https://giverny-two.vercel.app"+p), "canonical missing "+p);
    for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }
  assert.equal((await fetch(SITE+"/claude-skills/coding/general?page=99999")).status,404);
  const sm = await (await fetch(SITE+"/sitemap-content.xml")).text();
  assert.match(sm,/\/guides\/best-claude-code-skills-2027/);
  assert.match(sm,/\/claude-skills\/coding\/general\?page=2/);
});
await step("no page errors", async () => { assert.deepEqual(errors, []); });

await browser.close(); site.kill();
console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
