let activeLightbox = null;
let lastFocusedElement = null;

function getRoot() {
  return document.getElementById("lightbox-root");
}

function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => !element.hidden && element.getClientRects().length > 0);
}

export function closeLightbox() {
  if (!activeLightbox) {
    return;
  }

  const { element, keydownHandler } = activeLightbox;
  document.removeEventListener("keydown", keydownHandler);
  element.classList.remove("is-visible");

  const removeElement = () => {
    element.remove();

    if (!document.querySelector(".lightbox")) {
      document.body.classList.remove("has-modal");
      lastFocusedElement?.focus?.();
    }
  };

  window.setTimeout(removeElement, 190);
  activeLightbox = null;
}

export function openLightbox({ src, alt = "Ảnh xem trước", title = "Xem ảnh", subtitle = "", onDownload = null }) {
  if (!src) {
    return;
  }

  closeLightbox();

  const root = getRoot();

  if (!root) {
    return;
  }

  lastFocusedElement = document.activeElement;

  const overlay = document.createElement("div");
  overlay.className = "lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "lightbox-title");

  const dialog = document.createElement("div");
  dialog.className = "lightbox__dialog";

  const header = document.createElement("div");
  header.className = "lightbox__header";

  const heading = document.createElement("div");
  const titleElement = document.createElement("h2");
  titleElement.className = "lightbox__title";
  titleElement.id = "lightbox-title";
  titleElement.textContent = title;
  heading.append(titleElement);

  if (subtitle) {
    const subtitleElement = document.createElement("p");
    subtitleElement.className = "lightbox__subtitle";
    subtitleElement.textContent = subtitle;
    heading.append(subtitleElement);
  }

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "lightbox__close";
  closeButton.setAttribute("aria-label", "Đóng ảnh xem trước");
  closeButton.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  closeButton.addEventListener("click", closeLightbox);

  header.append(heading, closeButton);

  const body = document.createElement("div");
  body.className = "lightbox__body";

  const image = document.createElement("img");
  image.className = "lightbox__image";
  image.src = src;
  image.alt = alt;
  image.decoding = "async";
  body.append(image);

  dialog.append(header, body);

  if (typeof onDownload === "function") {
    const footer = document.createElement("div");
    footer.className = "lightbox__footer";

    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.className = "btn btn--primary btn--sm";
    downloadButton.textContent = "Tải ảnh này";
    downloadButton.addEventListener("click", onDownload);
    footer.append(downloadButton);
    dialog.append(footer);
  }

  overlay.append(dialog);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      closeLightbox();
    }
  });

  const keydownHandler = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeLightbox();
      return;
    }

    if (event.key !== "Tab") {
      return;
    }

    const focusable = getFocusableElements(dialog);

    if (!focusable.length) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  document.addEventListener("keydown", keydownHandler);
  document.body.classList.add("has-modal");
  root.append(overlay);
  activeLightbox = { element: overlay, keydownHandler };

  window.requestAnimationFrame(() => {
    overlay.classList.add("is-visible");
    closeButton.focus();
  });
}
