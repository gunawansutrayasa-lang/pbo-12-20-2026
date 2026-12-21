/**
 * SPLC (Smart Priority Load Control) — Dashboard Logic v2.0
 * Mempertahankan seluruh logika simulasi daya, pemantauan kapasitas
 * (Normal / Waspada / Periksa), dan pemutusan beban prioritas otomatis.
 */

const DEFAULT_DEVICES = [
  { id: "lampu", name: "Lampu utama", channel: "Channel 1", watts: 15, critical: true, on: true, hours: 12, cutOff: false },
  { id: "kipas", name: "Kipas angin", channel: "Channel 2", watts: 45, critical: false, on: true, hours: 6, cutOff: false },
  { id: "pompa", name: "Pompa mini", channel: "Channel 3", watts: 126, critical: false, on: true, hours: 4, cutOff: false },
  { id: "lampu2", name: "Lampu tambahan", channel: "Channel 4", watts: 20, critical: false, on: false, hours: 2, cutOff: false }
];

const DEFAULT_BAR_PROFILE = [
  0.22, 0.28, 0.35, 0.42, 0.48, 0.56, 0.62, 0.70, 0.66, 0.58,
  0.64, 0.74, 0.82, 0.78, 0.68, 0.72, 0.86, 0.90, 0.76, 0.62,
  0.54, 0.44, 0.34, 0.26
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const formatNumber = (number) => new Intl.NumberFormat("id-ID").format(number);

// 1. Proteksi autentikasi & tampilkan profil pengguna aktif
const activeSession = SPLCService.requireAuth("login.html");
if (activeSession && activeSession.user) {
  const name = activeSession.user.username || "Pengguna";
  const roleLabel = activeSession.user.role === "admin" ? "Admin · SPLC" : "Operator · SPLC";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "SP";

  if ($("#userName")) $("#userName").textContent = name;
  if ($("#userRole")) $("#userRole").textContent = roleLabel;
  if ($("#userAvatar")) $("#userAvatar").textContent = initials;
  if ($("#settingsUser")) $("#settingsUser").textContent = name;
  if ($("#settingsEmail")) $("#settingsEmail").textContent = activeSession.user.email || "-";
}

// 2. Muat state simulasi dari localStorage (fallback demo)
const initialState = SPLCService.loadAppState({
  capacity: 1000,
  shedCount: 0,
  smartMode: true,
  devices: DEFAULT_DEVICES.map((d) => ({ ...d }))
});

let devices = initialState.devices;
let capacity = Number(initialState.capacity) || 1000;
let shedCount = Number(initialState.shedCount) || 0;
let smartMode = initialState.smartMode !== false;
let toastTimer;

const totalPower = () => devices.reduce((sum, device) => sum + (device.on ? device.watts : 0), 0);

function persistState() {
  SPLCService.saveAppState({
    capacity,
    shedCount,
    smartMode,
    devices
  });
}

function showToast(message) {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

// 3. Render grafik batang vertikal tipis (06:00 - 24:00)
function renderBarChart(power) {
  const container = $("#loadBarChart");
  if (!container) return;

  const loadRatio = Math.max(0.12, Math.min(power / Math.max(capacity, 1), 1));
  container.innerHTML = "";

  DEFAULT_BAR_PROFILE.forEach((base, idx) => {
    const col = document.createElement("div");
    col.className = "spark-bar-col";

    const barBg = document.createElement("div");
    barBg.className = "spark-bar-bg";
    const bgHeight = Math.round(28 + base * 72);
    barBg.style.height = `${bgHeight}%`;

    const highlight = document.createElement("div");
    highlight.className = "spark-bar-highlight";
    const wave = 0.8 + 0.2 * Math.sin((idx / DEFAULT_BAR_PROFILE.length) * Math.PI * 2);
    const hlPercent = Math.min(100, Math.round(loadRatio * wave * 115));
    highlight.style.height = `${hlPercent}%`;

    barBg.appendChild(highlight);
    col.appendChild(barBg);
    container.appendChild(col);
  });

  if ($("#chartMid1")) $("#chartMid1").textContent = `${formatNumber(Math.round(capacity * 0.5))} W`;
  if ($("#chartMid2")) $("#chartMid2").textContent = `${formatNumber(Math.round(capacity * 0.75))} W`;
  if ($("#chartMax")) $("#chartMax").textContent = `${formatNumber(capacity)} W`;
}

// 4. Render semi-doughnut SVG (Energy Distribution)
function renderSemiDonut(power) {
  const arcLength = Math.PI * 86; // r = 86 (~270.18)

  const priorityWatt = devices
    .filter((d) => d.on && d.critical)
    .reduce((sum, d) => sum + d.watts, 0);
  const regularMainWatt = devices
    .filter((d) => d.on && !d.critical && d.id !== "lampu2")
    .reduce((sum, d) => sum + d.watts, 0);
  const otherWatt = devices
    .filter((d) => d.on && !d.critical && d.id === "lampu2")
    .reduce((sum, d) => sum + d.watts, 0);

  const safeTotal = Math.max(power, 1);
  const regularFrac = power ? regularMainWatt / safeTotal : 0;
  const priorityFrac = power ? priorityWatt / safeTotal : 0;
  const otherFrac = power ? otherWatt / safeTotal : 0;

  const segRegular = $("#donutSegRegular");
  const segPriority = $("#donutSegPriority");
  const segOther = $("#donutSegOther");

  const lenRegular = regularFrac * arcLength;
  const lenPriority = priorityFrac * arcLength;
  const lenOther = otherFrac * arcLength;

  if (segRegular) {
    segRegular.setAttribute("stroke-dasharray", `${lenRegular} ${arcLength}`);
    segRegular.setAttribute("stroke-dashoffset", "0");
  }
  if (segPriority) {
    segPriority.setAttribute("stroke-dasharray", `${lenPriority} ${arcLength}`);
    segPriority.setAttribute("stroke-dashoffset", String(-lenRegular));
  }
  if (segOther) {
    segOther.setAttribute("stroke-dasharray", `${lenOther} ${arcLength}`);
    segOther.setAttribute("stroke-dashoffset", String(-(lenRegular + lenPriority)));
  }

  if ($("#donutTotal")) $("#donutTotal").textContent = `${formatNumber(power)} W`;
  if ($("#pctRegular")) $("#pctRegular").textContent = `${power ? Math.round(regularFrac * 100) : 0}%`;
  if ($("#pctPriority")) $("#pctPriority").textContent = `${power ? Math.round(priorityFrac * 100) : 0}%`;
  if ($("#pctOther")) $("#pctOther").textContent = `${power ? Math.round(otherFrac * 100) : 0}%`;
}

// 5. Update seluruh indikator dashboard
function updateDashboard() {
  const power = totalPower();
  const rawPercent = (power / capacity) * 100;
  const percent = Math.min(rawPercent, 100);
  const active = devices.filter((device) => device.on).length;
  const priorityPower = devices.filter((d) => d.on && d.critical).reduce((s, d) => s + d.watts, 0);
  const regularPower = power - priorityPower;
  const sparePower = Math.max(capacity - power, 0);

  // KPI & Capacity
  if ($("#currentPower")) $("#currentPower").innerHTML = `${formatNumber(power)} <small>W</small>`;
  if ($("#capacityTitle")) $("#capacityTitle").innerHTML = `${formatNumber(capacity)} <small>W</small>`;
  if ($("#capacityLabel")) $("#capacityLabel").textContent = `Batas ${formatNumber(capacity)} W`;
  if ($("#meterMaxLabel")) $("#meterMaxLabel").textContent = `${formatNumber(capacity)} W`;
  if ($("#meterMarkerText")) $("#meterMarkerText").textContent = `${formatNumber(power)} W`;
  if ($("#usedPercent")) $("#usedPercent").textContent = `${Math.round(rawPercent)}% terpakai`;
  if ($("#activeDevices")) $("#activeDevices").textContent = `${active} dari ${devices.length}`;
  if ($("#deviceCount")) $("#deviceCount").textContent = `${active} perangkat aktif`;
  if ($("#shedDevices")) $("#shedDevices").textContent = shedCount;
  if ($("#channelsActiveStat")) $("#channelsActiveStat").textContent = `${active} / ${devices.length}`;
  if ($("#channelsShedStat")) $("#channelsShedStat").textContent = shedCount;

  // Mini boxes di kartu kiri & kanan
  if ($("#priorityPowerValue")) $("#priorityPowerValue").textContent = `${formatNumber(priorityPower)}W`;
  if ($("#regularPowerValue")) $("#regularPowerValue").textContent = `${formatNumber(regularPower)}W`;
  if ($("#totalLoadMini")) $("#totalLoadMini").textContent = `${formatNumber(power)}W`;
  if ($("#summaryActiveWatt")) $("#summaryActiveWatt").textContent = `${formatNumber(power)} W`;
  if ($("#summarySpareWatt")) $("#summarySpareWatt").textContent = `${formatNumber(sparePower)} W`;

  // Progress bar arsir kuning
  const meterFill = $("#meterFill");
  if (meterFill) {
    meterFill.style.width = `${Math.max(percent, 12)}%`;
    meterFill.classList.toggle("danger", power > capacity);
  }

  // Nilai tegangan & arus contoh untuk prototype UI
  if ($("#voltageValue")) $("#voltageValue").textContent = "12,1 V";
  if ($("#currentValue")) $("#currentValue").textContent = `${(power / 12.1).toFixed(2).replace(".", ",")} A`;

  // Status Normal / Waspada / Periksa
  const banner = $("#statusBanner");
  const statusSymbol = $("#statusSymbol");
  const conditionBadge = $("#conditionBadge");
  const conditionValue = $("#conditionValue");

  if (power > capacity) {
    banner?.classList.remove("warning");
    banner?.classList.add("danger");
    if (statusSymbol) statusSymbol.textContent = "!";
    if ($("#statusTitle")) $("#statusTitle").textContent = "Batas daya terlampaui";
    if ($("#statusDescription")) $("#statusDescription").textContent = "Kurangi beban atau jalankan uji pengurangan beban.";
    if (conditionValue) conditionValue.textContent = "Periksa";
    if (conditionBadge) conditionBadge.className = "status-badge danger";
  } else if (rawPercent >= 80) {
    banner?.classList.remove("danger");
    banner?.classList.add("warning");
    if (statusSymbol) statusSymbol.textContent = "!";
    if ($("#statusTitle")) $("#statusTitle").textContent = "Pemakaian cukup tinggi";
    if ($("#statusDescription")) $("#statusDescription").textContent = "Daya mendekati batas simulasi yang dipilih.";
    if (conditionValue) conditionValue.textContent = "Waspada";
    if (conditionBadge) conditionBadge.className = "status-badge warning";
  } else {
    banner?.classList.remove("warning", "danger");
    if (statusSymbol) statusSymbol.textContent = "✓";
    if ($("#statusTitle")) $("#statusTitle").textContent = "Semua terkendali";
    if ($("#statusDescription")) $("#statusDescription").textContent = "Pemakaian daya masih dalam batas aman.";
    if (conditionValue) conditionValue.textContent = "Normal";
    if (conditionBadge) conditionBadge.className = "status-badge normal";
  }

  // Sinkronisasi toggle perangkat & badge status (Active / Inactive / Cut Off)
  $$(".device-card input").forEach((input) => {
    const device = devices.find((item) => item.id === input.dataset.id);
    if (!device) return;
    input.checked = device.on;

    const badge = document.querySelector(`[data-status-for="${device.id}"]`);
    if (badge) {
      if (device.on) {
        badge.className = "device-status-badge active";
        badge.innerHTML = `<span class="dot"></span>Active`;
      } else if (device.cutOff) {
        badge.className = "device-status-badge cutoff";
        badge.innerHTML = `<span class="dot"></span>Cut Off`;
      } else {
        badge.className = "device-status-badge inactive";
        badge.innerHTML = `<span class="dot"></span>Inactive`;
      }
    }
  });

  // Sinkronisasi tombol kapasitas aktif
  $$(".capacity-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.capacity) === capacity);
  });

  if ($("#smartModeToggle")) {
    $("#smartModeToggle").checked = smartMode;
  }

  renderBarChart(power);
  renderSemiDonut(power);
  persistState();
}

// 6. Riwayat aktivitas (tersimpan di localStorage)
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
    const initial = {
      title: "Sistem siap digunakan",
      detail: "Dashboard simulasi SPLC telah dibuka",
      type: "green",
      time: "Sekarang"
    };
    list.appendChild(createHistoryElement(initial));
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

// 7. Uji Pengurangan Beban Otomatis (dipakai tombol Overview & Channels)
function runLoadShedSimulation() {
  if (!smartMode) {
    showToast("Aktifkan Smart Load Control terlebih dahulu untuk auto-cut.");
    addHistory("Simulasi dibatalkan", "Mode Smart Load Control sedang nonaktif", "orange");
    return;
  }

  devices.forEach((device) => {
    if (!device.critical) {
      device.on = true;
      device.cutOff = false;
    }
  });

  // Beban puncak tambahan virtual untuk memperagakan mekanisme prioritas
  let simulatedPower = totalPower() + Math.round(capacity * 0.95);
  const shedCandidates = devices
    .filter((device) => device.on && !device.critical)
    .sort((a, b) => b.watts - a.watts);

  let cut = 0;
  while (simulatedPower > capacity && shedCandidates.length) {
    const device = shedCandidates.shift();
    device.on = false;
    device.cutOff = true;
    simulatedPower -= device.watts;
    cut++;
    shedCount++;
    addHistory(`${device.name} diputus otomatis`, "Beban non-prioritas dikurangi dalam simulasi", "orange");
  }

  updateDashboard();
  addHistory("Uji beban puncak selesai", "Beban tambahan virtual digunakan untuk demonstrasi", "orange");
  if (cut) {
    showToast(`${cut} perangkat non-prioritas diputus otomatis.`);
  } else {
    showToast("Tidak ada perangkat yang dapat diputus. Periksa kapasitas.");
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

// Bind navigasi smooth scroll
$$("[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => scrollToSection(btn.dataset.view));
});
$$("[data-view-target]").forEach((el) => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    scrollToSection(el.dataset.viewTarget);
  });
});

// Scroll-spy agar indikator aktif ikut berpindah saat halaman di-scroll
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

// Bind tombol kapasitas simulasi
$$(".capacity-btn").forEach((button) => {
  button.addEventListener("click", () => {
    capacity = Number(button.dataset.capacity);
    updateDashboard();
    addHistory("Kapasitas simulasi diubah", `Batas daya sekarang ${formatNumber(capacity)} W`);
    showToast(`Batas simulasi diatur ke ${formatNumber(capacity)} W`);
  });
});

// Bind switch perangkat
$$(".device-card input").forEach((input) => {
  input.addEventListener("change", () => {
    const device = devices.find((item) => item.id === input.dataset.id);
    if (!device) return;
    if (device.critical && !input.checked) {
      input.checked = true;
      showToast("Perangkat prioritas tidak dapat dimatikan dari simulasi otomatis.");
      return;
    }
    device.on = input.checked;
    device.cutOff = false;
    updateDashboard();
    addHistory(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`, "Perubahan dilakukan melalui dashboard");
    showToast(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`);
  });
});

// Bind Smart Load Control toggle
$("#smartModeToggle")?.addEventListener("change", (e) => {
  smartMode = e.target.checked;
  updateDashboard();
  addHistory(
    `Smart Load Control ${smartMode ? "diaktifkan" : "dinonaktifkan"}`,
    smartMode ? "Proteksi beban non-prioritas siap" : "Auto-cut otomatis sementara dimatikan",
    smartMode ? "green" : "orange"
  );
  showToast(`Smart Load Control ${smartMode ? "aktif" : "nonaktif"}`);
});

// Bind tombol uji pengurangan beban
$("#simulateButton")?.addEventListener("click", runLoadShedSimulation);
$("#simulateButtonChannels")?.addEventListener("click", runLoadShedSimulation);

// Bind hapus riwayat
$("#clearHistory")?.addEventListener("click", () => {
  SPLCService.clearPowerLogs();
  const list = $("#historyList");
  if (list) list.innerHTML = "";
  addHistory("Riwayat dibersihkan", "Belum ada aktivitas lainnya");
  showToast("Riwayat simulasi dibersihkan");
});

// Bind pencarian perangkat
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

// Bind reset simulasi
$("#resetDemoBtn")?.addEventListener("click", () => {
  devices = DEFAULT_DEVICES.map((d) => ({ ...d }));
  capacity = 1000;
  shedCount = 0;
  smartMode = true;
  updateDashboard();
  addHistory("Simulasi direset", "Semua perangkat kembali ke kondisi awal");
  showToast("Simulasi dikembalikan ke pengaturan awal.");
});

// Bind notifikasi & mode info
$("#notifBtn")?.addEventListener("click", () => {
  scrollToSection("history");
  const dot = $("#notifDot");
  if (dot) dot.style.display = "none";
});
$("#modeBtn")?.addEventListener("click", () => {
  showToast("Mode simulasi aktif (localStorage fallback tanpa backend).");
});

// Bind Logout
function handleLogout() {
  SPLCService.logout("login.html");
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

renderHistoryFromStorage();
updateDashboard();

// Registrasi Service Worker untuk dukungan PWA & fallback offline
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((err) => {
      console.warn("Gagal mendaftarkan Service Worker:", err);
    });
  });
}
