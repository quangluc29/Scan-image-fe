import { mountHeader } from "../core/components/header/header.js";
import { mountFooter } from "../core/components/footer/footer.js";
import {
  changePassword,
  fetchCurrentUser,
  updateProfile
} from "../core/api/auth-api.js";
import { getFriendlyApiError } from "../core/api/http.js";
import { getCurrentUser, requireAuth } from "../core/auth/session.js";
import { notifyError, notifySuccess } from "../core/notification/notification.js";
import { qs, setText } from "../core/utils/dom-utils.js";

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 100;
const MAX_BCRYPT_BYTES = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "medium",
  timeStyle: "short"
});

function formatDate(value) {
  if (!value) {
    return "—";
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : dateFormatter.format(parsed);
}

function utf8ByteLength(text) {
  return new TextEncoder().encode(text).length;
}

function initPasswordToggles() {
  document.querySelectorAll("[data-toggle-password]").forEach((button) => {
    const input = document.getElementById(button.dataset.togglePassword);

    if (!input) {
      return;
    }

    button.addEventListener("click", () => {
      const willShow = input.type === "password";
      input.type = willShow ? "text" : "password";
      button.textContent = willShow ? "Ẩn" : "Hiện";
      button.setAttribute("aria-pressed", String(willShow));
    });
  });
}

function showFormError(form, errorEl, message) {
  if (!errorEl) {
    return;
  }

  errorEl.textContent = message;
  errorEl.hidden = false;
}

function clearFormError(form, errorEl) {
  if (errorEl) {
    errorEl.hidden = true;
    errorEl.textContent = "";
  }

  form?.querySelectorAll("[aria-invalid='true']").forEach((input) => {
    input.removeAttribute("aria-invalid");
  });
}

function markInvalid(input) {
  input?.setAttribute("aria-invalid", "true");
  input?.focus();
}

function setSubmitting(button, submitting, defaultLabel, loadingLabel) {
  if (!button) {
    return;
  }

  button.disabled = submitting;
  button.classList.toggle("is-loading", submitting);
  button.setAttribute("aria-busy", String(submitting));

  const label = button.querySelector(".btn__label");

  if (label) {
    label.textContent = submitting ? loadingLabel : defaultLabel;
  }

  const spinner = button.querySelector(".btn__spinner");

  if (submitting && !spinner) {
    const element = document.createElement("span");
    element.className = "btn__spinner";
    element.setAttribute("aria-hidden", "true");
    button.prepend(element);
  } else if (!submitting && spinner) {
    spinner.remove();
  }
}

function syncHeaderAccount(user) {
  const displayName = user.displayName || user.username || "Người dùng";
  const admin = user.role === "ADMIN";
  const headerName = document.getElementById("header-account-name");
  const headerAvatar = document.getElementById("header-account-avatar");

  if (headerName) {
    headerName.textContent = displayName;
    headerName.title = `${displayName} (${user.email || user.username})`;
  }

  if (headerAvatar) {
    headerAvatar.textContent = displayName.trim().charAt(0).toUpperCase() || "U";
    headerAvatar.dataset.role = admin ? "admin" : "user";
  }
}

function renderProfile(user) {
  if (!user) {
    return;
  }

  const displayName = user.displayName || user.username || "Người dùng";
  const admin = user.role === "ADMIN";

  const avatar = document.getElementById("profile-avatar");
  if (avatar) {
    avatar.textContent = displayName.trim().charAt(0).toUpperCase() || "U";
    avatar.dataset.role = admin ? "admin" : "user";
  }

  setText(document.getElementById("profile-summary-name"), displayName);
  setText(document.getElementById("profile-summary-username"), `@${user.username || ""}`);
  setText(
    document.getElementById("profile-summary-role"),
    admin ? "Quản trị viên (ADMIN)" : "Thành viên (USER)"
  );
  setText(
    document.getElementById("profile-summary-status"),
    user.enabled === false ? "Đã khóa" : "Đang hoạt động"
  );
  setText(document.getElementById("profile-summary-email"), user.email);
  setText(document.getElementById("profile-summary-created"), formatDate(user.createdAt));

  const usernameInput = document.getElementById("profile-username");
  const displayNameInput = document.getElementById("profile-display-name");
  const emailInput = document.getElementById("profile-email");

  if (usernameInput) {
    usernameInput.value = user.username || "";
  }

  if (displayNameInput) {
    displayNameInput.value = user.displayName || "";
  }

  if (emailInput) {
    emailInput.value = user.email || "";
  }

  syncHeaderAccount(user);
}

function initProfileForm() {
  const form = document.getElementById("profile-form");
  const errorEl = document.getElementById("profile-error");
  const submitButton = document.getElementById("profile-submit");

  if (!form) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFormError(form, errorEl);

    const displayNameInput = form.elements.displayName;
    const emailInput = form.elements.email;

    const displayName = displayNameInput.value.trim();
    const email = emailInput.value.trim();

    if (displayName.length > 120) {
      showFormError(form, errorEl, "Tên hiển thị không được vượt quá 120 ký tự.");
      markInvalid(displayNameInput);
      return;
    }

    if (!EMAIL_PATTERN.test(email)) {
      showFormError(form, errorEl, "Email không hợp lệ. Vui lòng kiểm tra lại.");
      markInvalid(emailInput);
      return;
    }

    setSubmitting(submitButton, true, "Lưu thông tin", "Đang lưu...");

    try {
      const updatedUser = await updateProfile({ displayName, email });
      renderProfile(updatedUser);
      notifySuccess("Thông tin cá nhân đã được cập nhật.", {
        title: "Cập nhật thành công"
      });
    } catch (error) {
      const message = getFriendlyApiError(error);
      showFormError(form, errorEl, message);
      notifyError(message, { title: "Không thể cập nhật hồ sơ" });
    } finally {
      setSubmitting(submitButton, false, "Lưu thông tin", "Đang lưu...");
    }
  });
}

function initPasswordForm() {
  const form = document.getElementById("password-form");
  const errorEl = document.getElementById("password-error");
  const submitButton = document.getElementById("password-submit");

  if (!form) {
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFormError(form, errorEl);

    const currentInput = form.elements.currentPassword;
    const newInput = form.elements.newPassword;
    const confirmInput = form.elements.confirmPassword;

    const currentPassword = currentInput.value;
    const newPassword = newInput.value;
    const confirmPassword = confirmInput.value;

    if (!currentPassword) {
      showFormError(form, errorEl, "Vui lòng nhập mật khẩu hiện tại.");
      markInvalid(currentInput);
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      showFormError(
        form,
        errorEl,
        `Mật khẩu mới phải từ ${MIN_PASSWORD_LENGTH} đến ${MAX_PASSWORD_LENGTH} ký tự.`
      );
      markInvalid(newInput);
      return;
    }

    if (utf8ByteLength(newPassword) > MAX_BCRYPT_BYTES) {
      showFormError(
        form,
        errorEl,
        `Mật khẩu mới quá dài (tối đa ${MAX_BCRYPT_BYTES} byte theo chuẩn BCrypt).`
      );
      markInvalid(newInput);
      return;
    }

    if (newPassword !== confirmPassword) {
      showFormError(form, errorEl, "Mật khẩu nhập lại không khớp.");
      markInvalid(confirmInput);
      return;
    }

    if (newPassword === currentPassword) {
      showFormError(form, errorEl, "Mật khẩu mới phải khác mật khẩu hiện tại.");
      markInvalid(newInput);
      return;
    }

    setSubmitting(submitButton, true, "Đổi mật khẩu", "Đang cập nhật...");

    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      form.reset();
      notifySuccess("Mật khẩu đã được thay đổi. Các phiên đăng nhập khác đã bị thu hồi.", {
        title: "Đổi mật khẩu thành công"
      });
    } catch (error) {
      const message = getFriendlyApiError(error);
      showFormError(form, errorEl, message);
      notifyError(message, { title: "Đổi mật khẩu thất bại" });
    } finally {
      setSubmitting(submitButton, false, "Đổi mật khẩu", "Đang cập nhật...");
    }
  });
}

async function boot() {
  if (!requireAuth()) {
    return;
  }

  initPasswordToggles();
  initProfileForm();
  initPasswordForm();

  const cachedUser = getCurrentUser();
  if (cachedUser) {
    renderProfile(cachedUser);
  }

  await Promise.all([
    mountHeader(qs("#header-root")),
    mountFooter(qs("#footer-root"))
  ]);

  try {
    const freshUser = await fetchCurrentUser();
    renderProfile(freshUser);
  } catch (error) {
    if (error?.status !== 401) {
      notifyError(getFriendlyApiError(error), {
        title: "Không tải được hồ sơ mới nhất"
      });
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
