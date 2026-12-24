import { APP_CONFIG } from "../config/app-config.js";
import { clearSession, getToken, redirectToLogin } from "../auth/session.js";

export class ApiError extends Error {
  constructor(message, { status = 0, code = "API_ERROR", details = null, cause = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;

    if (cause) {
      this.cause = cause;
    }
  }
}

function statusMessage(status) {
  switch (status) {
    case 400:
      return "Dữ liệu gửi lên không hợp lệ.";
    case 401:
      return "Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy dữ liệu được yêu cầu.";
    case 405:
      return "Phương thức gửi yêu cầu không được hỗ trợ.";
    case 409:
      return "Dữ liệu đã tồn tại hoặc bị trùng lặp.";
    case 413:
      return "Ảnh vượt quá dung lượng tối đa 10 MB.";
    case 415:
      return "Định dạng ảnh không được Backend hỗ trợ.";
    case 422:
      return "Dữ liệu ảnh không hợp lệ.";
    case 503:
      return "Dịch vụ xử lý ảnh tạm thời không khả dụng. Vui lòng thử lại sau.";
    case 500:
      return "Máy chủ gặp lỗi khi xử lý yêu cầu. Vui lòng thử lại.";
    default:
      return `Yêu cầu không thành công (${status}).`;
  }
}

async function parseBody(response) {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function createAbortContext(externalSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const abortFromExternal = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", abortFromExternal, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup() {
      window.clearTimeout(timer);

      if (externalSignal) {
        externalSignal.removeEventListener("abort", abortFromExternal);
      }
    }
  };
}

async function performFetch(path, options = {}) {
  const {
    method = "GET",
    body = null,
    headers = {},
    signal = null,
    timeoutMs,
    auth = true
  } = options;

  const effectiveTimeout = timeoutMs ?? APP_CONFIG.requestTimeoutMs;
  const abortContext = createAbortContext(signal, effectiveTimeout);
  const requestHeaders = { Accept: "application/json", ...headers };

  if (auth) {
    const token = getToken();

    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`;
    }
  }

  let response;

  try {
    response = await fetch(`${APP_CONFIG.apiBaseUrl}${path}`, {
      method,
      body,
      headers: requestHeaders,
      cache: "no-store",
      signal: abortContext.signal
    });
  } catch (error) {
    if (abortContext.didTimeout()) {
      throw new ApiError("Máy chủ phản hồi quá lâu. Vui lòng thử lại.", {
        code: "TIMEOUT",
        cause: error
      });
    }

    if (signal?.aborted) {
      throw new ApiError("Yêu cầu đã bị hủy.", { code: "ABORTED", cause: error });
    }

    throw new ApiError(
      "Không thể kết nối tới máy chủ. Hãy kiểm tra Backend đang chạy tại localhost:8080.",
      { code: "NETWORK_ERROR", cause: error }
    );
  } finally {
    abortContext.cleanup();
  }

  if (response.status === 401 && auth) {
    clearSession();
    redirectToLogin();
    throw new ApiError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", {
      status: 401,
      code: "UNAUTHORIZED"
    });
  }

  return response;
}

export async function requestJson(path, options = {}) {
  const response = await performFetch(path, options);
  const payload = await parseBody(response);

  if (!response.ok) {
    throw new ApiError(payload?.message || statusMessage(response.status), {
      status: response.status,
      code: "HTTP_ERROR",
      details: payload
    });
  }

  if (payload && payload.success === false) {
    throw new ApiError(payload?.message || "Máy chủ không thể xử lý yêu cầu.", {
      status: response.status,
      code: "UNSUCCESSFUL_RESPONSE",
      details: payload
    });
  }

  return payload;
}

export async function requestData(path, options = {}) {
  const payload = await requestJson(path, options);

  if (!payload || payload.success !== true) {
    throw new ApiError("Phản hồi từ máy chủ không đúng định dạng.", {
      code: "INVALID_RESPONSE",
      details: payload
    });
  }

  return payload.data;
}

function filenameFromDisposition(header) {
  if (!header) {
    return "";
  }

  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);

  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // Thử mẫu filename thường bên dưới.
    }
  }

  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1] ? plain[1].trim() : "";
}

export async function requestBlob(path, options = {}) {
  const response = await performFetch(path, options);

  if (!response.ok) {
    const payload = await parseBody(response);
    throw new ApiError(payload?.message || statusMessage(response.status), {
      status: response.status,
      code: "HTTP_ERROR",
      details: payload
    });
  }

  const blob = await response.blob();

  return {
    blob,
    filename: filenameFromDisposition(response.headers.get("Content-Disposition")),
    contentType: response.headers.get("Content-Type") || blob.type || "application/octet-stream"
  };
}

export function getFriendlyApiError(error) {
  if (error instanceof ApiError) {
    if (error.code === "TIMEOUT") {
      return "Máy chủ phản hồi quá lâu. Vui lòng thử lại.";
    }

    if (error.code === "NETWORK_ERROR") {
      return "Không thể kết nối tới máy chủ. Hãy chắc chắn Backend đang chạy tại localhost:8080.";
    }

    return error.message;
  }

  if (error instanceof TypeError) {
    return "Không thể kết nối tới máy chủ xử lý ảnh.";
  }

  return error?.message || "Đã xảy ra lỗi không xác định.";
}
