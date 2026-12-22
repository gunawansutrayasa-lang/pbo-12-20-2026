/**
 * SPLC (Smart Priority Load Control) — Dashboard Controller (ESP32-S3-CAM)
 *
 * Terhubung ke firmware ESP32-S3-CAM di http://192.168.4.1 (AP: S-PLC-DASHBOARD)
 * - Autentikasi Cookie HttpOnly (splc_user) via credentials: 'include'
 * - Auto-redirect ke login.html jika response 401
 * - Polling /status setiap 1000 ms (1 detik) tanpa membekukan UI
 * - Kontrol beban terbatas pada 2 channel: CH1 (Kipas DC 12V) & CH2 (Lampu LED DC 12V)
 */

const DEFAULT_DEVICES = [
  { id: "ch1", name: "Kipas DC 12V", channel: "CH1", watts: 3, critical: true, on: true, hours: 1, cutOff: false },
  { id: "ch2", name: "Lampu LED DC 12V", channel: "CH2", watts: 3, critical: false, on: true, hours: 1, cutOff: false }
];

const MAX_BAR_SAMPLES = 24;
const POLL_INTERVAL_MS = 1000;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const formatNumber = (number, decimals = 0) =>
  new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(Number(number) || 0);

// 1. Proteksi sesi UI & tampilkan nama pengguna
const activeSession = SPLCService.requireAuth("login.html");
if (activeSession && activeSession.user) {
  const name = activeSession.user.username || "Operator";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "SP";

  if ($("#userName")) $("#userName").textContent = name;
  if ($("#userRole")) $("#userRole").textContent = "Operator · ESP32-S3";
  if ($("#userAvatar")) $("#userAvatar").textContent = initials;
  if ($("#settingsUser")) $("#settingsUser").textContent = name;
}

// 2. Muat state awal (fallback sementara sampai polling /status pertama berhasil)
const savedState = SPLCService.loadAppState({
  capacity: 36,
  shedCount: 0,
  smartMode: true,
  prio1: true,
  devices: DEFAULT_DEVICES
});

const splc = new SistemSPLC({
  capacity: [18, 24, 36].includes(Number(savedState.capacity)) ? Number(savedState.capacity) : 36,
  voltage: 12.0,
  shedCount: Number(savedState.shedCount) || 0,
  smartMode: savedState.smartMode !== false,
  prio1: savedState.prio1 !== false,
  devices: DEFAULT_DEVICES.map((d) => {
    const isPrimary = (d.id === "ch1" && (savedState.prio1 !== false)) || (d.id === "ch2" && (savedState.prio1 === false));
    return PerangkatElektronik.fromJSON({ ...d, critical: isPrimary });
  })
});

let powerSamples = Array(MAX_BAR_SAMPLES).fill(0);
let toastTimer;
let pollTimer = null;
let isPolling = false;
let isConnected = null;
let lastConnectionError = "";

function persistState() {
  SPLCService.saveAppState(splc.toJSON());
}

function showToast(message) {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setConnectionUI(connected, detail = "") {
  const dot = $("#connectionDot");
  const text = $("#connectionText");

  if (dot) {
    dot.style.background = connected ? "#16a34a" : "#dc2626";
  }
  if (text) {
    text.textContent = connected
      ? "Terhubung · 192.168.4.1"
      : (detail ? `Offline · ${detail}` : "Koneksi ke ESP32-S3 terputus");
  }

  if (isConnected === true && !connected && lastConnectionError !== detail) {
    addHistory("Koneksi terputus", detail || "Gagal membaca /status dari 192.168.4.1", "red");
  } else if (isConnected === false && connected) {
    addHistory("Terhubung kembali", "Telemetri /status dari ESP32-S3 aktif", "green");
  }

  isConnected = connected;
  lastConnectionError = detail;
}

// 3. Render grafik batang vertikal tipis (riwayat daya aktual / 24 sampel terakhir)
function renderBarChart() {
  const container = $("#loadBarChart");
  if (!container) return;

  const capacity = splc.capacity;
  container.innerHTML = "";

  powerSamples.forEach((sample) => {
    const col = document.createElement("div");
    col.className = "spark-bar-col";

    const ratio = Math.max(0.08, Math.min(sample / Math.max(capacity, 1), 1));
    const barBg = document.createElement("div");
    barBg.className = "spark-bar-bg";
    barBg.style.height = "100%";

    const highlight = document.createElement("div");
    highlight.className = "spark-bar-highlight";
    highlight.style.height = `${Math.round(ratio * 100)}%`;

    barBg.appendChild(highlight);
    col.appendChild(barBg);
    container.appendChild(col);
  });

  if ($("#chartMid1")) $("#chartMid1").textContent = `${formatNumber(capacity * 0.5, 0)} W`;
  if ($("#chartMid2")) $("#chartMid2").textContent = `${formatNumber(capacity * 0.75, 0)} W`;
  if ($("#chartMax")) $("#chartMax").textContent = `${formatNumber(capacity, 0)} W`;
}

// 4. Render semi-doughnut SVG (Distribusi Energi 2 Channel)
function renderSemiDonut() {
  const arcLength = Math.PI * 86;
  const { total, regularFrac, priorityFrac } = splc.getDistribusiEnergi();

  const segRegular = $("#donutSegRegular");
  const segPriority = $("#donutSegPriority");
  const segOther = $("#donutSegOther");

  const lenRegular = regularFrac * arcLength;
  const lenPriority = priorityFrac * arcLength;

  if (segRegular) {
    segRegular.setAttribute("stroke-dasharray", `${lenRegular} ${arcLength}`);
    segRegular.setAttribute("stroke-dashoffset", "0");
  }
  if (segPriority) {
    segPriority.setAttribute("stroke-dasharray", `${lenPriority} ${arcLength}`);
    segPriority.setAttribute("stroke-dashoffset", String(-lenRegular));
  }
  if (segOther) {
    segOther.setAttribute("stroke-dasharray", `0 ${arcLength}`);
    segOther.setAttribute("stroke-dashoffset", "0");
  }

  if ($("#donutTotal")) $("#donutTotal").textContent = `${formatNumber(total, 1)} W`;
  if ($("#pctRegular")) $("#pctRegular").textContent = `${total ? Math.round(regularFrac * 100) : 0}%`;
  if ($("#pctPriority")) $("#pctPriority").textContent = `${total ? Math.round(priorityFrac * 100) : 0}%`;
}

// 5. Update seluruh indikator dashboard berdasarkan state model SistemSPLC
function updateDashboard() {
  const power = splc.getTotalPower();
  const capacity = splc.capacity;
  const rawPercent = splc.getUsagePercent();
  const percent = Math.min(rawPercent, 100);
  const active = splc.getActiveCount();
  const totalDevices = splc.devices.length;
  const priorityPower = splc.getPriorityPower();
  const regularPower = splc.getRegularPower();
  const sparePower = splc.getSparePower();
  const status = splc.getStatusSistem();
  const isAuto = splc.smartMode;
  const isPrio1 = splc.prio1;

  // KPI & Capacity
  if ($("#currentPower")) $("#currentPower").innerHTML = `${formatNumber(power, 1)} <small>W</small>`;
  if ($("#capacityTitle")) $("#capacityTitle").innerHTML = `${formatNumber(capacity, 0)} <small>W</small>`;
  if ($("#capacityLabel")) $("#capacityLabel").textContent = `Batas ${formatNumber(capacity, 0)} W`;
  if ($("#meterMaxLabel")) $("#meterMaxLabel").textContent = `${formatNumber(capacity, 0)} W`;
  if ($("#meterMarkerText")) $("#meterMarkerText").textContent = `${formatNumber(power, 1)} W`;
  if ($("#usedPercent")) $("#usedPercent").textContent = `${Math.round(rawPercent)}% terpakai`;
  if ($("#activeDevices")) $("#activeDevices").textContent = `${active} dari ${totalDevices}`;
  if ($("#deviceCount")) $("#deviceCount").textContent = `${active} channel aktif`;
  if ($("#shedDevices")) $("#shedDevices").textContent = splc.shedCount;
  if ($("#channelsActiveStat")) $("#channelsActiveStat").textContent = `${active} / ${totalDevices}`;
  if ($("#channelsShedStat")) $("#channelsShedStat").textContent = splc.shedCount;

  // Mini boxes di kartu kiri & kanan
  if ($("#priorityPowerValue")) $("#priorityPowerValue").textContent = `${formatNumber(priorityPower, 1)}W`;
  if ($("#regularPowerValue")) $("#regularPowerValue").textContent = `${formatNumber(regularPower, 1)}W`;
  if ($("#totalLoadMini")) $("#totalLoadMini").textContent = `${formatNumber(power, 1)}W`;
  if ($("#summaryActiveWatt")) $("#summaryActiveWatt").textContent = `${formatNumber(power, 1)} W`;
  if ($("#summarySpareWatt")) $("#summarySpareWatt").textContent = `${formatNumber(sparePower, 1)} W`;

  // Progress bar arsir kuning
  const meterFill = $("#meterFill");
  if (meterFill) {
    meterFill.style.width = `${Math.max(percent, 12)}%`;
    meterFill.classList.toggle("danger", status.level === "danger");
  }

  // Tegangan & arus aktual dari /status ESP32-S3
  if ($("#voltageValue")) $("#voltageValue").textContent = `${formatNumber(splc.voltage, 1)} V`;
  if ($("#currentValue")) $("#currentValue").textContent = `${formatNumber(splc.getCurrentAmp(), 2)} A`;

  // Label Mode AUTO / MANUAL
  if ($("#modeLabelTitle")) $("#modeLabelTitle").textContent = isAuto ? "Mode AUTO" : "Mode MANUAL";
  if ($("#modeLabelDesc")) {
    $("#modeLabelDesc").textContent = isAuto
      ? "Kontrol prioritas otomatis aktif (ESP32-S3)"
      : "Sakelar CH1 & CH2 dapat diubah manual";
  }

  // Status Normal / Waspada / Periksa
  const banner = $("#statusBanner");
  const statusSymbol = $("#statusSymbol");
  const conditionBadge = $("#conditionBadge");
  const conditionValue = $("#conditionValue");

  banner?.classList.remove("warning", "danger");
  if (status.level === "danger") banner?.classList.add("danger");
  if (status.level === "warning") banner?.classList.add("warning");

  if (statusSymbol) statusSymbol.textContent = status.symbol;
  if ($("#statusTitle")) $("#statusTitle").textContent = status.title;
  if ($("#statusDescription")) $("#statusDescription").textContent = status.description;
  if (conditionValue) conditionValue.textContent = status.condition;
  if (conditionBadge) conditionBadge.className = `status-badge ${status.level}`;

  // Sinkronisasi 2 channel (CH1: Kipas DC 12V, CH2: Lampu LED DC 12V)
  $$(".device-card input").forEach((input) => {
    const device = splc.getDeviceById(input.dataset.id);
    if (!device) return;
    input.checked = device.on;
    input.disabled = isAuto;

    const badge = document.querySelector(`[data-status-for="${device.id}"]`);
    if (badge) {
      const statusInfo = device.getLabelStatus();
      badge.className = `device-status-badge ${statusInfo.code}`;
      badge.innerHTML = `<span class="dot"></span>${statusInfo.label}`;
    }
  });

  if ($("#ch1Subtitle")) $("#ch1Subtitle").textContent = isPrio1 ? "CH1 · Prioritas Utama" : "CH1 · Sekunder";
  if ($("#ch2Subtitle")) $("#ch2Subtitle").textContent = isPrio1 ? "CH2 · Sekunder" : "CH2 · Prioritas Utama";
  if ($("#ch1Watt")) $("#ch1Watt").textContent = `${formatNumber(splc.voltage, 1)} V`;
  if ($("#ch2Watt")) $("#ch2Watt").textContent = `${formatNumber(splc.voltage, 1)} V`;
  if ($("#ch1ModeHint")) $("#ch1ModeHint").textContent = isAuto ? "Auto" : "Manual";
  if ($("#ch2ModeHint")) $("#ch2ModeHint").textContent = isAuto ? "Auto" : "Manual";

  // Sinkronisasi urutan prioritas di section Channels
  if ($("#prioNumCh1")) $("#prioNumCh1").textContent = isPrio1 ? "1" : "2";
  if ($("#prioNumCh2")) $("#prioNumCh2").textContent = isPrio1 ? "2" : "1";
  if ($("#prioDescCh1")) {
    $("#prioDescCh1").textContent = isPrio1
      ? "Dipertahankan · Prioritas utama"
      : "Dapat diputus otomatis saat overload";
  }
  if ($("#prioDescCh2")) {
    $("#prioDescCh2").textContent = isPrio1
      ? "Dapat diputus otomatis saat overload"
      : "Dipertahankan · Prioritas utama";
  }
  if ($("#prioTagCh1")) {
    $("#prioTagCh1").textContent = isPrio1 ? "Prioritas" : "Sekunder";
    $("#prioTagCh1").className = `priority-tag ${isPrio1 ? "safe" : "normal"}`;
  }
  if ($("#prioTagCh2")) {
    $("#prioTagCh2").textContent = isPrio1 ? "Sekunder" : "Prioritas";
    $("#prioTagCh2").className = `priority-tag ${isPrio1 ? "normal" : "safe"}`;
  }

  // Sinkronisasi tombol prioritas aktif
  $$(".prio-btn").forEach((btn) => {
    const isBtnPrio1 = Number(btn.dataset.prio) === 1;
    btn.classList.toggle("active", isBtnPrio1 === isPrio1);
  });

  // Sinkronisasi tombol kapasitas aktif (18 / 24 / 36 W)
  $$(".cap-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.capacity) === capacity);
  });

  if ($("#smartModeToggle")) {
    $("#smartModeToggle").checked = isAuto;
  }

  renderBarChart();
  renderSemiDonut();
  persistState();
}

function applyHardwarePayload(payload) {
  splc.applyHardwareStatus(payload);
  powerSamples.push(Number(payload.power) || 0);
  if (powerSamples.length > MAX_BAR_SAMPLES) {
    powerSamples = powerSamples.slice(powerSamples.length - MAX_BAR_SAMPLES);
  }
  updateDashboard();
}

// 6. Polling GET /status setiap 1000 ms (dengan guard agar tidak tumpang tindih / freeze)
async function pollStatus() {
  if (isPolling) return;
  isPolling = true;
  try {
    const result = await SPLCService.fetchStatus();
    if (result.unauthorized) {
      stopPolling();
      return;
    }
    if (!result.ok) {
      setConnectionUI(false, result.error);
      return;
    }
    setConnectionUI(true);
    applyHardwarePayload(result.data);
  } finally {
    isPolling = false;
  }
}

function startPolling() {
  stopPolling();
  pollStatus();
  pollTimer = setInterval(pollStatus, POLL_INTERVAL_MS);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

// Helper pengiriman perintah GET /cmd?<param>
async function executeCmd(param, successTitle, successDetail) {
  const result = await SPLCService.sendCommand(param);
  if (result.unauthorized) {
    stopPolling();
    return false;
  }
  if (!result.ok) {
    setConnectionUI(false, result.error);
    showToast(result.error || "Gagal mengirim perintah ke ESP32-S3.");
    return false;
  }
  setConnectionUI(true);
  applyHardwarePayload(result.data);
  if (successTitle) {
    addHistory(successTitle, successDetail || `Perintah: /cmd?${param}`);
    showToast(successTitle);
  }
  return true;
}

// 7. Riwayat aktivitas (tersimpan di localStorage)
function createHistoryElement(entry) {
  const item = document.createElement("div");
  item.className = "history-item";
  const dot = document.createElement("span");
  dot.className = `history-dot ${entry.type || "green"}`;
  const content = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = entry.title;
  const small = document.createElement("small");
  small.textContent = entry.detail;
  const time = document.createElement("time");
  time.textContent = entry.time || "Sekarang";
  content.append(strong, small);
  item.append(dot, content, time);
  return item;
}

function renderHistoryFromStorage() {
  const list = $("#historyList");
  if (!list) return;
  const logs = SPLCService.getPowerLogs();
  list.innerHTML = "";
  if (!logs.length) {
    list.appendChild(
      createHistoryElement({
        title: "Sistem S-PLC siap",
        detail: "Menghubungkan ke http://192.168.4.1/status",
        type: "green",
        time: "Sekarang"
      })
    );
    return;
  }
  logs.forEach((entry) => list.appendChild(createHistoryElement(entry)));
}

function addHistory(title, detail, type = "green") {
  const time = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  const entry = { title, detail, type, time };
  SPLCService.appendPowerLog(entry);
  const list = $("#historyList");
  if (list) {
    list.prepend(createHistoryElement(entry));
  }
}

// 8. Navigasi smooth scroll (Overview / Channels / History / Settings)
const VIEW_IDS = ["overview", "channels", "history", "settings"];

function setActiveNav(viewName) {
  if (!VIEW_IDS.includes(viewName)) return;
  $$(".pill-nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  $$(".rail-btn[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
}

function scrollToSection(viewName) {
  const target = $(`#view-${viewName}`);
  if (!target) return;
  setActiveNav(viewName);
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

$$("[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => scrollToSection(btn.dataset.view));
});
$$("[data-view-target]").forEach((el) => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    scrollToSection(el.dataset.viewTarget);
  });
});

if ("IntersectionObserver" in window) {
  const spyObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible.length) {
        const id = visible[0].target.id.replace("view-", "");
        setActiveNav(id);
      }
    },
    { rootMargin: "-15% 0px -55% 0px", threshold: [0.15, 0.35, 0.6] }
  );
  VIEW_IDS.forEach((id) => {
    const el = $(`#view-${id}`);
    if (el) spyObserver.observe(el);
  });
}

// 9. Event listeners kontrol hardware ESP32-S3 (/cmd?...)

// Kapasitas daya: cap=18 | cap=24 | cap=36
$$(".cap-btn").forEach((button) => {
  button.addEventListener("click", () => {
    const cap = Number(button.dataset.capacity);
    executeCmd(`cap=${cap}`, `Kapasitas diubah ke ${cap} W`, `Mengirim /cmd?cap=${cap}`);
  });
});

// Urutan prioritas: prio=1 (CH1 > CH2) | prio=2 (CH2 > CH1)
$$(".prio-btn").forEach((button) => {
  button.addEventListener("click", () => {
    const prio = Number(button.dataset.prio);
    const label = prio === 1 ? "CH1 > CH2 (Kipas prioritas)" : "CH2 > CH1 (LED prioritas)";
    executeCmd(`prio=${prio}`, `Prioritas diubah: ${label}`, `Mengirim /cmd?prio=${prio}`);
  });
});

// Toggle CH1 / CH2 (hanya aktif pada Mode Manual)
$$(".device-card input").forEach((input) => {
  input.addEventListener("change", async () => {
    const id = input.dataset.id; // "ch1" atau "ch2"
    const device = splc.getDeviceById(id);
    if (!device) return;

    if (splc.smartMode) {
      input.checked = device.on;
      showToast("Ubah ke Mode MANUAL untuk mengontrol CH1/CH2 secara manual.");
      return;
    }

    const ok = await executeCmd(`${id}=toggle`, `${device.name} diubah`, `Mengirim /cmd?${id}=toggle`);
    if (!ok) {
      input.checked = device.on;
    }
  });
});

// Toggle Mode AUTO / MANUAL
$("#smartModeToggle")?.addEventListener("change", async (e) => {
  const targetMode = e.target.checked ? "auto" : "manual";
  const ok = await executeCmd(
    `mode=${targetMode}`,
    `Mode ${targetMode.toUpperCase()} diaktifkan`,
    `Mengirim /cmd?mode=${targetMode}`
  );
  if (!ok) {
    e.target.checked = splc.smartMode;
  }
});

// Tombol ganti mode cepat (Overview & Channels)
function toggleOperationMode() {
  const targetMode = splc.smartMode ? "manual" : "auto";
  executeCmd(
    `mode=${targetMode}`,
    `Mode ${targetMode.toUpperCase()} diaktifkan`,
    `Mengirim /cmd?mode=${targetMode}`
  );
}
$("#simulateButton")?.addEventListener("click", toggleOperationMode);
$("#simulateButtonChannels")?.addEventListener("click", toggleOperationMode);

// Refresh manual status
$("#resetDemoBtn")?.addEventListener("click", () => {
  pollStatus();
  showToast("Memperbarui status dari ESP32-S3...");
});

// Hapus riwayat
$("#clearHistory")?.addEventListener("click", () => {
  SPLCService.clearPowerLogs();
  const list = $("#historyList");
  if (list) list.innerHTML = "";
  addHistory("Riwayat dibersihkan", "Belum ada aktivitas lainnya");
  showToast("Riwayat lokal dibersihkan");
});

// Pencarian channel
$("#searchInput")?.addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  $$(".device-card").forEach((card) => {
    const text = (card.dataset.search || card.textContent || "").toLowerCase();
    card.classList.toggle("is-hidden", Boolean(q) && !text.includes(q));
  });
  if (q && $("#deviceList")) {
    $("#deviceList").scrollIntoView({ behavior: "smooth", block: "center" });
  }
});

// Notifikasi & info koneksi
$("#notifBtn")?.addEventListener("click", () => {
  scrollToSection("history");
  const dot = $("#notifDot");
  if (dot) dot.style.display = "none";
});
$("#modeBtn")?.addEventListener("click", () => {
  showToast("ESP32-S3 AP: S-PLC-DASHBOARD (http://192.168.4.1)");
});

// Logout -> GET /logout dengan credentials: 'include'
async function handleLogout() {
  stopPolling();
  await SPLCService.logout("login.html");
}
$("#logoutBtn")?.addEventListener("click", handleLogout);
$("#sidebarLogoutBtn")?.addEventListener("click", handleLogout);
$("#settingsLogoutBtn")?.addEventListener("click", handleLogout);

// Tanggal hari ini
if ($("#todayDate")) {
  $("#todayDate").textContent = new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long"
  });
}

window.addEventListener("beforeunload", stopPolling);

renderHistoryFromStorage();
updateDashboard();
startPolling();

// Registrasi Service Worker untuk dukungan PWA & fallback offline
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((err) => {
      console.warn("Gagal mendaftarkan Service Worker:", err);
    });
  });
}
