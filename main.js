import { mountHeader } from "./core/components/header/header.js";
import { mountFooter } from "./core/components/footer/footer.js";
import { mountUpload } from "./features/upload/upload.js";
import { mountResult } from "./features/result/result.js";
import { mountComparison } from "./features/comparison/comparison.js";
import { mountProcessing } from "./features/processing/processing.js";
import { requireAuth } from "./core/auth/session.js";
import { fetchCurrentUser } from "./core/api/auth-api.js";

const mounts = [
  {
    name: "header",
    root: document.getElementById("header-root"),
    mount: mountHeader
  },
  {
    name: "footer",
    root: document.getElementById("footer-root"),
    mount: mountFooter
  },
  {
    name: "upload",
    root: document.getElementById("upload-root"),
    mount: mountUpload
  },
  {
    name: "result",
    root: document.getElementById("result-root"),
    mount: mountResult
  },
  {
    name: "comparison",
    root: document.getElementById("comparison-root"),
    mount: mountComparison
  }
];

function showMountError(root, message) {
  if (!root) {
    return;
  }

  root.replaceChildren();

  const fallback = document.createElement("div");
  fallback.className = "fragment-placeholder";
  fallback.setAttribute("role", "alert");
  fallback.textContent = message;
  root.append(fallback);
}

async function boot() {
  document.documentElement.classList.add("js");

  if (!requireAuth()) {
    return;
  }

  try {
    await fetchCurrentUser();
  } catch (error) {
    if (error?.status === 401) {
      return;
    }

    console.warn("Không thể xác minh phiên đăng nhập, dùng thông tin đã lưu:", error);
  }

  await Promise.all(
    mounts.map(async ({ name, root, mount }) => {
      try {
        await mount(root);
      } catch (error) {
        console.error(`Không thể khởi tạo ${name}:`, error);
        showMountError(
          root,
          "Không thể tải thành phần giao diện. Hãy chạy website qua Live Server hoặc một máy chủ HTTP."
        );
      }
    })
  );

  try {
    mountProcessing();
  } catch (error) {
    console.error("Không thể khởi tạo điều khiển xử lý ảnh:", error);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
