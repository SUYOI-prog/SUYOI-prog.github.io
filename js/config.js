export const SITE_CONFIG = Object.freeze({
  siteId: "S001",
  brandName: "WattLedger",
  version: "1.4.0",
  dataVerifiedDate: "2026-12-20",
  eiaSnapshotLabel: "U.S. EIA Electric Power Monthly Table 5.6.A (September 2026, released Nov 24, 2026)",
  // Hard guardrail: ads stay strictly OFF until BOTH Google site approval AND owner ad activation approval.
  ADS_ENABLED: false,
  // APR-008 Option A (Owner approved 2026-12-21): GA4 Measurement ID with regional Consent Mode v2 (EEA/UK/CH denied, ads denied globally).
  // Note: Public browser measurement ID only — read-only Data API credentials live strictly in Remote VM secrets, never in public code.
  GA4_MEASUREMENT_ID: "G-3WPR4KD28C",
  POSTHOG_PROJECT_TOKEN: "",
  POSTHOG_API_HOST: "https://us.i.posthog.com",
  ANALYTICS_ENDPOINT: null,
  operatorName: "Seungyong Kim",
  contactEmail: "kimjung7416@gmail.com",
  canonicalOrigin: "https://suyoi-prog.github.io"
});
