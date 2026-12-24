export function revokeObjectUrl(url) {
  if (typeof url === "string" && url.startsWith("blob:")) {
    URL.revokeObjectURL(url);
  }
}

export async function readImageDimensions(file) {
  if (!file) {
    throw new Error("Không có tệp ảnh để đọc.");
  }

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);

      try {
        if (!bitmap.width || !bitmap.height) {
          throw new Error("Ảnh không có kích thước hợp lệ.");
        }

        return { width: bitmap.width, height: bitmap.height };
      } finally {
        bitmap.close();
      }
    } catch (error) {
      if (error?.name === "InvalidStateError") {
        throw error;
      }
    }
  }

  return readImageDimensionsWithImageElement(file);
}

function readImageDimensionsWithImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      URL.revokeObjectURL(objectUrl);

      if (!width || !height) {
        reject(new Error("Ảnh không hợp lệ hoặc không thể giải mã."));
        return;
      }

      resolve({ width, height });
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Tệp không phải là ảnh hợp lệ hoặc đã bị hỏng."));
    };

    image.src = objectUrl;
  });
}
