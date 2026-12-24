export function qs(selector, root = document) {
  return root.querySelector(selector);
}

export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

export function setText(element, value, fallback = "—") {
  if (!element) {
    return;
  }

  const text = value === null || value === undefined || value === "" ? fallback : String(value);
  element.textContent = text;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export async function loadFragment(path, target, { timeoutMs = 10000 } = {}) {
  if (!target) {
    throw new Error(`Không tìm thấy phần tử để gắn fragment: ${path}`);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(path, {
      method: "GET",
      cache: "no-cache",
      headers: { Accept: "text/html" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Không thể tải giao diện (${response.status}).`);
    }

    target.innerHTML = await response.text();
  } finally {
    window.clearTimeout(timer);
  }
}

export function setHidden(element, hidden) {
  if (!element) {
    return;
  }

  element.hidden = Boolean(hidden);
}

export function scrollIntoViewSafe(element, options = { behavior: "smooth", block: "start" }) {
  if (!element || typeof element.scrollIntoView !== "function") {
    return;
  }

  element.scrollIntoView(options);
}

export function nextFrame(callback) {
  return window.requestAnimationFrame(() => window.requestAnimationFrame(callback));
}
