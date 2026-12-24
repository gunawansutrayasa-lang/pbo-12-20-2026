# S-PLC (Smart Priority Load Control)

Dashboard web/PWA, aplikasi mobile (Capacitor Android), dan model Java PBO untuk prototipe sistem pemantauan serta pengendalian beban listrik **DC 12V** berbasis tingkat prioritas perangkat.

## Ringkasan Integrasi Perangkat Keras

- **Mikrokontroler**: **ESP32-S3-CAM** (mode Access Point Wi-Fi `S-PLC-DASHBOARD`, endpoint lokal `http://192.168.4.1`).
- **Sensor Daya**: **INA219** untuk pemantauan tegangan (V), arus (A), dan daya (W) aktual pada rangkaian DC.
- **Kontrol 2 Channel (MOSFET)**:
  - **CH1**: Kipas DC 12V
  - **CH2**: Lampu LED DC 12V
- **Mode Operasi**: **AUTO** (pemutusan beban otomatis saat daya mendekati/melebihi batas) dan **MANUAL** (sakelar kontrol langsung CH1 & CH2).
- **Autentikasi**: Menggunakan autentikasi berbasis cookie `HttpOnly` untuk mengamankan sesi akses dashboard.

## Arsitektur 4 Pilar PBO (OOP)

Konsep Pemrograman Berorientasi Objek diterapkan secara konsisten baik pada aplikasi web/PWA (`models.js`) maupun pada model demo Java (`java-model/`):

| Pilar PBO | Implementasi Web/PWA (`models.js`) | Implementasi Java (`java-model/`) |
| :--- | :--- | :--- |
| **01. Encapsulation** | Private class fields (`#`) serta getter/setter terkontrol pada `PerangkatElektronik`, `SumberListrik`, dan `SistemSPLC`. | Atribut `private` (`powerWatt`, `limitWatt`, `voltage`, `current`, `connectedToEsp32`, `devices`) dengan getter/setter tervalidasi pada `LoadController.java`. |
| **02. Abstraction** | `PerangkatElektronik` sebagai *abstract base class* yang mencegah instansiasi langsung dan menetapkan kontrak method abstrak. | `public abstract class LoadDevice` dengan method abstrak `handleOverload()` serta method kontrol `turnOn()` / `turnOff()`. |
| **03. Inheritance** | `BebanPrioritas` dan `BebanBiasa` mewarisi (`extends`) class `PerangkatElektronik`. | `PriorityLoad` dan `NormalLoad` mewarisi (`extends`) class `LoadDevice`. |
| **04. Polymorphism** | Override `bolehDiputusOtomatis()`, `potongBeban()`, dan `getLabelStatus()` yang memberi perilaku berbeda per jenis beban. | Override `handleOverload()` — `PriorityLoad` tetap aktif (**ON**) saat overload, sedangkan `NormalLoad` otomatis diputus (**OFF**). |

## Struktur Folder Terbaru

```text
pbo-12-20-2026/
├── index.html              # Halaman utama dashboard S-PLC
├── login.html              # Halaman autentikasi pengguna
├── style.css               # Desain responsif & tema antarmuka
├── app.js                  # Integrasi UI & komunikasi dengan ESP32-S3
├── auth-service.js         # Layanan autentikasi cookie HttpOnly
├── models.js               # Model domain PBO (JavaScript ES6 Class)
├── service-worker.js       # Service Worker PWA (splc-pwa-v2)
├── manifest.json           # Konfigurasi manifest PWA
├── capacitor.config.json   # Konfigurasi build Android (Capacitor)
├── icons/                  # Aset ikon PWA
├── database/               # Skema / file pendukung database
├── www/                    # Aset web yang disinkronkan untuk Capacitor Android
├── android/                # Project native Android (Capacitor)
└── java-model/             # Demo model 4 pilar PBO dalam bahasa Java
    ├── LoadDevice.java     # 02 Abstraction
    ├── PriorityLoad.java   # 03 Inheritance & 04 Polymorphism (CH1 Kipas DC 12V)
    ├── NormalLoad.java     # 03 Inheritance & 04 Polymorphism (CH2 Lampu LED DC 12V)
    ├── LoadController.java # 01 Encapsulation & sinkronisasi HTTP ESP32-S3
    └── Main.java           # Entry point simulasi & uji fallback ESP32-S3
```

## Cara Menjalankan

### 1. Web Dashboard / PWA (VS Code Live Server)
1. Buka folder proyek ini di **Visual Studio Code**.
2. Pastikan ekstensi **Live Server** sudah terpasang.
3. Klik kanan pada `login.html` atau `index.html`, lalu pilih **Open with Live Server**.
4. Untuk terhubung ke perangkat keras secara langsung, sambungkan perangkat ke Wi-Fi AP **`S-PLC-DASHBOARD`** (endpoint `http://192.168.4.1`).

### 2. Program Demo Java (4 Pilar PBO)
Pastikan JDK (Java 11 atau lebih baru, untuk dukungan `java.net.http.HttpClient`) sudah terpasang, lalu jalankan perintah berikut di terminal:

```bash
cd java-model && javac *.java && java Main
```

Program akan mencoba membaca JSON dari `http://192.168.4.1/status` (`power`, `cap`, `voltage`, `current`, `ch1`, `ch2`). Jika ESP32-S3 sedang mati atau tidak terhubung, program otomatis melakukan *fallback* ke data simulasi lokal (`40.0 W` terhadap batas `36.0 W`) tanpa menghasilkan error.

## Catatan Keamanan

- Prototipe **S-PLC** ini dirancang dan diuji **khusus untuk beban arus searah (DC 12V)**.
- **JANGAN** menghubungkan atau menggunakan sistem ini untuk mengendalikan instalasi listrik rumah tangga **AC 220V / PLN**.
- Sistem ini merupakan prototipe pembelajaran/simulasi dan **bukan pengganti MCB** atau perangkat proteksi kelistrikan berstandar.
