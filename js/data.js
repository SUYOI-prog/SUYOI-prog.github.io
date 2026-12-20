/**
 * Verified late-2026 reference datasets for WattLedger.
 * Every rate carries its primary source and effective/snapshot date.
 * Users can override any input to match their exact utility bill.
 */

export const EIA_STATE_RATES_SEP_2026 = [
  { code: "US", name: "U.S. National Average", rateCents: 18.17, rankNote: "Sales-weighted US average", gasPerTherm: 1.48, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "HI", name: "Hawaii (Highest)", rateCents: 48.31, rankNote: "#1 Highest in US", gasPerTherm: 4.50, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "ME", name: "Maine", rateCents: 31.29, rankNote: "#2 Highest (Contiguous #1)", gasPerTherm: 1.85, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "MA", name: "Massachusetts", rateCents: 30.97, rankNote: "#3 Highest in US", gasPerTherm: 1.95, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "CA", name: "California", rateCents: 30.86, rankNote: "#4 Highest in US", gasPerTherm: 2.05, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "RI", name: "Rhode Island", rateCents: 29.93, rankNote: "#5 Highest in US", gasPerTherm: 1.90, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "NY", name: "New York", rateCents: 29.17, rankNote: "Top-6 High Rate", gasPerTherm: 1.70, source: "EIA EPM Table 5.6.A (Sep 2026) / EIA Gas 2025" },
  { code: "NH", name: "New Hampshire", rateCents: 29.17, rankNote: "New England High Rate", gasPerTherm: 1.80, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "KY", name: "Kentucky", rateCents: 13.54, rankNote: "#5 Lowest in US", gasPerTherm: 1.35, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "UT", name: "Utah", rateCents: 13.41, rankNote: "#4 Lowest in US", gasPerTherm: 1.15, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "LA", name: "Louisiana", rateCents: 13.33, rankNote: "#3 Lowest in US", gasPerTherm: 1.40, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "TN", name: "Tennessee", rateCents: 13.29, rankNote: "#2 Lowest in US", gasPerTherm: 1.30, source: "EIA EPM Table 5.6.A (Sep 2026)" },
  { code: "NV", name: "Nevada (Lowest)", rateCents: 13.25, rankNote: "#1 Lowest in US", gasPerTherm: 1.48, source: "EIA EPM Table 5.6.A (Sep 2026)" }
];

export const TARIFF_PRESETS = [
  {
    id: "us-avg-typical-tou",
    label: "U.S. EIA Avg (18.17¢ Flat vs. Typical TOU 28¢/11¢)",
    flatCents: 18.17,
    flatFixedMonthly: 15.0,
    touPeakCents: 28.0,
    touOffPeakCents: 11.0,
    touFixedMonthly: 15.0,
    peakWindowNote: "Illustrative 4–9 PM Peak TOU vs. Sep 2026 US EIA average",
    source: "EIA EPM Table 5.6.A (Sep 2026) + illustrative TOU spread"
  },
  {
    id: "pge-ev2a-winter",
    label: "CA PG&E — E-1 Baseline (32.6¢) vs. EV2-A Winter (41.1¢ / 22.56¢)",
    flatCents: 32.6,
    flatFixedMonthly: 24.0,
    touPeakCents: 41.1,
    touOffPeakCents: 22.56,
    touFixedMonthly: 24.0,
    peakWindowNote: "EV2-A Off-Peak 12am–3pm, Peak 4–9pm daily; includes $24 Base Services Charge (eff. Mar–Jun 2026)",
    source: "PG&E Residential Rate Schedules (effective Jun 1, 2026)"
  },
  {
    id: "pge-ev2a-summer",
    label: "CA PG&E — E-1 Over-Baseline (40.7¢) vs. EV2-A Summer (53.81¢ / 22.56¢)",
    flatCents: 40.7,
    flatFixedMonthly: 24.0,
    touPeakCents: 53.81,
    touOffPeakCents: 22.56,
    touFixedMonthly: 24.0,
    peakWindowNote: "EV2-A Summer Peak 4–9pm (53.81¢) vs Off-Peak 12am–3pm (22.56¢); $24 Base Charge",
    source: "PG&E Residential Rate Schedules (effective Jun 1, 2026)"
  },
  {
    id: "sce-tou-prime-winter",
    label: "CA SCE — Tiered Avg (34.5¢) vs. TOU-D-PRIME Winter (55¢ / 27¢ blended off-peak)",
    flatCents: 34.5,
    flatFixedMonthly: 24.0,
    touPeakCents: 55.0,
    touOffPeakCents: 27.0,
    touFixedMonthly: 24.0,
    peakWindowNote: "SCE Oct 1, 2026: 4–9pm Peak, 30¢ overnight / 24¢ midday super off-peak (27¢ avg); $24/mo Base Charge",
    source: "SCE Residential Rate Advisory (effective Oct 1, 2026)"
  },
  {
    id: "ma-high-winter",
    label: "Massachusetts EIA Avg (30.97¢ Flat vs. Off-Peak TOU 42¢/21¢)",
    flatCents: 30.97,
    flatFixedMonthly: 10.0,
    touPeakCents: 42.0,
    touOffPeakCents: 21.0,
    touFixedMonthly: 10.0,
    peakWindowNote: "EIA Sep 2026 MA all-in residential average + illustrative New England TOU spread",
    source: "EIA EPM Table 5.6.A (Sep 2026)"
  },
  {
    id: "nv-low-rate",
    label: "Nevada EIA Lowest (13.25¢ Flat vs. EV TOU 24¢/8.5¢)",
    flatCents: 13.25,
    flatFixedMonthly: 18.5,
    touPeakCents: 24.0,
    touOffPeakCents: 8.5,
    touFixedMonthly: 18.5,
    peakWindowNote: "EIA Sep 2026 NV all-in residential average + illustrative desert EV TOU",
    source: "EIA EPM Table 5.6.A (Sep 2026)"
  }
];

export const APPLIANCE_LIBRARY = [
  { id: "space-heater", name: "Portable Space Heater (1,500W)", watts: 1500, hoursPerDay: 8, dutyCyclePct: 55, peakSharePct: 50, category: "heating" },
  { id: "heat-pump", name: "Central Heat Pump / AC (3-Ton)", watts: 3200, hoursPerDay: 6, dutyCyclePct: 50, peakSharePct: 40, category: "hvac" },
  { id: "window-ac", name: "Window / Portable AC (12,000 BTU)", watts: 1200, hoursPerDay: 8, dutyCyclePct: 50, peakSharePct: 55, category: "hvac" },
  { id: "dehumidifier", name: "Basement Dehumidifier (50-Pint)", watts: 650, hoursPerDay: 14, dutyCyclePct: 45, peakSharePct: 25, category: "appliance" },
  { id: "water-heater", name: "Electric Tank Water Heater", watts: 4500, hoursPerDay: 3, dutyCyclePct: 85, peakSharePct: 35, category: "water" },
  { id: "clothes-dryer", name: "Electric Clothes Dryer", watts: 4800, hoursPerDay: 1, dutyCyclePct: 80, peakSharePct: 40, category: "laundry" },
  { id: "pool-pump", name: "Single-Speed Pool Pump (1.5 HP)", watts: 1800, hoursPerDay: 8, dutyCyclePct: 100, peakSharePct: 25, category: "outdoor" },
  { id: "gaming-pc", name: "Desktop PC / Home Office Setup", watts: 350, hoursPerDay: 8, dutyCyclePct: 75, peakSharePct: 30, category: "office" },
  { id: "base-home", name: "Fridge, Lighting & Always-On Base Load", watts: 420, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 22, category: "base" }
];

export const EV_PRESETS = [
  { id: "compact-sedan", label: "Efficient Sedan (e.g., Ioniq 6 / Model 3) — 25 kWh/100 mi", kwhPer100Mi: 25 },
  { id: "crossover-suv", label: "Midsize EV SUV (e.g., Model Y / ID.4 / Ioniq 5) — 29 kWh/100 mi", kwhPer100Mi: 29 },
  { id: "cold-winter-suv", label: "EV SUV in Winter Cold Weather — 36 kWh/100 mi", kwhPer100Mi: 36 },
  { id: "ev-truck", label: "Full-Size EV Pickup (e.g., F-150 Lightning / Rivian) — 48 kWh/100 mi", kwhPer100Mi: 48 }
];

export const HOUSEHOLD_SCENARIOS = [
  {
    id: "winter-space-heater",
    label: "Winter Space Heater Shock",
    tagline: "US Avg 18.17¢ · 1,500W heater + dehumidifier + base load",
    tariffId: "us-avg-typical-tou",
    billingDays: 30.4,
    evEnabled: false,
    evMilesPerMonth: 0,
    evKwhPer100Mi: 29,
    evLossPct: 12,
    evOffPeakPct: 95,
    loads: [
      { id: "l1", name: "Portable Space Heater (1,500W)", watts: 1500, hoursPerDay: 8, dutyCyclePct: 55, peakSharePct: 50 },
      { id: "l2", name: "Basement Dehumidifier (50-Pint)", watts: 650, hoursPerDay: 12, dutyCyclePct: 45, peakSharePct: 25 },
      { id: "l3", name: "Electric Tank Water Heater", watts: 4500, hoursPerDay: 2.5, dutyCyclePct: 85, peakSharePct: 35 },
      { id: "l4", name: "Fridge, Lighting & Always-On Base", watts: 420, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 22 }
    ]
  },
  {
    id: "pge-wfh-ev",
    label: "WFH + EV (PG&E EV2-A)",
    tagline: "CA PG&E 2026 ($24 base) · EV overnight vs 4–9 PM peak loads",
    tariffId: "pge-ev2a-winter",
    billingDays: 30.4,
    evEnabled: true,
    evMilesPerMonth: 1000,
    evKwhPer100Mi: 29,
    evLossPct: 12,
    evOffPeakPct: 95,
    loads: [
      { id: "l1", name: "Central Heat Pump / AC (3-Ton)", watts: 3200, hoursPerDay: 5, dutyCyclePct: 50, peakSharePct: 45 },
      { id: "l2", name: "Desktop PC / Home Office Setup", watts: 350, hoursPerDay: 9, dutyCyclePct: 80, peakSharePct: 20 },
      { id: "l3", name: "Electric Clothes Dryer", watts: 4800, hoursPerDay: 1, dutyCyclePct: 80, peakSharePct: 40 },
      { id: "l4", name: "Fridge, Lighting & Always-On Base", watts: 400, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 21 }
    ]
  },
  {
    id: "sce-prime-ev",
    label: "SoCal SCE TOU-D-PRIME",
    tagline: "SCE Oct 2026 · EV + heat pump + laundry peak trap check",
    tariffId: "sce-tou-prime-winter",
    billingDays: 30.4,
    evEnabled: true,
    evMilesPerMonth: 900,
    evKwhPer100Mi: 29,
    evLossPct: 12,
    evOffPeakPct: 90,
    loads: [
      { id: "l1", name: "Central Heat Pump / AC (3-Ton)", watts: 3200, hoursPerDay: 6, dutyCyclePct: 50, peakSharePct: 55 },
      { id: "l2", name: "Electric Clothes Dryer", watts: 4800, hoursPerDay: 1, dutyCyclePct: 80, peakSharePct: 60 },
      { id: "l3", name: "Fridge, Lighting & Always-On Base", watts: 450, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 22 }
    ]
  },
  {
    id: "ma-winter-bill",
    label: "Massachusetts High-Rate Winter",
    tagline: "30.97¢/kWh EIA · Space heaters + electric water heater",
    tariffId: "ma-high-winter",
    billingDays: 30.4,
    evEnabled: true,
    evMilesPerMonth: 800,
    evKwhPer100Mi: 36,
    evLossPct: 12,
    evOffPeakPct: 95,
    loads: [
      { id: "l1", name: "Portable Space Heater (1,500W)", watts: 1500, hoursPerDay: 7, dutyCyclePct: 60, peakSharePct: 55 },
      { id: "l2", name: "Electric Tank Water Heater", watts: 4500, hoursPerDay: 3, dutyCyclePct: 85, peakSharePct: 30 },
      { id: "l3", name: "Fridge, Lighting & Always-On Base", watts: 420, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 22 }
    ]
  },
  {
    id: "nv-low-ev",
    label: "Nevada Low-Rate EV Home",
    tagline: "13.25¢/kWh EIA Lowest · High-mileage EV + heavy AC/pool",
    tariffId: "nv-low-rate",
    billingDays: 30.4,
    evEnabled: true,
    evMilesPerMonth: 1400,
    evKwhPer100Mi: 29,
    evLossPct: 12,
    evOffPeakPct: 98,
    loads: [
      { id: "l1", name: "Central Heat Pump / AC (3-Ton)", watts: 3500, hoursPerDay: 7, dutyCyclePct: 55, peakSharePct: 45 },
      { id: "l2", name: "Single-Speed Pool Pump (1.5 HP)", watts: 1800, hoursPerDay: 6, dutyCyclePct: 100, peakSharePct: 10 },
      { id: "l3", name: "Fridge, Lighting & Always-On Base", watts: 420, hoursPerDay: 24, dutyCyclePct: 100, peakSharePct: 21 }
    ]
  }
];
