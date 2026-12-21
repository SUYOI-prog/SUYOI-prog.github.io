/**
 * Interactive California $24.15 Base Services Charge Break-Even Calculator (`public/js/ca_bsc_calc.js`)
 * Runs 100% locally in the browser using CPUC Decision D.24-05-028 fixed charge tiers.
 */
import { trackEvent } from "./telemetry.js";

function fmtUsd(v) {
  return "$" + Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const CA_BSC_TIERS = Object.freeze({
  "pge-standard": { label: "PG&E Standard (E-TOU-C / E-TOU-D / EV2-A)", newFixed: 24.15, priorAdditiveFixed: 0.0, legacyFloor: 10.0, defaultCutCents: 4.7 },
  "pge-eelec": { label: "PG&E E-ELEC (NEM 3.0 / EV + Battery)", newFixed: 24.15, priorAdditiveFixed: 15.0, legacyFloor: 15.0, defaultCutCents: 4.7 },
  "sce-standard": { label: "SCE Standard (TOU-D-4-9PM / 5-8PM / PRIME)", newFixed: 24.15, priorAdditiveFixed: 0.0, legacyFloor: 10.0, defaultCutCents: 4.9 },
  "sdge-standard": { label: "SDG&E Standard (TOU-DR1 / EV-TOU-5)", newFixed: 24.15, priorAdditiveFixed: 0.0, legacyFloor: 10.0, defaultCutCents: 5.0 },
  "fera": { label: "FERA / DRAH Income Tier 2 (All CA IOUs)", newFixed: 12.08, priorAdditiveFixed: 0.0, legacyFloor: 5.0, defaultCutCents: 4.7 },
  "care": { label: "CARE Income Tier 1 (All CA IOUs)", newFixed: 6.0, priorAdditiveFixed: 0.0, legacyFloor: 5.0, defaultCutCents: 4.7 }
});

export function computeCaBscMetrics({ tierId, monthlyKwh, rateCutCents, isSolarNetZero = false }) {
  const tier = CA_BSC_TIERS[tierId];
  if (!tier) return { ok: false, error: "Invalid utility plan tier selected." };
  const kwh = Number(monthlyKwh);
  const cut = Number(rateCutCents);
  if (!Number.isFinite(kwh) || !Number.isFinite(cut)) return { ok: false, error: "Please enter valid numeric values." };
  if (kwh < 0 || kwh > 15000) return { ok: false, error: "Monthly grid import must be between 0 and 15,000 kWh." };
  if (cut <= 0 || cut > 25) return { ok: false, error: "Estimated volumetric cut must be between 0.1¢ and 25¢/kWh." };

  const netFixedIncrease = tier.newFixed - tier.priorAdditiveFixed;
  const breakEvenKwh = netFixedIncrease / (cut / 100);
  const volumetricSavingsMo = kwh * (cut / 100);
  const rawNetChangeMo = netFixedIncrease - volumetricSavingsMo;
  // For ~0 kWh net legacy solar accounts, compare new non-bypassable floor against legacy minimum delivery floor.
  const floorIncreaseMo = tier.newFixed - tier.legacyFloor;
  const effectiveMonthlyChange = isSolarNetZero || kwh === 0 ? floorIncreaseMo : rawNetChangeMo;

  return {
    ok: true,
    tierLabel: tier.label,
    newFixed: tier.newFixed,
    priorAdditiveFixed: tier.priorAdditiveFixed,
    netFixedIncrease,
    breakEvenKwh,
    volumetricSavingsMo,
    effectiveMonthlyChange,
    effectiveAnnualChange: effectiveMonthlyChange * 12,
    isWinner: effectiveMonthlyChange < -0.005,
    isFloorCase: isSolarNetZero || kwh === 0,
    legacyFloor: tier.legacyFloor
  };
}

function initCaBscCalc() {
  const root = document.getElementById("ca-bsc-calc");
  if (!root) return;

  const elTier = document.getElementById("bsc-tier");
  const elKwh = document.getElementById("bsc-kwh");
  const elCut = document.getElementById("bsc-cut");
  const outBe = document.getElementById("bsc-out-be");
  const outBeSub = document.getElementById("bsc-out-be-sub");
  const outMo = document.getElementById("bsc-out-mo");
  const outMoSub = document.getElementById("bsc-out-mo-sub");
  const outYr = document.getElementById("bsc-out-yr");
  const outYrSub = document.getElementById("bsc-out-yr-sub");
  const outErr = document.getElementById("bsc-error");

  let interacted = false;

  function render(fromUser = false) {
    const res = computeCaBscMetrics({
      tierId: elTier.value,
      monthlyKwh: elKwh.value,
      rateCutCents: elCut.value
    });

    if (!res.ok) {
      outErr.hidden = false;
      outErr.textContent = res.error;
      if (fromUser) trackEvent("calc_error", "ca_bsc_calc");
      return;
    }
    outErr.hidden = true;
    outErr.textContent = "";

    outBe.textContent = `${Math.round(res.breakEvenKwh).toLocaleString("en-US")} kWh/mo`;
    outBeSub.textContent = `+$${res.netFixedIncrease.toFixed(2)} net fixed ÷ ${Number(elCut.value).toFixed(1)}¢/kWh cut`;

    const sign = res.effectiveMonthlyChange > 0.005 ? "+" : res.effectiveMonthlyChange < -0.005 ? "−" : "";
    outMo.textContent = `${sign}${fmtUsd(res.effectiveMonthlyChange)}/mo`;
    if (res.isFloorCase) {
      outMoSub.textContent = `Solar ~0 kWh bill floor vs. $${res.legacyFloor.toFixed(2)} prior min`;
    } else {
      outMoSub.textContent = res.isWinner
        ? "Lower bill (usage exceeds break-even)"
        : "Higher bill (usage below break-even)";
    }

    outYr.textContent = `${sign}${fmtUsd(res.effectiveAnnualChange)}/yr`;
    outYrSub.textContent = `Annual non-bypassable floor: $${(res.newFixed * 12).toFixed(2)}/yr`;

    if (fromUser) {
      if (!interacted) {
        interacted = true;
        trackEvent("calc_started", "ca_bsc_calc");
      }
      trackEvent("calc_completed", "ca_bsc_calc");
    }
  }

  elTier.addEventListener("change", () => {
    const tier = CA_BSC_TIERS[elTier.value];
    if (tier) elCut.value = tier.defaultCutCents.toFixed(1);
    render(true);
  });
  [elKwh, elCut].forEach((inp) => inp.addEventListener("input", () => render(true)));
  render(false);
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initCaBscCalc);
}
