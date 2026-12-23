/**
 * SPLC (Smart Priority Load Control)
 * Service Layer: Koneksi Firmware ESP32-S3-CAM & Penyimpanan Log Lokal
 *
 * Access Point ESP32-S3: S-PLC-DASHBOARD
 * Base URL Firmware    : http://192.168.4.1
 * Autentikasi          : Cookie HttpOnly (splc_user) -> wajib credentials: 'include'
 */

const SPLCService = (() => {
  const API_CONFIG = {
    BASE_URL: "http://192.168.4.1",
    REQUEST_TIMEOUT_MS: 5000,
    ENDPOINTS: {
      login: "/do_login",
      register: "/register",
      logout: "/logout",
      status: "/status",
      cmd: "/cmd"
    }
  };

  const STORAGE_KEYS = {
    SESSION: "splc_session_v1",
    STATE: "splc_state_v1",
    LOGS: "splc_power_logs_v1"
  };

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Abaikan jika penyimpanan browser penuh / tidak tersedia
    }
  }

  function sanitizeUser(user) {
    return {
      username: String(user?.username || "Operator"),
      email: String(user?.email || ""),
      role: String(user?.role || "operator")
    };
  }

  function getSession() {
    const session = readJSON(STORAGE_KEYS.SESSION, null);
    if (!session || !session.user) return null;
    return session;
  }

  function clearSession() {
    try {
      localStorage.removeItem(STORAGE_KEYS.SESSION);
    } catch {
      // Abaikan
    }
  }

  function handleUnauthorized(redirectTo = "login.html") {
    clearSession();
    if (redirectTo && !window.location.pathname.endsWith(redirectTo)) {
      window.location.replace(redirectTo);
    }
  }

  function requireAuth(redirectTo = "login.html") {
    const session = getSession();
    if (!session) {
      window.location.replace(redirectTo);
      return null;
    }
    return session;
  }

  async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.REQUEST_TIMEOUT_MS);
    try {
      return await fetch(url, {
        ...options,
        credentials: "include",
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * POST http://192.168.4.1/do_login
   * Content-Type: application/x-www-form-urlencoded
   * Body: user=<username>&pass=<password>&time=<waktu_lokal>
   */
  async function loginUser({ email, username, password }) {
    const cleanUser = String(username || email || "").trim();
    const cleanPassword = String(password || "");

    if (!cleanUser || !cleanPassword) {
      return { ok: false, message: "Username dan kata sandi wajib diisi." };
    }

    const localTime = new Date().toLocaleString("id-ID", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    const formBody = new URLSearchParams({
      user: cleanUser,
      pass: cleanPassword,
      time: localTime
    });

    try {
      const res = await fetchWithTimeout(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.login}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formBody.toString()
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (res.status === 401 || !res.ok || !data.ok) {
        return {
          ok: false,
          status: res.status,
          message: data.msg || "Username atau kata sandi salah."
        };
      }

      const session = {
        user: sanitizeUser({ username: cleanUser, email: cleanUser, role: "operator" }),
        mode: "esp32",
        loginAt: new Date().toISOString()
      };
      writeJSON(STORAGE_KEYS.SESSION, session);
      return { ok: true, user: session.user, mode: "esp32" };
    } catch (err) {
      const isTimeout = err && err.name === "AbortError";
      return {
        ok: false,
        offline: true,
        message: isTimeout
          ? "Koneksi ke ESP32-S3 timeout. Pastikan terhubung ke Wi-Fi S-PLC-DASHBOARD."
          : "Tidak dapat terhubung ke http://192.168.4.1. Pastikan perangkat terhubung ke Wi-Fi S-PLC-DASHBOARD."
      };
    }
  }

  /**
   * POST http://192.168.4.1/register
   * Content-Type: application/x-www-form-urlencoded
   * Body: user=<username>&pass=<password>
   */
  async function registerUser({ username, email, password } = {}) {
    const cleanUser = String(username || email || "").trim();
    const cleanPassword = String(password || "");

    if (!cleanUser || !cleanPassword) {
      return { ok: false, message: "Username dan kata sandi wajib diisi." };
    }
    if (/[\s,]/.test(cleanUser)) {
      return { ok: false, message: "Username tidak boleh mengandung spasi atau koma." };
    }
    if (cleanPassword.length < 4) {
      return { ok: false, message: "Kata sandi minimal 4 karakter." };
    }

    const formBody = new URLSearchParams({
      user: cleanUser,
      pass: cleanPassword
    });

    try {
      const res = await fetchWithTimeout(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.register}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formBody.toString()
      });

      let data = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (res.ok && data.ok) {
        return {
          ok: true,
          message: data.msg || "Akun berhasil dibuat. Silakan masuk."
        };
      }

      return {
        ok: false,
        status: res.status,
        message: data.msg || "Pendaftaran gagal."
      };
    } catch (err) {
      const isTimeout = err && err.name === "AbortError";
      return {
        ok: false,
        offline: true,
        message: isTimeout
          ? "Koneksi ke ESP32-S3 timeout. Pastikan terhubung ke Wi-Fi S-PLC-DASHBOARD."
          : "Tidak dapat terhubung ke http://192.168.4.1. Pastikan perangkat terhubung ke Wi-Fi S-PLC-DASHBOARD."
      };
    }
  }

  /**
   * GET http://192.168.4.1/logout
   */
  async function logout(redirectTo = "login.html") {
    try {
      await fetchWithTimeout(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.logout}`, {
        method: "GET"
      });
    } catch {
      // Tetap lanjutkan logout lokal jika ESP32 sedang tidak terjangkau
    } finally {
      clearSession();
      if (redirectTo) {
        window.location.href = redirectTo;
      }
    }
  }

  /**
   * GET http://192.168.4.1/status
   */
  async function fetchStatus() {
    try {
      const res = await fetchWithTimeout(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.status}`, {
        method: "GET",
        cache: "no-store"
      });

      if (res.status === 401) {
        handleUnauthorized("login.html");
        return { ok: false, unauthorized: true, status: 401, error: "Sesi berakhir (401)." };
      }

      if (!res.ok) {
        return { ok: false, status: res.status, error: `HTTP ${res.status}` };
      }

      const data = await res.json();
      return { ok: true, data, status: res.status };
    } catch (err) {
      return {
        ok: false,
        offline: true,
        error: err && err.name === "AbortError" ? "Timeout menghubungi ESP32-S3" : "ESP32-S3 tidak terjangkau"
      };
    }
  }

  /**
   * GET http://192.168.4.1/cmd?<param>
   * Contoh param: "mode=auto", "mode=manual", "cap=18", "cap=24", "cap=36",
   *               "prio=1", "prio=2", "ch1=toggle", "ch2=toggle"
   */
  async function sendCommand(param) {
    const query = String(param || "").replace(/^\?/, "");
    if (!query) {
      return { ok: false, error: "Parameter perintah kosong." };
    }

    try {
      const res = await fetchWithTimeout(
        `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.cmd}?${query}`,
        {
          method: "GET",
          cache: "no-store"
        }
      );

      if (res.status === 401) {
        handleUnauthorized("login.html");
        return { ok: false, unauthorized: true, status: 401, error: "Sesi berakhir (401)." };
      }

      if (!res.ok) {
        return { ok: false, status: res.status, error: `Perintah gagal (HTTP ${res.status})` };
      }

      const data = await res.json();
      return { ok: true, data, status: res.status };
    } catch (err) {
      return {
        ok: false,
        offline: true,
        error: err && err.name === "AbortError" ? "Timeout mengirim perintah" : "Koneksi ke ESP32-S3 terputus"
      };
    }
  }

  function loadAppState(defaultState) {
    const saved = readJSON(STORAGE_KEYS.STATE, null);
    if (!saved) return defaultState;
    return {
      ...defaultState,
      ...saved,
      devices: Array.isArray(saved.devices) && saved.devices.length === 2
        ? saved.devices
        : defaultState.devices
    };
  }

  function saveAppState(state) {
    writeJSON(STORAGE_KEYS.STATE, state);
  }

  function getPowerLogs() {
    return readJSON(STORAGE_KEYS.LOGS, []);
  }

  function appendPowerLog(entry) {
    const logs = getPowerLogs();
    logs.unshift({
      id: Date.now(),
      title: entry.title,
      detail: entry.detail,
      type: entry.type || "green",
      time: entry.time || new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      recorded_at: new Date().toISOString()
    });
    const trimmed = logs.slice(0, 60);
    writeJSON(STORAGE_KEYS.LOGS, trimmed);
    return trimmed;
  }

  function clearPowerLogs() {
    writeJSON(STORAGE_KEYS.LOGS, []);
  }

  return {
    API_CONFIG,
    getSession,
    clearSession,
    handleUnauthorized,
    requireAuth,
    loginUser,
    registerUser,
    logout,
    fetchStatus,
    sendCommand,
    loadAppState,
    saveAppState,
    getPowerLogs,
    appendPowerLog,
    clearPowerLogs
  };
})();
