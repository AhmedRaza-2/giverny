// Native disclosure navigation: links remain usable and crawlable without JavaScript.
// Enhance with synchronized accessibility state, outside dismissal and Escape focus.
(() => {
  "use strict";
  const disclosures = [...document.querySelectorAll(".compact-nav details[data-nav-disclosure]")];
  const summary = detail => detail.querySelector("summary");
  const sync = detail => summary(detail).setAttribute("aria-expanded", String(detail.open));
  const close = detail => { detail.open = false; sync(detail); };
  const closeOthers = detail => disclosures.forEach(other => { if (other !== detail && other.open) close(other); });
  for (const detail of disclosures) {
    sync(detail);
    detail.addEventListener("toggle", () => { sync(detail); if (detail.open) closeOthers(detail); });
    detail.addEventListener("click", event => { if (event.target.closest("a[href]")) close(detail); });
  }
  document.addEventListener("pointerdown", event => disclosures.forEach(detail => { if (detail.open && !detail.contains(event.target)) close(detail); }));
  document.addEventListener("focusin", event => disclosures.forEach(detail => { if (detail.open && !detail.contains(event.target)) close(detail); }));
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    const open = disclosures.find(detail => detail.open);
    if (open) { event.preventDefault(); close(open); summary(open).focus(); }
  });
  const compact = matchMedia("(max-width: 900px)");
  compact.addEventListener?.("change", () => disclosures.forEach(close));
})();
