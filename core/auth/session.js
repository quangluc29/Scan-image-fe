import { APP_CONFIG } from "../config/app-config.js";

/**
 * Quản lý phiên đăng nhập phía client.
 *
 * Token được lưu trong localStorage và gửi kèm mọi request qua header
 * Authorization. Backend là nơi quyết định token còn hiệu lực hay không.
 */

function readSession() {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.sessionKey);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed.token !== "string" ||
      !parsed.token ||
      !parsed.user ||
      typeof parsed.user !== "object"
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function writeSession(session) {
  window.localStorage.setItem(APP_CONFIG.sessionKey, JSON.stringify(session));
  return session;
}

export function resolveUrl(path) {
  return new URL(path, document.baseURI).href;
}

export function getSession() {
  return readSession();
}

export function getToken() {
  return readSession()?.token ?? null;
}

export function getCurrentUser() {
  return readSession()?.user ?? null;
}

export function isAuthenticated() {
  return Boolean(getToken());
}

export function isAdmin() {
  return readSession()?.user?.role === "ADMIN";
}

export function saveSession({ token, user }) {
  if (!token || !user) {
    throw new Error("Phiên đăng nhập không hợp lệ.");
  }

  return writeSession({ token, user, savedAt: Date.now() });
}

export function updateSessionUser(user) {
  const session = readSession();

  if (!session || !user) {
    return null;
  }

  return writeSession({ ...session, user, savedAt: Date.now() });
}

export function clearSession() {
  window.localStorage.removeItem(APP_CONFIG.sessionKey);
}

export function loginUrl(next = null) {
  const url = new URL(APP_CONFIG.pages.login, document.baseURI);

  if (next) {
    url.searchParams.set("next", next);
  }

  return url.href;
}

export function homeUrl() {
  return resolveUrl(APP_CONFIG.pages.home);
}

/**
 * Chỉ chấp nhận đường dẫn quay lại cùng origin và không phải trang đăng nhập.
 */
export function safeNextUrl(next) {
  if (!next) {
    return homeUrl();
  }

  try {
    const url = new URL(next, window.location.href);

    if (url.origin !== window.location.origin) {
      return homeUrl();
    }

    if (/\/(login|register)\.html$/i.test(url.pathname)) {
      return homeUrl();
    }

    return url.href;
  } catch {
    return homeUrl();
  }
}

export function redirectToLogin() {
  window.location.replace(loginUrl(window.location.href));
}

export function redirectToHome() {
  window.location.replace(homeUrl());
}

/**
 * Đảm bảo người dùng đã đăng nhập (và có quyền ADMIN nếu yêu cầu).
 * Trả về phiên hiện tại hoặc null sau khi đã chuyển hướng.
 */
export function requireAuth({ admin = false } = {}) {
  const session = readSession();

  if (!session) {
    redirectToLogin();
    return null;
  }

  if (admin && session.user.role !== "ADMIN") {
    redirectToHome();
    return null;
  }

  return session;
}

/**
 * Dùng cho trang đăng nhập/đăng ký: nếu đã có phiên thì về trang chủ.
 */
export function redirectIfAuthenticated() {
  if (!readSession()) {
    return false;
  }

  window.location.replace(
    safeNextUrl(new URLSearchParams(window.location.search).get("next"))
  );
  return true;
}
