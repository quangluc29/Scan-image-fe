import { APP_CONFIG } from "../config/app-config.js";

export function getFileExtension(filename) {
  const name = String(filename ?? "");
  const dotIndex = name.lastIndexOf(".");
  return dotIndex === -1 ? "" : name.slice(dotIndex + 1).toLowerCase();
}

export function formatFileSize(bytes) {
  const value = Number(bytes);

  if (!Number.isFinite(value) || value <= 0) {
    return "0 B";
  }

  if (value < 1024) {
    return `${value} B`;
  }

  const units = ["KB", "MB", "GB"];
  let size = value / 1024;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  const rounded = size >= 10 ? Math.round(size) : Math.round(size * 10) / 10;
  return `${rounded} ${units[unitIndex]}`;
}

export function validateImageFile(file) {
  if (!file) {
    return { valid: false, code: "NO_FILE", message: "Vui lòng chọn một ảnh tài liệu." };
  }

  if (!(file instanceof File) || typeof file.size !== "number") {
    return { valid: false, code: "INVALID_FILE", message: "Tệp đã chọn không hợp lệ." };
  }

  if (file.size === 0) {
    return { valid: false, code: "EMPTY_FILE", message: "Tệp ảnh rỗng. Vui lòng chọn ảnh khác." };
  }

  if (file.size > APP_CONFIG.maxFileSizeBytes) {
    return {
      valid: false,
      code: "FILE_TOO_LARGE",
      message: "Ảnh vượt quá dung lượng tối đa 10 MB. Vui lòng chọn ảnh nhỏ hơn."
    };
  }

  const extension = getFileExtension(file.name);

  if (!APP_CONFIG.acceptedExtensions.includes(extension)) {
    return {
      valid: false,
      code: "UNSUPPORTED_EXTENSION",
      message: "Chỉ hỗ trợ ảnh định dạng JPG, JPEG hoặc PNG."
    };
  }

  if (file.type && !APP_CONFIG.acceptedMimeTypes.includes(file.type.toLowerCase())) {
    return {
      valid: false,
      code: "UNSUPPORTED_TYPE",
      message: "Định dạng tệp không được hỗ trợ. Vui lòng chọn ảnh JPG, JPEG hoặc PNG."
    };
  }

  return {
    valid: true,
    code: "OK",
    message: "",
    extension,
    sizeLabel: formatFileSize(file.size)
  };
}

export function sanitizeFilename(filename, fallback = "scan-image.png") {
  const value = String(filename ?? "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^\.+/, "")
    .trim();

  return value || fallback;
}

export function downloadBlob(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = objectUrl;
  anchor.download = sanitizeFilename(filename);
  anchor.rel = "noopener";
  anchor.style.display = "none";

  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
