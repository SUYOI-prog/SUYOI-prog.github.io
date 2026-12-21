/**
 * Interactive Major U.S. Utility Rate-Plan Comparison Calculator (`public/js/utility_calc.js`)
 * Runs 100% locally in the browser on every /utilities/<slug>/ page.
 * Handles:
 *   - Inclining-block tiered tariffs (e.g., PG&E E-1, SCE Schedule D, FPL RS-1 1,000 kWh block)
 *   - 2-period & 3-period Time-of-Use plans with regional baseline credits (up to 100% or 130% baseline)
 *   - Seasonal flat / heat-pump delivery discounts (Eversource MA R-1HP, National Grid MA)
 *   - Optional EV charging load shifted explicitly to off-peak / super off-peak
 *   - What-if savings from shifting 100 kWh/mo out of peak hours + Break-even Peak %
 */
import { trackEvent } from "./telemetry.js";

function fmtUsd(v) {
  return "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(v, d = 1) {
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function computeSinglePlanCost(plan, season, {
  monthlyKwh,
  baselineKwh = 0,
  peakSharePct = 0,
  superOffPeakSharePct = 0,
  evKwhOffPeak = 0
}) {
  const baseKwh = Math.max(0, Number(monthlyKwh) || 0);
  const evKwh = Math.max(0, Number(evKwhOffPeak) || 0);
  const totalKwh = baseKwh + evKwh;
  const fixed = Number(plan.fixed_monthly_usd) || 0;

  if (totalKwh === 0) {
    return { totalUsd: fixed, energyUsd: 0, creditUsd: 0, fixedUsd: fixed, effectiveCents: null, totalKwh: 0, peakKwh: 0 };
  }

  let energyUsd = 0;
  let creditUsd = 0;
  let peakKwh = 0;

  if (plan.type === "tiered") {
    const cap = Math.max(0, Number(baselineKwh) || 0);
    const t1 = cap > 0 ? Math.min(totalKwh, cap) : totalKwh;
    const t2 = Math.max(0, totalKwh - t1);
    energyUsd = (t1 * plan.tier1_cents + t2 * plan.tier2_cents) / 100;
  } else if (plan.type === "seasonal_flat") {
    const rate = plan[season]?.flat_cents ?? plan.winter.flat_cents;
    energyUsd = (totalKwh * rate) / 100;
  } else if (plan.type === "tou") {
    const sRates = plan[season] || plan.winter;
    const pkPct = Math.min(100, Math.max(0, Number(peakSharePct) || 0));
    const sopRate = sRates.super_offpeak_cents;
    const hasSop = typeof sopRate === "number";
    const sopPct = hasSop ? Math.min(100 - pkPct, Math.max(0, Number(superOffPeakSharePct) || 0)) : 0;

    // EV charging shifted explicitly to cheapest off-peak/super-off-peak window
    peakKwh = baseKwh * (pkPct / 100);
    const baseSopKwh = hasSop ? baseKwh * (sopPct / 100) : 0;
    const baseOffKwh = Math.max(0, baseKwh - peakKwh - baseSopKwh);

    const evRate = hasSop ? sopRate : sRates.offpeak_cents;
    energyUsd = (
      peakKwh * sRates.peak_cents +
      baseOffKwh * sRates.offpeak_cents +
      baseSopKwh * (hasSop ? sopRate : 0) +
      evKwh * evRate
    ) / 100;

    const bCredit = Number(plan.baseline_credit_cents) || 0;
    const bMult = Number(plan.baseline_cap_mult) || 1.0;
    if (bCredit > 0 && baselineKwh > 0) {
      const creditedKwh = Math.min(totalKwh, baselineKwh * bMult);
      creditUsd = (creditedKwh * bCredit) / 100;
    }
  }

  const totalUsd = Math.max(0, fixed + energyUsd - creditUsd);
  return {
    totalUsd,
    energyUsd,
    creditUsd,
    fixedUsd: fixed,
    effectiveCents: (totalUsd / totalKwh) * 100,
    totalKwh,
    peakKwh
  };
}

export function computeUtilityComparison(utility, inputs) {
  const season = inputs.season === "summer" ? "summer" : "winter";
  const monthlyKwh = Number(inputs.monthlyKwh);
  const baselineKwh = Number(inputs.baselineKwh ?? 0);
  const peakSharePct = Number(inputs.peakSharePct ?? 0);
  const superOffPeakSharePct = Number(inputs.superOffPeakSharePct ?? 0);
  const evKwhOffPeak = Number(inputs.evKwhOffPeak ?? 0);

  if (![monthlyKwh, baselineKwh, peakSharePct, superOffPeakSharePct, evKwhOffPeak].every(Number.isFinite)) {
    return { ok: false, error: "Please enter valid numeric values." };
  }
  if (monthlyKwh < 0 || monthlyKwh > 15000) return { ok: false, error: "Home monthly usage must be between 0 and 15,000 kWh." };
  if (baselineKwh < 0 || baselineKwh > 5000) return { ok: false, error: "Baseline allowance must be between 0 and 5,000 kWh." };
  if (peakSharePct < 0 || peakSharePct > 100) return { ok: false, error: "Peak-hour share must be between 0% and 100%." };
  if (superOffPeakSharePct < 0 || superOffPeakSharePct > 100) return { ok: false, error: "Super off-peak share must be between 0% and 100%." };
  if (peakSharePct + superOffPeakSharePct > 100) return { ok: false, error: "Peak % + Super Off-Peak % cannot exceed 100%." };
  if (evKwhOffPeak < 0 || evKwhOffPeak > 5000) return { ok: false, error: "EV monthly kWh must be between 0 and 5,000 kWh." };
  if (monthlyKwh + evKwhOffPeak <= 0) return { ok: false, error: "Enter at least 1 kWh of total usage (home or EV)." };

  const results = utility.plans.map((plan) => {
    const calc = computeSinglePlanCost(plan, season, {
      monthlyKwh,
      baselineKwh,
      peakSharePct,
      superOffPeakSharePct,
      evKwhOffPeak
    });
    const shiftDiff = plan.type === "tou"
      ? (() => {
          const s = plan[season] || plan.winter;
          const lowRate = typeof s.super_offpeak_cents === "number" ? s.super_offpeak_cents : s.offpeak_cents;
          return ((s.peak_cents - lowRate) * 100) / 100; // $ saved per 100 kWh moved out of peak
        })()
      : 0;

    return {
      plan,
      ...calc,
      savingsPer100KwhShifted: shiftDiff
    };
  });

  const sorted = [...results].sort((a, b) => a.totalUsd - b.totalUsd);
  const winner = sorted[0];
  const runnerUp = sorted[1] || sorted[0];
  const monthlySavings = runnerUp.totalUsd - winner.totalUsd;

  // Break-even peak % comparing first baseline/flat plan vs first TOU plan (without changing EV)
  let breakEvenNote = null;
  const flatLike = results.find((r) => r.plan.type === "tiered" || r.plan.type === "seasonal_flat");
  const touPrimary = results.find((r) => r.plan.type === "tou");
  if (flatLike && touPrimary && monthlyKwh > 0) {
    const s = touPrimary.plan[season] || touPrimary.plan.winter;
    const lowRate = typeof s.super_offpeak_cents === "number" ? s.offpeak_cents : s.offpeak_cents;
    if (s.peak_cents > lowRate) {
      // Solve touTotal(p) = flatTotal over base monthlyKwh (linear sweep via p=0 and p=100)
      const touAt0 = computeSinglePlanCost(touPrimary.plan, season, { monthlyKwh, baselineKwh, peakSharePct: 0, superOffPeakSharePct: 0, evKwhOffPeak }).totalUsd;
      const touAt100 = computeSinglePlanCost(touPrimary.plan, season, { monthlyKwh, baselineKwh, peakSharePct: 100, superOffPeakSharePct: 0, evKwhOffPeak }).totalUsd;
      const flatTot = flatLike.totalUsd;
      if (touAt100 > touAt0) {
        const bePct = ((flatTot - touAt0) / (touAt100 - touAt0)) * 100;
        if (bePct <= 0) {
          breakEvenNote = `${flatLike.plan.name} wins even at 0% peak usage (check off-peak rate vs. tier/baseline credit).`;
        } else if (bePct >= 100) {
          breakEvenNote = `${touPrimary.plan.name} wins even at 100% peak usage at this kWh/EV split.`;
        } else {
          breakEvenNote = `${touPrimary.plan.name} beats ${flatLike.plan.name} if home peak share stays ≤ ${fmtNum(bePct, 1)}%.`;
        }
      }
    }
  }

  return {
    ok: true,
    season,
    totalKwh: monthlyKwh + evKwhOffPeak,
    results,
    winner,
    runnerUp,
    monthlySavings,
    annualSavings: monthlySavings * 12,
    breakEvenNote
  };
}

function initUtilityCalculator() {
  const root = document.getElementById("utility-calc");
  if (!root) return;
  const dataEl = document.getElementById("utility-data-json");
  if (!dataEl) return;

  const utility = JSON.parse(dataEl.textContent);
  const elSeason = document.getElementById("uc-season");
  const elKwh = document.getElementById("uc-kwh");
  const elBaseline = document.getElementById("uc-baseline");
  const elPeakPct = document.getElementById("uc-peak-pct");
  const elSopPct = document.getElementById("uc-sop-pct");
  const elEvKwh = document.getElementById("uc-ev-kwh");
  const elErr = document.getElementById("uc-error");

  const outWinner = document.getElementById("uc-out-winner");
  const outWinnerSub = document.getElementById("uc-out-winner-sub");
  const outSavings = document.getElementById("uc-out-savings");
  const outSavingsSub = document.getElementById("uc-out-savings-sub");
  const outBreakEven = document.getElementById("uc-out-breakeven");
  const outShift = document.getElementById("uc-out-shift");
  const tbody = document.getElementById("uc-plan-tbody");

  let interacted = false;

  function render(fromUser = false) {
    const res = computeUtilityComparison(utility, {
      season: elSeason ? elSeason.value : "winter",
      monthlyKwh: elKwh.value,
      baselineKwh: elBaseline ? elBaseline.value : 0,
      peakSharePct: elPeakPct ? elPeakPct.value : 0,
      superOffPeakSharePct: elSopPct ? elSopPct.value : 0,
      evKwhOffPeak: elEvKwh ? elEvKwh.value : 0
    });

    if (!res.ok) {
      elErr.hidden = false;
      elErr.textContent = res.error;
      if (fromUser) trackEvent("calc_error", `utility_${utility.slug}`);
      return;
    }

    elErr.hidden = true;
    elErr.textContent = "";

    outWinner.textContent = res.winner.plan.name;
    outWinnerSub.textContent = `${fmtUsd(res.winner.totalUsd)}/mo (${fmtNum(res.winner.effectiveCents, 2)}¢/kWh eff.)`;
    outSavings.textContent = `${fmtUsd(res.monthlySavings)}/mo`;
    outSavingsSub.textContent = `${fmtUsd(res.annualSavings)}/yr vs. ${res.runnerUp.plan.name}`;

    if (outBreakEven) {
      outBreakEven.textContent = res.breakEvenNote || "Seasonal flat plans have no peak-hour window.";
    }
    if (outShift) {
      const bestTou = res.results.filter((r) => r.plan.type === "tou").sort((a, b) => b.savingsPer100KwhShifted - a.savingsPer100KwhShifted)[0];
      outShift.textContent = bestTou
        ? `${fmtUsd(bestTou.savingsPer100KwhShifted)}/mo saved per 100 kWh shifted out of peak on ${bestTou.plan.name}`
        : "Enroll in seasonal heat-pump rate to capture the full winter delivery discount.";
    }

    if (tbody) {
      tbody.innerHTML = "";
      res.results.forEach((row) => {
        const isWin = row.plan.id === res.winner.plan.id;
        const diff = row.totalUsd - res.winner.totalUsd;
        const tr = document.createElement("tr");
        if (isWin) tr.style.background = "rgba(15, 118, 110, 0.08)";
        const td1 = document.createElement("td");
        td1.innerHTML = `<strong>${row.plan.name}</strong>${isWin ? ' <span class="badge-win">Cheapest</span>' : ""}<br/><span class="kpi-sub">${row.plan.peak_hours}</span>`;
        const td2 = document.createElement("td");
        td2.className = "mono";
        td2.textContent = fmtUsd(row.totalUsd);
        const td3 = document.createElement("td");
        td3.className = "mono";
        td3.textContent = `${fmtNum(row.effectiveCents, 2)}¢`;
        const td4 = document.createElement("td");
        td4.className = "mono";
        td4.textContent = isWin ? "Baseline" : `+${fmtUsd(diff)}/mo`;
        const td5 = document.createElement("td");
        td5.className = "mono";
        td5.textContent = row.creditUsd > 0 ? `−${fmtUsd(row.creditUsd)}` : "$0.00";
        tr.append(td1, td2, td3, td4, td5);
        tbody.appendChild(tr);
      });
    }

    if (fromUser) {
      if (!interacted) {
        interacted = true;
        trackEvent("calc_started", `utility_${utility.slug}`);
      }
      trackEvent("calc_completed", `utility_${utility.slug}`);
    }
  }

  [elSeason, elKwh, elBaseline, elPeakPct, elSopPct, elEvKwh].forEach((inp) => {
    if (inp) {
      inp.addEventListener("input", () => render(true));
      inp.addEventListener("change", () => render(true));
    }
  });

  render(false);
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initUtilityCalculator);
}
