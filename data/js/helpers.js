/* ============================================================
   helpers.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Utility functions: toast, modal, sidebar, navigation, clock, format
============================================================ */
"use strict";

/* ── Toast ── */
function showToast(msg, isError = false) {
  const t = document.getElementById("toast");
  if (!t) {
    console.log(isError ? "[Toast Error]" : "[Toast]", msg);
    return;
  }
  t.textContent = msg;
  t.className = "toast show" + (isError ? " error" : "");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.className = "toast";
  }, 3000);
}

/* ── Confirm Modal ── */
function showConfirm(title, msg, onOk) {
  const modal = document.getElementById("confirmModal");
  if (!modal) {
    if (window.confirm(title + "\n" + msg)) onOk();
    return;
  }
  const titleEl = document.getElementById("confirmTitle");
  const msgEl = document.getElementById("confirmMsg");
  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = msg;
  modal.style.display = "flex";
  const okBtn = document.getElementById("confirmOk");
  if (okBtn) {
    okBtn.onclick = () => {
      closeConfirm();
      onOk();
    };
  }
}

function closeConfirm() {
  const modal = document.getElementById("confirmModal");
  if (modal) modal.style.display = "none";
}

/* ── Sidebar Toggle: Thu gọn chỉ còn Icon trên Desktop / Drawer trên Mobile ── */
const SIDEBAR_COLLAPSED_KEY = "biochamber_sb_collapsed";

function syncSidebarToggleBtn() {
  const sb = document.getElementById("sidebar");
  const btn = document.getElementById("sidebarToggleBtn");
  if (!sb || !btn) return;
  const isCollapsed =
    window.innerWidth >= 768 && sb.classList.contains("collapsed");
  btn.classList.toggle("is-collapsed", isCollapsed);
}

function toggleSidebar() {
  const sb = document.getElementById("sidebar");
  const bd = document.getElementById("sidebarBackdrop");
  if (!sb) return;

  if (window.innerWidth < 768) {
    const open = sb.classList.toggle("open");
    if (bd) bd.classList.toggle("show", open);
    return;
  }

  const collapsed = sb.classList.toggle("collapsed");
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch (_) {}
  syncSidebarToggleBtn();

  // Tự động co giãn lại biểu đồ sau khi hiệu ứng thu gọn Sidebar hoàn tất
  setTimeout(() => {
    window.dispatchEvent(new Event("resize"));
  }, 280);
}

function closeSidebar() {
  const sb = document.getElementById("sidebar");
  const bd = document.getElementById("sidebarBackdrop");
  if (sb) sb.classList.remove("open");
  if (bd) bd.classList.remove("show");
}

/* ── Page Metadata (Title & Topbar Pill) ── */
const PAGE_META = {
  dashboard: {
    title: "Dashboard",
    pill: "Buồng sạch Bio-01",
    icon: "radio_button_checked",
  },
  charts: {
    title: "Biểu đồ lịch sử",
    pill: "Xu hướng vi khí hậu",
    icon: "monitoring",
  },
  logs: {
    title: "Nhật ký hoạt động",
    pill: "Lịch sử phun sương & CSV",
    icon: "analytics",
  },
  control: {
    title: "Điều khiển thiết bị",
    pill: "Can thiệp chấp hành",
    icon: "sensors",
  },
  threshold: {
    title: "Ngưỡng bù ẩm & Logic",
    pill: "Hysteresis & Watchdog",
    icon: "tune",
  },
  schedule: {
    title: "Lịch phun sương",
    pill: "Chu kỳ tự động DS3231",
    icon: "event_note",
  },
  smartlogic: {
    title: "Smart Logic",
    pill: "Đồng bộ khí hậu ngoại vi",
    icon: "psychology",
  },
  devices: {
    title: "Quản lý thiết bị",
    pill: "Danh mục phần cứng IoT",
    icon: "settings_input_component",
  },
  notify: {
    title: "Cấu hình thông báo",
    pill: "Telegram & Email Alert",
    icon: "notifications_active",
  },
  account: {
    title: "Tài khoản",
    pill: "Quản trị vận hành",
    icon: "account_circle",
  },
};

/* ── Navigation ── */
function navigate(page) {
  State.currentPage = page;
  closeSidebar();

  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.remove("active"));
  const el = document.getElementById("page-" + page);
  if (el) el.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((a) => {
    a.classList.toggle("active", a.dataset.page === page);
  });

  const meta = PAGE_META[page] || {
    title: page,
    pill: "BioChamber Orbit",
    icon: "circle",
  };

  const t = document.getElementById("pageTitle");
  if (t) t.textContent = meta.title;

  const pillText = document.getElementById("topbar-pill-text");
  if (pillText) pillText.textContent = meta.pill;

  if (typeof window.setOfflineIcon === "function") {
    window.setOfflineIcon("topbar-pill-icon", meta.icon);
  }

  if (page === "charts" && typeof initCharts === "function") initCharts();
  if (page === "devices" && typeof renderDeviceGrid === "function")
    renderDeviceGrid();
  if (page === "logs" && typeof renderLogs === "function") renderLogs();
  if (page === "threshold" && typeof fetchThresholdFromESP32 === "function")
    fetchThresholdFromESP32();
  if (page === "schedule") {
    if (typeof ensureSchedulesLoaded === "function") ensureSchedulesLoaded();
    else if (typeof renderScheduleList === "function") renderScheduleList();
  }
}

/* ── Topbar clock (HH:MM + :SS tách riêng khớp topbar.html) ── */
function startClock() {
  if (window._clockTimer) clearInterval(window._clockTimer);

  function tick() {
    const now = new Date();
    const hm =
      String(now.getHours()).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const elHm = document.getElementById("topbarTime");
    const elSs = document.getElementById("topbarSec");
    if (elHm) elHm.textContent = hm;
    if (elSs) elSs.textContent = ss;
  }
  tick();
  window._clockTimer = setInterval(tick, 1000);
}

/* ── Format seconds ── */
function fmtSec(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "p " + (s % 60) + "s";
  return Math.floor(s / 3600) + "g " + Math.floor((s % 3600) / 60) + "p";
}

/* ── Format uptime compact ── */
function fmtUptime(s) {
  s = Math.max(0, Math.floor(Number(s) || 0));
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "p";
  if (s < 86400) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m > 0 ? `${h}g ${m}p` : `${h}g`;
  }
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return `${d}n ${h}g`;
}

/* ── Format bytes ── */
function fmtBytes(b) {
  b = Number(b) || 0;
  if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + " MB";
  if (b >= 1024) return (b / 1024).toFixed(0) + " KB";
  return b + " B";
}

/* ── Format datetime ── */
function fmtDatetime(ts) {
  if (!ts) return "--";
  const d = new Date(ts);
  return (
    d.toLocaleDateString("vi-VN") +
    " " +
    d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  );
}

/* ── LED indicator helper ── */
function setLedIndicator(elId, on) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.style.background = on ? "#10b981" : "#cbd5e1";
  el.style.boxShadow = on ? "0 0 6px #10b981" : "none";
}

/* ── Alert chip helper (giữ nguyên layout glass-card đồng bộ 4 ô đầu Dashboard) ── */
function setAlertChip(elId, warn, label) {
  const el = document.getElementById(elId);
  if (!el || el.classList.contains("hidden")) return;

  if (warn) {
    el.className =
      "flex items-center gap-3 px-5 py-3 rounded-full shadow-sm bg-error/10 text-error border border-error/30 transition-all";
    el.innerHTML = `<span class="w-2 h-2 bg-error rounded-full animate-pulse flex-shrink-0"></span><span class="text-sm font-bold truncate">${label || ""}</span>`;
  } else {
    el.className =
      "flex items-center gap-3 px-5 py-3 rounded-full glass-card shadow-sm border border-outline-variant/30 transition-all";
    el.innerHTML = `<span class="w-2 h-2 bg-primary rounded-full flex-shrink-0"></span><span class="text-sm font-semibold text-on-surface-variant truncate">${label || ""}</span>`;
  }
}

/* ── Đóng modal khi bấm phím Escape hoặc click ra nền mờ ── */
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeConfirm();
    if (typeof closeAddDevice === "function") closeAddDevice();
    closeSidebar();
  }
});

document.addEventListener("partials-loaded", () => {
  try {
    if (localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1") {
      document.getElementById("sidebar")?.classList.add("collapsed");
    }
  } catch (_) {}
  syncSidebarToggleBtn();

  ["confirmModal", "addDeviceModal"].forEach((id) => {
    const m = document.getElementById(id);
    if (m) {
      m.addEventListener("click", (e) => {
        if (e.target === m) m.style.display = "none";
      });
    }
  });
});
