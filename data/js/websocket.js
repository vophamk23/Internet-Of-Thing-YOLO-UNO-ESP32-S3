/* ============================================================
   websocket.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Kết nối WebSocket 2 chiều với ESP32-S3 (web_server.cpp)
   Đảm bảo chỉ duy trì duy nhất 1 kết nối active & tự kết nối lại an toàn.
============================================================ */
"use strict";

function disconnectWS() {
  if (State._wsRetryTimer) {
    clearTimeout(State._wsRetryTimer);
    State._wsRetryTimer = null;
  }
  if (State.ws) {
    try {
      State.ws.onopen = null;
      State.ws.onmessage = null;
      State.ws.onerror = null;
      State.ws.onclose = null;
      State.ws.close();
    } catch (_) {}
    State.ws = null;
  }
  State.wsConnected = false;
}

function handleIncomingTelemetry(d, isSnapshot = false) {
  const prevAlertSoil = Boolean(State.data.alertSoil);
  const prevAlertTemp = Boolean(State.data.alertTemp);
  const prevDhtError = Boolean(State.data.dhtError);

  Object.assign(State.data, d);
  updateUI(d);
  syncThresholdFromESP32(d);

  if (
    d.scheduleEnabled !== undefined &&
    (typeof _schedToggleLockUntil === "undefined" ||
      Date.now() >= _schedToggleLockUntil)
  ) {
    State.scheduleEnabled = Boolean(d.scheduleEnabled);
    const schedEl = document.getElementById("schedEnable");
    if (schedEl) schedEl.checked = State.scheduleEnabled;
    if (typeof updateScheduleSummary === "function") updateScheduleSummary();
  }

  if (isSnapshot) {
    State.data._pumpWasOn = Boolean(d.pump);
    if (d.pump && !State.data._pumpSessionStart) {
      State.data._pumpSessionStart = Date.now();
    }
    return;
  }

  pushChartPoint(d);

  // Phát cảnh báo tự động theo sườn lên (rising-edge) sang kênh Thông báo (Telegram / Log)
  if (typeof triggerNotification === "function") {
    if (d.alertSoil && !prevAlertSoil) {
      triggerNotification(
        "dry",
        `Giá thể khô (${Number(d.soilMoisture ?? 0).toFixed(0)}% < ngưỡng ${State.threshold.soilDry}%)`,
      );
    }
    if (d.dhtError && !prevDhtError) {
      triggerNotification("dht", "Mất tín hiệu cảm biến nhiệt ẩm (RS485 / DHT20)");
    }
    if (d.alertTemp && !prevAlertTemp) {
      triggerNotification(
        "temp",
        `Nhiệt độ buồng sạch vượt ngưỡng (${Number(d.temperature ?? 0).toFixed(1)}°C)`,
      );
    }
  }

  // Ghi nhận tự động chu kỳ phun sương
  if (d.pump && !State.data._pumpWasOn) {
    State.data._pumpWasOn = true;
    State.data._pumpSessionStart = Date.now();
    startPumpLog(d);
  } else if (!d.pump && State.data._pumpWasOn) {
    const ranSec = State.data._pumpSessionStart
      ? Math.round((Date.now() - State.data._pumpSessionStart) / 1000)
      : 0;
    const hitWatchdog = ranSec >= (State.threshold.pumpMax || 120) - 1;
    State.data._pumpWasOn = false;
    State.data._pumpSessionStart = null;
    endPumpLog(hitWatchdog);
    if (hitWatchdog && typeof triggerNotification === "function") {
      triggerNotification(
        "pumpLong",
        `Watchdog ngắt bơm phun sương an toàn sau ${ranSec}s`,
      );
    }
  }

  const sesEl = document.getElementById("pump-session-time");
  if (sesEl) {
    if (d.pump && State.data._pumpSessionStart) {
      const sec = Math.floor((Date.now() - State.data._pumpSessionStart) / 1000);
      sesEl.textContent = fmtSec(sec);
    } else {
      sesEl.textContent = "--";
    }
  }
}

function connectWS() {
  if (!State.isLoggedIn) return;

  // Đóng kết nối cũ nếu còn tồn tại để tránh nhân đôi socket
  disconnectWS();

  const dot = document.getElementById("wsDot");
  const label = document.getElementById("wsLabel");
  if (dot) dot.className = "ws-dot";
  if (label) label.textContent = "Đang kết nối...";

  if (!location.host) {
    if (label) label.textContent = "Chế độ xem tĩnh";
    return;
  }

  const proto = location.protocol === "https:" ? "wss://" : "ws://";
  const wsUrl = proto + location.host + "/ws";

  let ws;
  try {
    ws = new WebSocket(wsUrl);
  } catch (e) {
    console.warn("[WS] Init failed:", e);
    if (dot) dot.className = "ws-dot error";
    if (label) label.textContent = "Lỗi kết nối";
    State._wsRetryTimer = setTimeout(connectWS, 3000);
    return;
  }

  State.ws = ws;

  ws.onopen = () => {
    State.wsConnected = true;
    State.wsRetry = 0;

    if (dot) dot.className = "ws-dot connected";
    if (label) label.textContent = "Đã kết nối ESP32";
    console.log("[WS] Connected:", wsUrl);

    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => handleIncomingTelemetry(d, true))
      .catch((e) => console.warn("[API /api/status]", e));
  };

  ws.onmessage = (event) => {
    try {
      const d = JSON.parse(event.data);
      handleIncomingTelemetry(d, false);
    } catch (e) {
      console.warn("[WS] Parse error:", e);
    }
  };

  ws.onclose = () => {
    State.wsConnected = false;
    if (!State.isLoggedIn) return;

    if (dot) dot.className = "ws-dot error";
    if (label) label.textContent = "Mất kết nối — thử lại...";

    State._wsRetryTimer = setTimeout(connectWS, 3000);
  };

  ws.onerror = () => {
    if (dot) dot.className = "ws-dot error";
    if (label) label.textContent = "Lỗi kết nối";
  };
}

function sendWS(msg) {
  if (State.ws && State.ws.readyState === WebSocket.OPEN) {
    State.ws.send(JSON.stringify(msg));
    console.log("[WS→ESP32]", msg);
    return true;
  }
  // Fallback qua REST POST /api/control nếu WS vừa rớt tạm thời
  fetch("/api/control", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  })
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
    })
    .catch(() => {
      showToast("⚠ Chưa kết nối ESP32", true);
    });
  return false;
}
