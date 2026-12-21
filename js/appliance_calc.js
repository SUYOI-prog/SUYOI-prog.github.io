/**
 * Interactive Appliance Electricity Cost & TOU Calculator (`public/js/appliance_calc.js`)
 * Runs 100% locally in the browser on every /appliances/<slug>/ page.
 * Supports all 51 EIA Sep 2026 state presets, custom ¢/kWh override, duty cycle modeling,
 * Flat vs. 4–9 PM TOU spread comparison, and table filtering.
 */
import { trackEvent } from "./telemetry.js";

function fmtUsd(v) {
  return "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(v, d = 1) {
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function computeApplianceMetrics({
  watts,
  hoursPerDay,
  dutyCyclePct,
  billingDays = 30.4,
  rateCents,
  touPeakCents = null,
  touOffPeakCents = null,
  peakSharePct = 0
}) {
  const w = Number(watts);
  const h = Number(hoursPerDay);
  const d = Number(dutyCyclePct);
  const days = Number(billingDays);
  const r = Number(rateCents);
  const ps = Number(peakSharePct);

  if ([w, h, d, days, r, ps].some((x) => !Number.isFinite(x))) {
    return { ok: false, error: "Please enter valid numeric values." };
  }
  if (w < 1 || w > 25000) return { ok: false, error: "Power draw must be between 1 W and 25,000 W." };
  if (h < 0 || h > 24) return { ok: false, error: "Daily hours must be between 0 and 24." };
  if (d < 0 || d > 100) return { ok: false, error: "Duty cycle must be between 0% and 100%." };
  if (days < 1 || days > 366) return { ok: false, error: "Billing days must be between 1 and 366." };
  if (r <= 0 || r > 200) return { ok: false, error: "Electricity rate must be between 0.1¢ and 200¢/kWh." };
  if (ps < 0 || ps > 100) return { ok: false, error: "Peak-window share must be between 0% and 100%." };

  const effectiveWatts = w * (d / 100);
  const continuousHourlyCost = (w / 1000) * (r / 100);
  const cycledHourlyCost = (effectiveWatts / 1000) * (r / 100);
  const dailyKwh = (effectiveWatts / 1000) * h;
  const monthlyKwh = dailyKwh * days;
  const annualKwh = dailyKwh * 365;
  const dailyCost = dailyKwh * (r / 100);
  const monthlyCost = monthlyKwh * (r / 100);
  const annualCost = annualKwh * (r / 100);

  let touMonthlyCost = null;
  let touDiffVsFlat = null;
  let touBreakEvenPeakPct = null;
  let touWarning = null;

  if (touPeakCents !== null && touPeakCents !== "" && touOffPeakCents !== null && touOffPeakCents !== "") {
    const pk = Number(touPeakCents);
    const off = Number(touOffPeakCents);
    if (!Number.isFinite(pk) || !Number.isFinite(off) || pk <= 0 || off <= 0 || pk > 200 || off > 200) {
      return { ok: false, error: "TOU peak and off-peak rates must be between 0.1¢ and 200¢/kWh." };
    }
    const peakKwh = monthlyKwh * (ps / 100);
    const offKwh = monthlyKwh - peakKwh;
    touMonthlyCost = (peakKwh * pk + offKwh * off) / 100;
    touDiffVsFlat = touMonthlyCost - monthlyCost;
    if (pk > off) {
      touBreakEvenPeakPct = ((r - off) / (pk - off)) * 100;
    } else {
      touWarning = "TOU off-peak rate is equal to or higher than peak rate; peak shifting does not save money.";
    }
  }

  return {
    ok: true,
    effectiveWatts,
    continuousHourlyCost,
    cycledHourlyCost,
    dailyKwh,
    monthlyKwh,
    annualKwh,
    dailyCost,
    monthlyCost,
    annualCost,
    touMonthlyCost,
    touDiffVsFlat,
    touBreakEvenPeakPct,
    touWarning
  };
}

function initApplianceCalculator() {
  const root = document.getElementById("appliance-calc");
  if (!root) return;

  const slug = root.dataset.applianceSlug || "appliance";
  const elState = document.getElementById("ac-state");
  const elRate = document.getElementById("ac-rate");
  const elWatts = document.getElementById("ac-watts");
  const elHours = document.getElementById("ac-hours");
  const elDuty = document.getElementById("ac-duty");
  const elDays = document.getElementById("ac-days");
  const elPeak = document.getElementById("ac-tou-peak");
  const elOffPeak = document.getElementById("ac-tou-offpeak");
  const elPeakShare = document.getElementById("ac-peak-share");

  const outHourly = document.getElementById("ac-out-hourly");
  const outHourlySub = document.getElementById("ac-out-hourly-sub");
  const outMonthly = document.getElementById("ac-out-monthly");
  const outMonthlyKwh = document.getElementById("ac-out-monthly-kwh");
  const outAnnual = document.getElementById("ac-out-annual");
  const outAnnualKwh = document.getElementById("ac-out-annual-kwh");
  const outTou = document.getElementById("ac-out-tou");
  const outTouSub = document.getElementById("ac-out-tou-sub");
  const outStateLink = document.getElementById("ac-state-link");
  const outErr = document.getElementById("ac-error");

  let interacted = false;

  function render(fromUser = false) {
    const res = computeApplianceMetrics({
      watts: elWatts.value,
      hoursPerDay: elHours.value,
      dutyCyclePct: elDuty.value,
      billingDays: elDays.value,
      rateCents: elRate.value,
      touPeakCents: elPeak ? elPeak.value : null,
      touOffPeakCents: elOffPeak ? elOffPeak.value : null,
      peakSharePct: elPeakShare ? elPeakShare.value : 0
    });

    if (!res.ok) {
      outErr.hidden = false;
      outErr.textContent = res.error;
      if (fromUser) trackEvent("calc_error", `appliance_${slug}`);
      return;
    }

    outErr.hidden = true;
    outErr.textContent = "";

    outHourly.textContent = `${fmtUsd(res.cycledHourlyCost)}/hr`;
    outHourlySub.textContent = `Cycled avg ${fmtNum(res.effectiveWatts, 0)} W (${fmtUsd(res.continuousHourlyCost)}/hr full load)`;
    outMonthly.textContent = fmtUsd(res.monthlyCost);
    outMonthlyKwh.textContent = `${fmtNum(res.monthlyKwh, 1)} kWh / ${elDays.value} days (${fmtUsd(res.dailyCost)}/day)`;
    outAnnual.textContent = fmtUsd(res.annualCost);
    outAnnualKwh.textContent = `${fmtNum(res.annualKwh, 0)} kWh / year`;

    if (outTou && res.touMonthlyCost !== null) {
      outTou.textContent = fmtUsd(res.touMonthlyCost);
      if (res.touWarning) {
        outTouSub.textContent = res.touWarning;
      } else {
        const sign = res.touDiffVsFlat > 0 ? "+" : "−";
        const absDiff = fmtUsd(Math.abs(res.touDiffVsFlat));
        const be = res.touBreakEvenPeakPct !== null
          ? ` (break-even ≤ ${fmtNum(Math.max(0, Math.min(100, res.touBreakEvenPeakPct)), 0)}% peak)`
          : "";
        outTouSub.textContent = `${sign}${absDiff}/mo vs. flat${be}`;
      }
    }

    if (fromUser) {
      if (!interacted) {
        interacted = true;
        trackEvent("calc_started", `appliance_${slug}`);
      }
      trackEvent("calc_completed", `appliance_${slug}`);
    }
  }

  if (elState) {
    elState.addEventListener("change", () => {
      const opt = elState.options[elState.selectedIndex];
      const rate = opt && opt.dataset.rate;
      const stSlug = opt && opt.dataset.slug;
      const stName = opt && opt.dataset.name;
      if (rate) {
        elRate.value = Number(rate).toFixed(2);
        // Scale illustrative TOU rates proportionally around selected rate if user hasn't locked custom spread
        if (elPeak && elOffPeak) {
          elPeak.value = Math.min(150, Number(rate) * 1.54).toFixed(2);
          elOffPeak.value = Math.max(4, Number(rate) * 0.61).toFixed(2);
        }
      }
      if (outStateLink) {
        if (stSlug && stSlug !== "us") {
          outStateLink.href = `/states/${stSlug}/`;
          outStateLink.textContent = `Open full ${stName} EIA calculator →`;
        } else {
          outStateLink.href = "/states/";
          outStateLink.textContent = "Browse all 50 states + D.C. →";
        }
      }
      render(true);
    });
  }

  [elRate, elWatts, elHours, elDuty, elDays, elPeak, elOffPeak, elPeakShare].forEach((inp) => {
    if (inp) inp.addEventListener("input", () => render(true));
  });

  // Table filter for 51-state table
  const filterInp = document.getElementById("state-table-filter");
  const tbody = document.getElementById("appliance-state-tbody");
  if (filterInp && tbody) {
    filterInp.addEventListener("input", () => {
      const q = filterInp.value.trim().toLowerCase();
      Array.from(tbody.rows).forEach((row) => {
        const match = !q || row.textContent.toLowerCase().includes(q);
        row.hidden = !match;
      });
    });
  }

  render(false);
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initApplianceCalculator);
}
