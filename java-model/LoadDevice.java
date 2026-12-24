/**
 * Pilar 02 — Abstraction
 * Kelas abstrak dasar untuk semua perangkat beban listrik pada sistem S-PLC.
 * Menyederhanakan struktur dan mendefinisikan kontrak perilaku saat overload.
 */
public abstract class LoadDevice {
    protected String name;
    protected String channel;
    protected double watts;
    protected boolean isOn;

    public LoadDevice(String name, String channel, double watts, boolean isOn) {
        this.name = name;
        this.channel = channel;
        this.watts = Math.max(0.0, watts);
        this.isOn = isOn;
    }

    public String getName() {
        return name;
    }

    public String getChannel() {
        return channel;
    }

    public double getWatts() {
        return watts;
    }

    public boolean isOn() {
        return isOn;
    }

    public void turnOn() {
        this.isOn = true;
    }

    public void turnOff() {
        this.isOn = false;
    }

    /**
     * Method abstrak yang wajib di-override oleh setiap subclass
     * untuk menentukan respons perangkat saat daya mendekati/melebihi batas.
     */
    public abstract void handleOverload();

    @Override
    public String toString() {
        return String.format("%s (%s) — %.1f W [%s]",
                name, channel, watts, isOn ? "ON" : "OFF");
    }
}
