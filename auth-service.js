/**
 * SPLC (Smart Priority Load Control)
 * Service Layer: Autentikasi & Penyimpanan State (Demo Fallback via localStorage)
 *
 * Saat backend + MySQL sudah aktif, ubah API_CONFIG.USE_DEMO_MODE menjadi false
 * dan sesuaikan API_CONFIG.BASE_URL dengan endpoint server Anda.
 */

const SPLCService = (() => {
  const API_CONFIG = {
    USE_DEMO_MODE: true,
    BASE_URL: "/api",
    ENDPOINTS: {
      login: "/auth/login",
      register: "/auth/register",
      logout: "/auth/logout",
      channels: "/channels",
      powerLogs: "/power-logs"
    }
  };

  const STORAGE_KEYS = {
    USERS: "splc_users_v1",
    SESSION: "splc_session_v1",
    STATE: "splc_state_v1",
    LOGS: "splc_power_logs_v1"
  };

  const DEFAULT_DEMO_USER = {
    id: 1,
    username: "Demo Admin",
    email: "admin@splc.local",
    // Password demo disimpan dalam bentuk sederhana hanya untuk mode preview lokal.
    // Pada mode produksi wajib menggunakan hashing bcrypt/argon2 di server.
    password: "demo1234",
    role: "admin",
    created_at: new Date().toISOString()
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
    localStorage.setItem(key, JSON.stringify(value));
  }

  function ensureDemoUser() {
    const users = readJSON(STORAGE_KEYS.USERS, []);
    if (!users.length) {
      writeJSON(STORAGE_KEYS.USERS, [DEFAULT_DEMO_USER]);
      return [DEFAULT_DEMO_USER];
    }
    return users;
  }

  function sanitizeUser(user) {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role || "operator"
    };
  }

  function getSession() {
    const session = readJSON(STORAGE_KEYS.SESSION, null);
    if (!session || !session.user) return null;
    return session;
  }

  function requireAuth(redirectTo = "login.html") {
    const session = getSession();
    if (!session) {
      window.location.replace(redirectTo);
      return null;
    }
    return session;
  }

  async function loginUser({ email, password }) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPassword = String(password || "");

    if (!cleanEmail || !cleanPassword) {
      return { ok: false, message: "Email dan kata sandi wajib diisi." };
    }

    if (!API_CONFIG.USE_DEMO_MODE) {
      const res = await fetch(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.login}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
      });
      const data = await res.json();
      if (res.ok && data.user) {
        writeJSON(STORAGE_KEYS.SESSION, {
          user: sanitizeUser(data.user),
          token: data.token || null,
          mode: "api",
          loginAt: new Date().toISOString()
        });
      }
      return data;
    }

    const users = ensureDemoUser();
    const found = users.find(
      (u) =>
        (u.email.toLowerCase() === cleanEmail || u.username.toLowerCase() === cleanEmail) &&
        u.password === cleanPassword
    );

    if (!found) {
      return { ok: false, message: "Email/username atau kata sandi tidak cocok." };
    }

    const session = {
      user: sanitizeUser(found),
      mode: "demo",
      loginAt: new Date().toISOString()
    };
    writeJSON(STORAGE_KEYS.SESSION, session);
    return { ok: true, user: session.user, mode: "demo" };
  }

  async function registerUser({ username, email, password, role = "operator" }) {
    const cleanName = String(username || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPassword = String(password || "");

    if (cleanName.length < 2) {
      return { ok: false, message: "Nama pengguna minimal 2 karakter." };
    }
    if (!cleanEmail.includes("@")) {
      return { ok: false, message: "Format email tidak valid." };
    }
    if (cleanPassword.length < 6) {
      return { ok: false, message: "Kata sandi minimal 6 karakter." };
    }

    if (!API_CONFIG.USE_DEMO_MODE) {
      const res = await fetch(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.register}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanName, email: cleanEmail, password: cleanPassword, role })
      });
      return res.json();
    }

    const users = ensureDemoUser();
    const exists = users.some((u) => u.email.toLowerCase() === cleanEmail);
    if (exists) {
      return { ok: false, message: "Email sudah terdaftar. Silakan masuk." };
    }

    const newUser = {
      id: Date.now(),
      username: cleanName,
      email: cleanEmail,
      password: cleanPassword,
      role,
      created_at: new Date().toISOString()
    };
    users.push(newUser);
    writeJSON(STORAGE_KEYS.USERS, users);

    const session = {
      user: sanitizeUser(newUser),
      mode: "demo",
      loginAt: new Date().toISOString()
    };
    writeJSON(STORAGE_KEYS.SESSION, session);
    return { ok: true, user: session.user, mode: "demo" };
  }

  function logout(redirectTo = "login.html") {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    if (redirectTo) {
      window.location.href = redirectTo;
    }
  }

  function loadAppState(defaultState) {
    const saved = readJSON(STORAGE_KEYS.STATE, null);
    if (!saved) return defaultState;
    return {
      ...defaultState,
      ...saved,
      devices: Array.isArray(saved.devices) && saved.devices.length ? saved.devices : defaultState.devices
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
    DEFAULT_DEMO_USER,
    ensureDemoUser,
    getSession,
    requireAuth,
    loginUser,
    registerUser,
    logout,
    loadAppState,
    saveAppState,
    getPowerLogs,
    appendPowerLog,
    clearPowerLogs
  };
})();
