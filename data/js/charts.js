/* ============================================================
   charts.js — Cleanroom Bio-Chamber Edge-AI Web UI
   Hỗ trợ Chart.js (khi có mạng) + Offline HTML5 Canvas Fallback
   khi chạy trực tiếp qua Wi-Fi BioChamber-AP (192.168.4.1).
============================================================ */
"use strict";

let _histChart = null;
let _pumpChart = null;
let _chartsReady = false;
let _currentRangeLimit = 180;

function getSlicedHistory() {
  const h = State.history;
  const n = Math.min(h.labels.length, _currentRangeLimit);
  return {
    labels: h.labels.slice(-n),
    temp: h.temp.slice(-n),
    humi: h.humi.slice(-n),
    soil: h.soil.slice(-n),
    pump: h.pump.slice(-n),
  };
}

/* ── Bộ vẽ biểu đồ Offline bằng HTML5 Canvas 2D thuần (khi không có CDN) ── */
function drawOfflineLineChart(canvas, s) {
  if (!canvas || !canvas.getContext) return;
  const rect = canvas.parentElement?.getBoundingClientRect();
  const w = Math.max(300, Math.floor(rect?.width || 640));
  const h = Math.max(180, Math.floor(rect?.height || 280));
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const padL = 38,
    padR = 14,
    padT = 28,
    padB = 26;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  // Legend
  const series = [
    { label: "Nhiệt độ (°C)", data: s.temp, color: "#006c49" },
    { label: "Độ ẩm KK (%)", data: s.humi, color: "#00668a", dash: [5, 3] },
    { label: "Độ ẩm giá thể (%)", data: s.soil, color: "#674bb5" },
  ];
  const chartFont = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
  ctx.font = `600 11px ${chartFont}`;
  let lx = padL;
  series.forEach((sr) => {
    ctx.fillStyle = sr.color;
    ctx.fillRect(lx, 8, 10, 10);
    ctx.fillStyle = "#3c4a42";
    ctx.fillText(sr.label, lx + 14, 17);
    lx += ctx.measureText(sr.label).width + 32;
  });

  // Grid Y (0..100)
  ctx.strokeStyle = "rgba(0,0,0,0.05)";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#6c7a71";
  ctx.font = `500 10px ${chartFont}`;
  for (let i = 0; i <= 4; i++) {
    const val = 100 - i * 25;
    const y = padT + (ph * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + pw, y);
    ctx.stroke();
    ctx.fillText(String(val), 6, y + 3);
  }

  if (s.labels.length === 0) {
    ctx.fillStyle = "#6c7a71";
    ctx.font = `500 12px ${chartFont}`;
    ctx.fillText("Đang chờ dữ liệu cảm biến từ ESP32...", padL + 16, padT + ph / 2);
    return;
  }

  series.forEach((sr) => {
    ctx.save();
    ctx.strokeStyle = sr.color;
    ctx.lineWidth = 2;
    if (sr.dash) ctx.setLineDash(sr.dash);
    ctx.beginPath();
    let started = false;
    let lastX = 0,
      lastY = 0;
    sr.data.forEach((v, idx) => {
      if (v == null) return;
      const x =
        s.labels.length === 1
          ? padL + pw / 2
          : padL + (idx / (s.labels.length - 1)) * pw;
      const clamped = Math.max(0, Math.min(100, Number(v)));
      const y = padT + ph - (clamped / 100) * ph;
      lastX = x;
      lastY = y;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
    if (started && s.labels.length === 1) {
      ctx.fillStyle = sr.color;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // X labels
  ctx.fillStyle = "#6c7a71";
  ctx.font = `500 10px ${chartFont}`;
  const step = Math.max(1, Math.floor(s.labels.length / 5));
  for (let i = 0; i < s.labels.length; i += step) {
    const x =
      s.labels.length === 1
        ? padL + pw / 2
        : padL + (i / (s.labels.length - 1)) * pw;
    ctx.fillText(s.labels[i], Math.max(padL, x - 18), h - 8);
  }
}

function drawOfflineBarChart(canvas, s) {
  if (!canvas || !canvas.getContext) return;
  const rect = canvas.parentElement?.getBoundingClientRect();
  const w = Math.max(140, Math.floor(rect?.width || 220));
  const h = Math.max(60, Math.floor(rect?.height || 80));
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const n = Math.max(20, s.pump.length);
  const bw = Math.max(2, w / n - 2);
  s.pump.forEach((v, i) => {
    const x = (i / n) * w;
    const bh = v ? h * 0.85 : 4;
    ctx.fillStyle = v ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.2)";
    ctx.fillRect(x, h - bh, bw, bh);
  });
}

function refreshChartsUI() {
  const s = getSlicedHistory();
  if (_histChart && _pumpChart) {
    _histChart.data.labels = s.labels;
    _histChart.data.datasets[0].data = s.temp;
    _histChart.data.datasets[1].data = s.humi;
    _histChart.data.datasets[2].data = s.soil;
    _histChart.update("none");

    _pumpChart.data.labels = s.labels;
    _pumpChart.data.datasets[0].data = s.pump;
    _pumpChart.update("none");
  } else if (State.currentPage === "charts") {
    drawOfflineLineChart(document.getElementById("historyChart"), s);
    drawOfflineBarChart(document.getElementById("pumpChart"), s);
  }
}

function initCharts() {
  const hCtx = document.getElementById("historyChart");
  const pCtx = document.getElementById("pumpChart");
  if (!hCtx || !pCtx) return;

  if (typeof window.Chart === "undefined") {
    refreshChartsUI();
    return;
  }

  if (_chartsReady) {
    refreshChartsUI();
    return;
  }
  _chartsReady = true;

  const s = getSlicedHistory();

  _histChart = new Chart(hCtx, {
    type: "line",
    data: {
      labels: s.labels,
      datasets: [
        {
          label: "Nhiệt độ (°C)",
          data: s.temp,
          borderColor: "#006c49",
          backgroundColor: "rgba(0,108,73,0.08)",
          borderWidth: 2,
          tension: 0.35,
          fill: true,
          pointRadius: 0,
        },
        {
          label: "Độ ẩm KK (%)",
          data: s.humi,
          borderColor: "#00668a",
          backgroundColor: "rgba(0,102,138,0.06)",
          borderWidth: 2,
          tension: 0.35,
          fill: true,
          pointRadius: 0,
          borderDash: [5, 3],
        },
        {
          label: "Độ ẩm giá thể (%)",
          data: s.soil,
          borderColor: "#674bb5",
          backgroundColor: "rgba(103,75,181,0.06)",
          borderWidth: 2,
          tension: 0.35,
          fill: true,
          pointRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          labels: {
            font: {
              family: '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
              size: 11,
              weight: "600",
            },
            boxWidth: 12,
          },
        },
      },
      scales: {
        x: {
          grid: { color: "rgba(0,0,0,0.04)" },
          ticks: {
            maxTicksLimit: 8,
            font: {
              family: '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
              size: 10,
            },
          },
        },
        y: {
          grid: { color: "rgba(0,0,0,0.04)" },
          ticks: {
            font: {
              family: '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
              size: 10,
            },
          },
          beginAtZero: false,
        },
      },
    },
  });

  _pumpChart = new Chart(pCtx, {
    type: "bar",
    data: {
      labels: s.labels,
      datasets: [
        {
          label: "Phun sương",
          data: s.pump,
          backgroundColor: "rgba(255,255,255,0.55)",
          borderColor: "rgba(255,255,255,0.85)",
          borderWidth: 1,
          borderRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { display: false },
        y: { display: false, min: 0, max: 1 },
      },
    },
  });
}

/* Tự động nâng cấp sang Chart.js nếu CDN tải xong sau khi mở trang */
window.onChartJsLoaded = function () {
  if (!_chartsReady && State.currentPage === "charts") {
    initCharts();
  }
};

/* ── Push new data point from WebSocket ── */
function pushChartPoint(d) {
  const h = State.history;
  const now = new Date().toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  h.labels.push(now);
  h.temp.push(d.temperature != null ? d.temperature : null);
  h.humi.push(d.humidity != null ? d.humidity : null);
  h.soil.push(d.soilMoisture != null ? d.soilMoisture : null);
  h.light.push(d.lightLux != null ? d.lightLux : null);
  h.pump.push(d.pump ? 1 : 0);

  if (h.labels.length > State.historyMax) {
    h.labels.shift();
    h.temp.shift();
    h.humi.shift();
    h.soil.shift();
    h.light.shift();
    h.pump.shift();
  }

  refreshChartsUI();

  const volEl = document.getElementById("pump-total-vol");
  if (volEl && State.data.totalPumpTimeSec != null) {
    volEl.textContent = fmtSec(State.data.totalPumpTimeSec);
  }

  // Ghi nhận sự kiện cảm biến định kỳ (lần đầu ngay khi kết nối + mỗi 60s hoặc khi có cảnh báo mới)
  const hasAlert = Boolean(
    d.alertTemp || d.alertHumidity || d.alertSoil || d.dhtError || d.isAnomaly,
  );
  if (
    !window._lastLogTime ||
    Date.now() - window._lastLogTime >= 60000 ||
    (hasAlert && Date.now() - window._lastLogTime >= 15000)
  ) {
    window._lastLogTime = Date.now();
    addChartLogRow(d);
  }
}

/* ── Range filter button ── */
function setChartRange(range, btn) {
  document.querySelectorAll(".chart-tab-btn").forEach((b) => {
    b.className =
      "chart-tab-btn px-5 py-2 text-sm font-bold rounded-full text-on-surface-variant hover:text-primary";
  });
  if (btn) {
    btn.className =
      "chart-tab-btn px-5 py-2 text-sm font-bold rounded-full bg-primary text-white";
  }

  const limits = { "30m": 180, day: 600, week: 1200, month: 1800 };
  _currentRangeLimit = limits[range] || 180;
  refreshChartsUI();
}

/* ── Event log store + pagination ── */
const _chartLog = [];
let _chartLogPage = 1;
const _chartLogPerPage = 10;

function addChartLogRow(d) {
  const now = new Date().toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const khuVuc = {
    "TEMP-001": "Buồng sạch Bio-01",
    "HUM-002": "Buồng sạch Bio-01",
    "SOIL-003": "Khay giá thể",
    "LIGHT-004": "Đèn chu kỳ",
  };

  const newRows = [];
  if (d.temperature != null) {
    const alert = d.alertTemp || d.dhtError;
    newRows.push({
      time: now,
      sensor: "TEMP-001",
      chi: "Nhiệt độ",
      val: Number(d.temperature).toFixed(1) + "°C",
      color: alert ? "text-error" : "text-primary",
      badge: alert ? "bg-error/10 text-error" : "bg-primary/10 text-primary",
      status: d.dhtError ? "LỖI CẢM BIẾN" : alert ? "CẢNH BÁO" : "BÌNH THƯỜNG",
    });
  }
  if (d.humidity != null) {
    const alert = d.alertHumidity;
    newRows.push({
      time: now,
      sensor: "HUM-002",
      chi: "Độ ẩm KK",
      val: Number(d.humidity).toFixed(0) + "%",
      color: alert ? "text-tertiary" : "text-secondary",
      badge: alert
        ? "bg-tertiary/10 text-tertiary"
        : "bg-secondary/10 text-secondary",
      status: alert ? "BẤT THƯỜNG" : "ỔN ĐỊNH",
    });
  }
  if (d.soilMoisture != null) {
    const alert = d.alertSoil || d.soilMoisture < 30;
    newRows.push({
      time: now,
      sensor: "SOIL-003",
      chi: "Độ ẩm giá thể",
      val: Number(d.soilMoisture).toFixed(0) + "%",
      color: alert ? "text-error" : "text-tertiary",
      badge: alert ? "bg-error/10 text-error" : "bg-primary/10 text-primary",
      status: alert ? "KHÔ" : "MỤC TIÊU",
    });
  }
  if (d.lightLux != null) {
    const alert = d.alertLight || d.lightLux < 500;
    newRows.push({
      time: now,
      sensor: "LIGHT-004",
      chi: "Ánh sáng",
      val:
        d.lightLux >= 1000
          ? (d.lightLux / 1000).toFixed(1) + " klx"
          : Number(d.lightLux).toFixed(0) + " lx",
      color: alert ? "text-amber-600" : "text-primary",
      badge: alert
        ? "bg-amber-50 text-amber-600"
        : "bg-primary/10 text-primary",
      status: alert ? "THIẾU SÁNG" : "TỐI ƯU",
    });
  }

  if (newRows.length === 0) return;

  newRows.forEach((r) => {
    r.khuVuc = khuVuc[r.sensor] || "--";
    _chartLog.unshift(r);
  });
  if (_chartLog.length > 200) _chartLog.splice(200);

  _chartLogPage = 1;
  renderChartLogTable();
}

function renderChartLogTable() {
  const tbody = document.getElementById("chart-log-tbody");
  const countEl = document.getElementById("chart-log-count");
  const prevBtn = document.getElementById("chart-log-prev");
  const nextBtn = document.getElementById("chart-log-next");
  const pageEl = document.getElementById("chart-log-page");
  if (!tbody) return;

  const total = _chartLog.length;
  const totalPages = Math.max(1, Math.ceil(total / _chartLogPerPage));
  if (_chartLogPage > totalPages) _chartLogPage = totalPages;

  const start = (_chartLogPage - 1) * _chartLogPerPage;
  const slice = _chartLog.slice(start, start + _chartLogPerPage);

  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="px-8 py-8 text-center text-on-surface-variant/50 italic text-sm">Chờ dữ liệu WebSocket...</td></tr>`;
  } else {
    tbody.innerHTML = slice
      .map(
        (r) => `
      <tr class="hover:bg-primary/5 transition-colors group">
        <td class="px-8 py-5 text-sm font-medium text-on-surface tabular-nums">Hôm nay, ${r.time}</td>
        <td class="px-6 py-5 font-mono text-xs text-on-surface-variant">${r.sensor}</td>
        <td class="px-6 py-5 text-sm text-on-surface-variant">${r.khuVuc}</td>
        <td class="px-6 py-5 text-sm font-semibold">${r.chi}</td>
        <td class="px-6 py-5 text-sm font-bold tabular-nums ${r.color}">${r.val}</td>
        <td class="px-8 py-5"><span class="px-3 py-1 ${r.badge} text-[10px] font-black uppercase rounded-full">${r.status}</span></td>
      </tr>`,
      )
      .join("");
  }

  if (countEl) {
    countEl.textContent =
      total > 0
        ? `Hiển thị ${start + 1}–${Math.min(start + _chartLogPerPage, total)} trong số ${total} sự kiện`
        : "Hiển thị 0 sự kiện";
  }
  if (pageEl) pageEl.textContent = `${_chartLogPage} / ${totalPages}`;
  if (prevBtn) prevBtn.disabled = _chartLogPage <= 1;
  if (nextBtn) nextBtn.disabled = _chartLogPage >= totalPages;
}

function chartLogPrev() {
  if (_chartLogPage > 1) {
    _chartLogPage--;
    renderChartLogTable();
  }
}
function chartLogNext() {
  const totalPages = Math.ceil(_chartLog.length / _chartLogPerPage);
  if (_chartLogPage < totalPages) {
    _chartLogPage++;
    renderChartLogTable();
  }
}
