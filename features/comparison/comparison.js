import { APP_CONFIG } from "../../core/config/app-config.js";
import { appStore, STATUS } from "../../core/state/app-store.js";
import { loadFragment, qs, qsa } from "../../core/utils/dom-utils.js";

export async function mountComparison(root) {
  if (!root) {
    return;
  }

  await loadFragment("features/comparison/comparison.fragment", root, {
    timeoutMs: APP_CONFIG.fragmentTimeoutMs
  });

  initComparison(root);
}

function initComparison(root) {
  const section = document.getElementById("so-sanh");
  const buttons = qsa("[data-mode]", root);
  const views = new Map(
    qsa("[data-comparison-view]", root).map((element) => [
      element.dataset.comparisonView,
      element
    ])
  );

  const stage = qs('[data-role="comparison-stage"]', root);
  const range = qs('[data-role="slider-range"]', root);
  const originalImages = [
    qs('[data-role="side-original"]', root),
    qs('[data-role="slider-original"]', root)
  ].filter(Boolean);
  const enhancedImages = [
    qs('[data-role="side-enhanced"]', root),
    qs('[data-role="slider-enhanced"]', root)
  ].filter(Boolean);

  if (!stage || !range) {
    return;
  }

  let lastRenderedResult = null;

  const updateSlider = (value) => {
    const position = Math.min(100, Math.max(0, Number(value) || 0));

    stage.style.setProperty("--comparison-position", `${position}%`);
    range.value = String(position);
    range.setAttribute(
      "aria-valuetext",
      `${position}% ảnh gốc và ${100 - position}% ảnh cải thiện`
    );
  };

  const setMode = (mode) => {
    for (const [viewName, element] of views) {
      element.hidden = viewName !== mode;
    }

    buttons.forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  const clearComparison = () => {
    for (const image of [...originalImages, ...enhancedImages]) {
      image.removeAttribute("src");
    }

    lastRenderedResult = null;

    if (section) {
      section.hidden = true;
    }
  };

  const fillComparison = (result, state) => {
    if (!state.previewUrl) {
      throw new Error("Không tìm thấy ảnh gốc để so sánh.");
    }

    const enhanced = result.enhancedImage || {};
    const enhancedSrc = result.enhancedUrl;

    if (!enhancedSrc) {
      throw new Error("Không tìm thấy ảnh cải thiện để so sánh.");
    }

    const width = enhanced.width || state.imageInfo?.width || 1;
    const height = enhanced.height || state.imageInfo?.height || 1;
    const ratio = Math.max(0.2, Math.min(5, width / height));

    for (const image of originalImages) {
      image.src = state.previewUrl;
    }

    for (const image of enhancedImages) {
      image.src = enhancedSrc;
    }

    stage.style.setProperty("--comparison-ratio", String(Math.round(ratio * 1000) / 1000));
    updateSlider(APP_CONFIG.comparisonDefaultPosition);
    setMode("side");
    lastRenderedResult = result;

    if (section) {
      section.hidden = false;
    }
  };

  buttons.forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode));
  });

  range.addEventListener("input", () => updateSlider(range.value));

  const render = (state) => {
    if (state.status === STATUS.SUCCESS && state.result) {
      if (lastRenderedResult === state.result) {
        return;
      }

      try {
        fillComparison(state.result, state);
      } catch (error) {
        console.error("Comparison rendering failed:", error);
        clearComparison();
      }

      return;
    }

    if (lastRenderedResult) {
      clearComparison();
    } else if (section) {
      section.hidden = true;
    }
  };

  const unsubscribe = appStore.subscribe(render);
  render(appStore.getState());

  window.addEventListener("pagehide", () => {
    unsubscribe();
  });
}
