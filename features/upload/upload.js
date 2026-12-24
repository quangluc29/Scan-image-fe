import { APP_CONFIG } from "../../core/config/app-config.js";
import { appStore, STATUS } from "../../core/state/app-store.js";
import { loadFragment, qs } from "../../core/utils/dom-utils.js";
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
