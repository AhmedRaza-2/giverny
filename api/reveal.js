import { findSkill, reveal, origin, json, query } from "./_lib.js";

// Public catalog: return the selected skill's prompt without authentication.
export default async function handler(req, res) {
  const skill = await findSkill(query(req).get("id") || "");
  if (!skill) return json(res, 404, { error: "unknown_skill" });
  return json(res, 200, reveal(skill, origin(req)));
}
