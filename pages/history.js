import { APP_CONFIG } from "../core/config/app-config.js";
import { mountHeader } from "../core/components/header/header.js";
import { mountFooter } from "../core/components/footer/footer.js";
import { requireAuth } from "../core/auth/session.js";
import {
  deleteHistoryItem,
  downloadHistoryImage,
  fetchHistoryImageUrl,
  fetchHistoryPage,
  getFriendlyApiError
} from "../core/api/image-api.js";
import { notifyError, notifySuccess } from "../core/notification/notification.js";
import { qs, setText } from "../core/utils/dom-utils.js";
import { formatFileSize } from "../core/utils/file-utils.js";

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short"
});

const state = {
  page: 0,
  totalPages: 0,
  items: [],
  loading: false,
  controller: null,
  thumbnailUrls: new Map()
};

let modal = null;

function formatDate(value) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return dateFormatter.format(date);
}

function durationLabel(milliseconds) {
  const value = Number(milliseconds);

  if (!Number.isFinite(value) || value < 0) {
    return "—";
  }

  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} giây`;
}

function dimensionsLabel(image) {
  if (!image?.width || !image?.height) {
    return "—";
  }

  return `${image.width} × ${image.height} px`;
}

function releaseThumbnails() {
  for (const url of state.thumbnailUrls.values()) {
    URL.revokeObjectURL(url);
  }

  state.thumbnailUrls.clear();
}

function showSkeletons(grid) {
  grid.replaceChildren();
  grid.setAttribute("aria-busy", "true");

  for (let index = 0; index < 3; index += 1) {
    const skeleton = document.createElement("div");
    skeleton.className = "history-skeleton";
    grid.append(skeleton);
  }
}

function methodLabel(item) {
  const metrics = item?.metrics;
  if (metrics?.mode === "HYBRID" || metrics?.mode === "REAL_ESRGAN") {
    const modelName = metrics.modelName || metrics.model || "Real-ESRGAN";
    const scale = metrics.outscale ? ` · ${metrics.outscale}×` : "";
    const dn =
      metrics.denoiseStrength !== undefined && metrics.denoiseStrength !== null
        ? ` · dn ${Number(metrics.denoiseStrength).toFixed(2)}`
        : "";
    return metrics.mode === "HYBRID"
      ? `AI+OpenCV · ${modelName}${scale}${dn}`
      : `${modelName}${scale}${dn}`;
  }

  return "OpenCV";
}

function buildCard(item) {
  const article = document.createElement("article");
  article.className = "history-card";
  article.dataset.historyId = String(item.id);

  const preview = document.createElement("div");
  preview.className = "history-card__preview";

  const badge = document.createElement("span");
  badge.className = "badge badge--success";
  badge.textContent = "Đã xử lý";

  const image = document.createElement("img");
  image.alt = `Ảnh cải thiện của ${item.originalImage?.filename || "tài liệu"}`;
  image.loading = "lazy";
  image.decoding = "async";
  image.hidden = true;

  preview.append(badge, image);

  const body = document.createElement("div");
  body.className = "history-card__body";

  const title = document.createElement("h3");
  title.className = "history-card__title";
  title.textContent = item.originalImage?.filename || "Tài liệu không tên";
  title.title = title.textContent;

  const meta = document.createElement("dl");
  meta.className = "history-card__meta";

  const addMeta = (label, value) => {
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    description.title = value;
    wrapper.append(term, description);
    meta.append(wrapper);
  };

  const origDims = dimensionsLabel(item.originalImage);
  const resDims = dimensionsLabel(item.enhancedImage);
  addMeta("Phương pháp", methodLabel(item));
  addMeta("Kích thước", origDims === resDims ? origDims : `${origDims} → ${resDims}`);
  addMeta("Dung lượng", formatFileSize(item.originalImage?.sizeBytes || 0));
  addMeta("Thời gian xử lý", durationLabel(item.processingTimeMs));
  addMeta("Ngày tạo", formatDate(item.createdAt));

  const actions = document.createElement("div");
  actions.className = "history-card__actions";

  const viewButton = document.createElement("button");
  viewButton.type = "button";
  viewButton.className = "btn btn--secondary btn--sm";
  viewButton.textContent = "Xem trước";
  viewButton.addEventListener("click", () => openDetail(item.id));

  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.className = "btn btn--ghost btn--sm";
  downloadButton.textContent = "Tải ảnh";
  downloadButton.addEventListener("click", async () => {
    downloadButton.disabled = true;

    try {
      await downloadHistoryImage(
        item.id,
        "result",
        item.enhancedImage?.filename || "document-enhanced.png"
      );
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Tải ảnh thất bại" });
    } finally {
      downloadButton.disabled = false;
    }
  });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "btn btn--ghost btn--sm";
  deleteButton.textContent = "Xóa";
  deleteButton.addEventListener("click", () => removeItem(item.id, downloadButton));

  actions.append(viewButton, downloadButton, deleteButton);
  body.append(title, meta, actions);
  article.append(preview, body);

  return { article, image };
}

async function loadThumbnail(item, imageElement) {
  try {
    const url = await fetchHistoryImageUrl(item.id, "result");

    if (!document.body.contains(imageElement)) {
      URL.revokeObjectURL(url);
      return;
    }

    state.thumbnailUrls.set(item.id, url);
    imageElement.src = url;
    imageElement.hidden = false;
  } catch (error) {
    // Ảnh thu nhỏ lỗi không nên chặn toàn bộ danh sách.
    console.warn(`Không tải được ảnh thu nhỏ của #${item.id}:`, error);
  }
}

function renderCards(items) {
  const grid = qs("#history-grid");

  if (!grid) {
    return;
  }

  releaseThumbnails();
  grid.replaceChildren();
  grid.setAttribute("aria-busy", "false");

  if (!items.length) {
    grid.hidden = true;
    qs("#history-empty").hidden = false;
    return;
  }

  qs("#history-empty").hidden = true;
  grid.hidden = false;

  items.forEach((item) => {
    const { article, image } = buildCard(item);
    grid.append(article);
    loadThumbnail(item, image);
  });
}

function renderPagination(pageData) {
  const nav = qs("#history-pagination");

  if (!nav) {
    return;
  }

  const show = pageData.totalPages > 1;
  nav.hidden = !show;

  if (!show) {
    return;
  }

  setText(qs("#history-page-label"), `Trang ${pageData.page + 1} / ${pageData.totalPages}`);
  qs("#history-prev").disabled = pageData.page <= 0;
  qs("#history-next").disabled = pageData.page >= pageData.totalPages - 1;
}

function renderSummary(pageData) {
  setText(
    qs("#history-summary"),
    pageData.totalItems > 0
      ? `Bạn có ${pageData.totalItems} lần xử lý ảnh được lưu lại.`
      : "Chưa có lần xử lý nào được lưu lại."
  );
}

async function load(page = state.page) {
  if (state.loading) {
    return;
  }

  state.loading = true;
  state.controller?.abort();
  state.controller = new AbortController();

  const grid = qs("#history-grid");
  showSkeletons(grid);
  setText(qs("#history-summary"), "Đang tải lịch sử xử lý...");

  try {
    const pageData = await fetchHistoryPage({
      page,
      size: APP_CONFIG.historyPageSize,
      signal: state.controller.signal
    });

    state.page = pageData.page;
    state.totalPages = pageData.totalPages;
    state.items = pageData.items || [];

    renderCards(state.items);
    renderPagination(pageData);
    renderSummary(pageData);
  } catch (error) {
    if (error?.code === "ABORTED") {
      return;
    }

    grid.replaceChildren();
    grid.setAttribute("aria-busy", "false");
    qs("#history-empty").hidden = true;
    setText(qs("#history-summary"), "");
    notifyError(getFriendlyApiError(error), { title: "Không tải được lịch sử" });
  } finally {
    state.loading = false;
  }
}

async function removeItem(historyId, triggerButton = null) {
  const confirmed = window.confirm(
    "Bạn có chắc muốn xóa lần xử lý này? Ảnh gốc và ảnh kết quả sẽ bị xóa khỏi kho lưu trữ."
  );

  if (!confirmed) {
    return;
  }

  if (triggerButton) {
    triggerButton.disabled = true;
  }

  try {
    await deleteHistoryItem(historyId);
    closeDetail();
    notifySuccess("Đã xóa bản ghi và các tệp ảnh liên quan.", { title: "Xóa thành công" });

    const nextPage = Math.max(0, state.items.length === 1 ? state.page - 1 : state.page);
    await load(nextPage);
  } catch (error) {
    notifyError(getFriendlyApiError(error), { title: "Xóa thất bại" });
  } finally {
    if (triggerButton) {
      triggerButton.disabled = false;
    }
  }
}

function closeDetail() {
  if (!modal) {
    return;
  }

  const { root, keydownHandler, urls } = modal;

  root.hidden = true;
  root.classList.remove("is-visible");
  document.body.classList.remove("has-modal");
  document.removeEventListener("keydown", keydownHandler);
  urls.forEach((url) => URL.revokeObjectURL(url));
  modal = null;
}

async function openDetail(historyId) {
  closeDetail();

  const root = qs("#history-modal");

  if (!root) {
    return;
  }

  const item = state.items.find((entry) => entry.id === historyId);

  if (!item) {
    return;
  }

  const original = qs("#history-modal-original");
  const result = qs("#history-modal-result");
  const details = qs("#history-modal-details");
  const steps = qs("#history-modal-steps");

  original.hidden = true;
  original.removeAttribute("src");
  result.hidden = true;
  result.removeAttribute("src");
  setText(qs("#history-modal-subtitle"), item.originalImage?.filename || "—");
  setText(qs("#history-modal-original-meta"), dimensionsLabel(item.originalImage));
  setText(qs("#history-modal-result-meta"), dimensionsLabel(item.enhancedImage));

  details.replaceChildren();

  const addDetail = (label, value) => {
    const itemElement = document.createElement("li");
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    itemElement.append(term, description);
    details.append(itemElement);
  };

  const metrics = item.metrics || {};

  addDetail("Phương pháp", methodLabel(item));
  addDetail("Tệp gốc", item.originalImage?.filename || "—");
  addDetail("Tệp kết quả", item.enhancedImage?.filename || "—");
  addDetail("Kích thước gốc", dimensionsLabel(item.originalImage));
  if (metrics.intermediateSize?.width && metrics.intermediateSize?.height) {
    addDetail(
      "Kích thước trung gian (AI)",
      `${dimensionsLabel(metrics.intermediateSize)}${metrics.intermediateSize.bytes ? ` (${formatFileSize(metrics.intermediateSize.bytes)})` : ""}`
    );
  }
  addDetail("Kích thước kết quả", dimensionsLabel(item.enhancedImage));
  addDetail("Dung lượng gốc", formatFileSize(item.originalImage?.sizeBytes || 0));
  addDetail("Dung lượng kết quả", formatFileSize(item.enhancedImage?.sizeBytes || 0));
  addDetail("Thời gian xử lý", durationLabel(item.processingTimeMs));

  if (metrics.aiProcessingTimeMs !== undefined && metrics.opencvProcessingTimeMs !== undefined) {
    addDetail(
      "Thời gian AI / OpenCV",
      `${durationLabel(metrics.aiProcessingTimeMs)} / ${durationLabel(metrics.opencvProcessingTimeMs)}`
    );
  }
  if (Number.isFinite(Number(metrics.vramPeakMb)) && Number(metrics.vramPeakMb) > 0) {
    addDetail("VRAM đỉnh", `${metrics.vramPeakMb} MB (${metrics.device || "CUDA"})`);
  }
  if (Array.isArray(metrics.opencvAppliedAlgorithms)) {
    const names = metrics.opencvAppliedAlgorithms.map((entry) => entry.name || entry.id);
    addDetail("OpenCV đã chạy", names.length ? names.join(", ") : "Không có");
  }
  if (Array.isArray(metrics.opencvSkippedAlgorithms) && metrics.opencvSkippedAlgorithms.length > 0) {
    const names = metrics.opencvSkippedAlgorithms.map((entry) => entry.name || entry.id);
    addDetail("OpenCV bỏ qua", names.join(", "));
  }
  addDetail("Ngày tạo", formatDate(item.createdAt));

  steps.replaceChildren();

  (item.steps || []).forEach((step, index) => {
    const element = document.createElement("li");
    const statusSuffix =
      typeof step.parameters?.applied === "boolean"
        ? step.parameters.applied
          ? " [Đã chạy]"
          : " [Bỏ qua]"
        : "";
    const heading = document.createElement("strong");
    heading.textContent = `${step.order ?? index + 1}. ${step.name || step.id || "Bước xử lý"}${statusSuffix}`;
    const description = document.createElement("span");
    description.textContent = step.description || "";
    element.append(heading, description);

    if (step.parameters?.reason) {
      const reason = document.createElement("span");
      reason.className = "cell-sub";
      reason.textContent = step.parameters.reason;
      element.append(reason);
    }

    if (step.durationMs !== undefined) {
      const time = document.createElement("span");
      time.className = "cell-sub";
      time.textContent = durationLabel(step.durationMs);
      element.append(time);
    }

    steps.append(element);
  });

  const urls = [];
  const downloadButton = qs("#history-modal-download");
  const deleteButton = qs("#history-modal-delete");

  downloadButton.onclick = async () => {
    downloadButton.disabled = true;

    try {
      await downloadHistoryImage(
        item.id,
        "result",
        item.enhancedImage?.filename || "document-enhanced.png"
      );
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Tải ảnh thất bại" });
    } finally {
      downloadButton.disabled = false;
    }
  };

  deleteButton.onclick = () => removeItem(item.id, deleteButton);

  const keydownHandler = (event) => {
    if (event.key === "Escape") {
      closeDetail();
    }
  };

  root.hidden = false;
  document.body.classList.add("has-modal");
  document.addEventListener("keydown", keydownHandler);
  window.requestAnimationFrame(() => root.classList.add("is-visible"));

  modal = { root, keydownHandler, urls, historyId: item.id };

  const loadImage = async (kind, element) => {
    try {
      const url = await fetchHistoryImageUrl(item.id, kind);
      urls.push(url);

      if (modal?.historyId !== item.id) {
        URL.revokeObjectURL(url);
        return;
      }

      element.src = url;
      element.hidden = false;
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Không tải được ảnh" });
    }
  };

  await Promise.all([
    loadImage("original", original),
    loadImage("result", result)
  ]);
}

function bindControls() {
  qs("#history-prev")?.addEventListener("click", () => {
    if (state.page > 0) {
      load(state.page - 1);
    }
  });

  qs("#history-next")?.addEventListener("click", () => {
    if (state.page < state.totalPages - 1) {
      load(state.page + 1);
    }
  });

  qs("#history-refresh")?.addEventListener("click", () => load(state.page));
  qs("#history-modal-close")?.addEventListener("click", closeDetail);

  qs("#history-modal")?.addEventListener("click", (event) => {
    if (event.target?.id === "history-modal") {
      closeDetail();
    }
  });

  window.addEventListener("pagehide", () => {
    state.controller?.abort();
    releaseThumbnails();
    closeDetail();
  });
}

async function boot() {
  if (!requireAuth()) {
    return;
  }

  bindControls();

  await Promise.all([
    mountHeader(qs("#header-root")),
    mountFooter(qs("#footer-root"))
  ]);

  await load(0);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
