const devices = [
  { id: "lampu", name: "Lampu utama", watts: 15, critical: true, on: true },
  { id: "kipas", name: "Kipas angin", watts: 45, critical: false, on: true },
  { id: "pompa", name: "Pompa mini", watts: 126, critical: false, on: true },
  { id: "lampu2", name: "Lampu tambahan", watts: 20, critical: false, on: false }
];

let capacity = 1000;
let shedCount = 0;
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const formatNumber = (number) => new Intl.NumberFormat("id-ID").format(number);
const totalPower = () => devices.reduce((sum, device) => sum + (device.on ? device.watts : 0), 0);

function updateDashboard() {
  const power = totalPower();
  const percent = Math.min((power / capacity) * 100, 100);
  const active = devices.filter(device => device.on).length;
  $("#currentPower").innerHTML = `${formatNumber(power)} <small>W</small>`;
  $("#capacityTitle").innerHTML = `${formatNumber(capacity)} <small>W</small>`;
  $("#capacityLabel").textContent = `Batas ${formatNumber(capacity)} W`;
  $("#meterFill").style.width = `${percent}%`;
  $("#usedPercent").textContent = `${Math.round((power / capacity) * 100)}% terpakai`;
  $("#activeDevices").textContent = `${active} dari ${devices.length}`;
  $("#deviceCount").textContent = `${active} perangkat aktif`;
  $("#shedDevices").textContent = shedCount;
  // Nilai tegangan dan arus ini merupakan angka contoh untuk prototype UI.
  $("#voltageValue").textContent = "12,1 V";
  $("#currentValue").textContent = `${(power / 12.1).toFixed(2).replace(".", ",")} A`;

  const banner = $("#statusBanner");
  if (power > capacity) {
    banner.classList.add("warning");
    $("#statusTitle").textContent = "Batas daya terlampaui";
    $("#statusDescription").textContent = "Kurangi beban atau jalankan uji pengurangan beban.";
    $("#conditionValue").textContent = "Periksa";
    $("#conditionValue").style.color = "#ffd0a8";
  } else if (percent >= 80) {
    banner.classList.add("warning");
    $("#statusTitle").textContent = "Pemakaian cukup tinggi";
    $("#statusDescription").textContent = "Daya mendekati batas simulasi yang dipilih.";
    $("#conditionValue").textContent = "Waspada";
    $("#conditionValue").style.color = "#f5d5a8";
  } else {
    banner.classList.remove("warning");
    $("#statusTitle").textContent = "Semua terkendali";
    $("#statusDescription").textContent = "Pemakaian daya masih dalam batas aman.";
    $("#conditionValue").textContent = "Normal";
    $("#conditionValue").style.color = "#d8e8ce";
  }

  document.querySelectorAll(".device-card input").forEach(input => {
    const device = devices.find(item => item.id === input.dataset.id);
    input.checked = device.on;
  });
}

function addHistory(title, detail, type = "green") {
  const item = document.createElement("div");
  item.className = "history-item";
  const dot = document.createElement("span");
  dot.className = `history-dot ${type}`;
  const content = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  const small = document.createElement("small");
  small.textContent = detail;
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  content.append(strong, small);
  item.append(dot, content, time);
  $("#historyList").prepend(item);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2300);
}

document.querySelectorAll(".capacity-btn").forEach(button => {
  button.addEventListener("click", () => {
    capacity = Number(button.dataset.capacity);
    document.querySelectorAll(".capacity-btn").forEach(btn => btn.classList.remove("active"));
    button.classList.add("active");
    updateDashboard();
    addHistory("Kapasitas simulasi diubah", `Batas daya sekarang ${formatNumber(capacity)} W`);
    showToast(`Batas simulasi diatur ke ${formatNumber(capacity)} W`);
  });
});

document.querySelectorAll(".device-card input").forEach(input => {
  input.addEventListener("change", () => {
    const device = devices.find(item => item.id === input.dataset.id);
    if (device.critical && !input.checked) {
      input.checked = true;
      showToast("Perangkat prioritas tidak dapat dimatikan dari simulasi otomatis.");
      return;
    }
    device.on = input.checked;
    updateDashboard();
    addHistory(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`, "Perubahan dilakukan melalui dashboard");
    showToast(`${device.name} ${device.on ? "dinyalakan" : "dimatikan"}`);
  });
});

$("#simulateButton").addEventListener("click", () => {
  // Beban puncak tambahan ini hanya angka virtual untuk memperagakan
  // mekanisme prioritas; bukan daya yang benar-benar diukur sensor.
  devices.forEach(device => { if (!device.critical) device.on = true; });
  let simulatedPower = totalPower() + Math.round(capacity * 0.95);
  const shed = devices.filter(device => device.on && !device.critical)
    .sort((a, b) => b.watts - a.watts);
  let cut = 0;
  while (simulatedPower > capacity && shed.length) {
    const device = shed.shift();
    device.on = false;
    simulatedPower -= device.watts;
    cut++;
    shedCount++;
    addHistory(`${device.name} diputus dalam simulasi`, "Beban nonprioritas dikurangi otomatis", "orange");
  }
  updateDashboard();
  addHistory("Uji beban puncak selesai", "Beban tambahan virtual digunakan untuk demonstrasi", "orange");
  if (cut) showToast(`${cut} perangkat nonprioritas diputus pada simulasi.`);
  else showToast("Tidak ada perangkat yang dapat diputus. Periksa kapasitas.");
});

$("#clearHistory").addEventListener("click", () => {
  $("#historyList").innerHTML = "";
  addHistory("Riwayat dibersihkan", "Belum ada aktivitas lainnya");
  showToast("Riwayat simulasi dibersihkan");
});

$("#todayDate").textContent = new Date().toLocaleDateString("id-ID", {
  weekday: "long", day: "numeric", month: "long"
});

updateDashboard();
