import { search } from "./_search.js";
import { votingConfigured, scoreSnapshot } from "./_community.js";
import { query, json } from "./_lib.js";

// Public search: no personal data, so responses can be cached at the edge for a few minutes.
export default async function handler(req, res) {
  const q = query(req);
  const int = (v, d, max) => Math.max(0, Math.min(max, parseInt(v, 10) || d));
  const communityRequested = q.get("sort") === "community";
  let community = null;
  if (communityRequested && votingConfigured()) {
    try { community = await scoreSnapshot(); } catch { /* ordinary search fallback */ }
  }
  const body = search({ community,
    q: (q.get("q") || "").slice(0, 200),
    section: q.get("section") || "all",
    cat: q.get("cat") || "all",
    offset: int(q.get("offset"), 0, 100000),
    limit: int(q.get("limit"), 40, 100) || 40,
    id: (q.get("id") || "").slice(0, 120)
  });
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", communityRequested ? "no-store" : "public, max-age=60, s-maxage=600, stale-while-revalidate=86400");
  if (communityRequested) body.communitySort = !!community;
  res.end(JSON.stringify(body));
}
