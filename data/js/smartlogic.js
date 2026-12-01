/* ============================================================
   smartlogic.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Smart Logic: tích hợp OpenWeather API đồng bộ khí hậu nạp khí sạch
   Lưu bền vững cấu hình vào localStorage (không mất API key khi F5).
============================================================ */
"use strict";

const SMART_STORAGE_KEY = "biochamber_smart_v1";

function persistSmartLogic() {
  try {
    localStorage.setItem(
      SMART_STORAGE_KEY,
      JSON.stringify({
        enabled: State.smartEnabled,
        config: State.smartConfig,
      }),
    );
  } catch (_) {}
}

function restoreSmartLogic() {
  try {
    const raw = localStorage.getItem(SMART_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.enabled === "boolean") {
      State.smartEnabled = parsed.enabled;
    }
    if (parsed?.config && typeof parsed.config === "object") {
      State.smartConfig = { ...State.smartConfig, ...parsed.config };
    }

    const enEl = document.getElementById("smartEnable");
    const form = document.getElementById("smartForm");
    const keyEl = document.getElementById("weatherApiKey");
    const cityEl = document.getElementById("weatherCity");
    const rainEl = document.getElementById("rainThresh");
    const rainValEl = document.getElementById("rainThreshVal");

    if (enEl) enEl.checked = State.smartEnabled;
    if (form) form.classList.toggle("smart-form-disabled", !State.smartEnabled);
    if (keyEl && State.smartConfig.apiKey) keyEl.value = State.smartConfig.apiKey;
    if (cityEl && State.smartConfig.city) cityEl.value = State.smartConfig.city;
    if (rainEl && State.smartConfig.rainThresh != null) {
      rainEl.value = State.smartConfig.rainThresh;
      if (rainValEl) rainValEl.textContent = State.smartConfig.rainThresh + "%";
    }
  } catch (_) {}
}

function toggleSmart() {
  const enabled = document.getElementById("smartEnable")?.checked;
  State.smartEnabled = Boolean(enabled);
  const form = document.getElementById("smartForm");
  if (form) {
    form.classList.toggle("smart-form-disabled", !State.smartEnabled);
  }
  persistSmartLogic();
  showToast("Smart Logic: " + (State.smartEnabled ? "BẬT" : "TẮT"));
}

function saveSmartLogic() {
  const key = (document.getElementById("weatherApiKey")?.value || "").trim();
  const city = (document.getElementById("weatherCity")?.value || "").trim();
  const rain = parseInt(document.getElementById("rainThresh")?.value ?? 60, 10);
  if (State.smartEnabled && !key) {
    showToast("Vui lòng nhập API key OpenWeather.", true);
    return;
  }
  State.smartConfig = {
    apiKey: key,
    city: city || "Ho Chi Minh City",
    rainThresh: Number.isNaN(rain) ? 60 : rain,
  };
  persistSmartLogic();
  sendWS({
    cmd: "setSmartLogic",
    value: { enabled: State.smartEnabled, ...State.smartConfig },
  });
  addSmartLog("✓ Đã lưu cấu hình Smart Logic.");
  showToast("✓ Smart Logic đã lưu & áp dụng.");
}

function fetchWeather() {
  const key = (document.getElementById("weatherApiKey")?.value || "").trim();
  const city =
    (document.getElementById("weatherCity")?.value || "").trim() ||
    "Ho Chi Minh City";
  if (!key) {
    showToast("Nhập API key OpenWeather trước.", true);
    return;
  }
  addSmartLog("🔍 Đang tải dữ liệu thời tiết cho " + city + "...");

  const url = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&appid=${key}&units=metric&lang=vi`;
  fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then((data) => {
      renderWeatherPreview(data);
      addSmartLog("✓ Đã tải dữ liệu thời tiết thành công.");
    })
    .catch((e) => {
      addSmartLog("✗ Lỗi: " + e.message);
      showToast("Lỗi tải thời tiết: " + e.message, true);
    });
}

function renderWeatherPreview(data) {
  const el = document.getElementById("weatherPreview");
  if (!el || !data.list) return;

  const next24 = data.list.slice(0, 8);
  const maxRain = Math.max(...next24.map((f) => (f.pop || 0) * 100));
  const avgTemp = next24.reduce((s, f) => s + f.main.temp, 0) / next24.length;

  const rainThresh = parseInt(
    document.getElementById("rainThresh")?.value ?? 60,
    10,
  );
  const willSkip = maxRain >= rainThresh;

  el.innerHTML = `
    <div class="grid grid-cols-2 gap-4 mb-4">
      <div class="bg-white rounded-2xl p-4 shadow-sm">
        <p class="text-xs font-bold text-on-surface-variant uppercase mb-1">Xác suất mưa / ẩm ngoại vi (24h)</p>
        <p class="kpi-number text-2xl ${maxRain >= rainThresh ? "text-error" : "text-primary"}">${maxRain.toFixed(0)}%</p>
      </div>
      <div class="bg-white rounded-2xl p-4 shadow-sm">
        <p class="text-xs font-bold text-on-surface-variant uppercase mb-1">Nhiệt độ TB</p>
        <p class="kpi-number text-2xl text-on-surface">${avgTemp.toFixed(1)}°C</p>
      </div>
    </div>
    <div class="p-3 rounded-xl ${willSkip ? "bg-error/10 text-error border border-error/20" : "bg-primary/5 text-primary border border-primary/20"} text-sm font-bold">
      ${willSkip ? "⚠ Độ ẩm / mưa ngoại vi cao → Hoãn phun sương tránh đọng sương." : "✓ Khí trời ngoại vi ổn định → Duy trì chu kỳ phun sương."}
    </div>
    <p class="text-xs text-on-surface-variant/50 mt-2">📍 ${data.city?.name || "?"} — Cập nhật: ${new Date().toLocaleTimeString("vi-VN")}</p>
  `;

  if (willSkip) {
    addSmartLog(
      `⚠ Độ ẩm ngoại vi ${maxRain.toFixed(0)}% ≥ ngưỡng ${rainThresh}% → Hoãn phun sương chu kỳ.`,
    );
    if (State.smartEnabled && State.scheduleEnabled) {
      State.scheduleEnabled = false;
      const schedEl = document.getElementById("schedEnable");
      if (schedEl) schedEl.checked = false;
      if (typeof updateScheduleSummary === "function") updateScheduleSummary();
      sendWS({ cmd: "setScheduleEnabled", value: false });
      addSmartLog("↳ Đã tự động tạm dừng Lịch phun sương trên ESP32.");
    }
  } else {
    addSmartLog(
      `✓ Ẩm ngoại vi ${maxRain.toFixed(0)}% < ngưỡng ${rainThresh}% → Phun sương bình thường.`,
    );
  }
}

function addSmartLog(msg) {
  const el = document.getElementById("smartLogList");
  if (!el) return;
  const time = new Date().toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const div = document.createElement("div");
  div.className =
    "flex items-center gap-3 py-2 border-b border-outline-variant/10";
  div.innerHTML = `<span class="text-[10px] font-mono text-on-surface-variant/40 flex-shrink-0">${time}</span><span class="w-2 h-2 rounded-full bg-primary flex-shrink-0"></span><p class="text-sm">${msg}</p>`;
  el.prepend(div);
  while (el.children.length > 10) el.removeChild(el.lastChild);
}

document.addEventListener("partials-loaded", restoreSmartLogic);
