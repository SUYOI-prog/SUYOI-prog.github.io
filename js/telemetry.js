/**
 * Minimal privacy-preserving anonymous event counter & multi-provider 0-KRW analytics bridge.
 * NEVER collects raw user numbers, addresses, emails, or PII.
 * Records only whitelisted aggregate funnel transitions (calc_started, calc_completed, preset_selected, etc.).
 *
 * Provider selection (APR-008 Option A):
 * - Primary: Google Analytics 4 (GA4_MEASUREMENT_ID) with Regional Google Consent Mode v2:
 *   1) All advertising signals (`ad_storage`, `ad_user_data`, `ad_personalization`) are strictly 'denied' globally.
 *   2) All 32 EEA + UK + Switzerland regions have `analytics_storage: 'denied'` by default (zero analytics cookies).
 *   3) Browser Global Privacy Control (GPC) and Do Not Track (DNT) signals also default `analytics_storage` to 'denied'.
 *   4) Non-EEA visitors without GPC/DNT allow first-party aggregate measurement so GA4 standard & Data API v1 reports
 *      accurately track referral channels and calculator completion rates from Visitor #1.
 * - Secondary fallback: PostHog Cloud Free (`cookieless_mode: 'always'`, `person_profiles: 'never'`).
 */
import { SITE_CONFIG } from "./config.js";

const STORAGE_KEY = "wattledger_anon_funnel_v1";
const ALLOWED_EVENTS = new Set([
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

export const EEA_UK_CH_REGIONS = Object.freeze([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR",
  "DE", "GR", "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU",
  "MT", "NL", "NO", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "GB", "CH"
]);

let analyticsBootstrapped = false;

function sanitizeTag(val, fallback = "general") {
  const clean = String(val || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 24);
  return clean || fallback;
}

export function getActiveAnalyticsProvider(config = SITE_CONFIG) {
  if ((config.GA4_MEASUREMENT_ID || "").trim()) return "ga4";
  if ((config.POSTHOG_PROJECT_TOKEN || "").trim()) return "posthog";
  return "none";
}

export function browserSignalsOptOut() {
  try {
    if (typeof navigator === "undefined") return false;
    return (
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === "1" ||
      (typeof window !== "undefined" && window.doNotTrack === "1")
    );
  } catch {
    return false;
  }
}

export function buildGa4GlobalConsentDefaults(optOutSignal = false) {
  return {
    ad_storage: "denied",
    analytics_storage: optOutSignal ? "denied" : "granted",
    ad_user_data: "denied",
    ad_personalization: "denied"
  };
}

export function buildGa4EeaConsentDefaults() {
  return {
    ad_storage: "denied",
    analytics_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    region: [...EEA_UK_CH_REGIONS]
  };
}

export function buildPostHogInitOptions(config = SITE_CONFIG) {
  return {
    api_host: config.POSTHOG_API_HOST || "https://us.i.posthog.com",
    cookieless_mode: "always",
    person_profiles: "never",
    autocapture: false,
    capture_pageview: true,
    capture_pageleave: false,
    disable_session_recording: true,
    respect_dnt: true
  };
}

export function buildAnonymousPayload(eventName, category = "simulator", source = "direct") {
  if (!ALLOWED_EVENTS.has(eventName)) return null;
  return {
    event: eventName,
    category: sanitizeTag(category, "simulator"),
    source: sanitizeTag(source, "direct")
  };
}

export function isInternalTestTraffic() {
  try {
    if (typeof window === "undefined") return false;
    const host = (window.location && window.location.hostname || "").toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") return true;
    const params = new URLSearchParams(window.location.search || "");
    if (params.get("wl_debug") === "1" || params.get("traffic_type") === "internal") {
      try {
        window.sessionStorage.setItem("wl_debug", "1");
      } catch {
        // ignore storage restriction
      }
      return true;
    }
    try {
      if (window.sessionStorage.getItem("wl_debug") === "1") return true;
    } catch {
      // ignore
    }
    if (typeof navigator !== "undefined" && navigator.webdriver === true) return true;
    return false;
  } catch {
    return false;
  }
}

export function buildGa4EventPayload(payload, siteId = SITE_CONFIG.siteId, internalTest = false) {
  if (!payload || !ALLOWED_EVENTS.has(payload.event)) return null;
  const out = {
    event_category: sanitizeTag(payload.category, "simulator"),
    traffic_source_group: sanitizeTag(payload.source, "direct"),
    portfolio_site_id: sanitizeTag(siteId, "s001")
  };
  if (internalTest) {
    out.traffic_type = "internal";
    out.debug_mode = true;
  }
  return out;
}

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
    if (utm) return sanitizeTag(utm, "utm");
    const ref = document.referrer || "";
    if (!ref) return "direct";
    const host = new URL(ref).hostname.toLowerCase();
    if (host.includes("google.")) return "google_search";
    if (host.includes("bing.") || host.includes("duckduckgo.")) return "other_search";
    if (host.includes("reddit.")) return "reddit";
    if (host.includes("quora.")) return "quora";
    if (host.includes("pinterest.")) return "pinterest";
    if (host.includes("t.co") || host.includes("x.com") || host.includes("twitter.")) return "x";
    if (host.includes("heatinghelp.")) return "heatinghelp";
    if (host.includes("ycombinator.")) return "hackernews";
    return "referral";
  } catch {
    return "direct";
  }
}

export function initAnonymousAnalytics() {
  if (analyticsBootstrapped || typeof document === "undefined" || typeof window === "undefined") {
    return false;
  }
  const provider = getActiveAnalyticsProvider(SITE_CONFIG);
  if (provider === "none") return false;

  if (provider === "ga4") {
    const measurementId = SITE_CONFIG.GA4_MEASUREMENT_ID.trim();
    if (document.querySelector('script[data-wattledger-ga4="1"]')) {
      analyticsBootstrapped = true;
      return true;
    }
    const internalTest = isInternalTestTraffic();
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
    // Regional Google Consent Mode v2: region-specific EEA/UK/CH defaults FIRST, global fallback SECOND (per Google Tag docs)
    window.gtag("consent", "default", buildGa4EeaConsentDefaults());
    window.gtag("consent", "default", buildGa4GlobalConsentDefaults(browserSignalsOptOut()));
    window.gtag("js", new Date());
    const gaConfig = {
      anonymize_ip: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      send_page_view: true
    };
    if (internalTest) {
      gaConfig.debug_mode = true;
      gaConfig.traffic_type = "internal";
      window.gtag("set", { debug_mode: true, traffic_type: "internal" });
      window.__WATTL_GA4_DEBUG_LOG__ = window.__WATTL_GA4_DEBUG_LOG__ || [];
      window.__WATTL_GA4_DEBUG_LOG__.push({ type: "config", measurementId, gaConfig });
    }
    window.gtag("config", measurementId, gaConfig);
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    script.setAttribute("data-wattledger-ga4", "1");
    document.head.appendChild(script);
    analyticsBootstrapped = true;
    return true;
  }

  if (provider === "posthog") {
    const token = SITE_CONFIG.POSTHOG_PROJECT_TOKEN.trim();
    if (document.querySelector('script[data-wattledger-posthog="1"]')) {
      analyticsBootstrapped = true;
      return true;
    }
    const opts = buildPostHogInitOptions(SITE_CONFIG);
    const script = document.createElement("script");
    script.async = true;
    script.src = `${opts.api_host.replace(/\/$/, "")}/static/array.js`;
    script.setAttribute("data-wattledger-posthog", "1");
    script.onload = () => {
      if (window.posthog && typeof window.posthog.init === "function") {
        window.posthog.init(token, opts);
      }
    };
    document.head.appendChild(script);
    analyticsBootstrapped = true;
    return true;
  }

  return false;
}

export function trackEvent(eventName, category = "simulator") {
  const source = typeof window !== "undefined" ? detectSourceGroup() : "direct";
  const payload = buildAnonymousPayload(eventName, category, source);
  if (!payload) return;

  try {
    const state = readCounters();
    state.events[payload.event] = (state.events[payload.event] || 0) + 1;
    state.lastCategory = payload.category;
    state.lastUpdated = new Date().toISOString().slice(0, 10);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Gracefully ignore storage restrictions (e.g., private browsing)
  }

  try {
    const provider = getActiveAnalyticsProvider(SITE_CONFIG);
    if (provider === "none" || payload.event === "page_view" || typeof window === "undefined") return;

    if (provider === "ga4" && typeof window.gtag === "function") {
      const internalTest = isInternalTestTraffic();
      const ga4Params = buildGa4EventPayload(payload, SITE_CONFIG.siteId, internalTest);
      if (ga4Params) {
        if (internalTest) {
          window.__WATTL_GA4_DEBUG_LOG__ = window.__WATTL_GA4_DEBUG_LOG__ || [];
          window.__WATTL_GA4_DEBUG_LOG__.push({ type: "event", event: payload.event, params: ga4Params });
        }
        window.gtag("event", payload.event, ga4Params);
      }
    } else if (provider === "posthog" && window.posthog && typeof window.posthog.capture === "function") {
      window.posthog.capture(payload.event, {
        category: payload.category,
        source: payload.source,
        site_id: SITE_CONFIG.siteId
      });
    }
  } catch {
    // Never break calculator UX if analytics script is blocked by browser/adblocker
  }
}
