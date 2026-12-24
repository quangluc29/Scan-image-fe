import { APP_CONFIG } from "../config/app-config.js";

const ICONS = {
  success:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.2 4.2L19 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  error:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5m0 3.5v.1M12 3 2.8 19.5h18.4L12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warning:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5m0 3.5v.1M12 3 2.8 19.5h18.4L12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5m0-8.5v.1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>'
};

const DEFAULT_TITLES = {
  success: "Thành công",
  error: "Có lỗi xảy ra",
  warning: "Lưu ý",
  info: "Thông tin"
};

function getRegion() {
  let region = document.getElementById("notification-root");

  if (!region) {
    region = document.createElement("div");
    region.id = "notification-root";
    region.className = "notification-region";
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "false");
    document.body.appendChild(region);
  }

  return region;
}

function closeToast(toast) {
  if (!toast || toast.dataset.closing === "true") {
    return;
  }

  toast.dataset.closing = "true";
  toast.classList.remove("is-visible");
  toast.classList.add("is-leaving");

  window.setTimeout(() => {
    toast.remove();
  }, 220);
}

export function notify(type, message, options = {}) {
  const normalizedType = Object.hasOwn(ICONS, type) ? type : "info";
  const {
    title = DEFAULT_TITLES[normalizedType],
    duration = normalizedType === "error"
      ? APP_CONFIG.toastDurationMs + 2500
      : APP_CONFIG.toastDurationMs
  } = options;

  const region = getRegion();
  const toast = document.createElement("article");
  toast.className = `toast toast--${normalizedType}`;
  toast.setAttribute("role", normalizedType === "error" ? "alert" : "status");

  const icon = document.createElement("span");
  icon.className = "toast__icon";
  icon.innerHTML = ICONS[normalizedType];

  const content = document.createElement("div");
  content.className = "toast__content";

  const titleElement = document.createElement("p");
  titleElement.className = "toast__title";
  titleElement.textContent = title;

  const messageElement = document.createElement("p");
  messageElement.className = "toast__message";
  messageElement.textContent = message;

  content.append(titleElement, messageElement);

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "toast__close";
  closeButton.setAttribute("aria-label", "Đóng thông báo");
  closeButton.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  closeButton.addEventListener("click", () => closeToast(toast));
  toast.append(icon, content, closeButton);

  while (region.children.length >= 4) {
    region.firstElementChild?.remove();
  }

  region.appendChild(toast);
  window.requestAnimationFrame(() => toast.classList.add("is-visible"));

  if (duration > 0) {
    window.setTimeout(() => closeToast(toast), duration);
  }

  return () => closeToast(toast);
}

export function notifySuccess(message, options) {
  return notify("success", message, options);
}

export function notifyError(message, options) {
  return notify("error", message, options);
}

export function notifyWarning(message, options) {
  return notify("warning", message, options);
}

export function notifyInfo(message, options) {
  return notify("info", message, options);
}
