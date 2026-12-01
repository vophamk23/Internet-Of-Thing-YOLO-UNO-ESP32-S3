/* ============================================================
   auth.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Client-side auth + sessionStorage persistence (không văng khi F5).
============================================================ */
"use strict";

const AUTH_SESSION_KEY = "biochamber_auth_user";

function enterAppAs(user) {
  State.isLoggedIn = true;
  State.username = user;

  const initials = user.substring(0, 2).toUpperCase();
  const el = document.getElementById("avatarName");
  const av = document.getElementById("accountAvatar");
  if (el) el.textContent = initials;
  if (av) av.textContent = initials;
  const nameEl = document.getElementById("accountName");
  if (nameEl) nameEl.textContent = user;

  const loginOverlay = document.getElementById("loginOverlay");
  if (loginOverlay) loginOverlay.style.display = "none";
  const app = document.getElementById("app");
  if (app) app.style.display = "flex";

  startClock();
  navigate(State.currentPage || "dashboard");
  connectWS();

  if (typeof fetchThresholdFromESP32 === "function") fetchThresholdFromESP32();
  if (typeof loadSchedulesFromESP32 === "function") loadSchedulesFromESP32();
}

function doLogin() {
  const userEl = document.getElementById("loginUser");
  const passEl = document.getElementById("loginPass");
  const errEl = document.getElementById("loginError");
  const user = (userEl?.value || "").trim();
  const pass = passEl?.value || "";

  const match = State.accounts.find(
    (a) => a.username === user && a.password === pass,
  );
  if (!match) {
    if (errEl) errEl.classList.remove("hidden");
    return;
  }
  if (errEl) errEl.classList.add("hidden");

  try {
    sessionStorage.setItem(AUTH_SESSION_KEY, user);
  } catch (_) {}

  enterAppAs(user);
}

function doLogout() {
  State.isLoggedIn = false;
  try {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
  } catch (_) {}

  if (typeof disconnectWS === "function") {
    disconnectWS();
  } else if (State.ws) {
    State.ws.onclose = null;
    State.ws.close();
    State.ws = null;
  }

  const app = document.getElementById("app");
  const loginOverlay = document.getElementById("loginOverlay");
  if (app) app.style.display = "none";
  if (loginOverlay) loginOverlay.style.display = "flex";

  const uEl = document.getElementById("loginUser");
  const pEl = document.getElementById("loginPass");
  if (uEl) uEl.value = "";
  if (pEl) pEl.value = "";
}

function saveAccount() {
  const oldPass = document.getElementById("accPassOld")?.value || "";
  const newPass = document.getElementById("accPassNew")?.value || "";
  const cfm = document.getElementById("accPassCfm")?.value || "";
  if (!oldPass && !newPass) {
    showToast("Đã lưu thông tin hiển thị.");
    return;
  }
  const acc = State.accounts.find((a) => a.username === State.username);
  if (!acc || acc.password !== oldPass) {
    showToast("Mật khẩu hiện tại không đúng.", true);
    return;
  }
  if (newPass !== cfm) {
    showToast("Mật khẩu xác nhận không khớp.", true);
    return;
  }
  if (newPass.length < 6) {
    showToast("Mật khẩu cần ít nhất 6 ký tự.", true);
    return;
  }
  acc.password = newPass;
  document.getElementById("accPassOld").value = "";
  document.getElementById("accPassNew").value = "";
  document.getElementById("accPassCfm").value = "";
  showToast("✓ Đã cập nhật mật khẩu.");
}

/* Tự động khôi phục phiên nếu người dùng nhấn F5 */
document.addEventListener("partials-loaded", () => {
  try {
    const savedUser = sessionStorage.getItem(AUTH_SESSION_KEY);
    if (savedUser && State.accounts.some((a) => a.username === savedUser)) {
      enterAppAs(savedUser);
    }
  } catch (_) {}
});
