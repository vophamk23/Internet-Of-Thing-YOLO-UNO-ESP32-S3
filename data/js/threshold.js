/* ============================================================
   threshold.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Ngưỡng bù ẩm giá thể & quạt đối lưu — đồng bộ hai chiều với ESP32.
   Chặn ghi đè slider khi người dùng đang kéo chỉnh (_thresholdDirty).
   ============================================================ */
"use strict";

let _thresholdDirty = false;
let _lastSyncedCfg = {};
let _thresholdFetchedOnce = false;

function markThresholdDirty() {
  _thresholdDirty = true;
}

function updateThresholdDisplay() {
  const dry = parseInt(document.getElementById("threshDry")?.value ?? 30, 10);
  const wet = parseInt(document.getElementById("threshWet")?.value ?? 65, 10);
  const pMax = parseInt(document.getElementById("pumpMax")?.value ?? 120, 10);
  const pCool = parseInt(document.getElementById("pumpCool")?.value ?? 30, 10);
  const tHigh = parseInt(document.getElementById("tempHigh")?.value ?? 32, 10);

  setText("threshDryVal", dry);
  setText("threshWetVal", wet);
  setText("pumpMaxVal", pMax);
  setText("pumpCoolVal", pCool);
  setText("tempHighVal", tHigh);

  setText("prev-dry", dry);
  setText("prev-wet", wet);

  const prev = document.getElementById("threshPreview");
  if (prev) {
    prev.innerHTML = `
      <span class="text-primary font-bold">Khô &lt; ${dry}%</span> → Bật phun sương &nbsp;|&nbsp;
      <span class="text-primary font-bold">Bão hòa ≥ ${wet}%</span> → Tắt phun sương &nbsp;|&nbsp;
      Max phun: <strong>${pMax}s</strong> &nbsp;|&nbsp;
      Nghỉ: <strong>${pCool}s</strong> &nbsp;|&nbsp;
      Quạt đối lưu bật khi T ≥ <strong>${tHigh}°C</strong>
    `;
  }
}

function syncThresholdFromESP32(data) {
  if (_thresholdDirty || !data) return;

  const fields = [
    ["cfg_soilDry", "soilDry", "threshDry"],
    ["cfg_soilWet", "soilWet", "threshWet"],
    ["cfg_tempHigh", "tempHigh", "tempHigh"],
    ["cfg_pumpMax", "pumpMax", "pumpMax"],
    ["cfg_pumpCool", "pumpCool", "pumpCool"],
  ];

  let changed = false;
  for (const [wsKey, apiKey, elId] of fields) {
    const raw = data[wsKey] !== undefined ? data[wsKey] : data[apiKey];
    if (raw === undefined || raw === null) continue;
    const val = Math.round(Number(raw));
    if (Number.isNaN(val)) continue;

    if (_lastSyncedCfg[wsKey] !== val) {
      const el = document.getElementById(elId);
      if (el) {
        el.value = val;
        _lastSyncedCfg[wsKey] = val;
        State.threshold[apiKey] = val;
        changed = true;
      }
    }
  }

  if (changed) updateThresholdDisplay();
}

function fetchThresholdFromESP32() {
  if (_thresholdFetchedOnce && _thresholdDirty) return;
  fetch("/api/threshold", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => {
      _thresholdFetchedOnce = true;
      syncThresholdFromESP32(d);
    })
    .catch(() => {});
}

function saveThreshold() {
  const dry = parseInt(document.getElementById("threshDry")?.value ?? 30, 10);
  const wet = parseInt(document.getElementById("threshWet")?.value ?? 65, 10);
  const pMax = parseInt(document.getElementById("pumpMax")?.value ?? 120, 10);
  const pCool = parseInt(document.getElementById("pumpCool")?.value ?? 30, 10);
  const tHigh = parseInt(document.getElementById("tempHigh")?.value ?? 32, 10);

  if (dry >= wet) {
    showToast("Ngưỡng khô phải nhỏ hơn ngưỡng bão hòa!", true);
    return;
  }

  State.threshold = {
    soilDry: dry,
    soilWet: wet,
    pumpMax: pMax,
    pumpCool: pCool,
    tempHigh: tHigh,
  };

  _lastSyncedCfg = {
    cfg_soilDry: dry,
    cfg_soilWet: wet,
    cfg_tempHigh: tHigh,
    cfg_pumpMax: pMax,
    cfg_pumpCool: pCool,
  };
  _thresholdDirty = false;

  sendWS({
    cmd: "setThreshold",
    soilDry: dry,
    soilWet: wet,
    tempHigh: tHigh,
    pumpMax: pMax,
    pumpCool: pCool,
  });

  showToast("✓ Đã lưu ngưỡng bù ẩm xuống ESP32.");
}

function resetThreshold() {
  const defaults = {
    soilDry: 30,
    soilWet: 65,
    pumpMax: 120,
    pumpCool: 30,
    tempHigh: 32,
  };

  const map = {
    threshDry: defaults.soilDry,
    threshWet: defaults.soilWet,
    pumpMax: defaults.pumpMax,
    pumpCool: defaults.pumpCool,
    tempHigh: defaults.tempHigh,
  };
  Object.entries(map).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el) el.value = v;
  });

  _thresholdDirty = true;
  State.threshold = { ...defaults };
  updateThresholdDisplay();
  showToast("Đã đặt lại mặc định (nhấn Lưu thay đổi để nạp xuống mạch).");
}

function initThresholdListeners() {
  ["threshDry", "threshWet", "pumpMax", "pumpCool", "tempHigh"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", markThresholdDirty);
  });
  updateThresholdDisplay();
}

document.addEventListener("partials-loaded", initThresholdListeners);
