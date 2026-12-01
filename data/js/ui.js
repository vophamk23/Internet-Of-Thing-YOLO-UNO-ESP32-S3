/* ============================================================
   ui.js — Cleanroom Bio-Chamber Edge-AI Web UI
   updateUI(d) — Maps ESP32-S3 JSON telemetry & Edge AI insights → DOM.
============================================================ */
"use strict";

function updateUI(d) {
  if (!d) return;

  /* ── Sensors ── */
  if (d.temperature != null) {
    setText("val-temp", Number(d.temperature).toFixed(1));
    setBar("bar-temp", d.temperature, 0, 50);
  }
  if (d.humidity != null) {
    setText("val-humi", Number(d.humidity).toFixed(0));
    setBar("bar-humi", d.humidity, 0, 100);
  }
  if (d.soilMoisture != null) {
    setText("val-soil", Number(d.soilMoisture).toFixed(0));
    setBar("bar-soil", d.soilMoisture, 0, 100);
  }
  if (d.lightLux != null) {
    const lux = Number(d.lightLux);
    if (lux >= 1000) {
      setText("val-light", (lux / 1000).toFixed(1));
      setText("val-light-unit", "klx");
    } else {
      setText("val-light", lux.toFixed(0));
      setText("val-light-unit", "lux");
    }
  }

  /* ── Edge AI Insights (TinyML) ── */
  if (d.aiStateStr != null) {
    setText("ai-forecast-text", d.aiForecast || "Vi khí hậu ổn định");
    setText("ai-conf-val", Number(d.aiConfidence ?? 88.5).toFixed(1) + "%");
    setText("ai-latency-val", (d.aiInferenceUs ?? 48) + " µs");

    const badge = document.getElementById("ai-badge");
    if (badge) {
      badge.textContent = d.aiStateStr;
      if (d.aiState === 0) {
        badge.className =
          "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800";
      } else if (d.aiState === 1) {
        badge.className =
          "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800";
      } else {
        badge.className =
          "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800 animate-pulse";
      }
    }
  }

  /* ── Sensor Anomaly Detection (TinyML Engine) ── */
  if (d.anomalyScore != null) {
    setText("ai-score-val", Number(d.anomalyScore).toFixed(2));
    const isAnom = Boolean(d.isAnomaly);
    const anomBadge = document.getElementById("ai-anomaly-badge");
    if (anomBadge) {
      anomBadge.textContent = d.anomalyType || (isAnom ? "ANOMALY" : "NORMAL");
      anomBadge.className = isAnom
        ? "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700 animate-pulse"
        : "px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700";
    }
    if (d.onlineAccuracy != null) {
      setText("ai-online-acc", Number(d.onlineAccuracy).toFixed(1) + "%");
    }
  }

  /* ── Pump ── */
  if (d.pump != null) {
    setLedIndicator("dled-pump", d.pump);
    setText("dstate-pump", d.pump ? "ĐANG CHẠY" : "STANDBY");
    updateBadge("badge-pump", d.pump);
    updateBadge("pump-badge-dash", d.pump);
    updatePumpStatusText(d.pump);

    const pOn = document.getElementById("pump-btn-on");
    const pOff = document.getElementById("pump-btn-off");
    if (pOn) {
      pOn.className =
        "flex-1 text-white font-bold py-4 rounded-xl transition-all active:scale-95";
      pOn.style.background = d.pump
        ? "#4d9e7a"
        : "linear-gradient(to right,#006c49,#10b981)";
      pOn.style.boxShadow = d.pump
        ? "0 8px 24px rgba(0,108,73,0.4)"
        : "0 4px 16px rgba(0,108,73,0.2)";
    }
    if (pOff)
      pOff.className = d.pump
        ? "flex-1 bg-surface-container-low text-on-surface/50 font-bold py-4 rounded-xl transition-all active:scale-95"
        : "flex-1 bg-surface-container-low text-on-surface font-bold py-4 rounded-xl hover:bg-surface-variant transition-all active:scale-95";
  }

  /* ── Fan ── */
  if (d.fan != null) {
    setLedIndicator("dled-fan", d.fan);
    setText("dstate-fan", d.fan ? "ĐANG CHẠY" : "STANDBY");
    updateBadge("badge-fan", d.fan);
    updateBadge("fan-badge-dash", d.fan);

    const fOn = document.getElementById("fan-btn-on");
    const fOff = document.getElementById("fan-btn-off");
    if (fOn) {
      fOn.className =
        "flex-1 text-white font-bold py-4 rounded-xl transition-all active:scale-95";
      fOn.style.background = d.fan ? "#4d90a8" : "#00668a";
      fOn.style.boxShadow = d.fan
        ? "0 8px 24px rgba(0,102,138,0.4)"
        : "0 4px 16px rgba(0,102,138,0.2)";
    }
    if (fOff)
      fOff.className = d.fan
        ? "flex-1 bg-surface-container-low text-on-surface/50 font-bold py-4 rounded-xl transition-all active:scale-95"
        : "flex-1 bg-surface-container-low text-on-surface font-bold py-4 rounded-xl hover:bg-surface-variant transition-all active:scale-95";

    const fanBar = document.getElementById("dled-fan-bar");
    if (fanBar) fanBar.style.width = d.fan ? "65%" : "0%";
  }

  /* ── Mode ── */
  if (d.autoMode != null) {
    State.data.autoMode = d.autoMode;
    const modeEl = document.getElementById("dstate-mode");
    if (modeEl) {
      modeEl.textContent = d.autoMode ? "AUTO" : "MANUAL";
      modeEl.className = d.autoMode
        ? "text-tertiary font-bold"
        : "text-[#7c3aed] font-bold";
    }
    const ctrlPumpMode = document.getElementById("ctrl-pump-mode");
    if (ctrlPumpMode) {
      ctrlPumpMode.textContent = d.autoMode ? "AUTO" : "MANUAL";
      ctrlPumpMode.className = d.autoMode
        ? "text-xl font-bold text-primary"
        : "text-xl font-bold text-tertiary";
    }
    updateModeButtons(d.autoMode);
  }

  /* ── LED color ── */
  if (d.ledColor) {
    document.querySelectorAll("#dled-color").forEach((el) => {
      el.style.background = d.ledColor;
      el.title = d.ledColor;
    });
    document.querySelectorAll("#dstate-led").forEach((el) => {
      el.textContent = d.ledColor;
    });
  }

  /* ── WiFi ── */
  if (d.wifiRssi != null) {
    const connected = d.wifiRssi < 0;
    setLedIndicator("dled-wifi", connected);
    const rssiText = connected
      ? d.wifiRssi + " dBm • Kết nối ổn định"
      : "Chế độ AP cục bộ";
    document.querySelectorAll("#dstate-wifi").forEach((el) => {
      el.textContent = rssiText;
    });
    updateWifiBars(d.wifiRssi);
  }

  /* ── LCD ── */
  if (d.lcdPage != null) {
    const pages = [
      "Vi khí hậu",
      "Giá thể & Sáng",
      "Trạng thái TB",
      "Edge AI",
    ];
    const idx = Math.max(0, Math.min(pages.length - 1, Number(d.lcdPage) || 0));
    const lcdText = `Trang ${idx + 1}/${pages.length} · ${pages[idx]}`;
    document.querySelectorAll("#dstate-lcd").forEach((el) => {
      el.textContent = lcdText;
    });
  }

  /* ── Light ring & badges ── */
  if (d.lightLux != null) {
    const ring = document.getElementById("light-ring");
    if (ring) {
      const pct = Math.min(1, d.lightLux / 1500);
      const offset = 339 * (1 - pct);
      ring.style.strokeDashoffset = offset.toFixed(1);
      ring.style.stroke = d.lightLux < 500 ? "#f59e0b" : "#10b981";
    }
    const isLow = d.lightLux < 500;
    const specEl = document.getElementById("light-badge-spectrum");
    const statEl = document.getElementById("light-badge-status");
    if (specEl) specEl.textContent = isLow ? "Bio-LED ON" : "Đủ sáng chu kỳ";
    if (statEl) {
      statEl.textContent = isLow ? "CẦN ÁNH SÁNG" : "TỐI ƯU";
      statEl.className = isLow
        ? "px-3.5 py-1.5 rounded-full bg-error/10 text-error text-[10px] font-black uppercase tracking-wider"
        : "px-3.5 py-1.5 rounded-full bg-white/90 text-on-surface-variant text-[10px] font-black uppercase border border-slate-200 tracking-wider";
    }
  }

  /* ── Sensor status labels ── */
  if (d.temperature != null) {
    setText(
      "stat-temp-status",
      d.dhtError ? "LỖI CẢM BIẾN" : d.alertTemp ? "CẢNH BÁO" : "BÌNH THƯỜNG",
    );
    const el = document.getElementById("stat-temp-status");
    if (el)
      el.className =
        d.dhtError || d.alertTemp ? "text-error font-black" : "text-primary";
  }
  if (d.humidity != null) {
    setText("stat-humi-status", d.alertHumidity ? "BẤT THƯỜNG" : "ỔN ĐỊNH");
    const el = document.getElementById("stat-humi-status");
    if (el)
      el.className = d.alertHumidity
        ? "text-error font-black"
        : "text-secondary";
  }
  if (d.soilMoisture != null) {
    const crit = d.soilMoisture < (State.threshold?.soilDry || 30);
    const sat = d.soilMoisture >= (State.threshold?.soilWet || 65);
    setText(
      "stat-soil-status",
      crit ? "KHÔ — CẦN PHUN" : sat ? "BÃO HÒA" : "MỤC TIÊU",
    );
    const el = document.getElementById("stat-soil-status");
    if (el) el.className = crit ? "text-error font-black" : "text-tertiary";
  }

  /* ── Stats ── */
  if (d.pumpCount != null) {
    setText("stat-count", d.pumpCount);
    setText("pump-count-ctrl", d.pumpCount);
  }
  if (d.totalPumpTimeSec != null) {
    setText("stat-time", fmtSec(d.totalPumpTimeSec));
  }
  if (d.uptimeSec != null && typeof fmtUptime === "function") {
    setText("stat-uptime", fmtUptime(d.uptimeSec));
  }
  if (d.freeHeap != null) {
    setText("stat-heap", fmtBytes(d.freeHeap));
  }

  /* ── Alert chips (giữ đồng bộ kích thước 4 chip đầu Dashboard) ── */
  if (d.alertTemp != null || d.dhtError != null) {
    setAlertChip(
      "al-temp",
      Boolean(d.alertTemp || d.dhtError),
      d.dhtError
        ? "Cảm biến lỗi!"
        : d.alertTemp
          ? "Nhiệt độ cao!"
          : "Nhiệt độ OK",
    );
  }
  if (d.alertHumidity != null) {
    setAlertChip(
      "al-humi",
      Boolean(d.alertHumidity),
      d.alertHumidity ? "Độ ẩm bất thường!" : "Độ ẩm KK ổn định",
    );
  }
  if (d.alertSoil != null) {
    setAlertChip(
      "al-soil",
      Boolean(d.alertSoil),
      d.alertSoil ? "Giá thể khô!" : "Giá thể an toàn",
    );
  }

  /* ── Chấm đỏ thông báo trên Topbar nếu có bất kỳ cảnh báo nào ── */
  const hasAnyAlert = Boolean(
    d.alertTemp || d.alertHumidity || d.alertSoil || d.dhtError || d.isAnomaly,
  );
  const notifDot = document.getElementById("topbarNotifDot");
  if (notifDot) notifDot.classList.toggle("alert", hasAnyAlert);

  /* ── Fan temp display in control page ── */
  if (d.temperature != null)
    setText("fan-temp-display", Number(d.temperature).toFixed(1) + "°C");

  /* ── Sensor card warning state ── */
  highlightCard("sc-temp", d.alertTemp || d.dhtError);
  highlightCard("sc-humi", d.alertHumidity);
  highlightCard("sc-soil", d.alertSoil);
  highlightCard("sc-light", d.alertLight);
}

/* ── Helpers ── */
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function setBar(id, val, min, max) {
  const el = document.getElementById(id);
  if (!el) return;
  const pct = Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100));
  el.style.width = pct + "%";
}

function updateBadge(id, on) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = on ? "ON" : "STANDBY";
  el.className = on
    ? "bg-primary/20 text-primary px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider"
    : "bg-surface-container-high text-on-surface-variant px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider";
}

function updatePumpStatusText(on) {
  const el = document.getElementById("pump-status-text");
  if (!el) return;
  el.innerHTML = on
    ? '<div class="w-2.5 h-2.5 rounded-full bg-primary animate-pulse"></div><span class="text-lg font-bold text-primary">Đang chạy</span>'
    : '<div class="w-2.5 h-2.5 rounded-full bg-slate-300"></div><span class="text-lg font-bold">Chờ (Tắt)</span>';
}

function highlightCard(id, warn) {
  const el = document.getElementById(id);
  if (!el) return;
  if (warn) el.classList.add("ring-2", "ring-error/40");
  else el.classList.remove("ring-2", "ring-error/40");
}

function updateWifiBars(rssi) {
  const bars =
    rssi >= 0 ? 0 : rssi > -60 ? 4 : rssi > -70 ? 3 : rssi > -80 ? 2 : 1;
  document.querySelectorAll("#dled-wifi-bars").forEach((el) => {
    el.querySelectorAll("div").forEach((d, i) => {
      d.style.background = i < bars ? "var(--c-primary)" : "#e0e3e5";
    });
  });
}

function updateModeButtons(isAuto) {
  const autoBtn = document.getElementById("modeAutoBtn");
  const manBtn = document.getElementById("modeManBtn");
  if (autoBtn && manBtn) {
    if (isAuto) {
      autoBtn.className =
        "px-8 py-2.5 rounded-full text-sm font-bold bg-primary text-white shadow-lg shadow-primary/20";
      manBtn.className =
        "px-8 py-2.5 rounded-full text-sm font-bold text-on-surface-variant hover:text-primary transition-all";
    } else {
      autoBtn.className =
        "px-8 py-2.5 rounded-full text-sm font-bold text-on-surface-variant hover:text-primary transition-all";
      manBtn.className =
        "px-8 py-2.5 rounded-full text-sm font-bold bg-primary text-white shadow-lg shadow-primary/20";
    }
  }

  // Khóa trực quan các nút BẬT/TẮT Bơm & Quạt khi đang ở chế độ TỰ ĐỘNG (AUTO)
  ["pump-btn-on", "pump-btn-off", "fan-btn-on", "fan-btn-off"].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.setAttribute("aria-disabled", isAuto ? "true" : "false");
    btn.style.opacity = isAuto ? "0.42" : "1";
    btn.style.cursor = isAuto ? "not-allowed" : "pointer";
    btn.title = isAuto
      ? "Đang khóa ở chế độ TỰ ĐỘNG — chuyển sang THỦ CÔNG để bấm"
      : "";
  });

  const banner = document.getElementById("modeBanner");
  const bannerText = document.getElementById("modeBannerText");
  if (banner && bannerText) {
    if (isAuto) {
      banner.className =
        "mb-8 px-5 py-3 bg-primary/5 border border-primary/20 rounded-2xl";
      bannerText.textContent =
        "🔒 Chế độ TỰ ĐỘNG: Các nút Bơm & Quạt đã khóa. Chuyển sang THỦ CÔNG nếu muốn bật/tắt bằng tay.";
    } else {
      banner.className =
        "mb-8 px-5 py-3 bg-[#7c3aed]/5 border border-[#7c3aed]/20 rounded-2xl";
      bannerText.textContent =
        "⚠ Chế độ THỦ CÔNG: Đã mở khóa các nút Bơm & Quạt để điều khiển trực tiếp.";
    }
  }
}
