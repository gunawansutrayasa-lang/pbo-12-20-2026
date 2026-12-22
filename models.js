/**
 * SPLC (Smart Priority Load Control) — Model Domain (PBO / OOP)
 *
 * File ini menerapkan 4 Pilar Pemrograman Berorientasi Objek (ES6 Class):
 * 1. ENCAPSULATION (Enkapsulasi) — private class fields (#) + getter/setter terkontrol
 * 2. ABSTRACTION (Abstraksi)     — abstract base class & kontrak method + logika di SistemSPLC
 * 3. INHERITANCE (Pewarisan)     — BebanPrioritas & BebanBiasa extends PerangkatElektronik
 * 4. POLYMORPHISM (Polimorfisme) — override bolehDiputusOtomatis(), potongBeban(), getLabelStatus()
 */

/* =====================================================================
 * 1. ABSTRACTION + ENCAPSULATION: Abstract Base Class PerangkatElektronik
 * ===================================================================== */
class PerangkatElektronik {
  // [ENCAPSULATION] Private class fields — tidak dapat diakses langsung dari luar class
  #id;
  #name;
  #channel;
  #watts;
  #on;
  #hours;
  #cutOff;

  constructor({ id, name, channel, watts, on = false, hours = 0, cutOff = false }) {
    // [ABSTRACTION] Cegah instansiasi langsung pada abstract base class
    if (new.target === PerangkatElektronik) {
      throw new Error(
        "PerangkatElektronik adalah abstract class dan tidak dapat diinstansiasi langsung. Gunakan BebanPrioritas atau BebanBiasa."
      );
    }

    this.#id = String(id);
    this.#name = String(name);
    this.#channel = String(channel);
    this.#watts = Math.max(0, Number(watts) || 0);
    this.#on = Boolean(on);
    this.#hours = Math.max(0, Number(hours) || 0);
    this.#cutOff = Boolean(cutOff);
  }

  // [ENCAPSULATION] Getter publik (read-only) untuk mengakses state internal dengan aman
  get id() { return this.#id; }
  get name() { return this.#name; }
  get channel() { return this.#channel; }
  get watts() { return this.#watts; }
  get on() { return this.#on; }
  get hours() { return this.#hours; }
  get cutOff() { return this.#cutOff; }

  // [ENCAPSULATION] Method publik terkontrol untuk mengubah state perangkat
  nyalakan() {
    this.#on = true;
    this.#cutOff = false;
    return true;
  }

  matikan({ karenaCutOff = false } = {}) {
    this.#on = false;
    this.#cutOff = Boolean(karenaCutOff);
    return true;
  }

  // [ENCAPSULATION] Perhitungan daya aktif berdasarkan status nyala perangkat
  getDayaAktif() {
    return this.#on ? this.#watts : 0;
  }

  // [ABSTRACTION] Kontrak method abstrak — wajib di-override oleh subclass
  bolehDiputusOtomatis() {
    throw new Error("Method abstrak bolehDiputusOtomatis() harus diimplementasikan oleh subclass.");
  }

  potongBeban() {
    throw new Error("Method abstrak potongBeban() harus diimplementasikan oleh subclass.");
  }

  getLabelStatus() {
    if (this.#on) return { code: "active", label: "Active" };
    if (this.#cutOff) return { code: "cutoff", label: "Cut Off" };
    return { code: "inactive", label: "Inactive" };
  }

  // [ENCAPSULATION] Serialisasi state ke plain object untuk penyimpanan localStorage
  toJSON() {
    return {
      id: this.#id,
      name: this.#name,
      channel: this.#channel,
      watts: this.#watts,
      critical: !this.bolehDiputusOtomatis(),
      on: this.#on,
      hours: this.#hours,
      cutOff: this.#cutOff
    };
  }

  // Factory method: mengubah plain object (mis. dari localStorage) kembali menjadi instance subclass
  static fromJSON(data) {
    if (!data || typeof data !== "object") {
      throw new Error("Data perangkat tidak valid untuk fromJSON().");
    }
    return data.critical ? new BebanPrioritas(data) : new BebanBiasa(data);
  }
}

/* =====================================================================
 * 2. INHERITANCE + POLYMORPHISM: Subclass BebanPrioritas (Kritis)
 * ===================================================================== */
class BebanPrioritas extends PerangkatElektronik {
  constructor(config) {
    super({ ...config, on: true, cutOff: false });
  }

  // [POLYMORPHISM] Override: beban prioritas tidak boleh dimatikan/diputus otomatis
  bolehDiputusOtomatis() {
    return false;
  }

  // [POLYMORPHISM] Override: menolak pemutusan beban dan mempertahankan daya kritis
  potongBeban() {
    return {
      diputus: false,
      alasan: `${this.name} adalah beban prioritas (kritis) dan tetap dipertahankan.`
    };
  }

  // [POLYMORPHISM] Override: beban prioritas tidak mengizinkan matikan manual dari simulasi
  matikan() {
    return false;
  }

  // [POLYMORPHISM] Override: status selalu Active (Prioritas)
  getLabelStatus() {
    return { code: "active", label: "Active" };
  }
}

/* =====================================================================
 * 3. INHERITANCE + POLYMORPHISM: Subclass BebanBiasa (Non-Prioritas)
 * ===================================================================== */
class BebanBiasa extends PerangkatElektronik {
  constructor(config) {
    super(config);
  }

  // [POLYMORPHISM] Override: beban biasa boleh diputus otomatis saat overload
  bolehDiputusOtomatis() {
    return true;
  }

  // [POLYMORPHISM] Override: mematikan perangkat dan menandai status cutOff = true
  potongBeban() {
    if (!this.on) {
      return {
        diputus: false,
        alasan: `${this.name} sudah dalam keadaan mati.`
      };
    }
    this.matikan({ karenaCutOff: true });
    return {
      diputus: true,
      alasan: `${this.name} diputus otomatis untuk mengurangi beban.`
    };
  }

  // [POLYMORPHISM] Override: status Active / Cut Off / Inactive sesuai state
  getLabelStatus() {
    if (this.on) return { code: "active", label: "Active" };
    if (this.cutOff) return { code: "cutoff", label: "Cut Off" };
    return { code: "inactive", label: "Inactive" };
  }
}

/* =====================================================================
 * 4. ENCAPSULATION + KOMPOSISI: Class SumberListrik
 * ===================================================================== */
class SumberListrik {
  // [ENCAPSULATION] Private class fields untuk kapasitas & tegangan sumber
  #capacity;
  #voltage;

  constructor({ capacity = 1000, voltage = 12.1 } = {}) {
    this.#capacity = 1000;
    this.#voltage = 12.1;
    this.capacity = capacity;
    this.voltage = voltage;
  }

  get capacity() {
    return this.#capacity;
  }

  set capacity(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      throw new Error("Kapasitas daya harus berupa angka lebih dari 0.");
    }
    this.#capacity = Math.round(num);
  }

  get voltage() {
    return this.#voltage;
  }

  set voltage(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      throw new Error("Tegangan harus berupa angka lebih dari 0.");
    }
    this.#voltage = num;
  }

  hitungArus(powerWatt) {
    return (Number(powerWatt) || 0) / this.#voltage;
  }
}

/* =====================================================================
 * 5. ABSTRACTION + KOMPOSISI: Class SistemSPLC (Logika Bisnis Utama)
 * ===================================================================== */
class SistemSPLC {
  #sumber;
  #devices;
  #shedCount;
  #smartMode;

  constructor({ capacity = 1000, voltage = 12.1, devices = [], shedCount = 0, smartMode = true } = {}) {
    // [KOMPOSISI] SistemSPLC memiliki objek SumberListrik dan kumpulan PerangkatElektronik
    this.#sumber = new SumberListrik({ capacity, voltage });
    this.#devices = devices.map((item) =>
      item instanceof PerangkatElektronik ? item : PerangkatElektronik.fromJSON(item)
    );
    this.#shedCount = Math.max(0, Number(shedCount) || 0);
    this.#smartMode = Boolean(smartMode);
  }

  get sumber() { return this.#sumber; }
  get devices() { return [...this.#devices]; }
  get capacity() { return this.#sumber.capacity; }
  set capacity(value) { this.#sumber.capacity = value; }
  get voltage() { return this.#sumber.voltage; }
  get shedCount() { return this.#shedCount; }
  get smartMode() { return this.#smartMode; }
  set smartMode(value) { this.#smartMode = Boolean(value); }

  getDeviceById(id) {
    return this.#devices.find((d) => d.id === id) || null;
  }

  // [ABSTRACTION] Kalkulasi metrik daya terpusat di dalam model
  getTotalPower() {
    return this.#devices.reduce((sum, device) => sum + device.getDayaAktif(), 0);
  }

  getPriorityPower() {
    return this.#devices
      .filter((device) => !device.bolehDiputusOtomatis())
      .reduce((sum, device) => sum + device.getDayaAktif(), 0);
  }

  getRegularPower() {
    return this.#devices
      .filter((device) => device.bolehDiputusOtomatis())
      .reduce((sum, device) => sum + device.getDayaAktif(), 0);
  }

  getSparePower() {
    return Math.max(this.#sumber.capacity - this.getTotalPower(), 0);
  }

  getActiveCount() {
    return this.#devices.filter((device) => device.on).length;
  }

  getUsagePercent() {
    return (this.getTotalPower() / this.#sumber.capacity) * 100;
  }

  getCurrentAmp() {
    return this.#sumber.hitungArus(this.getTotalPower());
  }

  getStatusSistem() {
    const power = this.getTotalPower();
    const rawPercent = this.getUsagePercent();
    if (power > this.#sumber.capacity) {
      return {
        level: "danger",
        condition: "Periksa",
        symbol: "!",
        title: "Batas daya terlampaui",
        description: "Kurangi beban atau jalankan uji pengurangan beban."
      };
    }
    if (rawPercent >= 80) {
      return {
        level: "warning",
        condition: "Waspada",
        symbol: "!",
        title: "Pemakaian cukup tinggi",
        description: "Daya mendekati batas simulasi yang dipilih."
      };
    }
    return {
      level: "normal",
      condition: "Normal",
      symbol: "✓",
      title: "Semua terkendali",
      description: "Pemakaian daya masih dalam batas aman."
    };
  }

  getDistribusiEnergi() {
    const total = this.getTotalPower();
    const priorityWatt = this.getPriorityPower();
    const regularMainWatt = this.#devices
      .filter((d) => d.bolehDiputusOtomatis() && d.id !== "lampu2")
      .reduce((sum, d) => sum + d.getDayaAktif(), 0);
    const otherWatt = this.#devices
      .filter((d) => d.bolehDiputusOtomatis() && d.id === "lampu2")
      .reduce((sum, d) => sum + d.getDayaAktif(), 0);

    const safeTotal = Math.max(total, 1);
    return {
      total,
      priorityFrac: total ? priorityWatt / safeTotal : 0,
      regularFrac: total ? regularMainWatt / safeTotal : 0,
      otherFrac: total ? otherWatt / safeTotal : 0
    };
  }

  // [POLYMORPHISM] Menjalankan load shedding dengan memanggil kontrak method pada setiap objek
  // tanpa percabangan manual if (device.critical)
  jalankanPenguranganBeban() {
    if (!this.#smartMode) {
      return {
        dibatalkan: true,
        cut: 0,
        diputus: [],
        pesan: "Aktifkan Smart Load Control terlebih dahulu untuk auto-cut."
      };
    }

    // Nyalakan semua beban yang dapat dikendalikan untuk simulasi beban puncak
    this.#devices.forEach((device) => {
      if (device.bolehDiputusOtomatis()) {
        device.nyalakan();
      }
    });

    let simulatedPower = this.getTotalPower() + Math.round(this.#sumber.capacity * 0.95);
    const kandidat = [...this.#devices]
      .filter((device) => device.on && device.bolehDiputusOtomatis())
      .sort((a, b) => b.watts - a.watts);

    const diputus = [];
    while (simulatedPower > this.#sumber.capacity && kandidat.length) {
      const device = kandidat.shift();
      const hasil = device.potongBeban(); // Pemanggilan polimorfik
      if (hasil.diputus) {
        simulatedPower -= device.watts;
        this.#shedCount++;
        diputus.push({ device, hasil });
      }
    }

    return {
      dibatalkan: false,
      cut: diputus.length,
      diputus,
      pesan: diputus.length
        ? `${diputus.length} perangkat non-prioritas diputus otomatis.`
        : "Tidak ada perangkat yang dapat diputus. Periksa kapasitas."
    };
  }

  reset(defaultDevices) {
    this.#sumber.capacity = 1000;
    this.#shedCount = 0;
    this.#smartMode = true;
    this.#devices = defaultDevices.map((item) => PerangkatElektronik.fromJSON(item));
  }

  // [ENCAPSULATION] Serialisasi penuh untuk disimpan ke localStorage via SPLCService
  toJSON() {
    return {
      capacity: this.#sumber.capacity,
      shedCount: this.#shedCount,
      smartMode: this.#smartMode,
      devices: this.#devices.map((device) => device.toJSON())
    };
  }
}

// Export opsional agar mudah diuji dengan Node.js tanpa memengaruhi browser global
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    PerangkatElektronik,
    BebanPrioritas,
    BebanBiasa,
    SumberListrik,
    SistemSPLC
  };
}
