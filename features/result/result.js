import { APP_CONFIG } from "../../core/config/app-config.js";
import { appStore, STATUS } from "../../core/state/app-store.js";
import { loadFragment, qs, qsa, setText } from "../../core/utils/dom-utils.js";
import { downloadHistoryImage } from "../../core/api/image-api.js";
import { downloadBlob, formatFileSize } from "../../core/utils/file-utils.js";
import { openLightbox } from "../../core/components/lightbox/lightbox.js";
import { notifyError } from "../../core/notification/notification.js";

export async function mountResult(root) {
  if (!root) {
    return;
  }

  await loadFragment("features/result/result.fragment", root, {
    timeoutMs: APP_CONFIG.fragmentTimeoutMs
  });

  initResult(root);
}

function initResult(root) {
  const views = new Map(
    qsa("[data-result-view]", root).map((element) => [element.dataset.resultView, element])
  );

  const get = (role) => qs(`[data-role="${role}"]`, root);

  const elements = {
    emptyTitle: qs("#result-empty-title", root),
    emptyDescription: qs("#result-empty-description", root),
    emptyAction: get("empty-action"),
    errorMessage: qs("#result-error-message", root),
    originalBadge: get("original-badge"),
    originalImage: get("original-image"),
    originalName: get("original-name"),
    originalDimensions: get("original-dimensions"),
    originalSize: get("original-size"),
    originalOpen: get("original-open"),
    enhancedBadge: get("enhanced-badge"),
    enhancedImage: get("enhanced-image"),
    enhancedName: get("enhanced-name"),
    enhancedMethod: get("enhanced-method"),
    enhancedDimensions: get("enhanced-dimensions"),
    enhancedChannels: get("enhanced-channels"),
    enhancedOpen: get("enhanced-open"),
    processingText: qs("#result-processing-text", root),
    resultTitle: get("result-title"),
    resultTime: get("result-time"),
    resultSteps: get("result-steps"),
    resultNote: get("result-note")
  };

  const downloadEnhancedButton = document.getElementById("download-enhanced");

  let lastRenderedResult = null;

  const setView = (name) => {
    for (const [viewName, element] of views) {
      element.hidden = viewName !== name;
    }
  };

  const setDownloadButtons = (enabled) => {
    if (downloadEnhancedButton) {
      downloadEnhancedButton.disabled = !enabled;
    }
  };

  const clearImages = () => {
    for (const image of [elements.originalImage, elements.enhancedImage]) {
      image?.removeAttribute("src");
    }

    lastRenderedResult = null;
  };

  const contentTypeLabel = (contentType, filename) => {
    const type = String(contentType || "").toLowerCase();

    if (type.includes("jpeg") || type.includes("jpg")) {
      return "JPG";
    }

    if (type.includes("png")) {
      return "PNG";
    }

    const extension = String(filename || "").split(".").pop();

    if (extension && extension !== filename) {
      return extension.toUpperCase();
    }

    return "ẢNH";
  };

  const dimensionsLabel = (width, height) => {
    if (!width || !height) {
      return "—";
    }

    return `${width} × ${height} px`;
  };

  const durationLabel = (milliseconds) => {
    const value = Number(milliseconds);

    if (!Number.isFinite(value) || value < 0) {
      return "—";
    }

    if (value < 1000) {
      return `${Math.round(value)} ms`;
    }

    return `${(value / 1000).toFixed(2)} giây`;
  };

  const renderSteps = (steps) => {
    if (!elements.resultSteps) {
      return;
    }

    elements.resultSteps.replaceChildren();

    if (!Array.isArray(steps) || steps.length === 0) {
      const item = document.createElement("li");
      item.className = "result-step result-step--muted";
      item.textContent = "Máy chủ không trả về chi tiết các bước xử lý.";
      elements.resultSteps.append(item);
      return;
    }

    steps.forEach((step, index) => {
      const item = document.createElement("li");
      item.className = "result-step";

      const order = document.createElement("span");
      order.className = "result-step__order";
      order.textContent = String(step.order ?? index + 1);

      const body = document.createElement("div");
      body.className = "result-step__body";

      const heading = document.createElement("div");
      heading.className = "result-step__heading";

      const name = document.createElement("strong");
      name.textContent = step.name || step.id || `Bước ${index + 1}`;
      heading.append(name);

      if (typeof step.parameters?.applied === "boolean") {
        const status = document.createElement("span");
        status.className = `result-step__status ${step.parameters.applied ? "is-applied" : "is-skipped"}`;
        status.textContent = step.parameters.applied ? "Đã chạy" : "Bỏ qua";
        heading.append(status);
      }

      const description = document.createElement("span");
      description.textContent = step.description || "";

      body.append(heading, description);

      if (step.parameters?.reason) {
        const reason = document.createElement("span");
        reason.className = "result-step__reason";
        reason.textContent = step.parameters.reason;
        body.append(reason);
      }

      const time = document.createElement("span");
      time.className = "result-step__time";
      time.textContent = durationLabel(step.durationMs);

      item.append(order, body, time);
      elements.resultSteps.append(item);
    });
  };

  const formatMethodLabel = (result) => {
    const metrics = result?.metrics || {};
    if (metrics.mode === "HYBRID" || metrics.mode === "REAL_ESRGAN") {
      const modelLabel = metrics.modelName || metrics.model || "Real-ESRGAN";
      const scaleText = metrics.outscale ? ` · ${metrics.outscale}×` : "";
      const dnText =
        metrics.denoiseStrength !== undefined && metrics.denoiseStrength !== null
          ? ` · Denoise ${Number(metrics.denoiseStrength).toFixed(2)}`
          : "";
      return metrics.mode === "HYBRID"
        ? `Kết hợp ${modelLabel}${scaleText}${dnText} → OpenCV`
        : `${modelLabel}${scaleText}${dnText}`;
    }

    return "OpenCV (Median → CLAHE → Unsharp)";
  };

  const appendOpenCvMetricsParts = (parts, before, after) => {
    if (!before || !after) {
      return;
    }
    if (Number.isFinite(Number(before.sharpness)) && Number.isFinite(Number(after.sharpness))) {
      parts.push(`Độ sắc nét ${before.sharpness} → ${after.sharpness}`);
    }
    if (Number.isFinite(Number(before.noise)) && Number.isFinite(Number(after.noise))) {
      parts.push(`Nhiễu ${before.noise} → ${after.noise}`);
    }
    if (Number.isFinite(Number(before.contrast)) && Number.isFinite(Number(after.contrast))) {
      parts.push(`Tương phản ${before.contrast} → ${after.contrast}`);
    }
  };

  const renderMetrics = (metrics) => {
    if (!elements.resultNote) {
      return;
    }

    if (metrics?.mode === "HYBRID") {
      const parts = [
        `Phương pháp: Kết hợp Real-ESRGAN (${metrics.modelName || metrics.model || "x4plus"}, ${metrics.outscale ?? "—"}×) → OpenCV`
      ];

      if (metrics.denoiseStrength !== undefined && metrics.denoiseStrength !== null) {
        parts.push(`Denoise ${Number(metrics.denoiseStrength).toFixed(2)}`);
      }
      if (metrics.aiProcessingTimeMs !== undefined) {
        parts.push(`AI ${durationLabel(metrics.aiProcessingTimeMs)}`);
      }
      if (metrics.opencvProcessingTimeMs !== undefined) {
        parts.push(`OpenCV ${durationLabel(metrics.opencvProcessingTimeMs)}`);
      }
      if (Number.isFinite(Number(metrics.vramPeakMb)) && Number(metrics.vramPeakMb) > 0) {
        parts.push(`VRAM đỉnh ${metrics.vramPeakMb} MB`);
      }

      const inSize = metrics.inputSize;
      const midSize = metrics.intermediateSize;
      const outSize = metrics.outputSize;
      if (inSize && midSize && outSize) {
        parts.push(
          `Kích thước: ${inSize.width}×${inSize.height} → AI ${midSize.width}×${midSize.height} → Cuối ${outSize.width}×${outSize.height}`
        );
      }

      if (Array.isArray(metrics.opencvAppliedAlgorithms)) {
        const appliedNames = metrics.opencvAppliedAlgorithms.map((item) => item.name || item.id);
        parts.push(`OpenCV đã chạy: ${appliedNames.length ? appliedNames.join(", ") : "Không có"}`);
      }
      if (Array.isArray(metrics.opencvSkippedAlgorithms) && metrics.opencvSkippedAlgorithms.length > 0) {
        const skippedNames = metrics.opencvSkippedAlgorithms.map((item) => item.name || item.id);
        parts.push(`Đã bỏ qua: ${skippedNames.join(", ")}`);
      }

      appendOpenCvMetricsParts(parts, metrics.before, metrics.after);
      elements.resultNote.textContent = `${parts.join(" · ")}.`;
      return;
    }

    if (metrics?.mode === "REAL_ESRGAN") {
      const parts = [
        `Phương pháp: Real-ESRGAN (${metrics.modelName || metrics.model || "x4plus"})`,
        `Hệ số phóng ${metrics.outscale ?? "—"}×`
      ];

      if (metrics.denoiseStrength !== undefined && metrics.denoiseStrength !== null) {
        parts.push(`Denoise Strength ${Number(metrics.denoiseStrength).toFixed(2)}`);
      }

      if (metrics.device) {
        parts.push(`Thiết bị ${metrics.device}`);
      }

      if (Number.isFinite(Number(metrics.vramPeakMb)) && Number(metrics.vramPeakMb) > 0) {
        parts.push(`VRAM đỉnh ${metrics.vramPeakMb} MB`);
      }

      elements.resultNote.textContent = `${parts.join(" · ")}.`;
      return;
    }

    const before = metrics?.before;
    const after = metrics?.after;

    if (!before || !after) {
      elements.resultNote.textContent = "";
      return;
    }

    const parts = [];
    appendOpenCvMetricsParts(parts, before, after);

    elements.resultNote.textContent = parts.length
      ? `Chỉ số đo được: ${parts.join(" · ")}.`
      : "";
  };

  const fillResult = (result, state) => {
    const original = result.originalImage || {};
    const enhanced = result.enhancedImage || {};
    const selectedFile = state.selectedFile;

    if (!result.enhancedUrl) {
      throw new Error("Không thể tải ảnh kết quả từ máy chủ. Vui lòng thử xử lý lại.");
    }

    const originalName = original.filename || selectedFile?.name || "Ảnh gốc";
    const originalWidth = original.width || state.imageInfo?.width;
    const originalHeight = original.height || state.imageInfo?.height;
    const originalSize = original.sizeBytes ?? selectedFile?.size;

    if (elements.originalImage) {
      elements.originalImage.src = state.previewUrl;
      elements.originalImage.alt = `Ảnh gốc ${originalName}`;
    }

    setText(elements.originalName, originalName);
    setText(elements.originalDimensions, dimensionsLabel(originalWidth, originalHeight));
    setText(elements.originalSize, originalSize ? formatFileSize(originalSize) : "—");
    setText(
      elements.originalBadge,
      contentTypeLabel(original.contentType || selectedFile?.type, originalName)
    );

    if (elements.originalName) {
      elements.originalName.title = originalName;
    }

    if (elements.originalOpen) {
      elements.originalOpen.setAttribute("aria-label", `Xem ảnh gốc ${originalName}`);
    }

    if (elements.enhancedImage) {
      elements.enhancedImage.src = result.enhancedUrl;
      elements.enhancedImage.alt = `Ảnh cải thiện ${enhanced.filename || ""}`.trim();
    }

    const methodLabel = formatMethodLabel(result);

    setText(elements.enhancedName, enhanced.filename || "document-enhanced.png");
    setText(elements.enhancedMethod, methodLabel);
    setText(elements.enhancedDimensions, dimensionsLabel(enhanced.width, enhanced.height));
    setText(elements.enhancedChannels, enhanced.channels ? `${enhanced.channels} kênh` : "—");
    setText(elements.enhancedBadge, contentTypeLabel(enhanced.contentType, enhanced.filename));

    if (elements.enhancedMethod) {
      elements.enhancedMethod.title = methodLabel;
    }

    if (elements.enhancedName) {
      elements.enhancedName.title = enhanced.filename || "Ảnh cải thiện";
    }

    if (elements.enhancedOpen) {
      elements.enhancedOpen.setAttribute(
        "aria-label",
        `Xem ảnh cải thiện ${enhanced.filename || ""}`.trim()
      );
    }

    const stepCount = Array.isArray(result.steps) ? result.steps.length : 0;
    const mode = result.metrics?.mode;
    const modelName = result.metrics?.modelName || result.metrics?.model || "Real-ESRGAN";
    const outscale = result.metrics?.outscale ?? 2;

    setText(
      elements.resultTitle,
      mode === "HYBRID"
        ? `Hoàn tất kết hợp AI · ${modelName} (${outscale}×) → OpenCV`
        : mode === "REAL_ESRGAN"
          ? `Hoàn tất xử lý AI · ${modelName} (${outscale}×)`
          : stepCount > 0
            ? `Đã hoàn tất ${stepCount} bước xử lý OpenCV`
            : "Đã hoàn tất quy trình cải thiện ảnh"
    );
    setText(elements.resultTime, durationLabel(result.processingTimeMs));

    renderSteps(result.steps);
    renderMetrics(result.metrics);

    lastRenderedResult = result;
  };

  const downloadEnhanced = async () => {
    const result = appStore.getState().result;

    if (!result?.historyId) {
      return;
    }

    if (downloadEnhancedButton) {
      downloadEnhancedButton.disabled = true;
    }

    try {
      await downloadHistoryImage(
        result.historyId,
        "result",
        result.enhancedImage?.filename || "document-enhanced.png"
      );
    } catch (error) {
      notifyError(error?.message || "Không thể tải ảnh xuống.", {
        title: "Tải ảnh thất bại"
      });
    } finally {
      if (downloadEnhancedButton) {
        downloadEnhancedButton.disabled = false;
      }
    }
  };

  elements.originalOpen?.addEventListener("click", () => {
    const state = appStore.getState();

    if (!state.previewUrl) {
      return;
    }

    openLightbox({
      src: state.previewUrl,
      alt: `Ảnh gốc ${state.selectedFile?.name || ""}`.trim(),
      title: "Ảnh gốc",
      subtitle: state.selectedFile?.name || "",
      onDownload: state.selectedFile
        ? () => downloadBlob(state.selectedFile, state.selectedFile.name)
        : null
    });
  });

  elements.enhancedOpen?.addEventListener("click", () => {
    const state = appStore.getState();
    const result = state.result;

    if (!result?.enhancedUrl) {
      return;
    }

    openLightbox({
      src: result.enhancedUrl,
      alt: `Ảnh cải thiện ${result.enhancedImage?.filename || ""}`.trim(),
      title: "Ảnh cải thiện",
      subtitle: result.enhancedImage?.filename || "",
      onDownload: () => downloadEnhanced()
    });
  });

  downloadEnhancedButton?.addEventListener("click", downloadEnhanced);

  const render = (state) => {
    const hasFile = state.selectedFile instanceof File;

    if (state.status === STATUS.SUCCESS && state.result) {
      try {
        if (lastRenderedResult !== state.result) {
          fillResult(state.result, state);
        }

        setView("success");
        setDownloadButtons(Boolean(state.result.enhancedUrl));
      } catch (error) {
        clearImages();
        setView("error");
        setDownloadButtons(false);
        setText(
          elements.errorMessage,
          error?.message || "Dữ liệu ảnh trả về không hợp lệ. Vui lòng thử xử lý lại."
        );
        notifyError(error?.message || "Không thể hiển thị kết quả xử lý.", {
          title: "Kết quả không hợp lệ"
        });
      }

      return;
    }

    if (lastRenderedResult) {
      clearImages();
    }

    setDownloadButtons(false);

    if (state.status === STATUS.PROCESSING) {
      const options = state.processingOptions || {};
      const isAi = options.mode === "REAL_ESRGAN";
      setText(
        elements.processingText,
        isAi
          ? `Hệ thống đang chạy Real-ESRGAN (${options.model === "general-x4v3" ? "realesr-general-x4v3" : "RealESRGAN_x4plus"}, ${options.outscale ?? 2}×). Vui lòng chờ trong giây lát.`
          : "Hệ thống đang chạy OpenCV (Median Filter → CLAHE trên LAB → Unsharp Mask). Vui lòng chờ trong giây lát."
      );
      setView("processing");
      return;
    }

    if (state.status === STATUS.ERROR) {
      setView("error");
      setText(elements.errorMessage, state.error || "Đã xảy ra lỗi khi xử lý ảnh.");
      return;
    }

    setView("empty");

    if (hasFile) {
      setText(elements.emptyTitle, "Ảnh đã sẵn sàng để xử lý");
      setText(
        elements.emptyDescription,
        `Ảnh “${state.selectedFile.name}” đã được kiểm tra. Nhấn “Tự động cải thiện ảnh” trong mục Quy trình để bắt đầu.`
      );

      if (elements.emptyAction) {
        elements.emptyAction.textContent = "Đi tới quy trình xử lý";
        elements.emptyAction.href = "#quy-trinh";
      }
    } else {
      setText(elements.emptyTitle, "Chưa có kết quả xử lý");
      setText(
        elements.emptyDescription,
        "Tải ảnh tài liệu và nhấn “Tự động cải thiện ảnh” để xem kết quả tại đây."
      );

      if (elements.emptyAction) {
        elements.emptyAction.textContent = "Chọn ảnh tài liệu";
        elements.emptyAction.href = "#tai-anh";
      }
    }
  };

  const unsubscribe = appStore.subscribe(render);
  render(appStore.getState());

  window.addEventListener("pagehide", () => {
    unsubscribe();
  });
}
