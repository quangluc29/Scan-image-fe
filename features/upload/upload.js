import { APP_CONFIG } from "../../core/config/app-config.js";
import { appStore, STATUS } from "../../core/state/app-store.js";
import { loadFragment, qs, qsa } from "../../core/utils/dom-utils.js";
import { formatFileSize, getFileExtension, validateImageFile } from "../../core/utils/file-utils.js";
import { readImageDimensions, revokeObjectUrl } from "../../core/utils/image-utils.js";

export async function mountUpload(root) {
  if (!root) {
    return;
  }

  await loadFragment("features/upload/upload.fragment", root, {
    timeoutMs: APP_CONFIG.fragmentTimeoutMs
  });

  initUpload(root);
}

const MODE_BADGE_LABELS = Object.freeze({
  OPENCV: "OpenCV · Mặc định",
  REAL_ESRGAN: "Real-ESRGAN · AI",
  HYBRID: "Real-ESRGAN + OpenCV · Kết hợp"
});

function normalizeMode(rawMode) {
  return rawMode === "REAL_ESRGAN" || rawMode === "HYBRID" ? rawMode : "OPENCV";
}

function initModeSelector(root) {
  const modeRadios = qsa('input[name="processing-mode"]', root);
  const modeBadge = qs("#mode-active-badge", root);
  const aiPanel = qs("#ai-options", root);
  const hybridNote = qs("#hybrid-note", root);
  const modelSelect = qs("#ai-model", root);
  const outscaleButtons = qsa("[data-outscale]", root);
  const tileSelect = qs("#ai-tile", root);
  const denoiseGroup = qs("#ai-denoise-group", root);
  const denoiseRange = qs("#ai-denoise", root);
  const denoiseValue = qs("#ai-denoise-value", root);

  if (!modeRadios.length) {
    return () => {};
  }

  modeRadios.forEach((radio) => {
    radio.addEventListener("change", () => {
      if (radio.checked) {
        appStore.setProcessingOptions({ mode: normalizeMode(radio.value) });
      }
    });
  });

  modelSelect?.addEventListener("change", () => {
    appStore.setProcessingOptions({ model: modelSelect.value });
  });

  outscaleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const outscale = Number(button.dataset.outscale);
      if ([1, 2, 4].includes(outscale)) {
        appStore.setProcessingOptions({ outscale });
      }
    });
  });

  tileSelect?.addEventListener("change", () => {
    const tile = Number(tileSelect.value);
    if (Number.isInteger(tile) && tile >= 0) {
      appStore.setProcessingOptions({ tile });
    }
  });

  denoiseRange?.addEventListener("input", () => {
    const value = Number(denoiseRange.value);
    if (denoiseValue) {
      denoiseValue.textContent = value.toFixed(2);
    }
    appStore.setProcessingOptions({ denoiseStrength: value });
  });

  return (state) => {
    const options = state.processingOptions || {};
    const mode = normalizeMode(options.mode);
    const usesAi = mode === "REAL_ESRGAN" || mode === "HYBRID";
    const isGeneral = options.model === "general-x4v3";
    const processing = state.status === STATUS.PROCESSING;

    modeRadios.forEach((radio) => {
      const selected = radio.value === mode;
      radio.checked = selected;
      radio.disabled = processing;
      radio.closest(".mode-option")?.classList.toggle("is-selected", selected);
    });

    if (modeBadge) {
      modeBadge.textContent = MODE_BADGE_LABELS[mode];
    }

    if (aiPanel) {
      aiPanel.hidden = !usesAi;
    }

    if (hybridNote) {
      hybridNote.hidden = mode !== "HYBRID";
    }

    if (modelSelect) {
      modelSelect.value = isGeneral ? "general-x4v3" : "x4plus";
      modelSelect.disabled = processing || !usesAi;
    }

    outscaleButtons.forEach((button) => {
      const active = Number(button.dataset.outscale) === Number(options.outscale ?? 2);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
      button.disabled = processing || !usesAi;
    });

    if (tileSelect) {
      tileSelect.value = String(options.tile ?? 512);
      tileSelect.disabled = processing || !usesAi;
    }

    if (denoiseGroup) {
      denoiseGroup.hidden = !(usesAi && isGeneral);
    }

    if (denoiseRange) {
      const dn = Number(options.denoiseStrength ?? 0.5);
      denoiseRange.value = String(dn);
      denoiseRange.disabled = processing || !usesAi || !isGeneral;
      if (denoiseValue) {
        denoiseValue.textContent = dn.toFixed(2);
      }
    }
  };
}

function initUpload(root) {
  const dropzone = qs("#upload-dropzone", root);
  const input = qs("#upload-input", root);
  const emptyState = qs("#upload-empty", root);
  const preview = qs("#upload-preview", root);
  const previewImage = qs("#upload-preview-image", root);
  const filename = qs("#upload-filename", root);
  const dimensions = qs("#upload-dimensions", root);
  const filesize = qs("#upload-filesize", root);
  const filetype = qs("#upload-filetype", root);
  const replaceButton = qs("#replace-file", root);
  const removeButton = qs("#remove-file", root);
  const validating = qs("#upload-validating", root);
  const errorBox = qs("#upload-error", root);
  const errorMessage = qs("#upload-error-message", root);
  const syncModeSelector = initModeSelector(root);

  if (!dropzone || !input) {
    return;
  }

  let dragDepth = 0;
  let selectionSequence = 0;
  let renderedPreviewUrl = null;

  const isProcessing = () => appStore.getState().status === STATUS.PROCESSING;

  const setValidating = (active) => {
    dropzone.classList.toggle("is-validating", active);
    dropzone.setAttribute("aria-busy", String(active));

    if (validating) {
      validating.hidden = !active;
    }
  };

  const showError = (message) => {
    if (errorMessage) {
      errorMessage.textContent = message;
    }

    if (errorBox) {
      errorBox.hidden = false;
    }

    dropzone.setAttribute("aria-invalid", "true");
  };

  const hideError = () => {
    if (errorBox) {
      errorBox.hidden = true;
    }

    if (errorMessage) {
      errorMessage.textContent = "";
    }

    dropzone.removeAttribute("aria-invalid");
  };

  const openFilePicker = () => {
    if (isProcessing()) {
      return;
    }

    input.click();
  };

  const clearSelection = () => {
    if (isProcessing()) {
      return;
    }

    selectionSequence += 1;
    const previousState = appStore.getState();
    const previousUrl = previousState.previewUrl;

    revokeObjectUrl(previousState.result?.enhancedUrl);
    appStore.reset();
    revokeObjectUrl(previousUrl);
    renderedPreviewUrl = null;
    input.value = "";
    hideError();
    setValidating(false);
  };

  const handleFile = async (file) => {
    hideError();

    const validation = validateImageFile(file);

    if (!validation.valid) {
      showError(validation.message);
      return;
    }

    const sequence = ++selectionSequence;
    setValidating(true);

    let imageDimensions;

    try {
      imageDimensions = await readImageDimensions(file);
    } catch {
      if (sequence === selectionSequence) {
        showError("Không thể giải mã tệp này. Vui lòng chọn một ảnh JPG hoặc PNG hợp lệ.");
        setValidating(false);
      }

      return;
    }

    if (sequence !== selectionSequence) {
      return;
    }

    const previousState = appStore.getState();
    const previousUrl = previousState.previewUrl;
    const previewUrl = URL.createObjectURL(file);

    revokeObjectUrl(previousState.result?.enhancedUrl);

    appStore.setState({
      status: STATUS.IMAGE_SELECTED,
      selectedFile: file,
      previewUrl,
      imageInfo: {
        width: imageDimensions.width,
        height: imageDimensions.height,
        sizeBytes: file.size
      },
      result: null,
      error: null
    });

    revokeObjectUrl(previousUrl);
    hideError();
    setValidating(false);
    input.value = "";
  };

  const renderState = (state) => {
    const hasFile = state.selectedFile instanceof File;
    const processing = state.status === STATUS.PROCESSING;

    dropzone.classList.toggle("has-file", hasFile);
    dropzone.tabIndex = hasFile ? -1 : 0;
    input.disabled = processing;

    if (emptyState) {
      emptyState.hidden = hasFile;
    }

    if (preview) {
      preview.hidden = !hasFile;
    }

    if (!hasFile && previewImage && renderedPreviewUrl) {
      previewImage.removeAttribute("src");
      previewImage.alt = "";
      renderedPreviewUrl = null;
    }

    if (hasFile && previewImage) {
      if (renderedPreviewUrl !== state.previewUrl) {
        previewImage.src = state.previewUrl;
        renderedPreviewUrl = state.previewUrl;
      }

      previewImage.alt = `Xem trước ảnh ${state.selectedFile.name}`;

      if (filename) {
        filename.textContent = state.selectedFile.name;
      }

      if (dimensions) {
        dimensions.textContent = state.imageInfo
          ? `${state.imageInfo.width} × ${state.imageInfo.height} px`
          : "—";
      }

      if (filesize) {
        filesize.textContent = formatFileSize(state.selectedFile.size);
      }

      if (filetype) {
        filetype.textContent = getFileExtension(state.selectedFile.name).toUpperCase() || "—";
      }
    }

    const disableActions = processing || !hasFile;

    if (replaceButton) {
      replaceButton.disabled = disableActions;
    }

    if (removeButton) {
      removeButton.disabled = disableActions;
    }

    syncModeSelector(state);
  };

  dropzone.addEventListener("click", (event) => {
    if (appStore.hasImage()) {
      return;
    }

    if (event.target.closest("button, a, input")) {
      return;
    }

    openFilePicker();
  });

  dropzone.addEventListener("keydown", (event) => {
    if (appStore.hasImage()) {
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  });

  replaceButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    openFilePicker();
  });

  removeButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    clearSelection();
  });

  input.addEventListener("change", () => {
    const file = input.files?.[0];

    if (file) {
      handleFile(file);
    }
  });

  dropzone.addEventListener("dragenter", (event) => {
    event.preventDefault();

    if (isProcessing()) {
      return;
    }

    dragDepth += 1;
    dropzone.classList.add("is-dragover");
  });

  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();

    if (isProcessing()) {
      return;
    }

    event.dataTransfer.dropEffect = "copy";
    dropzone.classList.add("is-dragover");
  });

  dropzone.addEventListener("dragleave", (event) => {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);

    if (dragDepth === 0) {
      dropzone.classList.remove("is-dragover");
    }
  });

  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dragDepth = 0;
    dropzone.classList.remove("is-dragover");

    if (isProcessing()) {
      return;
    }

    const file = event.dataTransfer?.files?.[0];

    if (!file) {
      showError("Không nhận được tệp ảnh. Vui lòng kéo thả lại hoặc chọn ảnh từ máy tính.");
      return;
    }

    handleFile(file);
  });

  window.addEventListener("pagehide", () => {
    setValidating(false);
  });

  const unsubscribe = appStore.subscribe(renderState);
  renderState(appStore.getState());

  return unsubscribe;
}
