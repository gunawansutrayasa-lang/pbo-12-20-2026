/**
 * Pilar 03 — Inheritance (extends LoadDevice)
 * Pilar 04 — Polymorphism (@Override handleOverload)
 *
 * Merepresentasikan beban normal / nonprioritas (contoh: CH2 Lampu LED DC 12V)
 * yang akan otomatis diputus (OFF) saat terjadi overload jika sedang menyala.
 */
public class NormalLoad extends LoadDevice {

    public NormalLoad(String name, String channel, double watts, boolean isOn) {
        super(name, channel, watts, isOn);
    }

    @Override
    public void handleOverload() {
        if (this.isOn) {
            turnOff();
            System.out.println("  [NORMAL]    " + name + " (" + channel + ") -> DIPUTUS OTOMATIS (OFF)");
        } else {
            System.out.println("  [NORMAL]    " + name + " (" + channel + ") -> Sudah dalam keadaan OFF");
        }
    }
}
