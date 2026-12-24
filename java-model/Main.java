/**
 * Program Demo Java — S-PLC (Smart Priority Load Control)
 * Mendemonstrasikan 4 Pilar PBO:
 * 1. Encapsulation  (LoadController)
 * 2. Abstraction    (LoadDevice)
 * 3. Inheritance    (PriorityLoad & NormalLoad extends LoadDevice)
 * 4. Polymorphism   (@Override handleOverload())
 */
public class Main {
    public static void main(String[] args) {
        System.out.println("==========================================");
        System.out.println("  S-PLC — Smart Priority Load Control");
        System.out.println("  (Prototipe Beban DC 12V, bukan PLN 220V)");
        System.out.println("==========================================\n");

        // Data simulasi awal: daya 40.0 W dengan batas 36.0 W (kondisi overload)
        LoadController controller = new LoadController(40.0, 36.0);

        // Tambahkan 2 channel sesuai perangkat keras ESP32-S3-CAM
        LoadDevice ch1Kipas = new PriorityLoad("Kipas DC 12V", "CH1", 3.0, true);
        LoadDevice ch2Lampu = new NormalLoad("Lampu LED DC 12V", "CH2", 3.0, true);

        controller.addDevice(ch1Kipas);
        controller.addDevice(ch2Lampu);

        // Coba sinkronisasi dari ESP32-S3; otomatis fallback ke simulasi jika offline
        controller.syncFromESP32();

        // Jalankan evaluasi overload secara polimorfik
        controller.checkOverload();
    }
}
