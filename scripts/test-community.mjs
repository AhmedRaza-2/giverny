// Local integration test: exercise the real Redis Lua scripts against a disposable
// loopback Redis process, adapting its CLI to the hosted REST response shape.
// Usage: REDIS_SERVER=/path/redis-server REDIS_CLI=/path/redis-cli npm run test:community
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import net from "node:net";
import { createRequire } from "node:module";
const exec = promisify(execFile);
const port = await new Promise(resolve => { const s=net.createServer().listen(0,"127.0.0.1",()=>{ const p=s.address().port; s.close(()=>resolve(p)); }); });
const cli = process.env.REDIS_CLI || "redis-cli";
const server = spawn(process.env.REDIS_SERVER || "redis-server", ["--bind","127.0.0.1","--port",String(port),"--save","","--appendonly","no"], {stdio:["ignore","ignore","inherit"]});
let ready = false;
try {
  for (let i=0;i<30;i++) { try { const r=await exec(cli,["-p",String(port),"PING"]); if(r.stdout.trim()==="PONG"){ready=true;break;} } catch {} await new Promise(r=>setTimeout(r,100)); }
  assert.ok(ready,"test Redis process failed to start");
  const disabled = await exec(process.execPath, ["--input-type=module","-e",`
    import assert from 'node:assert/strict';
    import handler from './api/community.js';
    import search from './api/search.js';
    async function call(fn, url, method = 'GET') {
      let result; await fn({url,method,headers:{}},{setHeader(){},end(t){result=[this.statusCode, JSON.parse(t)]}});
      return result;
    }
    assert.deepEqual(await call(handler,'/api/community'),[200,{available:false,feedback:false}]);
    assert.equal((await call(handler,'/api/community','POST'))[0],503);
    let [status,body] = await call(search,'/api/search?q=react&sort=community');
    assert.equal(status,200); assert.equal(body.communitySort,false); assert.ok(body.results.length);
  `], {env:{...process.env,GIVERNY_REDIS_REST_URL:"",UPSTASH_REDIS_REST_URL:"",KV_REST_API_URL:"",SESSION_SECRET:"",GIVERNY_COMMUNITY_SECRET:""}});
  process.env.GIVERNY_REDIS_REST_URL = "https://local-test.invalid";
  process.env.GIVERNY_REDIS_REST_TOKEN = "fake-test-token";
  process.env.GIVERNY_COMMUNITY_SECRET = "test-secret-test-secret-test-secret-test";
  process.env.GIVERNY_FEEDBACK_API_KEY = "";
  process.env.RESEND_API_KEY = "";
  const nativeFetch = globalThis.fetch;
  const cmd = async parts => {
    try {
      const r = await exec(cli,["-p",String(port),"-2","--json",...parts.map(String)]);
      return {result:JSON.parse(r.stdout)};
    } catch(e) { return {error:String(e.message)}; }
  };
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith("https://local-test.invalid")) return nativeFetch(url,opts);
    assert.equal(opts.headers.Authorization,"Bearer fake-test-token");
    const body=JSON.parse(opts.body);
    const result = String(url).endsWith("/pipeline") ? await Promise.all(body.map(cmd)) : await cmd(body);
    return new Response(JSON.stringify(result),{status:200});
  };
  const { default: community } = await import("../api/community.js");
  const { default: search } = await import("../api/search.js");
  const call = async (url="/api/community", {method="GET", cookie="", body, origin="http://localhost", authorization}={}) => {
    let result, headers={};
    const handler=url.startsWith("/api/search")?search:community;
    await handler({method,url,headers:{host:"localhost",origin,cookie,"content-type":"application/json",authorization},body,socket:{remoteAddress:"127.0.0.1"}},{
      setHeader(k,v){headers[k]=v;},end(t){result={status:this.statusCode,body:JSON.parse(t),headers};}
    });
    return result;
  };
  const a = await call(), b = await call();
  assert.equal(a.body.available,true); assert.equal(a.body.feedback,true); assert.deepEqual(a.body.scores,{});
  const cookie = a.headers["Set-Cookie"].split(";")[0], otherCookie = b.headers["Set-Cookie"].split(";")[0];
  assert.match(a.headers["Set-Cookie"],/HttpOnly; SameSite=Lax/);
  assert.notEqual(cookie,otherCookie);
  const post = (data, c=cookie, origin)=>call("/api/community",{method:"POST",cookie:c,body:data,origin});
  const id = "frontend-design", otherId = "impeccable";
  assert.equal((await post({action:"vote",id,star:true},cookie,"https://attacker.invalid")).status,403);
  assert.equal((await post({action:"vote",id,star:true},"gv_community=forged")).status,403);
  assert.equal((await post({action:"vote",id:"not-a-skill",star:true})).status,400);
  assert.equal((await post({action:"vote",id,star:true})).body.scores[id],1);
  const pair = await Promise.all([post({action:"vote",id,star:true}),post({action:"vote",id,star:true})]);
  assert.ok(pair.every(r=>r.body.scores[id]===1),"duplicate same browser");
  let r=await post({action:"vote",id,star:true},otherCookie);
  assert.equal(r.body.scores[id],2); assert.equal(r.body.ranks[id],1);
  r=await post({action:"vote",id:otherId,star:true},otherCookie);
  assert.equal(r.body.ranks[otherId],2);
  r=await post({action:"vote",id,star:false});
  assert.equal(r.body.scores[id],1); assert.equal(r.body.ranks[id],1); assert.equal(r.body.ranks[otherId],1);
  assert.ok(!r.body.selected.includes(id));
  r=await call("/api/search?sort=community&limit=2");
  assert.ok(r.body.communitySort); assert.deepEqual(new Set(r.body.results.map(x=>x.id)),new Set([id,otherId]));
  r=await post({action:"vote",id,star:false},otherCookie);
  assert.ok(!(id in r.body.scores),"zero scores omitted");

  assert.equal((await post({action:"feedback",category:"Suggestion",message:"too short"})).status,400);
  assert.equal((await post({action:"feedback",category:"Suggestion",message:"Synthetic local feedback only.",website:"spam"})).status,400);
  const feedback={action:"feedback",category:"Suggestion",message:"Synthetic local feedback only."};
  r=await post(feedback);
  assert.equal(r.status,200); assert.equal(r.body.stored,true); assert.equal(r.body.emailAccepted,false);
  assert.equal((await post(feedback)).status,200);
  const inbox = (await cmd(["LRANGE","giverny:community:v1:feedback:inbox","0","-1"])).result.map(row=>JSON.parse(row));
  assert.equal(inbox.length,1); assert.equal(inbox[0].message,feedback.message);
  assert.ok(!JSON.stringify((await call()).body).includes(feedback.message),"feedback private");
  assert.equal((await post({...feedback,message:"second local feedback message"})).status,200);
  assert.equal((await post({...feedback,message:"third local feedback message"})).status,200);
  assert.equal((await post({...feedback,message:"fourth local feedback message"})).status,429);
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) {
    // Use the same local entry points as production with the isolated Redis adapter.
    process.argv[2] = "0";
    const { server: site } = await import("./dev.mjs");
    if (!site.listening) await new Promise(r=>site.once("listening",r));
    const browser = await createRequire(import.meta.url)("playwright").chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    try {
      const base = "http://127.0.0.1:" + site.address().port;
      const ctx = await browser.newContext({ viewport:{width:390,height:844} });
      await ctx.route("https://fonts.googleapis.com/**", r=>r.fulfill({status:200,contentType:"text/css",body:""}));
      const page = await ctx.newPage(), errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.goto(base+"/?skill=frontend-design");
      const row = page.locator('.row[data-id="frontend-design"]');
      const star = row.locator('[data-community-vote]');
      await star.waitFor({state:"visible"});
      await star.click();
      await page.waitForFunction(()=>document.querySelector('.row[data-id="frontend-design"] [data-community-vote]')?.getAttribute('aria-pressed')==="true");
      assert.equal(await star.locator("span").textContent(),"1");
      assert.ok(await row.locator('[data-community-rank]').isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"mobile overflow");
      await page.goto(base+"/");
      await page.locator("#community-sort").waitFor({state:"visible"});
      await page.selectOption("#community-sort","community");
      await page.waitForFunction(()=>document.querySelector("#result-line")?.textContent.includes("Community stars first."));
      const top = await page.locator(".row").first().getAttribute("data-id");
      assert.ok(["frontend-design","impeccable"].includes(top));
      const ctx2=await browser.newContext(), page2=await ctx2.newPage();
      await ctx2.route("https://fonts.googleapis.com/**", r=>r.fulfill({status:200,contentType:"text/css",body:""}));
      await page2.goto(base+"/skills/frontend-design");
      const detail=page2.locator('[data-community-vote]');
      await detail.waitFor({state:"visible"});
      assert.equal(await detail.locator("span").textContent(),"1");
      assert.equal(await detail.getAttribute("aria-pressed"),"false");
      await detail.click();
      await page2.waitForFunction(()=>document.querySelector('[data-community-vote] span')?.textContent==="2");
      await detail.click();
      await page2.waitForFunction(()=>document.querySelector('[data-community-vote] span')?.textContent==="1");
      await page.locator("[data-feedback-open]").first().click();
      await page.locator("#community-feedback-form").waitFor({state:"visible"});
      await page.locator("#community-feedback-form textarea").fill("Browser test website feedback; synthetic data only.");
      await page.locator("#community-feedback-form button[type=submit]").click();
      await page.waitForFunction(()=>document.querySelector("#community-feedback-result")?.textContent.includes("stored in the private"));
      assert.deepEqual(errors,[]);
      await ctx.close(); await ctx2.close();
      console.log("PASS: desktop/mobile browser stars, cross-browser count, community sort, skill detail, private feedback form");
    } finally { await browser.close(); await new Promise(r=>site.close(r)); }
  }
  console.log("PASS: real Redis atomic votes, duplicate suppression, removal, shared counts, ties, global sorting, origin/session checks, feedback inbox, deduplication, privacy, rate limit, and disabled fallback");
} finally { server.kill(); }
