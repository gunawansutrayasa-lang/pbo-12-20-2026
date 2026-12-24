import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pilar 01 — Encapsulation
 * Menyimpan parameter daya, batas simulasi, tegangan, arus, status koneksi ESP32-S3,
 * dan daftar beban sebagai atribut private dengan akses getter/setter terkontrol.
 */
public class LoadController {
    private static final String ESP32_STATUS_URL = "http://192.168.4.1/status";

    private double powerWatt;
    private double limitWatt;
    private double voltage;
    private double current;
    private boolean connectedToEsp32;
    private final List<LoadDevice> devices;

    public LoadController(double powerWatt, double limitWatt) {
        this.devices = new ArrayList<>();
        this.voltage = 12.0;
        this.current = 0.0;
        this.connectedToEsp32 = false;
        setLimitWatt(limitWatt);
        setPower(powerWatt);
    }

    // --- Getter & Setter Terkontrol (Encapsulation) ---

    public double getPower() {
        return powerWatt;
    }

    public void setPower(double powerWatt) {
        if (powerWatt < 0) {
            throw new IllegalArgumentException("Daya tidak boleh negatif.");
        }
        this.powerWatt = powerWatt;
        if (this.voltage > 0) {
            this.current = this.powerWatt / this.voltage;
        }
    }

    public double getLimitWatt() {
        return limitWatt;
    }

    public void setLimitWatt(double limitWatt) {
        if (limitWatt <= 0) {
            throw new IllegalArgumentException("Batas daya simulasi harus lebih dari 0 Watt.");
        }
        this.limitWatt = limitWatt;
    }

    public double getVoltage() {
        return voltage;
    }

    public void setVoltage(double voltage) {
        if (voltage < 0) {
            throw new IllegalArgumentException("Tegangan tidak boleh negatif.");
        }
        this.voltage = voltage;
    }

    public double getCurrent() {
        return current;
    }

    public void setCurrent(double current) {
        if (current < 0) {
            throw new IllegalArgumentException("Arus tidak boleh negatif.");
        }
        this.current = current;
    }

    public boolean isConnectedToEsp32() {
        return connectedToEsp32;
    }

    public List<LoadDevice> getDevices() {
        return Collections.unmodifiableList(devices);
    }

    public void addDevice(LoadDevice device) {
        if (device == null) {
            throw new IllegalArgumentException("Perangkat tidak boleh null.");
        }
        this.devices.add(device);
    }

    /**
     * Sinkronisasi data aktual dari firmware ESP32-S3-CAM (http://192.168.4.1/status)
     * menggunakan java.net.http.HttpClient bawaan Java tanpa library eksternal.
     * Jika ESP32-S3 tidak terhubung, otomatis fallback ke data simulasi tanpa error.
     */
    public void syncFromESP32() {
        System.out.println("Menghubungkan ke ESP32-S3 (" + ESP32_STATUS_URL + ")...");
        try {
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(2))
                    .build();

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(ESP32_STATUS_URL))
                    .timeout(Duration.ofSeconds(2))
                    .GET()
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 200 && response.body() != null && !response.body().isBlank()) {
                String json = response.body();

                Double parsedPower = parseJsonDouble(json, "power");
                Double parsedCap = parseJsonDouble(json, "cap");
                Double parsedVoltage = parseJsonDouble(json, "voltage");
                Double parsedCurrent = parseJsonDouble(json, "current");
                Boolean parsedCh1 = parseJsonBoolean(json, "ch1");
                Boolean parsedCh2 = parseJsonBoolean(json, "ch2");

                if (parsedVoltage != null && parsedVoltage >= 0) setVoltage(parsedVoltage);
                if (parsedCap != null && parsedCap > 0) setLimitWatt(parsedCap);
                if (parsedPower != null && parsedPower >= 0) setPower(parsedPower);
                if (parsedCurrent != null && parsedCurrent >= 0) setCurrent(parsedCurrent);

                if (parsedCh1 != null) updateDeviceByChannel("CH1", parsedCh1);
                if (parsedCh2 != null) updateDeviceByChannel("CH2", parsedCh2);

                this.connectedToEsp32 = true;
                System.out.println("Berhasil sinkronisasi data aktual dari ESP32-S3.");
                return;
            }

            this.connectedToEsp32 = false;
            System.out.println("Respons ESP32-S3 tidak valid (HTTP " + response.statusCode()
                    + "). Fallback ke data simulasi.");
        } catch (Exception e) {
            this.connectedToEsp32 = false;
            System.out.println("ESP32-S3 tidak terhubung (" + e.getClass().getSimpleName()
                    + "). Auto-fallback ke data simulasi lokal.");
        }
    }

    /**
     * Memeriksa apakah daya melebihi batas simulasi dan menjalankan
     * handleOverload() secara polimorfik pada setiap LoadDevice.
     */
    public void checkOverload() {
        System.out.printf("%n=== STATUS SISTEM S-PLC (%s) ===%n",
                connectedToEsp32 ? "LIVE ESP32-S3" : "SIMULASI LOKAL");
        System.out.printf("Tegangan      : %.2f V (DC)%n", voltage);
        System.out.printf("Arus          : %.2f A%n", current);
        System.out.printf("Daya          : %.1f W%n", powerWatt);
        System.out.printf("Batas Daya    : %.1f W%n", limitWatt);

        if (powerWatt > limitWatt) {
            System.out.println("\n[PERINGATAN] Daya melebihi batas! Menjalankan manajemen prioritas beban:");
            for (LoadDevice device : devices) {
                device.handleOverload();
            }
        } else {
            System.out.println("\n[AMAN] Daya masih dalam batas normal. Semua beban dipertahankan.");
        }

        System.out.println("\nKondisi Akhir Perangkat:");
        for (LoadDevice device : devices) {
            System.out.println("  - " + device);
        }
    }

    private void updateDeviceByChannel(String channel, boolean isOn) {
        for (LoadDevice device : devices) {
            if (device.getChannel().equalsIgnoreCase(channel)) {
                if (isOn) {
                    device.turnOn();
                } else {
                    device.turnOff();
                }
            }
        }
    }

    private static Double parseJsonDouble(String json, String key) {
        Pattern pattern = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)");
        Matcher matcher = pattern.matcher(json);
        if (matcher.find()) {
            try {
                return Double.parseDouble(matcher.group(1));
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static Boolean parseJsonBoolean(String json, String key) {
        Pattern pattern = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*(true|false)");
        Matcher matcher = pattern.matcher(json);
        if (matcher.find()) {
            return Boolean.parseBoolean(matcher.group(1));
        }
        return null;
    }
}
