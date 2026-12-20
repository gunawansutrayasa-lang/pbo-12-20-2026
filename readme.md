# Smart Load Balancer — Dashboard Prototype

Dashboard web responsif dengan fokus penggunaan melalui HP. Saat ini seluruh data masih simulasi di browser.

## Cara menjalankan di VS Code

1. Ekstrak folder `smart-load-balancer-dashboard`.
2. Buka folder tersebut melalui VS Code.
3. Buka `index.html` di browser. Cara termudah: pasang ekstensi **Live Server** di VS Code, klik kanan `index.html`, lalu pilih **Open with Live Server**.
4. Coba ubah kapasitas, nyalakan/matikan perangkat, dan tekan tombol **Uji pengurangan beban**.

## Isi folder

- `index.html` — struktur halaman.
- `style.css` — tampilan dan responsivitas.
- `app.js` — data simulasi dan interaksi.

## Catatan integrasi ESP32-S3

Versi ini belum mengirim atau menerima data dari ESP32-S3. Nanti `app.js` perlu dihubungkan ke endpoint/API atau WebSocket yang disediakan ESP32. Data daya aktual dari INA219 harus dibedakan dari kapasitas virtual/simulasi. Jangan gunakan dashboard prototype ini untuk mengendalikan instalasi listrik PLN atau beban AC 220V.
