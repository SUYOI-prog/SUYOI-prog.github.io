/**
 * Interactive State Electricity, EV & Heat Pump Break-Even Calculator
 * Runs 100% locally in the browser on every /states/<slug>/ page.
 * Shares exact engineering constants with public/js/calculator.js and zero-PII telemetry.js.
 */
import { KWH_PER_THERM, calculateHeatingComparison, encodeHeatingToQuery } from "./calculator.js";
import { trackEvent } from "./telemetry.js";

function fmtUsd(v) {
  return "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(v, d = 1) {
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function computeStateQuickMetrics({ rateCents, monthlyKwh, heaterHours, heaterDutyPct, evMiles, gasPerTherm, afuePct, hpCop }) {
  const rate = Number(rateCents);
  const kwh = Number(monthlyKwh);
  const hHrs = Number(heaterHours);
  const hDuty = Number(heaterDutyPct);
  const miles = Number(evMiles);
  const gas = Number(gasPerTherm);
  const afue = Number(afuePct);
  const cop = Number(hpCop);

  if ([rate, kwh, hHrs, hDuty, miles, gas, afue, cop].some((x) => !Number.isFinite(x))) {
    return { ok: false, error: "Please enter valid numeric values." };
  }
  if (rate <= 0 || rate > 200) return { ok: false, error: "Electricity rate must be between 0.1 and 200¢/kWh." };
  if (kwh < 0 || kwh > 20000) return { ok: false, error: "Monthly kWh must be between 0 and 20,000." };
  if (hHrs < 0 || hHrs > 24 || hDuty < 0 || hDuty > 100) return { ok: false, error: "Heater hours (0–24) and duty cycle (0–100%) out of range." };
  if (miles < 0 || miles > 10000) return { ok: false, error: "Monthly EV miles must be between 0 and 10,000." };

  const heat = calculateHeatingComparison({
    electricityCentsPerKwh: rate,
    naturalGasDollarsPerTherm: gas,
    furnaceAfuePct: afue,
    heatPumpCop: cop,
    monthlyUsefulTherms: 60
  });
  if (!heat.ok) return { ok: false, error: heat.errors.join(" ") };

  const monthlyBill = (kwh * rate) / 100;
  const annualBill = monthlyBill * 12;
  const heaterKwhMo = 1.5 * hHrs * (hDuty / 100) * 30.4;
  const heaterCostMo = (heaterKwhMo * rate) / 100;

  // EV 29 kWh/100mi battery -> L2 10% wall loss (/0.90), L1 18% wall loss (/0.82)
  const evBatKwh = (miles / 100) * 29;
  const evL2Kwh = evBatKwh / 0.90;
  const evL1Kwh = evBatKwh / 0.82;
  const evL2CostMo = (evL2Kwh * rate) / 100;
  const evL1CostMo = (evL1Kwh * rate) / 100;

  return {
    ok: true,
    monthlyBill,
    annualBill,
    heaterKwhMo,
    heaterCostMo,
    evL2Kwh,
    evL2CostMo,
    evL1CostMo,
    breakEvenCop: heat.breakEvenCop,
    heatPump60Mo: heat.heatPump.monthlyCost,
    gas60Mo: heat.gasFurnace.monthlyCost,
    spaceHeater60Mo: heat.spaceHeater.monthlyCost,
    heatingWinner: heat.winner,
    kwhPerTherm: KWH_PER_THERM
  };
}

function initStateCalculator() {
  const root = document.getElementById("state-quick-calc");
  if (!root) return;

  const stateCode = root.dataset.stateCode || "state";
  const elRate = document.getElementById("sc-rate");
  const elKwh = document.getElementById("sc-kwh");
  const elHeaterHrs = document.getElementById("sc-heater-hrs");
  const elHeaterDuty = document.getElementById("sc-heater-duty");
  const elEvMiles = document.getElementById("sc-ev-miles");
  const elGas = document.getElementById("sc-gas");
  const elAfue = document.getElementById("sc-afue");
  const elCop = document.getElementById("sc-cop");

  const outBill = document.getElementById("sc-out-bill");
  const outAnnual = document.getElementById("sc-out-annual");
  const outHeater = document.getElementById("sc-out-heater");
  const outEv = document.getElementById("sc-out-ev");
  const outCop = document.getElementById("sc-out-cop");
  const outVerdict = document.getElementById("sc-out-verdict");
  const outErr = document.getElementById("sc-error");
  const fullLink = document.getElementById("sc-full-heating-link");

  let interacted = false;

  function render(fromUser = false) {
    const res = computeStateQuickMetrics({
      rateCents: elRate.value,
      monthlyKwh: elKwh.value,
      heaterHours: elHeaterHrs.value,
      heaterDutyPct: elHeaterDuty.value,
      evMiles: elEvMiles.value,
      gasPerTherm: elGas.value,
      afuePct: elAfue.value,
      hpCop: elCop.value
    });

    if (!res.ok) {
      outErr.hidden = false;
      outErr.textContent = res.error;
      if (fromUser) trackEvent("calc_error", `state_${stateCode}`);
      return;
    }

    outErr.hidden = true;
    outErr.textContent = "";
    outBill.textContent = fmtUsd(res.monthlyBill);
    outAnnual.textContent = `${fmtUsd(res.annualBill)} / year`;
    outHeater.textContent = `${fmtUsd(res.heaterCostMo)} / mo (${fmtNum(res.heaterKwhMo, 0)} kWh)`;
    outEv.textContent = `${fmtUsd(res.evL2CostMo)} L2 vs. ${fmtUsd(res.evL1CostMo)} L1 / mo`;
    outCop.textContent = `COP ${fmtNum(res.breakEvenCop, 2)}`;
    if (res.heatingWinner === "heat_pump") {
      const diff = res.gas60Mo - res.heatPump60Mo;
      outVerdict.textContent = `Heat pump (COP ${fmtNum(Number(elCop.value), 1)}) beats gas by ${fmtUsd(diff)}/mo on 60 useful therms.`;
    } else {
      const diff = res.heatPump60Mo - res.gas60Mo;
      outVerdict.textContent = `Gas furnace (${elAfue.value}% AFUE) beats heat pump by ${fmtUsd(diff)}/mo unless COP exceeds ${fmtNum(res.breakEvenCop, 2)}.`;
    }

    if (fullLink) {
      const q = encodeHeatingToQuery({
        electricityCentsPerKwh: Number(elRate.value),
        naturalGasDollarsPerTherm: Number(elGas.value),
        furnaceAfuePct: Number(elAfue.value),
        heatPumpCop: Number(elCop.value),
        monthlyUsefulTherms: 60
      });
      fullLink.href = `/${q}`;
    }

    if (fromUser) {
      if (!interacted) {
        interacted = true;
        trackEvent("calc_started", `state_${stateCode}`);
      }
      trackEvent("calc_completed", `state_${stateCode}`);
    }
  }

  [elRate, elKwh, elHeaterHrs, elHeaterDuty, elEvMiles, elGas, elAfue, elCop].forEach((inp) => {
    if (inp) inp.addEventListener("input", () => render(true));
  });

  render(false);
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initStateCalculator);
}
