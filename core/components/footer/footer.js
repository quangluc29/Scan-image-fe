import { APP_CONFIG } from "../../config/app-config.js";
import { loadFragment, qs } from "../../utils/dom-utils.js";

export async function mountFooter(root) {
  if (!root) {
    return;
  }

  await loadFragment("core/components/footer/footer.fragment", root, {
    timeoutMs: APP_CONFIG.fragmentTimeoutMs
  });

  const year = qs("#footer-year", root);

  if (year) {
    year.textContent = String(new Date().getFullYear());
  }
}
