import { APP_CONFIG } from "../config/app-config.js";
import { requestBlob, requestData, requestJson } from "./http.js";
import { downloadBlob } from "../utils/file-utils.js";

export { ApiError, getFriendlyApiError } from "./http.js";

export async function processImage(file, { signal = null, options = null } = {}) {
  if (!(file instanceof File)) {
    throw new Error("Vui lòng chọn ảnh tài liệu trước khi xử lý.");
  }

  const formData = new FormData();
  formData.append("image", file, file.name);

  const mode = ["REAL_ESRGAN", "HYBRID"].includes(options?.mode) ? options.mode : "OPENCV";
  formData.append("mode", mode);

  if (mode === "REAL_ESRGAN" || mode === "HYBRID") {
    const model = options?.model === "general-x4v3" ? "general-x4v3" : "x4plus";
    formData.append("model", model);
    formData.append("outscale", String(options?.outscale ?? 2));
    formData.append("tile", String(options?.tile ?? 512));

    if (
      model === "general-x4v3" &&
      options?.denoiseStrength !== undefined &&
      options?.denoiseStrength !== null
    ) {
      formData.append("denoiseStrength", String(options.denoiseStrength));
    }
  }

  return requestData(APP_CONFIG.endpoints.process, {
    method: "POST",
    body: formData,
    signal
  });
}

function historyPath(historyId, kind) {
  const suffix = kind === "original" ? "original" : "result";
  return `${APP_CONFIG.endpoints.history}/${encodeURIComponent(historyId)}/${suffix}`;
}

/**
 * Tải ảnh đã lưu qua endpoint có xác thực và trả về object URL để hiển thị.
 */
export async function fetchHistoryImageUrl(historyId, kind, { signal = null } = {}) {
  const { blob } = await requestBlob(historyPath(historyId, kind), { signal });
  return URL.createObjectURL(blob);
}

export async function downloadHistoryImage(historyId, kind, fallbackName = "scan-image.png") {
  const { blob, filename } = await requestBlob(historyPath(historyId, kind));
  downloadBlob(blob, filename || fallbackName);
}

export async function fetchHistoryPage({ page = 0, size = APP_CONFIG.historyPageSize, signal = null } = {}) {
  return requestData(
    `${APP_CONFIG.endpoints.history}?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`,
    { signal }
  );
}

export async function fetchHistoryItem(historyId, { signal = null } = {}) {
  return requestData(`${APP_CONFIG.endpoints.history}/${encodeURIComponent(historyId)}`, { signal });
}

export async function deleteHistoryItem(historyId) {
  return requestData(`${APP_CONFIG.endpoints.history}/${encodeURIComponent(historyId)}`, {
    method: "DELETE"
  });
}

export async function fetchAdminStats() {
  return requestData(APP_CONFIG.endpoints.adminStats);
}

export async function fetchAdminUsers({ page = 0, size = APP_CONFIG.adminPageSize, query = "", signal = null } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size)
  });

  if (query?.trim()) {
    params.set("q", query.trim());
  }

  return requestData(`${APP_CONFIG.endpoints.adminUsers}?${params.toString()}`, { signal });
}

export async function updateUserStatus(userId, enabled) {
  return requestData(`${APP_CONFIG.endpoints.adminUsers}/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled })
  });
}

export async function updateUserRole(userId, role) {
  return requestData(`${APP_CONFIG.endpoints.adminUsers}/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role })
  });
}

export async function fetchAdminHistory({ page = 0, size = APP_CONFIG.adminPageSize, signal = null } = {}) {
  return requestData(
    `${APP_CONFIG.endpoints.adminHistory}?page=${encodeURIComponent(page)}&size=${encodeURIComponent(size)}`,
    { signal }
  );
}

export async function deleteAdminHistory(historyId) {
  return requestData(`${APP_CONFIG.endpoints.adminHistory}/${encodeURIComponent(historyId)}`, {
    method: "DELETE"
  });
}

export async function checkHealth() {
  const payload = await requestJson(APP_CONFIG.endpoints.health, {
    auth: false,
    timeoutMs: APP_CONFIG.healthCheckTimeoutMs
  });

  return payload?.success === true;
}
