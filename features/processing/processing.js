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
  const loaderTitle = document.getElementById("processing-loader-title");
  const loaderText = document.getElementById("processing-loader-text");
  const hint = document.getElementById("processing-hint");
  const badge = document.getElementById("processing-badge");
  const openCvSteps = document.getElementById("processing-steps");
  const aiSteps = document.getElementById("processing-ai-steps");
  const aiTitle = document.getElementById("processing-ai-title");
  const aiDesc = document.getElementById("processing-ai-desc");
  const aiStep3Title = document.getElementById("processing-ai-step3-title");
  const aiStep3Desc = document.getElementById("processing-ai-step3-desc");
  const aiOutscale = document.getElementById("processing-ai-outscale");
  const aiTile = document.getElementById("processing-ai-tile");
  const aiDenoiseChip = document.getElementById("processing-ai-denoise-chip");
  const aiDenoise = document.getElementById("processing-ai-denoise");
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

  const syncModeOverview = (options) => {
    const mode =
      options?.mode === "REAL_ESRGAN" || options?.mode === "HYBRID" ? options.mode : "OPENCV";
    const usesAi = mode === "REAL_ESRGAN" || mode === "HYBRID";
    const isHybrid = mode === "HYBRID";
    const isGeneral = options?.model === "general-x4v3";
    const modelDisplay = isGeneral ? "realesr-general-x4v3" : "RealESRGAN_x4plus";
    const scale = options?.outscale ?? 2;
    const tile = options?.tile ?? 512;
    const denoise = Number(options?.denoiseStrength ?? 0.5).toFixed(2);

    if (badge) {
      badge.textContent = isHybrid
        ? "Kết hợp · AI → OpenCV"
        : usesAi
          ? "Real-ESRGAN · AI"
          : "OpenCV · Tự động";
    }

    if (openCvSteps) {
      openCvSteps.hidden = usesAi;
    }

    if (aiSteps) {
      aiSteps.hidden = !usesAi;
    }

    if (aiTitle) {
      aiTitle.textContent = `Real-ESRGAN (${modelDisplay})`;
    }

    if (aiDesc) {
      aiDesc.textContent = isGeneral
        ? "Khử nhiễu & phục hồi ảnh tài liệu nhanh bằng SRVGGNetCompact (hỗ trợ Denoise Strength)."
        : "Phục hồi chi tiết & nâng độ phân giải ảnh bằng mạng RRDBNet (tối ưu từ 2× trở lên).";
    }

    if (aiStep3Title) {
      aiStep3Title.textContent = isHybrid
        ? "Hậu xử lý OpenCV tự động & lưu lịch sử"
        : "Lưu ảnh PNG & ghi lịch sử";
    }

    if (aiStep3Desc) {
      aiStep3Desc.textContent = isHybrid
        ? "Ảnh sau AI được chuyển sang OpenCV (tự chọn Median Filter / CLAHE / Unsharp Mask theo chất lượng) trước khi lưu kết quả."
        : "Backend giải mã ảnh PNG kết quả, lưu giữ nguyên ảnh gốc để đối chiếu và cập nhật lịch sử.";
    }

    if (aiOutscale) {
      aiOutscale.textContent = `${scale}×`;
    }

    if (aiTile) {
      aiTile.textContent = tile === 0 ? "Tắt" : `${tile} px`;
    }

    if (aiDenoiseChip) {
      aiDenoiseChip.hidden = !(usesAi && isGeneral);
    }

    if (aiDenoise) {
      aiDenoise.textContent = denoise;
    }

    if (loaderTitle) {
      loaderTitle.textContent = isHybrid
        ? `Đang chạy Real-ESRGAN (${modelDisplay}) → OpenCV...`
        : usesAi
          ? `Đang xử lý ảnh bằng AI (${modelDisplay})...`
          : "Đang phân tích và cải thiện ảnh tài liệu...";
    }

    if (loaderText) {
      loaderText.textContent = isHybrid
        ? `Giai đoạn 1: Real-ESRGAN phóng ${scale}× (tile ${tile === 0 ? "tắt" : tile}${isGeneral ? `, denoise ${denoise}` : ""}). Giai đoạn 2: OpenCV tự lọc nhiễu, tăng tương phản và làm nét chọn lọc.`
        : usesAi
          ? `Backend đang gọi dịch vụ Real-ESRGAN (outscale ${scale}×, tile ${tile === 0 ? "tắt" : tile}${isGeneral ? `, denoise ${denoise}` : ""}). Vui lòng chờ trong giây lát.`
          : "Hệ thống đang thực hiện Median Filter → CLAHE (LAB) → Unsharp Mask theo chất lượng ảnh. Vui lòng chờ trong giây lát.";
    }
  };

  const render = (state) => {
    const hasFile = state.selectedFile instanceof File;
    const processing = state.status === STATUS.PROCESSING;
    const options = state.processingOptions || {};
    const mode =
      options.mode === "REAL_ESRGAN" || options.mode === "HYBRID" ? options.mode : "OPENCV";
    const modelShort = options.model === "general-x4v3" ? "general-x4v3" : "x4plus";
    const modeLabel =
      mode === "HYBRID"
        ? `Kết hợp Real-ESRGAN (${modelShort}, ${options.outscale ?? 2}×) + OpenCV`
        : mode === "REAL_ESRGAN"
          ? `Real-ESRGAN (${modelShort}, ${options.outscale ?? 2}×)`
          : "OpenCV";

    syncModeOverview(options);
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
        hint.textContent = `Đang gửi ảnh tới Backend bằng chế độ ${modeLabel}...`;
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
        hint.textContent = `Sẵn sàng xử lý (${modeLabel}): ${state.selectedFile?.name ?? "ảnh đã chọn"}`;
        hint.dataset.state = "ready";
        break;
      default:
        hint.textContent = `Chọn ảnh tài liệu để bắt đầu (chế độ hiện tại: ${modeLabel}).`;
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
      const result = await processImage(currentState.selectedFile, {
        options: currentState.processingOptions
      });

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