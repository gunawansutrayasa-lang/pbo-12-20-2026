/**
 * SPLC (Smart Priority Load Control) — Dashboard Controller (DOM & UI)
 *
 * Seluruh logika bisnis (perhitungan daya, enkapsulasi state, dan load shedding)
 * berada di models.js (SistemSPLC, SumberListrik, BebanPrioritas, BebanBiasa).
 * File ini bertugas sebagai controller yang menghubungkan model PBO ke DOM UI.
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

// 2. Muat state dari localStorage lalu rehidrasi ke instance class PBO (SistemSPLC)
const savedState = SPLCService.loadAppState({
  capacity: 1000,
  shedCount: 0,
  smartMode: true,
  devices: DEFAULT_DEVICES
});

const splc = new SistemSPLC({
  capacity: Number(savedState.capacity) || 1000,
  voltage: 12.1,
  shedCount: Number(savedState.shedCount) || 0,
  smartMode: savedState.smartMode !== false,
  devices: savedState.devices.map((item) => PerangkatElektronik.fromJSON(item))
});

let toastTimer;

function persistState() {
  // Serialisasi rapi melalui method toJSON() pada model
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

// 3. Render grafik batang vertikal tipis (06:00 - 24:00)
function renderBarChart(power) {
  const container = $("#loadBarChart");
  if (!container) return;

  const capacity = splc.capacity;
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
function renderSemiDonut() {
  const arcLength = Math.PI * 86; // r = 86 (~270.18)
  const { total, regularFrac, priorityFrac, otherFrac } = splc.getDistribusiEnergi();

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

  if ($("#donutTotal")) $("#donutTotal").textContent = `${formatNumber(total)} W`;
  if ($("#pctRegular")) $("#pctRegular").textContent = `${total ? Math.round(regularFrac * 100) : 0}%`;
  if ($("#pctPriority")) $("#pctPriority").textContent = `${total ? Math.round(priorityFrac * 100) : 0}%`;
  if ($("#pctOther")) $("#pctOther").textContent = `${total ? Math.round(otherFrac * 100) : 0}%`;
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

  // KPI & Capacity
  if ($("#currentPower")) $("#currentPower").innerHTML = `${formatNumber(power)} <small>W</small>`;
  if ($("#capacityTitle")) $("#capacityTitle").innerHTML = `${formatNumber(capacity)} <small>W</small>`;
  if ($("#capacityLabel")) $("#capacityLabel").textContent = `Batas ${formatNumber(capacity)} W`;
  if ($("#meterMaxLabel")) $("#meterMaxLabel").textContent = `${formatNumber(capacity)} W`;
  if ($("#meterMarkerText")) $("#meterMarkerText").textContent = `${formatNumber(power)} W`;
  if ($("#usedPercent")) $("#usedPercent").textContent = `${Math.round(rawPercent)}% terpakai`;
  if ($("#activeDevices")) $("#activeDevices").textContent = `${active} dari ${totalDevices}`;
  if ($("#deviceCount")) $("#deviceCount").textContent = `${active} perangkat aktif`;
  if ($("#shedDevices")) $("#shedDevices").textContent = splc.shedCount;
  if ($("#channelsActiveStat")) $("#channelsActiveStat").textContent = `${active} / ${totalDevices}`;
  if ($("#channelsShedStat")) $("#channelsShedStat").textContent = splc.shedCount;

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
    meterFill.classList.toggle("danger", status.level === "danger");
  }

  // Nilai tegangan & arus dari model SumberListrik
  if ($("#voltageValue")) $("#voltageValue").textContent = `${splc.voltage.toFixed(1).replace(".", ",")} V`;
  if ($("#currentValue")) $("#currentValue").textContent = `${splc.getCurrentAmp().toFixed(2).replace(".", ",")} A`;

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

  // Sinkronisasi toggle perangkat & badge status secara polimorfik via getLabelStatus()
  $$(".device-card input").forEach((input) => {
    const device = splc.getDeviceById(input.dataset.id);
    if (!device) return;
    input.checked = device.on;

    const badge = document.querySelector(`[data-status-for="${device.id}"]`);
    if (badge) {
      const statusInfo = device.getLabelStatus();
      badge.className = `device-status-badge ${statusInfo.code}`;
      badge.innerHTML = `<span class="dot"></span>${statusInfo.label}`;
    }
  });

  // Sinkronisasi tombol kapasitas aktif
  $$(".capacity-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.capacity) === capacity);
  });

  if ($("#smartModeToggle")) {
    $("#smartModeToggle").checked = splc.smartMode;
  }

  renderBarChart(power);
  renderSemiDonut();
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

// 7. Uji Pengurangan Beban Otomatis (delegasi ke SistemSPLC.jalankanPenguranganBeban())
function runLoadShedSimulation() {
  const hasil = splc.jalankanPenguranganBeban();

  if (hasil.dibatalkan) {
    showToast(hasil.pesan);
    addHistory("Simulasi dibatalkan", "Mode Smart Load Control sedang nonaktif", "orange");
    return;
  }

  hasil.diputus.forEach(({ device }) => {
    addHistory(`${device.name} diputus otomatis`, "Beban non-prioritas dikurangi dalam simulasi", "orange");
  });

  updateDashboard();
  addHistory("Uji beban puncak selesai", "Beban tambahan virtual digunakan untuk demonstrasi", "orange");
  showToast(hasil.pesan);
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
    splc.capacity = Number(button.dataset.capacity);
    updateDashboard();
    addHistory("Kapasitas simulasi diubah", `Batas daya sekarang ${formatNumber(splc.capacity)} W`);
    showToast(`Batas simulasi diatur ke ${formatNumber(splc.capacity)} W`);
  });
});

// Bind switch perangkat (menggunakan method terenkapsulasi nyalakan()/matikan())
$$(".device-card input").forEach((input) => {
  input.addEventListener("change", () => {
    const device = splc.getDeviceById(input.dataset.id);
    if (!device) return;

    if (!input.checked) {
      const berhasil = device.matikan();
      if (!berhasil) {
        input.checked = true;
        showToast("Perangkat prioritas tidak dapat dimatikan dari simulasi otomatis.");
        return;
      }
    } else {
      device.nyalakan();
    }

    updateDashboard();
    addHistory(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`, "Perubahan dilakukan melalui dashboard");
    showToast(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`);
  });
});

// Bind Smart Load Control toggle
$("#smartModeToggle")?.addEventListener("change", (e) => {
  splc.smartMode = e.target.checked;
  updateDashboard();
  addHistory(
    `Smart Load Control ${splc.smartMode ? "diaktifkan" : "dinonaktifkan"}`,
    splc.smartMode ? "Proteksi beban non-prioritas siap" : "Auto-cut otomatis sementara dimatikan",
    splc.smartMode ? "green" : "orange"
  );
  showToast(`Smart Load Control ${splc.smartMode ? "aktif" : "nonaktif"}`);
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
  splc.reset(DEFAULT_DEVICES);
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
