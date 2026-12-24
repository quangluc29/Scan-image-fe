# Scan Image — Frontend (`fe/`)
> **Giao diện web xử lý ảnh tài liệu xây dựng bằng HTML5, CSS3 và JavaScript ES Modules thuần — không dùng framework, không cần bước build Node.js**

---

## MỤC LỤC
1. [Tổng quan thành phần Frontend](#1-tổng-quan-thành-phần-frontend)
2. [Các trang & Tính năng](#2-các-trang--tính-năng)
3. [Cấu trúc thư mục `fe/`](#3-cấu-trúc-thư-mục-fe)
4. [Kiến trúc & Luồng hoạt động](#4-kiến-trúc--luồng-hoạt-động)
5. [Cấu hình Frontend (`app-config.js`)](#5-cấu-hình-frontend-app-configjs)
6. [Cách chạy & Lưu ý CORS](#6-cách-chạy--lưu-ý-cors)
7. [Tài liệu tham chiếu](#7-tài-liệu-tham-chiếu)

---

## 1. Tổng quan thành phần Frontend

Thư mục `fe/` chứa toàn bộ giao diện người dùng của hệ thống **Scan Image**:
- Sử dụng **HTML, CSS, JavaScript ES Modules** thuần, nạp thành phần động (header, footer, upload, result, comparison) thông qua `fetch` fragment.
- Giao tiếp **duy nhất** với Backend Spring Boot (`http://localhost:8080`); không bao giờ gọi trực tiếp sang dịch vụ Python (`localhost:5000`).
- Quản lý phiên đăng nhập bằng Bearer token lưu trong `localStorage` (`scan-image.session`) và kiểm tra phiên qua Backend trước khi sử dụng chức năng.

---

## 2. Các trang & Tính năng

| Trang | Script chính | Chức năng |
| :--- | :--- | :--- |
| [index.html](index.html) | `main.js` | Trang xử lý ảnh chính: kéo/thả hoặc chọn ảnh JPG/PNG (≤ 10 MB), xem trước kích thước, chạy pipeline 3 bước (`Median Filter -> CLAHE -> Unsharp Mask`), so sánh trước–sau và tải ảnh kết quả PNG. |
| [pages/login.html](pages/login.html) | `pages/auth.js` | Đăng nhập bằng tên đăng nhập hoặc email và mật khẩu; chuyển hướng về trang trước đó sau khi thành công. |
| [pages/register.html](pages/register.html) | `pages/auth.js` | Đăng ký tài khoản `USER` mới, kiểm tra định dạng username/email/độ dài mật khẩu phía client trước khi gửi. |
| [pages/profile.html](pages/profile.html) | `pages/profile.js` | Xem thông tin tài khoản, cập nhật tên hiển thị/email và đổi mật khẩu (bắt buộc mật khẩu hiện tại, kiểm tra giới hạn `72 byte` của BCrypt). |
| [pages/history.html](pages/history.html) | `pages/history.js` | Danh sách lịch sử xử lý ảnh cá nhân phân trang, modal xem chi tiết các bước/chỉ số, tải ảnh gốc/kết quả qua Blob URL có token, xóa bản ghi lịch sử. |
| [pages/admin.html](pages/admin.html) | `pages/admin.js` | Giao diện dành riêng cho `ADMIN`: thống kê hệ thống, kiểm tra health Backend, tìm kiếm/khóa/mở khóa/đổi vai trò người dùng, xem và xóa mọi lịch sử. |

---

## 3. Cấu trúc thư mục `fe/`

```text
fe/
├── index.html                           # Trang chủ xử lý ảnh tài liệu
├── main.js                              # Khởi tạo auth, mount header/footer & các feature
├── assets/
│   └── icons/favicon.svg                # Biểu tượng ứng dụng
├── core/
│   ├── config/
│   │   └── app-config.js                # API base URL, danh sách endpoint, timeout, kích thước trang
│   ├── api/
│   │   ├── http.js                      # Wrapper fetch, timeout, Bearer header, Blob download, ApiError
│   │   ├── auth-api.js                  # API đăng nhập, đăng ký, đăng xuất, /me, hồ sơ, đổi mật khẩu
│   │   └── image-api.js                 # API xử lý ảnh, lịch sử, tải ảnh và quản trị ADMIN
│   ├── auth/
│   │   └── session.js                   # Đọc/ghi/xóa phiên localStorage & bảo vệ route (requireAuth)
│   ├── state/
│   │   └── app-store.js                 # Store trạng thái xử lý ảnh (EMPTY -> IMAGE_SELECTED -> PROCESSING -> SUCCESS/ERROR)
│   ├── components/                      # Header, Footer, Lightbox phóng to ảnh, Button, Loading
│   ├── notification/                    # Toast thông báo thành công / cảnh báo / lỗi
│   └── utils/                           # dom-utils, file-utils (kiểm tra dung lượng/đuôi), image-utils
├── features/
│   ├── upload/                          # Khu vực kéo thả, chọn file, xem trước ảnh gốc
│   ├── processing/                      # Nút chạy xử lý ảnh, trạng thái loading, nạp kết quả từ API
│   ├── result/                          # Hiển thị thông số ảnh, danh sách bước đã chạy, chỉ số before/after, nút tải
│   └── comparison/                      # So sánh ảnh gốc ↔ ảnh cải thiện (dạng 2 cột và thanh kéo slider)
├── pages/
│   ├── login.html / register.html       # Giao diện đăng nhập & đăng ký
│   ├── profile.html / profile.js        # Giao diện hồ sơ & đổi mật khẩu
│   ├── history.html / history.js        # Giao diện lịch sử xử lý ảnh
│   ├── admin.html / admin.js            # Giao diện quản trị hệ thống (ADMIN)
│   ├── auth.js                          # Xử lý form đăng nhập & đăng ký
│   └── pages.css                        # Style riêng cho các trang con
└── styles/                              # reset.css, variables.css, global.css, layout.css, responsive.css
```

---

## 4. Kiến trúc & Luồng hoạt động

### 4.1. Luồng khởi động trang chính (`main.js`)
```
Tải index.html
  │
  ▼ 1. requireAuth() -> chưa có token thì chuyển sang pages/login.html
  ▼ 2. fetchCurrentUser() (/api/auth/me) -> nếu 401 tự xóa phiên và về trang đăng nhập
  ▼ 3. Mount song song: Header, Footer, Upload, Result, Comparison
  ▼ 4. mountProcessing() -> đăng ký luồng bấm nút "TỰ ĐỘNG CẢI THIỆN ẢNH"
```

### 4.2. Quản lý trạng thái & Giao tiếp API
- **`appStore` (`core/state/app-store.js`):** Quản lý vòng đời xử lý ảnh qua 5 trạng thái `EMPTY` $\rightarrow$ `IMAGE_SELECTED` $\rightarrow$ `PROCESSING` $\rightarrow$ `SUCCESS` / `ERROR`; tự giải phóng `ObjectURL` khi đổi ảnh hoặc xóa kết quả.
- **`http.js` (`core/api/http.js`):**
  - Tự động gắn `Authorization: Bearer <token>` cho mọi API cần xác thực.
  - Tự động chuyển hướng đăng nhập nếu gặp HTTP `401`.
  - Dùng `requestBlob` để tải ảnh lịch sử (`/original`, `/result`) rồi tạo `URL.createObjectURL(blob)` thay vì gắn trực tiếp URL vào `<img src>` (vì endpoint yêu cầu header Bearer).

---

## 5. Cấu hình Frontend (`app-config.js`)

Các cấu hình tập trung tại [core/config/app-config.js](core/config/app-config.js):

| Khóa cấu hình | Mặc định | Ý nghĩa |
| :--- | :--- | :--- |
| `apiBaseUrl` | `http://localhost:8080` | Địa chỉ Backend Spring Boot |
| `maxFileSizeBytes` | `10 * 1024 * 1024` | Giới hạn kích thước ảnh phía client (10 MB) |
| `acceptedExtensions` | `["jpg", "jpeg", "png"]` | Phần mở rộng cho phép |
| `requestTimeoutMs` | `180000` | Timeout cho request xử lý ảnh (180 giây) |
| `authRequestTimeoutMs` | `20000` | Timeout cho request đăng nhập/hồ sơ (20 giây) |
| `healthCheckTimeoutMs` | `6000` | Timeout kiểm tra `/api/public/health` |
| `historyPageSize` / `adminPageSize` | `9` / `10` | Số dòng mỗi trang ở trang Lịch sử / Quản trị |

---

## 6. Cách chạy & Lưu ý CORS

Khởi chạy một HTTP server tĩnh trỏ vào thư mục `fe/` (ví dụ bằng Python):

```powershell
cd fe
python -m http.server 5173 --bind 127.0.0.1
```

Mở trình duyệt tại: **`http://127.0.0.1:5173/index.html`** (hoặc `http://localhost:5173/index.html`).

> **Lưu ý quan trọng:**
> - **Không** mở trực tiếp file HTML bằng giao thức `file://` vì ES Modules (`type="module"`), `fetch()` nạp `.fragment` và CORS sẽ bị trình duyệt chặn.
> - Nếu chạy Frontend trên cổng khác `3000` hoặc `5173`, cần thêm origin tương ứng vào `app.cors.allowed-origins` trong `be/src/main/resources/application.yaml`.
> - Đảm bảo Backend Spring Boot đã chạy ở cổng `8080` trước khi đăng nhập hoặc xử lý ảnh.

---

#   S c a n - i m a g e - f e  
 