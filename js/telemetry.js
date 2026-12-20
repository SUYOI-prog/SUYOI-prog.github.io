/**
 * Minimal privacy-preserving anonymous event counter.
 * NEVER collects raw user numbers, addresses, emails, or PII.
 * Records only aggregate funnel transitions (calc_started, calc_completed, preset_selected, share_copied, calc_error).
 */

const STORAGE_KEY = "wattledger_anon_funnel_v1";

function readCounters() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { events: {}, source: detectSourceGroup() };
  } catch {
    return { events: {}, source: "direct" };
  }
}

export function detectSourceGroup() {
  try {
    const params = new URLSearchParams(window.location.search);
    const utm = params.get("utm_source");
    if (utm) return utm.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "utm";
    const ref = document.referrer || "";
    if (!ref) return "direct";
    const host = new URL(ref).hostname.toLowerCase();
    if (host.includes("google.")) return "google_search";
    if (host.includes("bing.") || host.includes("duckduckgo.")) return "other_search";
    if (host.includes("reddit.")) return "reddit";
    return "referral";
  } catch {
    return "direct";
  }
}

export function trackEvent(eventName, category = "simulator") {
  const allowed = new Set([
    "page_view",
    "preset_selected",
    "calc_started",
    "calc_completed",
    "heating_calculated",
    "profile_saved",
    "share_copied",
    "summary_copied",
    "heating_share_copied",
    "calc_error"
  ]);
  if (!allowed.has(eventName)) return;

  try {
    const state = readCounters();
    state.events[eventName] = (state.events[eventName] || 0) + 1;
    state.lastCategory = category;
    state.lastUpdated = new Date().toISOString().slice(0, 10);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Gracefully ignore storage restrictions (e.g., private browsing)
  }
}
