import { json } from "./_lib.js";
import { votingConfigured, feedbackConfigured, validSkill, ensureVoter, readVoter, communityState, sameOrigin, readJson, vote, feedback } from "./_community.js";

export default async function handler(req, res) {
  const method = req.method || "GET";
  if (!["GET","POST"].includes(method)) { res.setHeader("Allow", "GET, POST"); return json(res,405,{error:"method"}); }
  if (!votingConfigured()) return method === "GET"
    ? json(res,200,{available:false,feedback:false})
    : json(res,503,{error:"community_unavailable"});
  try {
    if (method === "GET") {
      const voter = ensureVoter(req, res);
      return json(res,200,await communityState(voter));
    }
    if (!sameOrigin(req)) return json(res,403,{error:"origin"});
    const voter = readVoter(req);
    if (!voter) return json(res,403,{error:"session"});
    const body = await readJson(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) return json(res,400,{error:"invalid"});
    if (body.action === "vote") {
      if (!validSkill(body.id) || typeof body.star !== "boolean") return json(res,400,{error:"invalid_skill"});
      if (!await vote(req,voter,body.id,body.star)) return json(res,429,{error:"rate_limit"});
      return json(res,200,await communityState(voter));
    }
    if (body.action === "feedback") {
      if (!feedbackConfigured()) return json(res,503,{error:"feedback_unavailable"});
      const message = typeof body.message === "string" ? body.message.trim() : "";
      const category = ["Suggestion","Bug","Missing skill","Other"].includes(body.category) ? body.category : "";
      if (body.website || !category || message.length < 10 || message.length > 3000) return json(res,400,{error:"invalid_feedback"});
      const saved = await feedback(req,voter,message,category);
      if (!saved) return json(res,429,{error:"rate_limit"});
      return json(res,200,{accepted:true,...saved});
    }
    return json(res,400,{error:"invalid_action"});
  } catch {
    return method === "GET" ? json(res,200,{available:false,feedback:false}) : json(res,503,{error:"community_unavailable"});
  }
}
