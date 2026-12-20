export const SITE_CONFIG = Object.freeze({
  siteId: "S001",
  brandName: "WattLedger",
  version: "1.2.0",
  dataVerifiedDate: "2026-12-20",
  eiaSnapshotLabel: "U.S. EIA Electric Power Monthly Table 5.6.A (September 2026, released Nov 24, 2026)",
  // Hard guardrail: ads stay strictly OFF until BOTH Google site approval AND owner ad activation approval.
  ADS_ENABLED: false,
  // APR-008 multi-provider 0-KRW analytics (both remain empty = zero outbound calls until owner approves Option A GA4 or Option B PostHog).
  // Note: Umami Cloud Hobby disqualified (1-site cap, no API/MCP access on free tier).
  GA4_MEASUREMENT_ID: "",
  POSTHOG_PROJECT_TOKEN: "",
  POSTHOG_API_HOST: "https://us.i.posthog.com",
  ANALYTICS_ENDPOINT: null,
  operatorName: "Seungyong Kim",
  contactEmail: "kimjung7416@gmail.com",
  canonicalOrigin: "https://suyoi-prog.github.io"
});
