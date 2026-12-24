import { APP_CONFIG } from "../config/app-config.js";
import { requestData, requestJson } from "./http.js";
import {
  clearSession,
  getToken,
  saveSession,
  updateSessionUser
} from "../auth/session.js";

const JSON_HEADERS = Object.freeze({ "Content-Type": "application/json" });

function requireAuthPayload(data) {
  if (!data?.token || !data?.user) {
    throw new Error("Phản hồi xác thực từ máy chủ không hợp lệ.");
  }

  return saveSession({ token: data.token, user: data.user });
}

export async function login({ usernameOrEmail, password }) {
  const data = await requestData(APP_CONFIG.endpoints.login, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ usernameOrEmail, password }),
    auth: false,
    timeoutMs: APP_CONFIG.authRequestTimeoutMs
  });

  return requireAuthPayload(data);
}

export async function register({ username, email, password, displayName }) {
  const data = await requestData(APP_CONFIG.endpoints.register, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ username, email, password, displayName }),
    auth: false,
    timeoutMs: APP_CONFIG.authRequestTimeoutMs
  });

  return requireAuthPayload(data);
}

export async function logout() {
  const hadToken = Boolean(getToken());

  try {
    if (hadToken) {
      await requestJson(APP_CONFIG.endpoints.logout, {
        method: "POST",
        timeoutMs: APP_CONFIG.authRequestTimeoutMs
      });
    }
  } catch (error) {
    // Token có thể đã hết hạn hoặc máy chủ tạm thời không phản hồi.
    // Dù vậy vẫn phải xóa phiên phía client.
    console.warn("Không thể thu hồi token trên máy chủ:", error?.message || error);
  } finally {
    clearSession();
  }
}

export async function fetchCurrentUser() {
  const user = await requestData(APP_CONFIG.endpoints.me, {
    timeoutMs: APP_CONFIG.authRequestTimeoutMs
  });

  updateSessionUser(user);
  return user;
}

export async function updateProfile({ email, displayName }) {
  const user = await requestData(APP_CONFIG.endpoints.profile, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ email, displayName }),
    timeoutMs: APP_CONFIG.authRequestTimeoutMs
  });

  updateSessionUser(user);
  return user;
}

export async function changePassword({ currentPassword, newPassword, confirmPassword }) {
  return requestData(APP_CONFIG.endpoints.password, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    timeoutMs: APP_CONFIG.authRequestTimeoutMs
  });
}
