/* ============================================================
   notify.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Cấu hình thông báo: Telegram Bot + Email SMTP (lưu bền vững localStorage).
============================================================ */
"use strict";

const NOTIFY_STORAGE_KEY = "biochamber_notify_v1";

function persistNotify() {
  try {
    localStorage.setItem(NOTIFY_STORAGE_KEY, JSON.stringify(State.notify));
  } catch (_) {}
}

function restoreNotify() {
  try {
    const raw = localStorage.getItem(NOTIFY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    State.notify = {
      ...State.notify,
      ...parsed,
      triggers: { ...State.notify.triggers, ...(parsed.triggers || {}) },
    };

    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && v != null) el.value = v;
    };
    const setChk = (id, v) => {
      const el = document.getElementById(id);
      if (el && typeof v === "boolean") el.checked = v;
    };

    setVal("tgToken", State.notify.tgToken);
    setVal("tgChatId", State.notify.tgChatId);
    setVal("smtpHost", State.notify.smtpHost);
    setVal("emailTo", State.notify.emailTo);
    setChk("ne-dry", State.notify.triggers.dry);
    setChk("ne-pump-long", State.notify.triggers.pumpLong);
    setChk("ne-dht", State.notify.triggers.dht);
    setChk("ne-temp", State.notify.triggers.temp);
  } catch (_) {}
}

function saveNotify() {
  State.notify.tgToken = (document.getElementById("tgToken")?.value || "").trim();
  State.notify.tgChatId = (
    document.getElementById("tgChatId")?.value || ""
  ).trim();
  State.notify.smtpHost = (
    document.getElementById("smtpHost")?.value || ""
  ).trim();
  State.notify.emailTo = (
    document.getElementById("emailTo")?.value || ""
  ).trim();
  State.notify.triggers = {
    dry: document.getElementById("ne-dry")?.checked ?? true,
    pumpLong: document.getElementById("ne-pump-long")?.checked ?? true,
    dht: document.getElementById("ne-dht")?.checked ?? true,
    temp: document.getElementById("ne-temp")?.checked ?? false,
  };
  persistNotify();
  sendWS({ cmd: "setNotifyConfig", value: State.notify });
  showToast("✓ Đã lưu cấu hình thông báo.");
}

function testTelegram() {
  const token = (document.getElementById("tgToken")?.value || "").trim();
  const chatId = (document.getElementById("tgChatId")?.value || "").trim();
  if (!token || !chatId) {
    showToast("Nhập Bot Token và Chat ID trước khi kiểm tra.", true);
    return;
  }
  showToast("Đang kiểm tra kết nối Telegram...");
  const msg =
    "🧬 BioChamber Edge-AI — Kiểm tra kết nối cảnh báo thành công!\n⏰ " +
    new Date().toLocaleString("vi-VN");
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: msg }),
  })
    .then((r) => r.json())
    .then((d) => {
      if (d.ok) showToast("✓ Telegram kết nối thành công!");
      else showToast("Lỗi Telegram: " + (d.description || "unknown"), true);
    })
    .catch((e) => showToast("Lỗi mạng: " + e.message, true));
}

function testEmail() {
  const email = (document.getElementById("emailTo")?.value || "").trim();
  if (!email) {
    showToast("Nhập địa chỉ Email nhận trước khi gửi thử.", true);
    return;
  }
  saveNotify();
  showToast("✓ Đã lưu cấu hình SMTP cho " + email + " (cần Cloud/Gateway gửi mail).");
}

const _lastAlertSentAt = {};
const ALERT_COOLDOWN_MS = 60000;

function triggerNotification(type, message) {
  const triggers = State.notify.triggers;
  const shouldNotify =
    (type === "dry" && triggers.dry) ||
    (type === "pumpLong" && triggers.pumpLong) ||
    (type === "dht" && triggers.dht) ||
    (type === "temp" && triggers.temp);
  if (!shouldNotify) return;

  const now = Date.now();
  if (_lastAlertSentAt[type] && now - _lastAlertSentAt[type] < ALERT_COOLDOWN_MS) {
    return;
  }
  _lastAlertSentAt[type] = now;

  sendWS({ cmd: "notify", alertType: type, message });

  const token = (State.notify.tgToken || "").trim();
  const chatId = (State.notify.tgChatId || "").trim();
  if (token && chatId) {
    const text = `🚨 [BioChamber Alert]\n• Sự kiện: ${message}\n• Thời gian: ${new Date().toLocaleString("vi-VN")}`;
    fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    }).catch((e) => console.warn("[Notify Telegram]", e));
  }
}

document.addEventListener("partials-loaded", restoreNotify);
