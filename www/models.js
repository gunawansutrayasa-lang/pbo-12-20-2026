/**
 * SPLC (Smart Priority Load Control) — Model Domain (PBO / OOP)
 *
 * File ini menerapkan 4 Pilar Pemrograman Berorientasi Objek (ES6 Class):
 * 1. ENCAPSULATION (Enkapsulasi) — private class fields (#) + getter/setter terkontrol
 * 2. ABSTRACTION (Abstraksi)     — abstract base class & kontrak method + logika di SistemSPLC
 * 3. INHERITANCE (Pewarisan)     — BebanPrioritas & BebanBiasa extends PerangkatElektronik
 * 4. POLYMORPHISM (Polimorfisme) — override bolehDiputusOtomatis(), potongBeban(), getLabelStatus()
 *
 * Disinkronkan dengan firmware ESP32-S3-CAM (2 Channel):
 * - CH1: Kipas DC 12V
 * - CH2: Lampu LED DC 12V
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

  // Sinkronisasi state langsung dari respons /status firmware ESP32-S3
  sinkronisasiDariHardware(isOn, { cutOff = false } = {}) {
    this.#on = Boolean(isOn);
    this.#cutOff = this.#on ? false : Boolean(cutOff);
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

  // Factory method: mengubah plain object kembali menjadi instance subclass
  static fromJSON(data) {
    if (!data || typeof data !== "object") {
      throw new Error("Data perangkat tidak valid untuk fromJSON().");
    }
    return data.critical ? new BebanPrioritas(data) : new BebanBiasa(data);
  }
}

/* =====================================================================
 * 2. INHERITANCE + POLYMORPHISM: Subclass BebanPrioritas (Utama)
 * ===================================================================== */
class BebanPrioritas extends PerangkatElektronik {
  constructor(config) {
    super(config);
  }

  // [POLYMORPHISM] Override: beban prioritas dipertahankan saat overload
  bolehDiputusOtomatis() {
    return false;
  }

  // [POLYMORPHISM] Override: menolak pemutusan beban otomatis
  potongBeban() {
    return {
      diputus: false,
      alasan: `${this.name} adalah beban prioritas utama dan tetap dipertahankan.`
    };
  }

  // [POLYMORPHISM] Override: status tampilan
  getLabelStatus() {
    if (this.on) return { code: "active", label: "Active" };
    return { code: "inactive", label: "Inactive" };
  }
}

/* =====================================================================
 * 3. INHERITANCE + POLYMORPHISM: Subclass BebanBiasa (Sekunder)
 * ===================================================================== */
class BebanBiasa extends PerangkatElektronik {
  constructor(config) {
    super(config);
  }

  // [POLYMORPHISM] Override: beban sekunder boleh diputus otomatis saat overload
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
  // [ENCAPSULATION] Private class fields untuk kapasitas, tegangan, arus, dan daya aktual
  #capacity;
  #voltage;
  #current;
  #power;
  #remainPercent;

  constructor({ capacity = 36, voltage = 12.0, current = 0.0, power = 0.0, remainPercent = 100 } = {}) {
    this.#capacity = 36;
    this.#voltage = 12.0;
    this.#current = 0.0;
    this.#power = 0.0;
    this.#remainPercent = 100;
    this.capacity = capacity;
    this.voltage = voltage;
    this.#current = Math.max(0, Number(current) || 0);
    this.#power = Math.max(0, Number(power) || 0);
    this.#remainPercent = Math.max(0, Math.min(100, Number(remainPercent) || 0));
  }

  get capacity() { return this.#capacity; }
  set capacity(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      throw new Error("Kapasitas daya harus berupa angka lebih dari 0.");
    }
    this.#capacity = Math.round(num);
  }

  get voltage() { return this.#voltage; }
  set voltage(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) {
      throw new Error("Tegangan tidak boleh negatif.");
    }
    this.#voltage = num;
  }

  get current() { return this.#current; }
  get power() { return this.#power; }
  get remainPercent() { return this.#remainPercent; }

  updateTelemetry({ voltage, current, power, remain, cap }) {
    if (Number.isFinite(Number(cap)) && Number(cap) > 0) this.#capacity = Math.round(Number(cap));
    if (Number.isFinite(Number(voltage)) && Number(voltage) >= 0) this.#voltage = Number(voltage);
    if (Number.isFinite(Number(current)) && Number(current) >= 0) this.#current = Number(current);
    if (Number.isFinite(Number(power)) && Number(power) >= 0) this.#power = Number(power);
    if (Number.isFinite(Number(remain))) {
      this.#remainPercent = Math.max(0, Math.min(100, Number(remain)));
    } else {
      this.#remainPercent = Math.max(0, Math.min(100, 100 - (this.#power / this.#capacity) * 100));
    }
  }

  hitungArus(powerWatt) {
    if (this.#voltage <= 0) return 0;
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
  #prio1;
  #hasTelemetry;

  constructor({
    capacity = 36,
    voltage = 12.0,
    devices = [],
    shedCount = 0,
    smartMode = true,
    prio1 = true
  } = {}) {
    // [KOMPOSISI] SistemSPLC memiliki objek SumberListrik dan kumpulan PerangkatElektronik (CH1 & CH2)
    this.#sumber = new SumberListrik({ capacity, voltage });
    this.#prio1 = Boolean(prio1);
    this.#devices = devices.map((item) =>
      item instanceof PerangkatElektronik ? item : PerangkatElektronik.fromJSON(item)
    );
    this.#shedCount = Math.max(0, Number(shedCount) || 0);
    this.#smartMode = Boolean(smartMode);
    this.#hasTelemetry = false;
  }

  get sumber() { return this.#sumber; }
  get devices() { return [...this.#devices]; }
  get capacity() { return this.#sumber.capacity; }
  set capacity(value) { this.#sumber.capacity = value; }
  get voltage() { return this.#sumber.voltage; }
  get shedCount() { return this.#shedCount; }
  get smartMode() { return this.#smartMode; }
  set smartMode(value) { this.#smartMode = Boolean(value); }
  get prio1() { return this.#prio1; }
  get hasTelemetry() { return this.#hasTelemetry; }

  getDeviceById(id) {
    return this.#devices.find((d) => d.id === id) || null;
  }

  // Terapkan urutan prioritas CH1 > CH2 (prio1=true) atau CH2 > CH1 (prio1=false)
  setPriority(prio1) {
    this.#prio1 = Boolean(prio1);
    this.#devices = this.#devices.map((device) => {
      const isPrimary = (device.id === "ch1" && this.#prio1) || (device.id === "ch2" && !this.#prio1);
      const data = {
        id: device.id,
        name: device.name,
        channel: device.channel,
        watts: device.watts,
        on: device.on,
        hours: device.hours,
        cutOff: device.cutOff
      };
      return isPrimary ? new BebanPrioritas(data) : new BebanBiasa(data);
    });
  }

  /**
   * Terapkan JSON dari endpoint ESP32-S3:
   * { voltage, current, power, remain, cap, auto, prio1, ch1, ch2 }
   */
  applyHardwareStatus(payload) {
    if (!payload || typeof payload !== "object") return;

    this.#hasTelemetry = true;
    this.#sumber.updateTelemetry({
      voltage: payload.voltage,
      current: payload.current,
      power: payload.power,
      remain: payload.remain,
      cap: payload.cap
    });

    if (typeof payload.auto === "boolean") {
      this.#smartMode = payload.auto;
    }

    if (typeof payload.prio1 === "boolean") {
      this.setPriority(payload.prio1);
    }

    const ch1 = this.getDeviceById("ch1");
    const ch2 = this.getDeviceById("ch2");

    const isAutoOverload = this.#smartMode && this.getUsagePercent() >= 90;
    if (ch1 && typeof payload.ch1 === "boolean") {
      ch1.sinkronisasiDariHardware(payload.ch1, { cutOff: !payload.ch1 && isAutoOverload && ch1.bolehDiputusOtomatis() });
    }
    if (ch2 && typeof payload.ch2 === "boolean") {
      ch2.sinkronisasiDariHardware(payload.ch2, { cutOff: !payload.ch2 && isAutoOverload && ch2.bolehDiputusOtomatis() });
    }
  }

  // [ABSTRACTION] Kalkulasi metrik daya terpusat (prioritaskan telemetri aktual ESP32)
  getTotalPower() {
    if (this.#hasTelemetry) return this.#sumber.power;
    return this.#devices.reduce((sum, device) => sum + device.getDayaAktif(), 0);
  }

  getPriorityPower() {
    if (this.#hasTelemetry) {
      const primary = this.#devices.find((d) => !d.bolehDiputusOtomatis());
      const secondary = this.#devices.find((d) => d.bolehDiputusOtomatis());
      if (primary && !primary.on) return 0;
      if (primary && primary.on && (!secondary || !secondary.on)) return this.getTotalPower();
      const totalEst = this.#devices.reduce((s, d) => s + (d.on ? d.watts : 0), 0);
      return totalEst > 0 ? (this.getTotalPower() * (primary ? primary.watts : 0)) / totalEst : 0;
    }
    return this.#devices
      .filter((device) => !device.bolehDiputusOtomatis())
      .reduce((sum, device) => sum + device.getDayaAktif(), 0);
  }

  getRegularPower() {
    return Math.max(0, this.getTotalPower() - this.getPriorityPower());
  }

  getSparePower() {
    return Math.max(this.#sumber.capacity - this.getTotalPower(), 0);
  }

  getActiveCount() {
    return this.#devices.filter((device) => device.on).length;
  }

  getUsagePercent() {
    if (this.#sumber.capacity <= 0) return 0;
    return (this.getTotalPower() / this.#sumber.capacity) * 100;
  }

  getCurrentAmp() {
    if (this.#hasTelemetry) return this.#sumber.current;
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
        description: "Beban melebihi kapasitas maksimum ESP32-S3."
      };
    }
    if (rawPercent >= 80) {
      return {
        level: "warning",
        condition: "Waspada",
        symbol: "!",
        title: "Pemakaian cukup tinggi",
        description: "Daya mendekati batas kapasitas yang dipilih."
      };
    }
    return {
      level: "normal",
      condition: "Normal",
      symbol: "✓",
      title: "Semua terkendali",
      description: this.#smartMode
        ? "Mode AUTO aktif — proteksi prioritas siap."
        : "Mode MANUAL aktif — CH1 & CH2 dapat dikontrol langsung."
    };
  }

  getDistribusiEnergi() {
    const total = this.getTotalPower();
    const priorityWatt = this.getPriorityPower();
    const regularWatt = this.getRegularPower();
    const safeTotal = Math.max(total, 1);
    return {
      total,
      priorityFrac: total ? priorityWatt / safeTotal : 0,
      regularFrac: total ? regularWatt / safeTotal : 0,
      otherFrac: 0
    };
  }

  // [POLYMORPHISM] Fallback load shedding lokal jika diperlukan pengujian model OOP
  jalankanPenguranganBeban() {
    if (!this.#smartMode) {
      return {
        dibatalkan: true,
        cut: 0,
        diputus: [],
        pesan: "Aktifkan Mode AUTO terlebih dahulu untuk pemutusan beban otomatis."
      };
    }

    const diputus = [];
    const kandidat = [...this.#devices]
      .filter((device) => device.on && device.bolehDiputusOtomatis())
      .sort((a, b) => b.watts - a.watts);

    if (kandidat.length) {
      const device = kandidat.shift();
      const hasil = device.potongBeban();
      if (hasil.diputus) {
        this.#shedCount++;
        diputus.push({ device, hasil });
      }
    }

    return {
      dibatalkan: false,
      cut: diputus.length,
      diputus,
      pesan: diputus.length
        ? `${diputus[0].device.name} diputus otomatis.`
        : "Tidak ada beban non-prioritas aktif untuk diputus."
    };
  }

  // [ENCAPSULATION] Serialisasi penuh untuk disimpan ke localStorage via SPLCService
  toJSON() {
    return {
      capacity: this.#sumber.capacity,
      shedCount: this.#shedCount,
      smartMode: this.#smartMode,
      prio1: this.#prio1,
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
