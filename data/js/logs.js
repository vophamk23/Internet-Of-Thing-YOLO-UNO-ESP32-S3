/* ============================================================
   logs.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Ghi log chu kỳ phun sương tạo ẩm (lưu bền vững localStorage) &
   xuất file biochamber_logs.csv chuẩn UTF-8 BOM mở trực tiếp bằng Excel.
============================================================ */
"use strict";

const LOGS_STORAGE_KEY = "biochamber_logs_v1";

function persistLogs() {
  try {
    const saved = State.logs.slice(0, 200);
    localStorage.setItem(
      LOGS_STORAGE_KEY,
      JSON.stringify({
        counter: State._logIdCounter,
        logs: saved,
      }),
    );
  } catch (_) {}
}

function restoreLogs() {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.logs)) {
      // Các phiên dở dang từ trước khi đóng trình duyệt đánh dấu là gián đoạn
      State.logs = parsed.logs.map((l) =>
        l.status === "running" ? { ...l, status: "interrupted" } : l,
      );
      State._logIdCounter =
        Number(parsed.counter) || State.logs.length + 1;
    }
  } catch (_) {}
}

function startPumpLog(d) {
  const id = State._logIdCounter++;
  State._activeLogId = id;
  State.logs.unshift({
    id,
    start: Date.now(),
    end: null,
    duration: null,
    reason: d.pumpReason || (d.autoMode ? "AUTO" : "MANUAL"),
    status: "running",
    soilPct: d.soilMoisture != null ? Number(d.soilMoisture).toFixed(0) : "--",
    tempC: d.temperature != null ? Number(d.temperature).toFixed(1) : "--",
  });
  if (State.logs.length > 200) State.logs.splice(200);
  persistLogs();
  renderLogs();
}

function endPumpLog(hitWatchdog = false) {
  const log = State.logs.find((l) => l.id === State._activeLogId);
  if (log) {
    log.end = Date.now();
    log.duration = Math.max(1, Math.round((log.end - log.start) / 1000));
    if (hitWatchdog && log.reason === "AUTO") log.reason = "WD";
    log.status = "ok";
  }
  State._activeLogId = null;
  persistLogs();
  renderLogs();
  updateLogStats();
}

let _logReasonCycleIdx = 0;
let _logTodayOnly = false;

function filterLogs(val) {
  State.logsFilter = (val || "").toLowerCase();
  State.logsPage = 1;
  renderLogs();
}

function cycleLogReasonFilter() {
  const modes = ["", "auto", "manual", "sched"];
  const labels = ["Tất cả", "AUTO", "THỦ CÔNG", "LỊCH TRÌNH"];
  _logReasonCycleIdx = (_logReasonCycleIdx + 1) % modes.length;
  State.logsFilter = modes[_logReasonCycleIdx];
  const searchInput = document.getElementById("logSearchInput");
  if (searchInput) searchInput.value = modes[_logReasonCycleIdx].toUpperCase();
  State.logsPage = 1;
  renderLogs();
  showToast("Bộ lọc lý do: " + labels[_logReasonCycleIdx]);
}

function toggleLogTodayFilter() {
  _logTodayOnly = !_logTodayOnly;
  State.logsPage = 1;
  renderLogs();
  showToast(
    _logTodayOnly ? "Đang lọc: Nhật ký hôm nay" : "Đang hiển thị: Toàn bộ thời gian",
  );
}

function getFilteredLogs() {
  const todayStr = new Date().toLocaleDateString("vi-VN");
  return State.logs.filter((l) => {
    if (_logTodayOnly) {
      const dStr = new Date(l.start).toLocaleDateString("vi-VN");
      if (dStr !== todayStr) return false;
    }
    if (!State.logsFilter) return true;
    return (
      (l.reason || "").toLowerCase().includes(State.logsFilter) ||
      fmtDatetime(l.start).toLowerCase().includes(State.logsFilter) ||
      String(l.id).padStart(5, "0").includes(State.logsFilter)
    );
  });
}

function renderLogs() {
  const filtered = getFilteredLogs();
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / State.logsPerPage));
  if (State.logsPage > pages) State.logsPage = pages;
  const start = (State.logsPage - 1) * State.logsPerPage;
  const slice = filtered.slice(start, start + State.logsPerPage);

  const tbody = document.getElementById("logTbody");
  if (!tbody) return;

  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="px-6 py-10 text-center text-on-surface-variant/50 italic">Chưa có nhật ký phun sương nào.</td></tr>`;
  } else {
    tbody.innerHTML = slice.map((l) => logRow(l)).join("");
  }

  renderPagination(pages, total);
  updateLogStats();
}

function logRow(l) {
  const reasonCfg = {
    AUTO: {
      bg: "bg-secondary/10 text-secondary",
      dot: "bg-secondary",
      label: "AUTO",
    },
    MANUAL: {
      bg: "bg-surface-variant text-on-surface-variant",
      dot: "bg-on-surface-variant/40",
      label: "THỦ CÔNG",
    },
    SCHED: {
      bg: "bg-tertiary/10 text-tertiary",
      dot: "bg-tertiary",
      label: "LỊCH TRÌNH",
    },
    WD: { bg: "bg-error/10 text-error", dot: "bg-error", label: "WATCHDOG" },
  }[l.reason] || {
    bg: "bg-surface-variant text-on-surface-variant",
    dot: "bg-outline",
    label: l.reason || "KHÁC",
  };

  const statusHtml =
    l.status === "running"
      ? `<span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wide"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>Đang chạy</span>`
      : l.status === "ok"
        ? `<span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wide"><span class="w-2 h-2 rounded-full bg-primary flex-shrink-0"></span>Thành công</span>`
        : `<span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-error/10 text-error text-[11px] font-bold uppercase tracking-wide"><span class="w-2 h-2 rounded-full bg-error flex-shrink-0"></span>Gián đoạn</span>`;

  function fmtCell(ts) {
    if (!ts)
      return '<span class="text-on-surface-variant/40 italic text-sm">Đang chạy...</span>';
    const d = new Date(ts);
    const date = d.toLocaleDateString("vi-VN");
    const time = d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return `<div class="flex flex-col gap-0.5 tabular-nums"><span class="text-sm font-bold text-on-surface">${date}</span><span class="text-[11px] text-on-surface-variant/50">${time}</span></div>`;
  }

  return `<tr class="hover:bg-surface-container/20 transition-colors group">
    <td class="px-6 py-5 text-sm text-on-surface-variant font-mono font-medium">#${String(l.id).padStart(4, "0")}</td>
    <td class="px-6 py-5">${fmtCell(l.start)}</td>
    <td class="px-6 py-5">${fmtCell(l.end)}</td>
    <td class="px-6 py-5 text-sm font-semibold text-on-surface tabular-nums">${l.duration != null ? fmtSec(l.duration) : "--"}</td>
    <td class="px-6 py-5">
      <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${reasonCfg.bg} text-[11px] font-bold uppercase tracking-wide">
        <span class="w-1.5 h-1.5 rounded-full ${reasonCfg.dot} flex-shrink-0"></span>${reasonCfg.label}
      </span>
    </td>
    <td class="px-6 py-5">${statusHtml}</td>
    <td class="px-6 py-5 text-right">
      <button onclick="showLogDetail(${l.id})" title="Xem chi tiết phiên phun" class="w-8 h-8 rounded-full border border-outline-variant/30 flex items-center justify-center text-on-surface-variant hover:text-primary hover:border-primary/40 transition-all ml-auto">
        <span class="material-symbols-outlined text-base">chevron_right</span>
      </button>
    </td>
  </tr>`;
}

function showLogDetail(id) {
  const l = State.logs.find((x) => x.id === id);
  if (!l) return;
  const dur = l.duration != null ? fmtSec(l.duration) : "Đang chạy";
  showToast(
    `Phiên #${String(l.id).padStart(4, "0")} · Ẩm giá thể lúc bật: ${l.soilPct ?? "--"}% · Thời lượng: ${dur}`,
  );
}

function renderPagination(pages, total) {
  const el = document.getElementById("logPagination");
  const countEl = document.getElementById("log-count-label");
  if (!el) return;

  const start = (State.logsPage - 1) * State.logsPerPage + 1;
  const end = Math.min(State.logsPage * State.logsPerPage, total);
  if (countEl) {
    countEl.textContent =
      total > 0
        ? `Đang hiển thị ${start}–${end} trong số ${total.toLocaleString("vi-VN")} bản ghi`
        : "0 bản ghi";
  }

  if (pages <= 1) {
    el.innerHTML = "";
    return;
  }

  const dis = (cond) =>
    cond ? "opacity-30 cursor-default pointer-events-none" : "";
  const btn = (icon, page, disabled) =>
    `<button onclick="logsGoPage(${page})" class="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-surface-container transition-colors ${dis(disabled)}">
      <span class="material-symbols-outlined text-lg">${icon}</span>
    </button>`;
  const numBtn = (i) =>
    `<button onclick="logsGoPage(${i})" class="w-8 h-8 flex items-center justify-center rounded-lg ${i === State.logsPage ? "bg-primary text-white shadow-sm" : "hover:bg-surface-container"} text-xs font-bold transition-colors">${i}</button>`;

  let html = btn("first_page", 1, State.logsPage === 1);
  html += btn("chevron_left", State.logsPage - 1, State.logsPage === 1);

  const p = State.logsPage;
  if (pages <= 5) {
    for (let i = 1; i <= pages; i++) html += numBtn(i);
  } else {
    html += numBtn(1);
    if (p > 3)
      html += `<span class="mx-1 text-on-surface-variant/40 self-center">...</span>`;
    for (let i = Math.max(2, p - 1); i <= Math.min(pages - 1, p + 1); i++)
      html += numBtn(i);
    if (p < pages - 2)
      html += `<span class="mx-1 text-on-surface-variant/40 self-center">...</span>`;
    html += numBtn(pages);
  }

  html += btn("chevron_right", State.logsPage + 1, State.logsPage === pages);
  html += btn("last_page", pages, State.logsPage === pages);

  el.innerHTML = html;
}

function logsGoPage(p) {
  const total = getFilteredLogs().length;
  const pages = Math.max(1, Math.ceil(total / State.logsPerPage));
  State.logsPage = Math.max(1, Math.min(pages, p));
  renderLogs();
}

function updateLogStats() {
  const done = State.logs.filter((l) => l.status !== "running");
  setText("log-total-count", State.logs.length);
  if (done.length > 0) {
    const ok = done.filter((l) => l.status === "ok").length;
    const rate = Math.round((ok / done.length) * 100);
    setText("log-success-rate", rate + "%");
    const totalSec = done.reduce((s, l) => s + (l.duration || 0), 0);
    setText("log-total-time", fmtSec(totalSec));
  } else {
    setText("log-success-rate", "--");
    setText("log-total-time", "0s");
  }
}

function clearLogs() {
  showConfirm("Xóa nhật ký", "Xóa toàn bộ nhật ký phun sương đã lưu?", () => {
    State.logs = [];
    State.logsPage = 1;
    persistLogs();
    renderLogs();
    showToast("Đã xóa nhật ký.");
  });
}

function exportLogs() {
  if (State.logs.length === 0) {
    showToast("Chưa có dữ liệu nhật ký để xuất.", true);
    return;
  }
  const rows = [
    "ID,Bat dau,Ket thuc,Thoi luong (giay),Am gia the luc bat (%),Ly do,Trang thai",
  ];
  State.logs.forEach((l) => {
    rows.push(
      [
        l.id,
        `"${fmtDatetime(l.start)}"`,
        l.end ? `"${fmtDatetime(l.end)}"` : "",
        l.duration ?? "",
        l.soilPct ?? "",
        l.reason || "",
        l.status || "",
      ].join(","),
    );
  });
  // Thêm UTF-8 BOM để Microsoft Excel hiển thị tiếng Việt chuẩn
  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "biochamber_logs.csv";
  a.click();
  URL.revokeObjectURL(url);
  showToast("✓ Đã xuất tệp biochamber_logs.csv");
}

document.addEventListener("partials-loaded", () => {
  restoreLogs();
  renderLogs();
});
