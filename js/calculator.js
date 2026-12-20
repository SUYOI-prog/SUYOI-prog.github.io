/**
 * WattLedger Core Pure Calculation Engine
 * Deterministic, side-effect free, shared between browser UI and Node.js test suite.
 */

export const KWH_PER_THERM = 29.3071; // Exact thermal equivalent of 100,000 BTU = 29.3071 kWh

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Validate household simulation input and return structured error list if invalid.
 */
export function validateSimulationInput(input) {
  const errors = [];
  if (!input || typeof input !== "object") {
    return ["Simulation input object is required."];
  }

  const rateFields = [
    ["flatCents", "Flat electricity rate (¢/kWh)", 0, 200],
    ["flatFixedMonthly", "Flat fixed monthly charge ($)", 0, 500],
    ["touPeakCents", "TOU peak rate (¢/kWh)", 0, 250],
    ["touOffPeakCents", "TOU off-peak rate (¢/kWh)", 0, 200],
    ["touFixedMonthly", "TOU fixed monthly charge ($)", 0, 500],
    ["billingDays", "Billing days per month", 1, 366]
  ];

  for (const [key, label, min, max] of rateFields) {
    const val = Number(input[key]);
    if (!isFiniteNumber(val) || val < min || val > max) {
      errors.push(`${label} must be between ${min} and ${max}.`);
    }
  }

  if (input.evEnabled) {
    const evChecks = [
      ["evMilesPerMonth", "Monthly EV miles", 0, 20000],
      ["evKwhPer100Mi", "EV efficiency (kWh/100 mi)", 10, 120],
      ["evLossPct", "EV AC-to-DC charging loss (%)", 0, 45],
      ["evOffPeakPct", "EV off-peak charging share (%)", 0, 100]
    ];
    for (const [key, label, min, max] of evChecks) {
      const val = Number(input[key]);
      if (!isFiniteNumber(val) || val < min || val > max) {
        errors.push(`${label} must be between ${min} and ${max}.`);
      }
    }
  }

  if (!Array.isArray(input.loads)) {
    errors.push("Appliance loads must be an array.");
  } else {
    input.loads.forEach((load, idx) => {
      const n = idx + 1;
      const watts = Number(load.watts);
      const hours = Number(load.hoursPerDay);
      const duty = Number(load.dutyCyclePct);
      const peak = Number(load.peakSharePct);
      if (!isFiniteNumber(watts) || watts < 0 || watts > 50000) {
        errors.push(`Load #${n} watts must be between 0 and 50,000 W.`);
      }
      if (!isFiniteNumber(hours) || hours < 0 || hours > 24) {
        errors.push(`Load #${n} daily hours must be between 0 and 24.`);
      }
      if (!isFiniteNumber(duty) || duty < 0 || duty > 100) {
        errors.push(`Load #${n} duty cycle must be between 0% and 100%.`);
      }
      if (!isFiniteNumber(peak) || peak < 0 || peak > 100) {
        errors.push(`Load #${n} peak-hour share must be between 0% and 100%.`);
      }
    });
  }

  return errors;
}

/**
 * Compute whole-home Flat-Rate vs. Time-of-Use (TOU) bill simulation.
 */
export function simulateWholeHome(input) {
  const errors = validateSimulationInput(input);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const flatRate = Number(input.flatCents) / 100;
  const flatFixed = Number(input.flatFixedMonthly);
  const touPeak = Number(input.touPeakCents) / 100;
  const touOffPeak = Number(input.touOffPeakCents) / 100;
  const touFixed = Number(input.touFixedMonthly);
  const days = Number(input.billingDays);

  const items = [];
  let totalKwh = 0;
  let totalPeakKwh = 0;
  let totalOffPeakKwh = 0;

  for (const load of input.loads) {
    const watts = Number(load.watts);
    const hoursPerDay = Number(load.hoursPerDay);
    const dutyFrac = Number(load.dutyCyclePct) / 100;
    const peakFrac = Number(load.peakSharePct) / 100;

    const kwhPerHourActive = (watts * dutyFrac) / 1000;
    const dailyKwh = kwhPerHourActive * hoursPerDay;
    const monthlyKwh = dailyKwh * days;
    const peakKwh = monthlyKwh * peakFrac;
    const offPeakKwh = monthlyKwh - peakKwh;

    const flatCost = monthlyKwh * flatRate;
    const touCost = peakKwh * touPeak + offPeakKwh * touOffPeak;

    totalKwh += monthlyKwh;
    totalPeakKwh += peakKwh;
    totalOffPeakKwh += offPeakKwh;

    items.push({
      id: load.id || load.name,
      name: load.name || "Unnamed Appliance",
      type: "appliance",
      watts,
      hoursPerDay,
      dutyCyclePct: Number(load.dutyCyclePct),
      peakSharePct: Number(load.peakSharePct),
      monthlyKwh,
      peakKwh,
      offPeakKwh,
      flatCost,
      touCost,
      touDelta: touCost - flatCost,
      shiftHalfPeakSavings: peakKwh * 0.5 * Math.max(0, touPeak - touOffPeak)
    });
  }

  let evSummary = null;
  if (input.evEnabled && Number(input.evMilesPerMonth) > 0) {
    const miles = Number(input.evMilesPerMonth);
    const kwhPer100Mi = Number(input.evKwhPer100Mi);
    const lossFrac = Number(input.evLossPct) / 100;
    const offPeakFrac = Number(input.evOffPeakPct) / 100;
    const peakFrac = 1 - offPeakFrac;

    const batteryKwh = (miles / 100) * kwhPer100Mi;
    const meteredKwh = batteryKwh / (1 - lossFrac);
    const lossKwh = meteredKwh - batteryKwh;
    const peakKwh = meteredKwh * peakFrac;
    const offPeakKwh = meteredKwh * offPeakFrac;

    const flatCost = meteredKwh * flatRate;
    const touCost = peakKwh * touPeak + offPeakKwh * touOffPeak;

    totalKwh += meteredKwh;
    totalPeakKwh += peakKwh;
    totalOffPeakKwh += offPeakKwh;

    evSummary = {
      id: "ev-charging",
      name: `EV Home Charging (${miles.toLocaleString("en-US")} mi/mo)`,
      type: "ev",
      miles,
      batteryKwh,
      lossKwh,
      monthlyKwh: meteredKwh,
      peakKwh,
      offPeakKwh,
      flatCost,
      touCost,
      touDelta: touCost - flatCost,
      costPerMileFlat: miles > 0 ? flatCost / miles : 0,
      costPerMileTou: miles > 0 ? touCost / miles : 0,
      shiftHalfPeakSavings: peakKwh * 0.5 * Math.max(0, touPeak - touOffPeak)
    };
    items.push(evSummary);
  }

  const flatEnergyCost = totalKwh * flatRate;
  const flatTotalMonthly = flatEnergyCost + flatFixed;
  const flatTotalAnnual = flatTotalMonthly * 12;

  const touPeakCost = totalPeakKwh * touPeak;
  const touOffPeakCost = totalOffPeakKwh * touOffPeak;
  const touEnergyCost = touPeakCost + touOffPeakCost;
  const touTotalMonthly = touEnergyCost + touFixed;
  const touTotalAnnual = touTotalMonthly * 12;

  const monthlySavingsOnTou = flatTotalMonthly - touTotalMonthly;
  const annualSavingsOnTou = monthlySavingsOnTou * 12;

  const effectiveFlatCents = totalKwh > 0 ? (flatTotalMonthly / totalKwh) * 100 : 0;
  const effectiveTouCents = totalKwh > 0 ? (touTotalMonthly / totalKwh) * 100 : 0;

  // Break-even peak share % where TOU energy + fixed equals Flat energy + fixed
  let breakEvenPeakSharePct = null;
  if (totalKwh > 0 && Math.abs(touPeak - touOffPeak) > 1e-9) {
    const fixedDiff = flatFixed - touFixed;
    const maxPeakFrac = (flatRate - touOffPeak + fixedDiff / totalKwh) / (touPeak - touOffPeak);
    breakEvenPeakSharePct = maxPeakFrac * 100;
  }

  const currentPeakSharePct = totalKwh > 0 ? (totalPeakKwh / totalKwh) * 100 : 0;

  // Sort copy for culprit ranking (by higher of flat/TOU monthly cost)
  const sortedByCost = [...items].sort((a, b) => b.monthlyKwh - a.monthlyKwh);
  const topCulprit = sortedByCost.length > 0 && sortedByCost[0].monthlyKwh > 0 ? sortedByCost[0] : null;

  // What-if: shift 50% of all current peak kWh to off-peak under TOU
  const shift50PctMonthlySavings = totalPeakKwh * 0.5 * Math.max(0, touPeak - touOffPeak);

  let verdict = "tie";
  if (monthlySavingsOnTou > 0.5) verdict = "tou_cheaper";
  else if (monthlySavingsOnTou < -0.5) verdict = "flat_cheaper";

  const warnings = [];
  if (touOffPeak >= touPeak && touPeak > 0) {
    warnings.push("Your TOU off-peak rate is equal to or higher than your peak rate. Double-check your utility tariff.");
  }
  if (totalKwh === 0) {
    warnings.push("Total electricity usage is 0 kWh. Add an appliance or enable EV charging to compare energy bills.");
  }

  return {
    ok: true,
    errors: [],
    warnings,
    verdict,
    totals: {
      totalKwh,
      totalPeakKwh,
      totalOffPeakKwh,
      currentPeakSharePct,
      flatEnergyCost,
      flatFixed,
      flatTotalMonthly,
      flatTotalAnnual,
      effectiveFlatCents,
      touPeakCost,
      touOffPeakCost,
      touEnergyCost,
      touFixed,
      touTotalMonthly,
      touTotalAnnual,
      effectiveTouCents,
      monthlySavingsOnTou,
      annualSavingsOnTou,
      breakEvenPeakSharePct,
      shift50PctMonthlySavings
    },
    items: sortedByCost,
    evSummary,
    topCulprit
  };
}

/**
 * Heating Cost & Break-Even Heat Pump COP Calculator
 * Compares Resistance Space Heater (COP 1.0), Heat Pump (seasonal COP), and Natural Gas Furnace (AFUE).
 */
export function calculateHeatingComparison({
  electricityCentsPerKwh,
  naturalGasDollarsPerTherm,
  furnaceAfuePct,
  heatPumpCop,
  monthlyUsefulTherms
}) {
  const errors = [];
  const elecRate = Number(electricityCentsPerKwh) / 100;
  const gasRate = Number(naturalGasDollarsPerTherm);
  const afue = Number(furnaceAfuePct) / 100;
  const cop = Number(heatPumpCop);
  const thermsNeeded = Number(monthlyUsefulTherms);

  if (!isFiniteNumber(elecRate) || elecRate <= 0 || elecRate > 2.5) {
    errors.push("Electricity rate must be between 0.1¢ and 250¢/kWh.");
  }
  if (!isFiniteNumber(gasRate) || gasRate <= 0 || gasRate > 20) {
    errors.push("Natural gas price must be between $0.01 and $20.00 per therm.");
  }
  if (!isFiniteNumber(afue) || afue < 0.5 || afue > 0.99) {
    errors.push("Furnace AFUE efficiency must be between 50% and 99%.");
  }
  if (!isFiniteNumber(cop) || cop < 1.0 || cop > 6.5) {
    errors.push("Heat pump COP must be between 1.0 and 6.5.");
  }
  if (!isFiniteNumber(thermsNeeded) || thermsNeeded <= 0 || thermsNeeded > 1000) {
    errors.push("Monthly useful heat load must be between 1 and 1,000 therms.");
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const usefulKwhThermal = thermsNeeded * KWH_PER_THERM;

  // 1. Electric resistance space heater (COP = 1.0)
  const spaceHeaterKwh = usefulKwhThermal;
  const spaceHeaterMonthlyCost = spaceHeaterKwh * elecRate;

  // 2. Heat pump at given COP
  const heatPumpKwh = usefulKwhThermal / cop;
  const heatPumpMonthlyCost = heatPumpKwh * elecRate;

  // 3. Natural gas furnace at given AFUE
  const gasInputTherms = thermsNeeded / afue;
  const gasFurnaceMonthlyCost = gasInputTherms * gasRate;

  // Exact Break-Even COP where heatPumpMonthlyCost == gasFurnaceMonthlyCost
  const breakEvenCop = (elecRate * KWH_PER_THERM * afue) / gasRate;

  const winner =
    heatPumpMonthlyCost < gasFurnaceMonthlyCost - 0.5
      ? "heat_pump"
      : gasFurnaceMonthlyCost < heatPumpMonthlyCost - 0.5
        ? "gas_furnace"
        : "tie";

  return {
    ok: true,
    errors: [],
    usefulKwhThermal,
    breakEvenCop,
    winner,
    spaceHeater: {
      kwh: spaceHeaterKwh,
      monthlyCost: spaceHeaterMonthlyCost,
      costPerUsefulTherm: spaceHeaterMonthlyCost / thermsNeeded
    },
    heatPump: {
      cop,
      kwh: heatPumpKwh,
      monthlyCost: heatPumpMonthlyCost,
      costPerUsefulTherm: heatPumpMonthlyCost / thermsNeeded,
      savingsVsSpaceHeater: spaceHeaterMonthlyCost - heatPumpMonthlyCost,
      savingsVsGas: gasFurnaceMonthlyCost - heatPumpMonthlyCost
    },
    gasFurnace: {
      afuePct: Number(furnaceAfuePct),
      inputTherms: gasInputTherms,
      monthlyCost: gasFurnaceMonthlyCost,
      costPerUsefulTherm: gasFurnaceMonthlyCost / thermsNeeded
    }
  };
}

/**
 * Serialize/deserialize non-sensitive numeric calculator state for URL hash sharing.
 */
export function encodeStateToHash(state) {
  try {
    const compact = {
      f: Number(state.flatCents),
      ff: Number(state.flatFixedMonthly),
      tp: Number(state.touPeakCents),
      to: Number(state.touOffPeakCents),
      tf: Number(state.touFixedMonthly),
      d: Number(state.billingDays),
      ev: state.evEnabled ? 1 : 0,
      em: Number(state.evMilesPerMonth),
      ee: Number(state.evKwhPer100Mi),
      el: Number(state.evLossPct),
      eo: Number(state.evOffPeakPct),
      l: (state.loads || []).slice(0, 12).map((x) => [
        String(x.name || "Load").slice(0, 40),
        Number(x.watts),
        Number(x.hoursPerDay),
        Number(x.dutyCyclePct),
        Number(x.peakSharePct)
      ])
    };
    const json = JSON.stringify(compact);
    return "#s=" + encodeURIComponent(json);
  } catch {
    return "";
  }
}

export function decodeStateFromHash(hashString) {
  if (!hashString || !hashString.startsWith("#s=")) return null;
  try {
    const raw = decodeURIComponent(hashString.slice(3));
    const c = JSON.parse(raw);
    if (!c || typeof c !== "object" || !Array.isArray(c.l)) return null;
    return {
      flatCents: Number(c.f),
      flatFixedMonthly: Number(c.ff),
      touPeakCents: Number(c.tp),
      touOffPeakCents: Number(c.to),
      touFixedMonthly: Number(c.tf),
      billingDays: Number(c.d),
      evEnabled: Boolean(c.ev),
      evMilesPerMonth: Number(c.em),
      evKwhPer100Mi: Number(c.ee),
      evLossPct: Number(c.el),
      evOffPeakPct: Number(c.eo),
      loads: c.l.slice(0, 12).map((row, i) => ({
        id: `shared-${i + 1}`,
        name: String(row[0] || `Load ${i + 1}`).slice(0, 40),
        watts: Number(row[1]),
        hoursPerDay: Number(row[2]),
        dutyCyclePct: Number(row[3]),
        peakSharePct: Number(row[4])
      }))
    };
  } catch {
    return null;
  }
}

/**
 * Serialize/deserialize non-sensitive heating inputs for shareable ?tab=heating URLs.
 */
export function encodeHeatingToQuery(h) {
  const params = new URLSearchParams({
    tab: "heating",
    elec: String(Number(h.electricityCentsPerKwh)),
    gas: String(Number(h.naturalGasDollarsPerTherm)),
    afue: String(Number(h.furnaceAfuePct)),
    cop: String(Number(h.heatPumpCop)),
    therms: String(Number(h.monthlyUsefulTherms))
  });
  return "?" + params.toString();
}

export function decodeHeatingFromQuery(searchString) {
  if (!searchString) return null;
  try {
    const params = new URLSearchParams(searchString);
    if (params.get("tab") !== "heating") return null;
    const elec = Number(params.get("elec"));
    const gas = Number(params.get("gas"));
    const afue = Number(params.get("afue"));
    const cop = Number(params.get("cop"));
    const therms = Number(params.get("therms"));
    if ([elec, gas, afue, cop, therms].some((n) => !Number.isFinite(n) || n <= 0)) {
      return null;
    }
    return {
      electricityCentsPerKwh: elec,
      naturalGasDollarsPerTherm: gas,
      furnaceAfuePct: afue,
      heatPumpCop: cop,
      monthlyUsefulTherms: therms
    };
  } catch {
    return null;
  }
}

/**
 * Generate a concise, honest plain-text/Markdown summary for Reddit or forum discussions.
 */
export function formatWholeHomeSummary(input, res, shareUrl = "https://suyoi-prog.github.io/") {
  if (!res || !res.ok) return "";
  const t = res.totals;
  const verdictLine =
    res.verdict === "tou_cheaper"
      ? `TOU saves $${t.monthlySavingsOnTou.toFixed(2)}/mo ($${t.annualSavingsOnTou.toFixed(2)}/yr)`
      : res.verdict === "flat_cheaper"
        ? `Flat Rate saves $${Math.abs(t.monthlySavingsOnTou).toFixed(2)}/mo ($${Math.abs(t.annualSavingsOnTou).toFixed(2)}/yr)`
        : "Flat Rate and TOU are virtually tied (within $0.50/mo)";
  const beLine =
    t.breakEvenPeakSharePct === null
      ? "N/A"
      : `${Math.max(0, Math.min(100, t.breakEvenPeakSharePct)).toFixed(1)}% peak kWh`;
  const topLine = res.topCulprit
    ? `- #1 Load Driver: ${res.topCulprit.name} (${res.topCulprit.monthlyKwh.toFixed(0)} kWh/mo)`
    : "";
  return [
    `**Whole-Home Flat vs. TOU Bill Breakdown (${t.totalKwh.toFixed(0)} kWh/mo)**`,
    `- Verdict: ${verdictLine}`,
    `- Flat Plan (${Number(input.flatCents).toFixed(2)}¢/kWh + $${Number(input.flatFixedMonthly).toFixed(2)} fixed): $${t.flatTotalMonthly.toFixed(2)}/mo`,
    `- TOU Plan (${Number(input.touPeakCents).toFixed(2)}¢ peak / ${Number(input.touOffPeakCents).toFixed(2)}¢ off-peak + $${Number(input.touFixedMonthly).toFixed(2)} fixed): $${t.touTotalMonthly.toFixed(2)}/mo`,
    `- Peak Share: ${t.currentPeakSharePct.toFixed(1)}% (TOU break-even threshold: <= ${beLine})`,
    topLine,
    `Calculated with WattLedger: ${shareUrl}`
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatHeatingSummary(input, res, shareUrl = "https://suyoi-prog.github.io/?tab=heating") {
  if (!res || !res.ok) return "";
  const winnerLine =
    res.winner === "heat_pump"
      ? `Heat Pump (COP ${res.heatPump.cop.toFixed(1)}) beats Gas by $${res.heatPump.savingsVsGas.toFixed(2)}/mo`
      : res.winner === "gas_furnace"
        ? `Gas Furnace (${res.gasFurnace.afuePct}% AFUE) beats Heat Pump by $${Math.abs(res.heatPump.savingsVsGas).toFixed(2)}/mo`
        : "Heat Pump and Gas Furnace are virtually tied";
  return [
    `**Heating Cost & Break-Even COP (${Number(input.monthlyUsefulTherms)} useful therms/mo)**`,
    `- Rates: ${Number(input.electricityCentsPerKwh).toFixed(2)}¢/kWh electric vs. $${Number(input.naturalGasDollarsPerTherm).toFixed(2)}/therm gas (${res.gasFurnace.afuePct}% AFUE)`,
    `- Break-Even Heat Pump COP vs. Gas: **${res.breakEvenCop.toFixed(2)}**`,
    `- Verdict: ${winnerLine}`,
    `- Monthly Cost: Heat Pump $${res.heatPump.monthlyCost.toFixed(2)} (${res.heatPump.kwh.toFixed(0)} kWh) | Gas Furnace $${res.gasFurnace.monthlyCost.toFixed(2)} (${res.gasFurnace.inputTherms.toFixed(1)} input therms) | Space Heater COP 1.0 $${res.spaceHeater.monthlyCost.toFixed(2)}`,
    `Calculated with WattLedger: ${shareUrl}`
  ].join("\n");
}

