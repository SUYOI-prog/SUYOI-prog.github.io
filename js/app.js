import {
  EIA_STATE_RATES_SEP_2026,
  TARIFF_PRESETS,
  APPLIANCE_LIBRARY,
  EV_PRESETS,
  HOUSEHOLD_SCENARIOS
} from "./data.js";
import {
  simulateWholeHome,
  calculateHeatingComparison,
  encodeStateToHash,
  decodeStateFromHash,
  encodeHeatingToQuery,
  decodeHeatingFromQuery,
  formatWholeHomeSummary,
  formatHeatingSummary
} from "./calculator.js";
import { initAnonymousAnalytics, trackEvent } from "./telemetry.js";

const PROFILES_KEY = "wattledger_saved_profiles_v1";

let activeScenarioId = "pge-wfh-ev";
let nextLoadSeq = 100;
let interactionStarted = false;

const state = {
  flatCents: 32.6,
  flatFixedMonthly: 24.0,
  touPeakCents: 41.1,
  touOffPeakCents: 22.56,
  touFixedMonthly: 24.0,
  billingDays: 30.4,
  evEnabled: true,
  evMilesPerMonth: 1000,
  evKwhPer100Mi: 29,
  evLossPct: 12,
  evOffPeakPct: 95,
  loads: []
};

const heatingState = {
  electricityCentsPerKwh: 18.17,
  naturalGasDollarsPerTherm: 1.48,
  furnaceAfuePct: 80,
  heatPumpCop: 2.8,
  monthlyUsefulTherms: 60
};

function fmtCurrency(n) {
  return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(n, digits = 1) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function $(id) {
  return document.getElementById(id);
}

function loadScenario(scenarioId, recordEvent = true) {
  const sc = HOUSEHOLD_SCENARIOS.find((s) => s.id === scenarioId) || HOUSEHOLD_SCENARIOS[0];
  const tariff = TARIFF_PRESETS.find((t) => t.id === sc.tariffId) || TARIFF_PRESETS[0];
  activeScenarioId = sc.id;

  state.flatCents = tariff.flatCents;
  state.flatFixedMonthly = tariff.flatFixedMonthly;
  state.touPeakCents = tariff.touPeakCents;
  state.touOffPeakCents = tariff.touOffPeakCents;
  state.touFixedMonthly = tariff.touFixedMonthly;
  state.billingDays = sc.billingDays;
  state.evEnabled = sc.evEnabled;
  state.evMilesPerMonth = sc.evMilesPerMonth;
  state.evKwhPer100Mi = sc.evKwhPer100Mi;
  state.evLossPct = sc.evLossPct;
  state.evOffPeakPct = sc.evOffPeakPct;
  state.loads = sc.loads.map((l) => ({ ...l }));

  const tariffSelect = $("tariff-preset");
  if (tariffSelect) tariffSelect.value = tariff.id;
  syncInputsFromState();
  renderLoads();
  renderPresets();
  recalculateAndRender();
  if (recordEvent) trackEvent("preset_selected", sc.id);
}

function syncInputsFromState() {
  $("flat-cents").value = state.flatCents;
  $("flat-fixed").value = state.flatFixedMonthly;
  $("tou-peak-cents").value = state.touPeakCents;
  $("tou-offpeak-cents").value = state.touOffPeakCents;
  $("tou-fixed").value = state.touFixedMonthly;
  $("billing-days").value = state.billingDays;

  $("ev-enabled").checked = Boolean(state.evEnabled);
  $("ev-fields").classList.toggle("hidden", !state.evEnabled);
  $("ev-miles").value = state.evMilesPerMonth;
  $("ev-efficiency").value = state.evKwhPer100Mi;
  $("ev-loss").value = state.evLossPct;
  $("ev-offpeak").value = state.evOffPeakPct;
  $("ev-offpeak-readout").textContent = `${state.evOffPeakPct}% Off-Peak`;
}

function renderPresets() {
  const container = $("preset-buttons");
  if (!container) return;
  container.innerHTML = HOUSEHOLD_SCENARIOS.map(
    (sc) => `
      <button type="button" class="preset-btn ${sc.id === activeScenarioId ? "active" : ""}" data-scenario="${sc.id}">
        <strong>${escapeHtml(sc.label)}</strong>
        <span>${escapeHtml(sc.tagline)}</span>
      </button>
    `
  ).join("");
}

function renderLoads() {
  const list = $("loads-container");
  if (!list) return;
  if (state.loads.length === 0) {
    list.innerHTML = `<div class="alert alert-warn">No household appliances added. Pick an appliance below or enable EV charging to calculate.</div>`;
    return;
  }

  list.innerHTML = state.loads
    .map(
      (load, index) => `
      <div class="load-row" data-load-index="${index}">
        <div class="load-row-top">
          <input type="text" class="load-name-input" aria-label="Appliance name ${index + 1}" data-field="name" value="${escapeHtml(load.name)}" maxlength="48" />
          <button type="button" class="btn-remove" data-remove-index="${index}" aria-label="Remove ${escapeHtml(load.name)}">Remove</button>
        </div>
        <div class="load-metrics-grid">
          <div class="field">
            <label for="load-w-${index}">Watts (W)</label>
            <input id="load-w-${index}" type="number" min="0" max="50000" step="10" data-field="watts" value="${load.watts}" />
          </div>
          <div class="field">
            <label for="load-h-${index}">Hrs / Day</label>
            <input id="load-h-${index}" type="number" min="0" max="24" step="0.5" data-field="hoursPerDay" value="${load.hoursPerDay}" />
          </div>
          <div class="field">
            <label for="load-d-${index}">Duty Cycle (%)</label>
            <input id="load-d-${index}" type="number" min="0" max="100" step="5" data-field="dutyCyclePct" value="${load.dutyCyclePct}" />
          </div>
          <div class="field">
            <label for="load-p-${index}">Peak Share (%)</label>
            <input id="load-p-${index}" type="number" min="0" max="100" step="5" data-field="peakSharePct" value="${load.peakSharePct}" />
          </div>
        </div>
      </div>
    `
    )
    .join("");
}

function recalculateAndRender() {
  const res = simulateWholeHome(state);
  const errBox = $("sim-errors");
  const warnBox = $("sim-warnings");

  if (!res.ok) {
    errBox.classList.remove("hidden");
    errBox.innerHTML = `<strong>Check your inputs:</strong><ul style="margin:6px 0 0;padding-left:18px;">${res.errors
      .map((e) => `<li>${escapeHtml(e)}</li>`)
      .join("")}</ul>`;
    warnBox.classList.add("hidden");
    trackEvent("calc_error", "validation");
    return;
  }

  errBox.classList.add("hidden");
  if (res.warnings.length > 0) {
    warnBox.classList.remove("hidden");
    warnBox.innerHTML = res.warnings.map((w) => escapeHtml(w)).join("<br/>");
  } else {
    warnBox.classList.add("hidden");
  }

  const t = res.totals;
  const verdictBox = $("verdict-box");
  verdictBox.classList.remove("tou", "flat", "tie");

  if (res.verdict === "tou_cheaper") {
    verdictBox.classList.add("tou");
    $("verdict-kicker").textContent = "Time-of-Use (TOU) Wins";
    $("verdict-headline").textContent = `TOU saves ${fmtCurrency(t.monthlySavingsOnTou)}/mo (${fmtCurrency(t.annualSavingsOnTou)}/yr)`;
    $("verdict-sub").textContent = `Your off-peak usage (${fmtNum(100 - t.currentPeakSharePct, 0)}% of total kWh) outweighs peak-hour charges.`;
  } else if (res.verdict === "flat_cheaper") {
    verdictBox.classList.add("flat");
    $("verdict-kicker").textContent = "Flat Rate Wins — TOU Costs More";
    $("verdict-headline").textContent = `Stay on Flat Rate to save ${fmtCurrency(Math.abs(t.monthlySavingsOnTou))}/mo (${fmtCurrency(Math.abs(t.annualSavingsOnTou))}/yr)`;
    $("verdict-sub").textContent = `Your peak-hour share (${fmtNum(t.currentPeakSharePct, 0)}% of kWh) exceeds the break-even threshold${t.breakEvenPeakSharePct !== null ? ` of ${fmtNum(Math.max(0, Math.min(100, t.breakEvenPeakSharePct)), 1)}%` : ""}.`;
  } else {
    verdictBox.classList.add("tie");
    $("verdict-kicker").textContent = "Virtually Tied";
    $("verdict-headline").textContent = `Both plans cost within $0.50/mo of each other`;
    $("verdict-sub").textContent = `Small changes in evening 4–9 PM peak usage will tip the balance.`;
  }

  $("flat-card").classList.toggle("winner", res.verdict === "flat_cheaper");
  $("tou-card").classList.toggle("winner", res.verdict === "tou_cheaper");

  $("flat-monthly-out").textContent = fmtCurrency(t.flatTotalMonthly);
  $("flat-meta-out").innerHTML = `Energy ${fmtCurrency(t.flatEnergyCost)} + Fixed ${fmtCurrency(t.flatFixed)}<br/>Effective: <span class="mono">${fmtNum(t.effectiveFlatCents, 2)}¢/kWh</span> · ${fmtCurrency(t.flatTotalAnnual)}/yr`;

  $("tou-monthly-out").textContent = fmtCurrency(t.touTotalMonthly);
  $("tou-meta-out").innerHTML = `Peak ${fmtCurrency(t.touPeakCost)} + Off-Peak ${fmtCurrency(t.touOffPeakCost)} + Fixed ${fmtCurrency(t.touFixed)}<br/>Effective: <span class="mono">${fmtNum(t.effectiveTouCents, 2)}¢/kWh</span> · ${fmtCurrency(t.touTotalAnnual)}/yr`;

  $("kpi-kwh").textContent = `${fmtNum(t.totalKwh, 0)} kWh`;
  $("kpi-peak-share").textContent = `${fmtNum(t.currentPeakSharePct, 1)}%`;
  if (t.breakEvenPeakSharePct === null) {
    $("kpi-breakeven").textContent = "N/A";
  } else if (t.breakEvenPeakSharePct <= 0) {
    $("kpi-breakeven").textContent = "0% (Flat always wins)";
  } else if (t.breakEvenPeakSharePct >= 100) {
    $("kpi-breakeven").textContent = "100% (TOU always wins)";
  } else {
    $("kpi-breakeven").textContent = `≤ ${fmtNum(t.breakEvenPeakSharePct, 1)}% peak`;
  }

  const breakdownEl = $("breakdown-list");
  if (res.items.length === 0 || t.totalKwh === 0) {
    breakdownEl.innerHTML = `<p class="panel-hint">Add appliances or EV miles to see load-by-load cost breakdown.</p>`;
  } else {
    breakdownEl.innerHTML = res.items
      .map((item, idx) => {
        const sharePct = t.totalKwh > 0 ? (item.monthlyKwh / t.totalKwh) * 100 : 0;
        const badge = idx === 0 ? " · #1 Bill Driver" : "";
        const extra =
          item.type === "ev"
            ? `<div class="panel-hint mono">Battery ${fmtNum(item.batteryKwh, 0)} kWh + Wall Loss ${fmtNum(item.lossKwh, 0)} kWh · Flat ${fmtCurrency(item.costPerMileFlat)}/mi vs TOU ${fmtCurrency(item.costPerMileTou)}/mi</div>`
            : "";
        return `
          <div>
            <div class="breakdown-item-top">
              <span><strong>${escapeHtml(item.name)}</strong><span style="color:var(--warn);font-weight:700">${badge}</span></span>
              <span class="mono">${fmtNum(item.monthlyKwh, 0)} kWh · Flat ${fmtCurrency(item.flatCost)} / TOU ${fmtCurrency(item.touCost)}</span>
            </div>
            <div class="breakdown-bar-track" aria-hidden="true">
              <div class="breakdown-bar-fill ${item.type === "ev" ? "ev" : ""}" style="width:${Math.max(2, Math.min(100, sharePct)).toFixed(1)}%"></div>
            </div>
            ${extra}
          </div>
        `;
      })
      .join("");
  }

  const tipEl = $("shift-tip");
  if (t.shift50PctMonthlySavings > 0.5) {
    tipEl.innerHTML = `<strong>Load-Shifting Action:</strong> Moving half of your peak-hour kWh (${fmtNum(t.totalPeakKwh * 0.5, 0)} kWh/mo) to off-peak hours would cut your TOU bill by an extra <strong class="mono">${fmtCurrency(t.shift50PctMonthlySavings)}/mo</strong> (<strong class="mono">${fmtCurrency(t.shift50PctMonthlySavings * 12)}/yr</strong>).`;
  } else {
    tipEl.innerHTML = `<strong>Load-Shifting Action:</strong> Your peak-hour load is already minimal or your peak/off-peak spread is zero.`;
  }

  if (interactionStarted) {
    trackEvent("calc_completed", activeScenarioId);
  }
}

function recalculateHeating() {
  const res = calculateHeatingComparison(heatingState);
  const errBox = $("heat-errors");
  const outBox = $("heat-results");

  if (!res.ok) {
    errBox.classList.remove("hidden");
    errBox.innerHTML = res.errors.map((e) => escapeHtml(e)).join("<br/>");
    outBox.classList.add("hidden");
    return;
  }

  errBox.classList.add("hidden");
  outBox.classList.remove("hidden");

  $("heat-breakeven-cop").textContent = `${fmtNum(res.breakEvenCop, 2)} COP`;
  $("heat-verdict-text").textContent =
    res.winner === "heat_pump"
      ? `Your Heat Pump (COP ${fmtNum(res.heatPump.cop, 1)}) beats Gas Furnace by ${fmtCurrency(res.heatPump.savingsVsGas)}/mo and beats Space Heaters by ${fmtCurrency(res.heatPump.savingsVsSpaceHeater)}/mo.`
      : res.winner === "gas_furnace"
        ? `Natural Gas Furnace wins by ${fmtCurrency(Math.abs(res.heatPump.savingsVsGas))}/mo. Your heat pump needs a COP above ${fmtNum(res.breakEvenCop, 2)} to beat gas at these fuel prices.`
        : `Heat Pump and Natural Gas Furnace cost almost the same at these prices.`;

  $("heat-space-cost").textContent = fmtCurrency(res.spaceHeater.monthlyCost);
  $("heat-space-meta").textContent = `${fmtNum(res.spaceHeater.kwh, 0)} kWh/mo · ${fmtCurrency(res.spaceHeater.costPerUsefulTherm)} / useful therm`;

  $("heat-pump-cost").textContent = fmtCurrency(res.heatPump.monthlyCost);
  $("heat-pump-meta").textContent = `${fmtNum(res.heatPump.kwh, 0)} kWh/mo · ${fmtCurrency(res.heatPump.costPerUsefulTherm)} / useful therm`;

  $("heat-gas-cost").textContent = fmtCurrency(res.gasFurnace.monthlyCost);
  $("heat-gas-meta").textContent = `${fmtNum(res.gasFurnace.inputTherms, 1)} input therms · ${fmtCurrency(res.gasFurnace.costPerUsefulTherm)} / useful therm`;
}

function renderEiaTable() {
  const tbody = $("eia-table-body");
  if (!tbody) return;
  tbody.innerHTML = EIA_STATE_RATES_SEP_2026.map((row) => {
    const bill900 = (900 * row.rateCents) / 100;
    const spaceHeaterMo = (1.5 * 8 * 0.55 * 30.4 * row.rateCents) / 100;
    return `
      <tr>
        <td><strong>${escapeHtml(row.name)}</strong></td>
        <td class="mono">${fmtNum(row.rateCents, 2)}¢</td>
        <td class="mono">${fmtCurrency(bill900)}</td>
        <td class="mono">${fmtCurrency(spaceHeaterMo)}</td>
        <td>${escapeHtml(row.rankNote)}</td>
        <td><button type="button" class="btn btn-secondary" style="padding:4px 9px;font-size:0.78rem" data-apply-state="${row.code}">Use Rate</button></td>
      </tr>
    `;
  }).join("");
}

function getSavedProfiles() {
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function renderSavedProfiles() {
  const container = $("saved-profiles-list");
  if (!container) return;
  const profiles = getSavedProfiles();
  if (profiles.length === 0) {
    container.innerHTML = `<span class="panel-hint">No saved profiles yet. Save your current home setup locally in this browser.</span>`;
    return;
  }
  container.innerHTML = profiles
    .map(
      (p, idx) => `
      <span class="profile-chip">
        <button type="button" data-load-profile="${idx}">${escapeHtml(p.name)}</button>
        <button type="button" data-delete-profile="${idx}" aria-label="Delete ${escapeHtml(p.name)}">&times;</button>
      </span>
    `
    )
    .join("");
}

function showToast(msg) {
  const el = $("action-toast");
  if (!el) return;
  el.textContent = msg;
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => {
    el.textContent = "";
  }, 4000);
}

function markStarted() {
  if (!interactionStarted) {
    interactionStarted = true;
    trackEvent("calc_started", activeScenarioId);
  }
}

function initNav() {
  const toggle = $("nav-toggle");
  const nav = $("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }
}

function init() {
  initNav();
  initAnonymousAnalytics();
  trackEvent("page_view", "home");

  // Populate dropdowns
  const tariffSel = $("tariff-preset");
  tariffSel.innerHTML = TARIFF_PRESETS.map(
    (t) => `<option value="${t.id}">${escapeHtml(t.label)}</option>`
  ).join("");

  const addAppSel = $("add-appliance-select");
  addAppSel.innerHTML = APPLIANCE_LIBRARY.map(
    (a) => `<option value="${a.id}">${escapeHtml(a.name)} (${a.watts}W, ${a.dutyCyclePct}% duty)</option>`
  ).join("");

  const evPresetSel = $("ev-preset-select");
  evPresetSel.innerHTML =
    `<option value="">Choose EV preset (optional)...</option>` +
    EV_PRESETS.map((e) => `<option value="${e.kwhPer100Mi}">${escapeHtml(e.label)}</option>`).join("");

  renderEiaTable();
  renderSavedProfiles();

  // Check URL hash or query preset (?scenario=...)
  const params = new URLSearchParams(window.location.search);
  const hashDecoded = decodeStateFromHash(window.location.hash);
  if (hashDecoded) {
    Object.assign(state, hashDecoded);
    activeScenarioId = "custom";
    syncInputsFromState();
    renderLoads();
    renderPresets();
    recalculateAndRender();
    showToast("Loaded shared scenario from URL.");
  } else if (params.get("scenario")) {
    loadScenario(params.get("scenario"), false);
  } else {
    loadScenario("pge-wfh-ev", false);
  }

  // Initialize heating comparison inputs (restore shared ?tab=heating&... query if present)
  const sharedHeating = decodeHeatingFromQuery(window.location.search);
  if (sharedHeating) {
    Object.assign(heatingState, sharedHeating);
  }
  $("heat-elec-cents").value = heatingState.electricityCentsPerKwh;
  $("heat-gas-therm").value = heatingState.naturalGasDollarsPerTherm;
  $("heat-afue").value = heatingState.furnaceAfuePct;
  $("heat-cop").value = heatingState.heatPumpCop;
  $("heat-therms").value = heatingState.monthlyUsefulTherms;
  recalculateHeating();

  // Mode tab switching
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      $("tab-wholehome").classList.toggle("hidden", target !== "wholehome");
      $("tab-heating").classList.toggle("hidden", target !== "heating");
    });
  });

  // Preset buttons
  $("preset-buttons").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-scenario]");
    if (!btn) return;
    markStarted();
    loadScenario(btn.dataset.scenario, true);
  });

  // Tariff dropdown
  tariffSel.addEventListener("change", () => {
    markStarted();
    const t = TARIFF_PRESETS.find((x) => x.id === tariffSel.value);
    if (!t) return;
    state.flatCents = t.flatCents;
    state.flatFixedMonthly = t.flatFixedMonthly;
    state.touPeakCents = t.touPeakCents;
    state.touOffPeakCents = t.touOffPeakCents;
    state.touFixedMonthly = t.touFixedMonthly;
    $("tariff-source-note").textContent = `${t.peakWindowNote} — Source: ${t.source}`;
    syncInputsFromState();
    recalculateAndRender();
  });

  // Direct tariff inputs
  [
    ["flat-cents", "flatCents"],
    ["flat-fixed", "flatFixedMonthly"],
    ["tou-peak-cents", "touPeakCents"],
    ["tou-offpeak-cents", "touOffPeakCents"],
    ["tou-fixed", "touFixedMonthly"],
    ["billing-days", "billingDays"]
  ].forEach(([elId, key]) => {
    $(elId).addEventListener("input", (e) => {
      markStarted();
      state[key] = e.target.value === "" ? NaN : Number(e.target.value);
      recalculateAndRender();
    });
  });

  // EV inputs
  $("ev-enabled").addEventListener("change", (e) => {
    markStarted();
    state.evEnabled = e.target.checked;
    if (state.evEnabled && (!state.evMilesPerMonth || state.evMilesPerMonth <= 0)) {
      state.evMilesPerMonth = 900;
      $("ev-miles").value = 900;
    }
    $("ev-fields").classList.toggle("hidden", !state.evEnabled);
    recalculateAndRender();
  });

  evPresetSel.addEventListener("change", () => {
    if (!evPresetSel.value) return;
    markStarted();
    state.evKwhPer100Mi = Number(evPresetSel.value);
    $("ev-efficiency").value = state.evKwhPer100Mi;
    recalculateAndRender();
  });

  $("ev-charger-level").addEventListener("change", (e) => {
    if (!e.target.value) return;
    markStarted();
    state.evLossPct = Number(e.target.value);
    $("ev-loss").value = state.evLossPct;
    recalculateAndRender();
  });

  [
    ["ev-miles", "evMilesPerMonth"],
    ["ev-efficiency", "evKwhPer100Mi"],
    ["ev-loss", "evLossPct"],
    ["ev-offpeak", "evOffPeakPct"]
  ].forEach(([elId, key]) => {
    $(elId).addEventListener("input", (e) => {
      markStarted();
      state[key] = e.target.value === "" ? NaN : Number(e.target.value);
      if (key === "evOffPeakPct") {
        $("ev-offpeak-readout").textContent = `${state.evOffPeakPct}% Off-Peak`;
      }
      recalculateAndRender();
    });
  });

  // Load rows live delegation
  $("loads-container").addEventListener("input", (e) => {
    const row = e.target.closest("[data-load-index]");
    if (!row) return;
    markStarted();
    const idx = Number(row.dataset.loadIndex);
    const field = e.target.dataset.field;
    if (!state.loads[idx] || !field) return;
    state.loads[idx][field] =
      field === "name" ? e.target.value : e.target.value === "" ? NaN : Number(e.target.value);
    recalculateAndRender();
  });

  $("loads-container").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-index]");
    if (!btn) return;
    markStarted();
    const idx = Number(btn.dataset.removeIndex);
    state.loads.splice(idx, 1);
    renderLoads();
    recalculateAndRender();
  });

  $("btn-add-load").addEventListener("click", () => {
    markStarted();
    const template = APPLIANCE_LIBRARY.find((a) => a.id === addAppSel.value) || APPLIANCE_LIBRARY[0];
    state.loads.push({
      id: `custom-${nextLoadSeq++}`,
      name: template.name,
      watts: template.watts,
      hoursPerDay: template.hoursPerDay,
      dutyCyclePct: template.dutyCyclePct,
      peakSharePct: template.peakSharePct
    });
    renderLoads();
    recalculateAndRender();
  });

  // Save profile / Share URL / Copy Forum Summary / Reset
  $("btn-save-profile").addEventListener("click", () => {
    try {
      const profiles = getSavedProfiles();
      const label = `Home #${profiles.length + 1} (${fmtNum(state.flatCents, 1)}¢)`;
      profiles.unshift({ name: label, savedAt: new Date().toISOString().slice(0, 10), state: JSON.parse(JSON.stringify(state)) });
      window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles.slice(0, 6)));
      renderSavedProfiles();
      trackEvent("profile_saved", "local");
      showToast(`Saved "${label}" in this browser (no data sent to any server).`);
    } catch {
      showToast("Browser storage is unavailable in this mode.");
    }
  });

  $("saved-profiles-list").addEventListener("click", (e) => {
    const loadBtn = e.target.closest("[data-load-profile]");
    const delBtn = e.target.closest("[data-delete-profile]");
    const profiles = getSavedProfiles();
    if (loadBtn) {
      const p = profiles[Number(loadBtn.dataset.loadProfile)];
      if (!p) return;
      Object.assign(state, p.state);
      syncInputsFromState();
      renderLoads();
      recalculateAndRender();
      showToast(`Loaded "${p.name}".`);
    } else if (delBtn) {
      profiles.splice(Number(delBtn.dataset.deleteProfile), 1);
      window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
      renderSavedProfiles();
    }
  });

  $("btn-copy-summary").addEventListener("click", async () => {
    const res = simulateWholeHome(state);
    if (!res.ok) {
      showToast("Fix input errors before copying a summary.");
      return;
    }
    const shareUrl = `https://suyoi-prog.github.io/${encodeStateToHash(state)}`;
    const text = formatWholeHomeSummary(state, res, shareUrl);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast("Forum / Reddit breakdown copied to clipboard.");
      } else {
        showToast("Summary generated — clipboard API unavailable in this browser.");
      }
      trackEvent("summary_copied", "wholehome");
    } catch {
      showToast("Summary ready — clipboard permission blocked by browser.");
    }
  });

  $("btn-copy-link").addEventListener("click", async () => {
    const hash = encodeStateToHash(state);
    const shareUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, "", hash);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Shareable scenario link copied to clipboard.");
      } else {
        showToast("Scenario link updated in address bar — copy from your browser URL.");
      }
      trackEvent("share_copied", "url_hash");
    } catch {
      showToast("Scenario link updated in address bar — copy from your browser URL.");
    }
  });

  $("btn-reset").addEventListener("click", () => {
    window.history.replaceState(null, "", window.location.pathname);
    loadScenario("pge-wfh-ev", false);
    showToast("Reset to default PG&E WFH + EV scenario.");
  });

  // Apply EIA state rate button
  $("eia-table-body").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-apply-state]");
    if (!btn) return;
    const row = EIA_STATE_RATES_SEP_2026.find((r) => r.code === btn.dataset.applyState);
    if (!row) return;
    markStarted();
    state.flatCents = row.rateCents;
    state.touPeakCents = Number((row.rateCents * 1.45).toFixed(2));
    state.touOffPeakCents = Number((row.rateCents * 0.65).toFixed(2));
    heatingState.electricityCentsPerKwh = row.rateCents;
    heatingState.naturalGasDollarsPerTherm = row.gasPerTherm;
    $("heat-elec-cents").value = row.rateCents;
    $("heat-gas-therm").value = row.gasPerTherm;
    syncInputsFromState();
    recalculateAndRender();
    recalculateHeating();
    showToast(`Applied ${row.name} (${row.rateCents}¢/kWh EIA Sep 2026) to both simulators.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Heating tab inputs
  function showHeatToast(msg) {
    const el = $("heat-action-toast");
    if (!el) return;
    el.textContent = msg;
    window.clearTimeout(showHeatToast._t);
    showHeatToast._t = window.setTimeout(() => {
      el.textContent = "";
    }, 4000);
  }

  [
    ["heat-elec-cents", "electricityCentsPerKwh"],
    ["heat-gas-therm", "naturalGasDollarsPerTherm"],
    ["heat-afue", "furnaceAfuePct"],
    ["heat-cop", "heatPumpCop"],
    ["heat-therms", "monthlyUsefulTherms"]
  ].forEach(([elId, key]) => {
    $(elId).addEventListener("input", (e) => {
      heatingState[key] = e.target.value === "" ? NaN : Number(e.target.value);
      recalculateHeating();
      trackEvent("heating_calculated", "heating");
    });
  });

  $("btn-heat-copy-summary").addEventListener("click", async () => {
    const res = calculateHeatingComparison(heatingState);
    if (!res.ok) {
      showHeatToast("Fix heating input errors before copying a summary.");
      return;
    }
    const shareUrl = `https://suyoi-prog.github.io/${encodeHeatingToQuery(heatingState)}`;
    const text = formatHeatingSummary(heatingState, res, shareUrl);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showHeatToast("Heat Pump vs. Gas breakdown copied for Reddit / forums.");
      } else {
        showHeatToast("Breakdown generated — clipboard API unavailable in this browser.");
      }
      trackEvent("summary_copied", "heating");
    } catch {
      showHeatToast("Breakdown ready — clipboard permission blocked by browser.");
    }
  });

  $("btn-heat-copy-link").addEventListener("click", async () => {
    const q = encodeHeatingToQuery(heatingState);
    const shareUrl = `${window.location.origin}${window.location.pathname}${q}`;
    window.history.replaceState(null, "", q);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showHeatToast("Shareable heating comparison link copied to clipboard.");
      } else {
        showHeatToast("Heating link updated in address bar — copy from your browser URL.");
      }
      trackEvent("heating_share_copied", "heating_query");
    } catch {
      showHeatToast("Heating link updated in address bar — copy from your browser URL.");
    }
  });

  if (params.get("tab") === "heating") {
    document.querySelector('[data-tab="heating"]')?.click();
    if (sharedHeating) {
      showHeatToast("Loaded shared heating comparison from URL.");
    }
  }
}

document.addEventListener("DOMContentLoaded", init);
