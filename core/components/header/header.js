import { APP_CONFIG } from "../../config/app-config.js";
import { checkHealth } from "../../api/image-api.js";
import { logout } from "../../api/auth-api.js";
import {
  getCurrentUser,
  isAdmin,
  redirectToLogin
} from "../../auth/session.js";
import { loadFragment, qs, qsa } from "../../utils/dom-utils.js";

export async function mountHeader(root) {
  if (!root) {
    return;
  }

  await loadFragment("core/components/header/header.fragment", root, {
    timeoutMs: APP_CONFIG.fragmentTimeoutMs
  });

  const header = qs("#site-header", root);

  if (!header) {
    return;
  }

  setupAccount(header);
  setupActiveNavigation(header);
  setupMobileMenu(header);
  setupActiveSection(header);
  setupScrollState(header);
  setupConnectionStatus(header);
}

function setupAccount(header) {
  const user = getCurrentUser();
  const account = qs("#header-account", header);
  const name = qs("#header-account-name", header);
  const role = qs("#header-account-role", header);
  const avatar = qs("#header-account-avatar", header);
  const logoutButton = qs("#header-logout", header);

  if (!user || !account) {
    account?.remove();
    return;
  }

  const displayName = user.displayName || user.username || "Người dùng";
  const admin = user.role === "ADMIN";

  if (name) {
    name.textContent = displayName;
    name.title = `${displayName} (${user.email || user.username})`;
  }

  if (role) {
    role.textContent = admin ? "Quản trị viên" : "Thành viên";
  }

  if (avatar) {
    avatar.textContent = displayName.trim().charAt(0).toUpperCase() || "U";
    avatar.dataset.role = admin ? "admin" : "user";
  }

  account.classList.toggle("is-admin", admin);

  logoutButton?.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.classList.add("is-loading");

    try {
      await logout();
    } finally {
      redirectToLogin();
    }
  });
}

function setupActiveNavigation(header) {
  const page = document.body?.dataset?.page || "";

  qsa("[data-page]", header).forEach((link) => {
    link.classList.toggle("is-active", link.dataset.page === page);
  });

  qsa("[data-admin-only]", header).forEach((element) => {
    element.hidden = !isAdmin();
  });
}

function setupMobileMenu(header) {
  const toggle = qs("#nav-toggle", header);
  const nav = qs("#site-nav", header);

  if (!toggle || !nav) {
    return;
  }

  const closeMenu = () => {
    header.classList.remove("is-menu-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Mở menu điều hướng");
  };

  const openMenu = () => {
    header.classList.add("is-menu-open");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Đóng menu điều hướng");
  };

  toggle.addEventListener("click", () => {
    if (header.classList.contains("is-menu-open")) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  qsa("a", nav).forEach((link) => link.addEventListener("click", closeMenu));

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (!header.classList.contains("is-menu-open")) {
      return;
    }

    if (!header.contains(event.target)) {
      closeMenu();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) {
      closeMenu();
    }
  });
}

function setupActiveSection(header) {
  const links = qsa("[data-section]", header);

  // Trên trang chủ, chuyển liên kết section thành dạng hash để cuộn mượt.
  links.forEach((link) => {
    if (document.getElementById(link.dataset.section)) {
      link.href = `#${link.dataset.section}`;
    }
  });

  const sections = links
    .map((link) => document.getElementById(link.dataset.section))
    .filter(Boolean);

  if (!sections.length || typeof IntersectionObserver !== "function") {
    return;
  }

  const setActive = (sectionId) => {
    links.forEach((link) => {
      link.classList.toggle(
        "is-active",
        link.dataset.section === sectionId && !link.hidden
      );
    });
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

      if (visible[0]?.target?.id) {
        setActive(visible[0].target.id);
      }
    },
    {
      rootMargin: "-20% 0px -55% 0px",
      threshold: [0.1, 0.35, 0.6]
    }
  );

  sections.forEach((section) => observer.observe(section));
}

function setupScrollState(header) {
  const update = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 12);
  };

  update();
  window.addEventListener("scroll", update, { passive: true });
}

function setupConnectionStatus(header) {
  const button = qs("#connection-status", header);

  if (!button) {
    return;
  }

  const label = qs(".connection-status__label", button);
  let checking = false;
  let intervalId = null;

  const render = (state, text, title) => {
    button.dataset.state = state;
    label.textContent = text;
    button.title = title;
  };

  const update = async () => {
    if (checking) {
      return;
    }

    checking = true;
    render("checking", "Đang kiểm tra", "Đang kiểm tra kết nối máy chủ");

    try {
      await checkHealth();
      render("online", "Máy chủ trực tuyến", "Backend đang hoạt động tại localhost:8080");
    } catch {
      render("offline", "Máy chủ ngoại tuyến", "Không thể kết nối Backend. Nhấn để thử lại.");
    } finally {
      checking = false;
    }
  };

  button.addEventListener("click", update);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      update();
    }
  });

  update();
  intervalId = window.setInterval(update, APP_CONFIG.healthCheckIntervalMs);

  window.addEventListener("pagehide", () => {
    window.clearInterval(intervalId);
  });
}
