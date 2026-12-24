import { appStore, STATUS } from "../../core/state/app-store.js";
import {
  fetchHistoryImageUrl,
  getFriendlyApiError,
  processImage
} from "../../core/api/image-api.js";
import { notifyError, notifySuccess, notifyWarning } from "../../core/notification/notification.js";
import { nextFrame, scrollIntoViewSafe } from "../../core/utils/dom-utils.js";
import { revokeObjectUrl } from "../../core/utils/image-utils.js";

const DEFAULT_LABEL = "TỰ ĐỘNG CẢI THIỆN ẢNH";
const PROCESSING_LABEL = "ĐANG XỬ LÝ ẢNH...";
const RETRY_LABEL = "THỬ LẠI XỬ LÝ";
const AGAIN_LABEL = "XỬ LÝ LẠI ẢNH";

export function mountProcessing() {
  const button = document.getElementById("process-button");
  const loader = document.getElementById("processing-loader");
  const hint = document.getElementById("processing-hint");
  const card = button?.closest(".processing-card");

  if (!button) {
    return;
  }

  const label = button.querySelector(".btn__label");
  let inFlight = false;

  const setButtonState = (processing, hasFile, status) => {
    button.disabled = !hasFile || processing;
    button.classList.toggle("is-loading", processing);
    button.setAttribute("aria-busy", String(processing));

    let spinner = button.querySelector(".btn__spinner");

    if (processing && !spinner) {
      spinner = document.createElement("span");
      spinner.className = "btn__spinner";
      spinner.setAttribute("aria-hidden", "true");

      if (label) {
        button.insertBefore(spinner, label);
      } else {
        button.prepend(spinner);
      }
    } else if (!processing && spinner) {
      spinner.remove();
    }

    if (!label) {
      return;
    }

    if (processing) {
      label.textContent = PROCESSING_LABEL;
    } else if (status === STATUS.ERROR) {
      label.textContent = RETRY_LABEL;
    } else if (status === STATUS.SUCCESS) {
      label.textContent = AGAIN_LABEL;
    } else {
      label.textContent = DEFAULT_LABEL;
    }
  };

  const render = (state) => {
    const hasFile = state.selectedFile instanceof File;
    const processing = state.status === STATUS.PROCESSING;

    setButtonState(processing, hasFile, state.status);

    if (loader) {
      loader.hidden = !processing;
    }

    card?.classList.toggle("is-processing", processing);

    if (!hint) {
      return;
    }

    hint.setAttribute("aria-live", "polite");

    switch (state.status) {
      case STATUS.PROCESSING:
        hint.textContent = "Đang gửi ảnh tới máy chủ và chờ kết quả xử lý...";
        hint.dataset.state = "processing";
        break;
      case STATUS.SUCCESS:
        hint.textContent = "Đã xử lý xong. Kết quả được hiển thị bên dưới.";
        hint.dataset.state = "success";
        break;
      case STATUS.ERROR:
        hint.textContent = state.error || "Không thể xử lý ảnh. Vui lòng thử lại.";
        hint.dataset.state = "error";
        break;
      case STATUS.IMAGE_SELECTED:
        hint.textContent = `Sẵn sàng xử lý: ${state.selectedFile?.name ?? "ảnh đã chọn"}`;
        hint.dataset.state = "ready";
        break;
      default:
        hint.textContent = "Chọn ảnh tài liệu để bắt đầu.";
        hint.dataset.state = "";
    }
  };

  const handleProcess = async () => {
    if (inFlight) {
      return;
    }

    const currentState = appStore.getState();

    if (!(currentState.selectedFile instanceof File)) {
      notifyWarning("Vui lòng chọn ảnh tài liệu trước khi bắt đầu xử lý.", {
        title: "Chưa có ảnh"
      });
      return;
    }

    if (currentState.status === STATUS.PROCESSING) {
      return;
    }

    inFlight = true;
    appStore.setState({ status: STATUS.PROCESSING, error: null });

    try {
      const result = await processImage(currentState.selectedFile);

      let enhancedUrl = null;

      try {
        enhancedUrl = await fetchHistoryImageUrl(result.historyId, "result");
      } catch (error) {
        console.warn("Không tải được ảnh kết quả để hiển thị:", error);
      }

      revokeObjectUrl(currentState.result?.enhancedUrl);
      appStore.setState({
        status: STATUS.SUCCESS,
        result: { ...result, enhancedUrl },
        error: null
      });

      notifySuccess("Ảnh cải thiện đã sẵn sàng và được lưu vào lịch sử.", {
        title: "Xử lý hoàn tất"
      });

      nextFrame(() => {
        scrollIntoViewSafe(document.getElementById("ket-qua"));
      });
    } catch (error) {
      const message = getFriendlyApiError(error);
      appStore.setState({ status: STATUS.ERROR, error: message, result: null });
      notifyError(message, { title: "Xử lý ảnh thất bại" });
    } finally {
      inFlight = false;
    }
  };

  button.addEventListener("click", handleProcess);

  const unsubscribe = appStore.subscribe(render);
  render(appStore.getState());

  window.addEventListener("pagehide", () => {
    unsubscribe();
    revokeObjectUrl(appStore.getState().result?.enhancedUrl);
  });
}