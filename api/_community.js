// Optional server-only community store. Uses a dedicated Redis REST database; the
// generated skill index and normal search never depend on this integration.
import crypto from "node:crypto";
import { SKILLS } from "./_skills.js";

const activeIds = new Set(SKILLS.map(s => s.id));
const base = (process.env.GIVERNY_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").replace(/\/$/, "");
const token = process.env.GIVERNY_REDIS_REST_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
const secret = process.env.GIVERNY_COMMUNITY_SECRET || process.env.SESSION_SECRET || "";
const prefix = "giverny:community:v1:";
const scoresKey = prefix + "stars";
const cookieName = "gv_community";
const sign = val => crypto.createHmac("sha256", secret).update(val).digest("base64url");
export const votingConfigured = () => base.startsWith("https://") && !!token && secret.length >= 32;
const emailKey = process.env.GIVERNY_FEEDBACK_API_KEY || process.env.RESEND_API_KEY || "";
const emailTo = process.env.GIVERNY_FEEDBACK_TO || "";
const emailFrom = process.env.GIVERNY_FEEDBACK_FROM || "";
export const feedbackConfigured = () => votingConfigured();
export const feedbackEmailConfigured = () => feedbackConfigured() && !!(emailKey && emailTo && emailFrom);
const feedbackKey = prefix + "feedback:inbox";
export const validSkill = id => typeof id === "string" && id.length <= 150 && activeIds.has(id);

async function redis(command, pipeline = false) {
  const response = await fetch(base + (pipeline ? "/pipeline" : "/"), {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(command), cache: "no-store", signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("community_store");
  const body = await response.json();
  const unwrap = r => { if (!r || r.error || !Object.hasOwn(r, "result")) throw new Error("community_store"); return r.result; };
  return pipeline ? body.map(unwrap) : unwrap(body);
}
export function readVoter(req) {
  try {
    const val = (req.headers.cookie || "").split(";").map(p => p.trim()).find(p => p.startsWith(cookieName + "="))?.slice(cookieName.length + 1) || "";
    const [uuid, signature, extra] = val.split(".");
    if (extra !== undefined || !/^[a-f0-9-]{36}$/.test(uuid) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
    const a = Buffer.from(signature), b = Buffer.from(sign("cookie:" + uuid));
    return a.length === b.length && crypto.timingSafeEqual(a,b) ? uuid : null;
  } catch { return null; }
}
export function ensureVoter(req, res) {
  const old = readVoter(req);
  if (old) return old;
  const uuid = crypto.randomUUID();
  const secure = req.headers["x-forwarded-proto"] === "https" || process.env.VERCEL ? "; Secure" : "";
  const line = cookieName + "=" + uuid + "." + sign("cookie:" + uuid) + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000" + secure;
  res.setHeader("Set-Cookie", line);
  return uuid;
}
const userKey = voter => prefix + "u:" + voter;
const day = () => new Date().toISOString().slice(0,10);
// Vercel sets x-vercel-forwarded-for to its observed client address. Store only
// a dated, secret-key hash, not the raw IP. It is a coarse abuse limiter, not an identity.
const networkKey = req => sign("rate:" + day() + ":" + (req.headers["x-vercel-forwarded-for"] || req.socket?.remoteAddress || "unknown"));
export function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o || req.headers["sec-fetch-site"] === "cross-site") return false;
  try {
    const u = new URL(o);
    const host = req.headers.host || "";
    const forwarded = String(req.headers["x-forwarded-proto"] || (process.env.VERCEL ? "https" : "http")).split(",")[0].trim();
    return u.host === host && u.protocol === forwarded + ":" && !u.username && !u.password;
  } catch { return false; }
}
export async function readJson(req) {
  if (!(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) return null;
  if (Number(req.headers["content-length"] || 0) > 16000) return null;
  if (req.body !== undefined) {
    const raw = typeof req.body === "string" || Buffer.isBuffer(req.body) ? String(req.body) : JSON.stringify(req.body);
    if (raw.length > 16000) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 16000) return null; }
  try { return JSON.parse(raw); } catch { return null; }
}

function parseScores(flat) {
  const result = Object.create(null);
  for (let i = 0; i < flat.length; i += 2) {
    const id = flat[i], count = Number(flat[i + 1]);
    if (activeIds.has(id) && Number.isSafeInteger(count) && count > 0) result[id] = count;
  }
  return result;
}
export function rankOf(scores) {
  const entries = Object.entries(scores).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const ranks = Object.create(null);
  let rank = 0, previous = -1;
  entries.forEach(([id, n], i) => { if (n !== previous) rank = i + 1; ranks[id] = rank; previous = n; });
  return ranks;
}
export async function scoreSnapshot() {
  return parseScores(await redis(["ZRANGE", scoresKey, "0", "-1", "WITHSCORES"]));
}
export async function communityState(voter) {
  const [rawScores, selected] = await redis([["ZRANGE", scoresKey, "0", "-1", "WITHSCORES"], ["SMEMBERS", userKey(voter)]], true);
  const scores = parseScores(rawScores);
  return { available: true, feedback: feedbackConfigured(), feedbackEmail: feedbackEmailConfigured(), scores, ranks: rankOf(scores), selected: selected.filter(id => activeIds.has(id)) };
}

// Atomic set/unset. Explicit desired state makes retries idempotent. A browser gets
// one vote per skill; rate limits reduce clearing-cookie abuse and noisy scripts.
const voteLua = `
local exists = redis.call('SISMEMBER', KEYS[1], ARGV[1])
local desired = tonumber(ARGV[2])
if exists == desired then return 1 end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= 80 or tonumber(redis.call('GET', KEYS[4]) or '0') >= 80 or tonumber(redis.call('GET', KEYS[5]) or '0') >= 8 then return 0 end
for i=3,5 do
  local n = redis.call('INCR', KEYS[i]); if n == 1 then redis.call('EXPIRE', KEYS[i], 172800) end
end
if desired == 1 then
  redis.call('SADD', KEYS[1], ARGV[1]); redis.call('ZINCRBY', KEYS[2], 1, ARGV[1])
else
  redis.call('SREM', KEYS[1], ARGV[1]); local score = redis.call('ZINCRBY', KEYS[2], -1, ARGV[1])
  if tonumber(score) <= 0 then redis.call('ZREM', KEYS[2], ARGV[1]) end
end
return 1
`;
export async function vote(req, voter, id, state) {
  const d = day(), network = networkKey(req), r = await redis(["EVAL", voteLua, 5, userKey(voter), scoresKey, prefix+"limit:u:"+d+":"+voter, prefix+"limit:net:"+network, prefix+"limit:skill:"+network+":"+id, id, state ? "1" : "0"]);
  return Number(r) === 1;
}
const feedbackLua = `
if redis.call('EXISTS', KEYS[5]) == 1 then return 2 end
local limits = {3, 4, 30}
for i=1,3 do if tonumber(redis.call('GET', KEYS[i]) or '0') >= limits[i] then return 0 end end
for i=1,3 do local n=redis.call('INCR', KEYS[i]); if n == 1 then redis.call('EXPIRE', KEYS[i], 172800) end end
redis.call('LPUSH', KEYS[4], ARGV[1])
redis.call('LTRIM', KEYS[4], 0, 499)
redis.call('SET', KEYS[5], '1', 'EX', 86400)
return 1
`;
export async function feedback(req, voter, message, category) {
  const d = day(), id = sign("feedback:"+d+":"+voter+":"+category+":"+message);
  const record = JSON.stringify({ id, created: new Date().toISOString(), category, message });
  const permitted = Number(await redis(["EVAL", feedbackLua, 5, prefix+"feedback:u:"+d+":"+voter,
    prefix+"feedback:net:"+networkKey(req), prefix+"feedback:daily:"+d, feedbackKey, prefix+"feedback:dedupe:"+id, record]));
  if (!permitted) return null;
  // Every accepted message is stored privately; optional email is an additional
  // delivery route. A failed mail provider cannot lose the visitor's feedback.
  let emailed = false;
  if (feedbackEmailConfigured()) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + emailKey, "Content-Type": "application/json", "Idempotency-Key": "giverny-feedback/" + id },
        body: JSON.stringify({ from: emailFrom, to: [emailTo], subject: "Giverny website feedback",
          text: "Category: " + category + "\n\n" + message }), signal: AbortSignal.timeout(6000)
      });
      if (response.ok) emailed = !!(await response.json()).id;
    } catch { /* inbox entry is durable; do not misreport email delivery */ }
  }
  return { stored: true, emailAccepted: emailed };
}
