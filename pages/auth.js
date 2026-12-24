import { login, register } from "../core/api/auth-api.js";
import { getFriendlyApiError } from "../core/api/http.js";
import {
  redirectIfAuthenticated,
  safeNextUrl
} from "../core/auth/session.js";

const MIN_PASSWORD_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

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

function showError(form, message) {
  const errorBox = form.querySelector("#auth-error");

  if (!errorBox) {
    return;
  }

  errorBox.textContent = message;
  errorBox.hidden = false;
}

function clearError(form) {
  const errorBox = form.querySelector("#auth-error");

  if (!errorBox) {
    return;
  }

  errorBox.hidden = true;
  errorBox.textContent = "";

  form.querySelectorAll("[aria-invalid='true']").forEach((input) => {
    input.removeAttribute("aria-invalid");
  });
}

function markInvalid(input) {
  input?.setAttribute("aria-invalid", "true");
  input?.focus();
}

function setSubmitting(form, submitting) {
  const button = form.querySelector("#auth-submit");

  if (!button) {
    return;
  }

  button.disabled = submitting;
  button.classList.toggle("is-loading", submitting);
  button.setAttribute("aria-busy", String(submitting));

  const label = button.querySelector(".btn__label");

  if (label) {
    label.textContent = submitting
      ? form.dataset.loadingLabel
      : form.dataset.defaultLabel;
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

function afterAuthSuccess() {
  const next = new URLSearchParams(window.location.search).get("next");
  window.location.replace(safeNextUrl(next));
}

function initLoginForm() {
  const form = document.getElementById("login-form");

  if (!form) {
    return;
  }

  form.dataset.defaultLabel = "Đăng nhập";
  form.dataset.loadingLabel = "Đang đăng nhập...";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError(form);

    const identifier = form.elements.usernameOrEmail;
    const password = form.elements.password;

    if (!identifier.value.trim()) {
      showError(form, "Vui lòng nhập tên đăng nhập hoặc email.");
      markInvalid(identifier);
      return;
    }

    if (!password.value) {
      showError(form, "Vui lòng nhập mật khẩu.");
      markInvalid(password);
      return;
    }

    setSubmitting(form, true);

    try {
      await login({
        usernameOrEmail: identifier.value.trim(),
        password: password.value
      });
      afterAuthSuccess();
    } catch (error) {
      showError(form, getFriendlyApiError(error));
      setSubmitting(form, false);
    }
  });
}

function initRegisterForm() {
  const form = document.getElementById("register-form");

  if (!form) {
    return;
  }

  form.dataset.defaultLabel = "Tạo tài khoản";
  form.dataset.loadingLabel = "Đang tạo tài khoản...";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError(form);

    const username = form.elements.username;
    const email = form.elements.email;
    const displayName = form.elements.displayName;
    const password = form.elements.password;
    const confirm = form.elements.confirmPassword;

    const value = username.value.trim();

    if (value.length < 3 || value.length > 32) {
      showError(form, "Tên đăng nhập phải có từ 3 đến 32 ký tự.");
      markInvalid(username);
      return;
    }

    if (!USERNAME_PATTERN.test(value)) {
      showError(form, "Tên đăng nhập chỉ gồm chữ cái, chữ số và các ký tự . _ -");
      markInvalid(username);
      return;
    }

    if (!EMAIL_PATTERN.test(email.value.trim())) {
      showError(form, "Email không hợp lệ. Vui lòng kiểm tra lại.");
      markInvalid(email);
      return;
    }

    if (password.value.length < MIN_PASSWORD_LENGTH) {
      showError(form, `Mật khẩu phải có tối thiểu ${MIN_PASSWORD_LENGTH} ký tự.`);
      markInvalid(password);
      return;
    }

    if (password.value !== confirm.value) {
      showError(form, "Mật khẩu nhập lại không khớp.");
      markInvalid(confirm);
      return;
    }

    setSubmitting(form, true);

    try {
      await register({
        username: value,
        email: email.value.trim(),
        displayName: displayName.value.trim(),
        password: password.value
      });
      afterAuthSuccess();
    } catch (error) {
      showError(form, getFriendlyApiError(error));
      setSubmitting(form, false);
    }
  });
}

function boot() {
  if (redirectIfAuthenticated()) {
    return;
  }

  initPasswordToggles();
  initLoginForm();
  initRegisterForm();

  const year = document.getElementById("footer-year");

  if (year) {
    year.textContent = String(new Date().getFullYear());
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
