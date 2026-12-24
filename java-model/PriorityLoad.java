/**
 * Pilar 03 — Inheritance (extends LoadDevice)
 * Pilar 04 — Polymorphism (@Override handleOverload)
 *
 * Merepresentasikan beban prioritas (contoh: CH1 Kipas DC 12V)
 * yang tetap dipertahankan aktif (ON) saat terjadi overload.
 */
public class PriorityLoad extends LoadDevice {

    public PriorityLoad(String name, String channel, double watts, boolean isOn) {
        super(name, channel, watts, isOn);
    }

    @Override
    public void handleOverload() {
        // Beban prioritas dipertahankan tetap aktif saat overload
        if (!this.isOn) {
            turnOn();
        }
        System.out.println("  [PRIORITAS] " + name + " (" + channel + ") -> TETAP AKTIF (ON)");
    }
}
