/* ============================================================
   schedule.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Quản lý lịch phun sương chu kỳ — CRUD + đồng bộ hai chiều ESP32.
============================================================ */
"use strict";

let _schedIdCounter = 1;
let _schedulesLoadedOnce = false;
let _schedToggleLockUntil = 0;
const DAYS_LABEL = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function updateScheduleSummary() {
  const statusLbl = document.getElementById("sched-status-label");
  if (statusLbl) {
    statusLbl.textContent = State.scheduleEnabled
      ? "Hệ thống lịch đang bật"
      : "Lịch tự động đang tạm tắt";
    statusLbl.className = State.scheduleEnabled
      ? "text-sm font-semibold text-primary"
      : "text-sm font-semibold text-on-surface-variant/60";
  }

  const activeList = State.schedules.filter((s) => s.enabled);
  const weeklyRuns = activeList.reduce((acc, s) => acc + s.days.length, 0);
  const weeklyMins = activeList.reduce(
    (acc, s) => acc + s.days.length * (Number(s.duration) || 0),
    0,
  );

  const cEl = document.getElementById("sched-stat-cycles");
  const mEl = document.getElementById("sched-stat-mins");
  if (cEl) cEl.textContent = weeklyRuns + " lần";
  if (mEl) mEl.textContent = weeklyMins + " phút";
}

function loadSchedulesFromESP32() {
  fetch("/api/schedules", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((data) => {
      _schedulesLoadedOnce = true;
      State.scheduleEnabled = Boolean(data.enabled);

      State.schedules = (data.schedules || []).map((s) => ({
        id: _schedIdCounter++,
        time: s.time || "06:00",
        duration: s.duration || 15,
        days: Array.from({ length: 7 }, (_, i) => i).filter(
          (i) => s.days & (1 << i),
        ),
        enabled: Boolean(s.enabled),
      }));

      const el = document.getElementById("schedEnable");
      if (el) el.checked = State.scheduleEnabled;

      renderScheduleList();
    })
    .catch((e) => {
      console.warn("[SCHED] Load failed:", e);
      renderScheduleList();
    });
}

function ensureSchedulesLoaded() {
  if (!_schedulesLoadedOnce) {
    loadSchedulesFromESP32();
  } else {
    renderScheduleList();
  }
}

function toggleSchedule() {
  const enabled = document.getElementById("schedEnable")?.checked;
  State.scheduleEnabled = Boolean(enabled);
  _schedToggleLockUntil = Date.now() + 2500;
  updateScheduleSummary();
  sendWS({ cmd: "setScheduleEnabled", value: State.scheduleEnabled });
  showToast("Lịch phun sương: " + (State.scheduleEnabled ? "BẬT" : "TẮT"));
}

function addSchedule() {
  if (State.schedules.length >= 8) {
    showToast("Tối đa 8 khung giờ lịch phun sương trên bộ nhớ ESP32.", true);
    return;
  }
  const id = _schedIdCounter++;
  State.schedules.push({
    id,
    time: "06:00",
    duration: 2,
    days: [1, 3, 5],
    enabled: true,
  });
  renderScheduleList();
}

function removeSchedule(id) {
  State.schedules = State.schedules.filter((s) => s.id !== id);
  renderScheduleList();
}

function renderScheduleList() {
  const el = document.getElementById("scheduleList");
  updateScheduleSummary();
  if (!el) return;

  if (State.schedules.length === 0) {
    el.innerHTML = `
      <div class="text-center py-10 text-on-surface-variant/50 italic text-sm border-2 border-dashed border-outline-variant/30 rounded-2xl">
        Chưa có lịch phun sương nào. Nhấn "Thêm lịch mới" để tạo chu kỳ tự động.
      </div>`;
    return;
  }

  el.innerHTML = State.schedules.map((s) => schedItem(s)).join("");
}

function schedItem(s) {
  const dayBtns = DAYS_LABEL.map((d, i) => {
    const active = s.days.includes(i);
    return `
      <button type="button" onclick="toggleSchedDay(${s.id}, ${i})"
        class="w-8 h-8 rounded-lg text-xs font-bold transition-all ${
          active
            ? "bg-primary text-white shadow-sm"
            : "bg-surface-container-low text-on-surface-variant hover:bg-primary/10"
        }">
        ${d}
      </button>`;
  }).join("");

  return `
  <div class="group bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-4 hover:shadow-md transition-all relative overflow-hidden">
    <div class="absolute top-0 left-0 w-1 h-full bg-primary opacity-0 group-hover:opacity-100 transition-opacity rounded-l-2xl"></div>

    <div class="w-12 h-12 rounded-xl bg-primary/5 flex items-center justify-center text-primary flex-shrink-0">
      <span class="material-symbols-outlined text-2xl">water_drop</span>
    </div>

    <div class="flex-1 space-y-2">
      <div class="flex flex-wrap gap-3 items-center">
        <label class="text-xs font-bold text-on-surface-variant uppercase">Giờ</label>
        <input type="time" value="${s.time}"
          onchange="updateSchedTime(${s.id}, this.value)"
          class="bg-surface-container-low border-none rounded-xl py-1.5 px-3 text-sm font-bold outline-none focus:ring-2 focus:ring-primary/20"/>

        <label class="text-xs font-bold text-on-surface-variant uppercase">Thời lượng</label>
        <div class="flex items-center gap-1">
          <input type="number" min="1" max="120" value="${s.duration}"
            onchange="updateSchedDur(${s.id}, this.value)"
            class="w-16 bg-surface-container-low border-none rounded-xl py-1.5 px-3 text-sm font-bold outline-none focus:ring-2 focus:ring-primary/20"/>
          <span class="text-xs text-on-surface-variant">phút</span>
        </div>
      </div>

      <div class="flex gap-1 flex-wrap">${dayBtns}</div>
    </div>

    <div class="flex items-center gap-2">
      <label class="toggle-switch">
        <input type="checkbox" ${s.enabled ? "checked" : ""}
          onchange="toggleSchedEnabled(${s.id}, this.checked)"/>
        <div class="toggle-track"></div>
        <div class="toggle-thumb"></div>
      </label>
      <button type="button" onclick="removeSchedule(${s.id})" title="Xóa khung giờ này"
        class="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error/5 transition-all">
        <span class="material-symbols-outlined text-lg">delete</span>
      </button>
    </div>
  </div>`;
}

function toggleSchedDay(id, day) {
  const s = State.schedules.find((x) => x.id === id);
  if (!s) return;

  const i = s.days.indexOf(day);
  if (i >= 0) s.days.splice(i, 1);
  else s.days.push(day);

  renderScheduleList();
}

function updateSchedTime(id, val) {
  const s = State.schedules.find((x) => x.id === id);
  if (s && val) s.time = val;
}

function updateSchedDur(id, val) {
  const s = State.schedules.find((x) => x.id === id);
  if (!s) return;

  const parsed = parseInt(val, 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    s.duration = 2;
  } else {
    s.duration = Math.min(parsed, 120);
  }
  updateScheduleSummary();
}

function toggleSchedEnabled(id, val) {
  const s = State.schedules.find((x) => x.id === id);
  if (s) {
    s.enabled = Boolean(val);
    updateScheduleSummary();
  }
}

function saveSchedule() {
  const btn = document.getElementById("btnSaveSchedule");
  const payload = State.schedules.map(({ id, ...rest }) => rest);
  const hasEnabledItem = payload.some((s) => s.enabled && s.days.length > 0);

  // Tự động kích hoạt công tắc tổng nếu người dùng tạo lịch đang bật và nhấn Lưu
  if (hasEnabledItem && !State.scheduleEnabled) {
    State.scheduleEnabled = true;
    const schedEl = document.getElementById("schedEnable");
    if (schedEl) schedEl.checked = true;
    updateScheduleSummary();
  }
  _schedToggleLockUntil = Date.now() + 2500;

  sendWS({
    cmd: "setSchedules",
    enabled: State.scheduleEnabled,
    value: payload,
  });

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-base">check_circle</span> Đã lưu xuống ESP32!`;
    btn.style.background = "#10b981";
    if (typeof window.renderOfflineIcons === "function")
      window.renderOfflineIcons(btn);

    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = `<span class="material-symbols-outlined text-base">save</span> Lưu tất cả lịch`;
      btn.style.background = "";
      if (typeof window.renderOfflineIcons === "function")
        window.renderOfflineIcons(btn);
    }, 1400);
  }

  showToast("✓ Đã lưu " + State.schedules.length + " lịch phun sương.");
}
