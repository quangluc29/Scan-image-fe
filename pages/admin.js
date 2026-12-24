import { APP_CONFIG } from "../core/config/app-config.js";
import { mountHeader } from "../core/components/header/header.js";
import { mountFooter } from "../core/components/footer/footer.js";
import { getCurrentUser, requireAuth } from "../core/auth/session.js";
import {
  checkHealth,
  deleteAdminHistory,
  downloadHistoryImage,
  fetchAdminHistory,
  fetchAdminStats,
  fetchAdminUsers,
  fetchHistoryImageUrl,
  getFriendlyApiError,
  updateUserRole,
  updateUserStatus
} from "../core/api/image-api.js";
import { openLightbox } from "../core/components/lightbox/lightbox.js";
import { notifyError, notifySuccess } from "../core/notification/notification.js";
import { qs, setText } from "../core/utils/dom-utils.js";

const ROLE_LABELS = Object.freeze({
  ADMIN: "Quản trị viên",
  USER: "Thành viên"
});

const dateFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short"
});

const state = {
  tab: "users",
  users: {
    page: 0,
    totalPages: 0,
    totalItems: 0,
    query: "",
    loading: false,
    controller: null
  },
  history: {
    page: 0,
    totalPages: 0,
    totalItems: 0,
    loading: false,
    controller: null,
    items: [],
    thumbnailUrls: new Map()
  }
};

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

function durationLabel(milliseconds) {
  const value = Number(milliseconds);

  if (!Number.isFinite(value) || value < 0) {
    return "—";
  }

  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} giây`;
}

function releaseHistoryThumbnails() {
  for (const url of state.history.thumbnailUrls.values()) {
    URL.revokeObjectURL(url);
  }

  state.history.thumbnailUrls.clear();
}

/* ------------------------- Thống kê ------------------------- */

async function loadStats() {
  try {
    const stats = await fetchAdminStats();

    setText(qs("[data-stat='totalUsers']"), stats.totalUsers);
    setText(
      qs("[data-stat='activeUsers']"),
      `${stats.activeUsers} tài khoản đang hoạt động`
    );
    setText(qs("[data-stat='totalProcessedImages']"), stats.totalProcessedImages);
    setText(qs("[data-stat='processedToday']"), stats.processedToday);
    qs("#admin-stats")?.setAttribute("aria-busy", "false");
  } catch (error) {
    notifyError(getFriendlyApiError(error), { title: "Không tải được thống kê" });
  }
}

async function loadHealth() {
  const element = qs("#admin-health-value");

  if (!element) {
    return;
  }

  try {
    await checkHealth();
    element.textContent = "Trực tuyến";
    element.style.color = "var(--color-success)";
  } catch {
    element.textContent = "Ngoại tuyến";
    element.style.color = "var(--color-error)";
  }
}

/* ------------------------- Người dùng ------------------------- */

function renderUsers(pageData) {
  const body = qs("#admin-users-body");

  if (!body) {
    return;
  }

  body.replaceChildren();

  if (!pageData.items?.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "table-empty";
    cell.textContent = state.users.query
      ? "Không tìm thấy người dùng phù hợp."
      : "Chưa có người dùng nào.";
    row.append(cell);
    body.append(row);
  } else {
    const currentUserId = getCurrentUser()?.id;

    pageData.items.forEach((user) => {
      body.append(buildUserRow(user, currentUserId));
    });
  }

  const nav = qs("#admin-users-pagination");
  nav.hidden = pageData.totalPages <= 1;
  setText(qs("#admin-users-page-label"), `Trang ${pageData.page + 1} / ${pageData.totalPages}`);
  qs("#admin-users-prev").disabled = pageData.page <= 0;
  qs("#admin-users-next").disabled = pageData.page >= pageData.totalPages - 1;
  setText(
    qs("#admin-summary"),
    `${pageData.totalItems} người dùng${state.users.query ? ` khớp với “${state.users.query}”` : ""}.`
  );
}

function buildUserRow(user, currentUserId) {
  const row = document.createElement("tr");
  const isSelf = user.id === currentUserId;

  const idCell = document.createElement("td");
  idCell.textContent = String(user.id);

  const identityCell = document.createElement("td");
  const title = document.createElement("span");
  title.className = "cell-title";
  title.textContent = user.displayName || user.username;
  const sub = document.createElement("span");
  sub.className = "cell-sub";
  sub.textContent = `${user.username} · ${user.email}`;
  identityCell.append(title, sub);

  const roleCell = document.createElement("td");
  const select = document.createElement("select");
  select.className = "role-select";
  select.setAttribute("aria-label", `Vai trò của ${user.username}`);

  ["USER", "ADMIN"].forEach((role) => {
    const option = document.createElement("option");
    option.value = role;
    option.textContent = ROLE_LABELS[role];
    option.selected = user.role === role;
    select.append(option);
  });

  select.disabled = isSelf;

  if (isSelf) {
    select.title = "Bạn không thể tự thay đổi vai trò của mình.";
  }

  const previousRole = user.role;

  select.addEventListener("change", async () => {
    const nextRole = select.value;
    select.disabled = true;

    try {
      const updated = await updateUserRole(user.id, nextRole);
      notifySuccess(
        `Đã đổi vai trò của ${updated.username} thành ${ROLE_LABELS[updated.role]}.`,
        { title: "Cập nhật thành công" }
      );
      await Promise.all([loadUsers(state.users.page), loadStats()]);
    } catch (error) {
      select.value = previousRole;
      notifyError(getFriendlyApiError(error), { title: "Không thể đổi vai trò" });
    } finally {
      select.disabled = isSelf;
    }
  });

  roleCell.append(select);

  const statusCell = document.createElement("td");
  const statusButton = document.createElement("button");
  statusButton.type = "button";
  statusButton.className = "status-toggle";
  statusButton.dataset.enabled = String(user.enabled);
  statusButton.textContent = user.enabled ? "Đang hoạt động" : "Đã khóa";
  statusButton.disabled = isSelf;
  statusButton.title = isSelf
    ? "Bạn không thể tự khóa tài khoản của mình."
    : "Nhấn để đổi trạng thái tài khoản";

  statusButton.addEventListener("click", async () => {
    statusButton.disabled = true;
    const nextEnabled = !user.enabled;

    try {
      const updated = await updateUserStatus(user.id, nextEnabled);
      notifySuccess(
        updated.enabled
          ? `Đã mở khóa tài khoản ${updated.username}.`
          : `Đã khóa tài khoản ${updated.username}.`,
        { title: "Cập nhật thành công" }
      );
      await Promise.all([loadUsers(state.users.page), loadStats()]);
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Không thể đổi trạng thái" });
      statusButton.disabled = false;
    }
  });

  statusCell.append(statusButton);

  const dateCell = document.createElement("td");
  dateCell.textContent = formatDate(user.createdAt);

  row.append(idCell, identityCell, roleCell, statusCell, dateCell);
  return row;
}

async function loadUsers(page = state.users.page) {
  if (state.users.loading) {
    return;
  }

  state.users.loading = true;
  state.users.controller?.abort();
  const controller = new AbortController();
  state.users.controller = controller;

  const body = qs("#admin-users-body");
  body.innerHTML = '<tr><td colspan="5" class="table-empty">Đang tải người dùng...</td></tr>';

  try {
    const pageData = await fetchAdminUsers({
      page,
      size: APP_CONFIG.adminPageSize,
      query: state.users.query,
      signal: controller.signal
    });

    state.users.page = pageData.page;
    state.users.totalPages = pageData.totalPages;
    state.users.totalItems = pageData.totalItems;
    renderUsers(pageData);
  } catch (error) {
    if (error?.code === "ABORTED") {
      return;
    }

    body.innerHTML = '<tr><td colspan="5" class="table-empty">Không thể tải danh sách người dùng.</td></tr>';
    notifyError(getFriendlyApiError(error), { title: "Tải người dùng thất bại" });
  } finally {
    state.users.loading = false;
  }
}

/* ------------------------- Lịch sử ------------------------- */

function renderHistory(pageData) {
  const body = qs("#admin-history-body");

  if (!body) {
    return;
  }

  releaseHistoryThumbnails();
  body.replaceChildren();
  state.history.items = pageData.items || [];

  if (!pageData.items?.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
    cell.className = "table-empty";
    cell.textContent = "Hệ thống chưa có lần xử lý ảnh nào.";
    row.append(cell);
    body.append(row);
  } else {
    pageData.items.forEach((item) => {
      body.append(buildHistoryRow(item));
    });
  }

  const nav = qs("#admin-history-pagination");
  nav.hidden = pageData.totalPages <= 1;
  setText(
    qs("#admin-history-page-label"),
    `Trang ${pageData.page + 1} / ${pageData.totalPages}`
  );
  qs("#admin-history-prev").disabled = pageData.page <= 0;
  qs("#admin-history-next").disabled = pageData.page >= pageData.totalPages - 1;
  setText(qs("#admin-summary"), `${pageData.totalItems} lần xử lý ảnh trên hệ thống.`);
}

function buildHistoryRow(item) {
  const row = document.createElement("tr");

  const thumbCell = document.createElement("td");
  const thumbnail = document.createElement("img");
  thumbnail.alt = "";
  thumbnail.width = 56;
  thumbnail.height = 42;
  thumbnail.loading = "lazy";
  thumbnail.style.objectFit = "cover";
  thumbnail.style.borderRadius = "6px";
  thumbnail.style.background = "var(--color-surface-muted)";
  thumbnail.hidden = true;
  thumbCell.append(thumbnail);

  fetchHistoryImageUrl(item.id, "result")
    .then((url) => {
      if (!document.body.contains(thumbnail)) {
        URL.revokeObjectURL(url);
        return;
      }

      state.history.thumbnailUrls.set(item.id, url);
      thumbnail.src = url;
      thumbnail.hidden = false;
    })
    .catch(() => {
      thumbnail.hidden = true;
    });

  const ownerCell = document.createElement("td");
  const ownerTitle = document.createElement("span");
  ownerTitle.className = "cell-title";
  ownerTitle.textContent = item.owner?.displayName || item.owner?.username || "—";
  const ownerSub = document.createElement("span");
  ownerSub.className = "cell-sub";
  ownerSub.textContent = item.owner?.username ? `@${item.owner.username}` : "";
  ownerCell.append(ownerTitle, ownerSub);

  const fileCell = document.createElement("td");
  fileCell.textContent = item.originalImage?.filename || "—";
  fileCell.title = fileCell.textContent;

  const sizeCell = document.createElement("td");
  sizeCell.textContent = `${item.originalImage?.width || "?"} × ${item.originalImage?.height || "?"} px`;

  const timeCell = document.createElement("td");
  timeCell.textContent = durationLabel(item.processingTimeMs);

  const dateCell = document.createElement("td");
  dateCell.textContent = formatDate(item.createdAt);

  const actionsCell = document.createElement("td");
  const actions = document.createElement("div");
  actions.className = "cell-actions";

  const viewButton = document.createElement("button");
  viewButton.type = "button";
  viewButton.className = "btn btn--secondary btn--sm";
  viewButton.textContent = "Xem";

  viewButton.addEventListener("click", async () => {
    viewButton.disabled = true;

    try {
      const resultUrl = await fetchHistoryImageUrl(item.id, "result");

      openLightbox({
        src: resultUrl,
        alt: `Ảnh cải thiện của ${item.originalImage?.filename || "tài liệu"}`,
        title: item.enhancedImage?.filename || "Ảnh cải thiện",
        subtitle: `Người xử lý: ${item.owner?.username || "—"} · Gốc: ${item.originalImage?.filename || "—"}`,
        onDownload: () => {
          downloadHistoryImage(
            item.id,
            "result",
            item.enhancedImage?.filename || "document-enhanced.png"
          ).catch((error) => {
            notifyError(getFriendlyApiError(error), { title: "Tải ảnh thất bại" });
          });
        }
      });
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Không tải được ảnh" });
    } finally {
      viewButton.disabled = false;
    }
  });

  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.className = "btn btn--ghost btn--sm";
  downloadButton.textContent = "Tải";

  downloadButton.addEventListener("click", async () => {
    downloadButton.disabled = true;

    try {
      await downloadHistoryImage(
        item.id,
        "result",
        item.enhancedImage?.filename || "document-enhanced.png"
      );
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Tải ảnh thất bại" });
    } finally {
      downloadButton.disabled = false;
    }
  });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "btn btn--ghost btn--sm";
  deleteButton.textContent = "Xóa";

  deleteButton.addEventListener("click", async () => {
    const confirmed = window.confirm(
      "Xóa bản ghi lịch sử này cùng ảnh gốc và ảnh kết quả trên máy chủ?"
    );

    if (!confirmed) {
      return;
    }

    deleteButton.disabled = true;

    try {
      await deleteAdminHistory(item.id);
      notifySuccess("Đã xóa bản ghi lịch sử.", { title: "Xóa thành công" });

      const nextPage = state.history.items.length === 1
        ? Math.max(0, state.history.page - 1)
        : state.history.page;

      await Promise.all([loadHistory(nextPage), loadStats()]);
    } catch (error) {
      notifyError(getFriendlyApiError(error), { title: "Xóa thất bại" });
      deleteButton.disabled = false;
    }
  });

  actions.append(viewButton, downloadButton, deleteButton);
  actionsCell.append(actions);

  row.append(thumbCell, ownerCell, fileCell, sizeCell, timeCell, dateCell, actionsCell);
  return row;
}

async function loadHistory(page = state.history.page) {
  if (state.history.loading) {
    return;
  }

  state.history.loading = true;
  state.history.controller?.abort();
  const controller = new AbortController();
  state.history.controller = controller;

  const body = qs("#admin-history-body");
  body.innerHTML = '<tr><td colspan="7" class="table-empty">Đang tải lịch sử...</td></tr>';

  try {
    const pageData = await fetchAdminHistory({
      page,
      size: APP_CONFIG.adminPageSize,
      signal: controller.signal
    });

    state.history.page = pageData.page;
    state.history.totalPages = pageData.totalPages;
    state.history.totalItems = pageData.totalItems;
    renderHistory(pageData);
  } catch (error) {
    if (error?.code === "ABORTED") {
      return;
    }

    body.innerHTML = '<tr><td colspan="7" class="table-empty">Không thể tải lịch sử xử lý.</td></tr>';
    notifyError(getFriendlyApiError(error), { title: "Tải lịch sử thất bại" });
  } finally {
    state.history.loading = false;
  }
}

/* ------------------------- Điều hướng tab ------------------------- */

function switchTab(tab) {
  state.tab = tab === "history" ? "history" : "users";

  document.querySelectorAll("[data-tab]").forEach((button) => {
    const active = button.dataset.tab === state.tab;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });

  qs("#admin-users-panel").hidden = state.tab !== "users";
  qs("#admin-history-panel").hidden = state.tab !== "history";
  qs("#admin-search-wrap").hidden = state.tab !== "users";

  if (state.tab === "users") {
    loadUsers(state.users.page);
  } else {
    loadHistory(state.history.page);
  }
}

function bindControls() {
  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => switchTab(button.dataset.tab));
  });

  qs("#admin-refresh")?.addEventListener("click", () => {
    loadStats();
    loadHealth();

    if (state.tab === "users") {
      loadUsers(state.users.page);
    } else {
      loadHistory(state.history.page);
    }
  });

  qs("#admin-users-prev")?.addEventListener("click", () => {
    if (state.users.page > 0) {
      loadUsers(state.users.page - 1);
    }
  });

  qs("#admin-users-next")?.addEventListener("click", () => {
    if (state.users.page < state.users.totalPages - 1) {
      loadUsers(state.users.page + 1);
    }
  });

  qs("#admin-history-prev")?.addEventListener("click", () => {
    if (state.history.page > 0) {
      loadHistory(state.history.page - 1);
    }
  });

  qs("#admin-history-next")?.addEventListener("click", () => {
    if (state.history.page < state.history.totalPages - 1) {
      loadHistory(state.history.page + 1);
    }
  });

  let searchTimer = null;

  qs("#admin-search")?.addEventListener("input", (event) => {
    window.clearTimeout(searchTimer);
    const value = event.target.value.trim();

    searchTimer = window.setTimeout(() => {
      state.users.query = value;
      loadUsers(0);
    }, 320);
  });

  window.addEventListener("pagehide", () => {
    state.users.controller?.abort();
    state.history.controller?.abort();
    releaseHistoryThumbnails();
  });
}

async function boot() {
  if (!requireAuth({ admin: true })) {
    return;
  }

  bindControls();

  await Promise.all([
    mountHeader(qs("#header-root")),
    mountFooter(qs("#footer-root"))
  ]);

  await Promise.all([
    loadStats(),
    loadHealth(),
    loadUsers(0)
  ]);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
