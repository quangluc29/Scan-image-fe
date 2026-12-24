export const APP_CONFIG = Object.freeze({
  apiBaseUrl: "http://localhost:8080",
  endpoints: Object.freeze({
    health: "/api/public/health",
    login: "/api/auth/login",
    register: "/api/auth/register",
    logout: "/api/auth/logout",
    me: "/api/auth/me",
    profile: "/api/auth/profile",
    password: "/api/auth/password",
    process: "/api/images/process",
    history: "/api/images/history",
    adminStats: "/api/admin/stats",
    adminUsers: "/api/admin/users",
    adminHistory: "/api/admin/history"
  }),
  sessionKey: "scan-image.session",
  pages: Object.freeze({
    home: "index.html",
    login: "pages/login.html",
    register: "pages/register.html",
    history: "pages/history.html",
    profile: "pages/profile.html",
    admin: "pages/admin.html"
  }),
  maxFileSizeBytes: 10 * 1024 * 1024,
  acceptedExtensions: Object.freeze(["jpg", "jpeg", "png"]),
  acceptedMimeTypes: Object.freeze(["image/jpeg", "image/png"]),
  requestTimeoutMs: 180000,
  authRequestTimeoutMs: 20000,
  healthCheckTimeoutMs: 6000,
  healthCheckIntervalMs: 30000,
  fragmentTimeoutMs: 10000,
  toastDurationMs: 5000,
  comparisonDefaultPosition: 50,
  historyPageSize: 9,
  adminPageSize: 10
});
