# Coffee Tracking (v59) - Hướng dẫn chạy & đưa lên GitHub

## Cấu trúc thư mục
- `index.html`: Giao diện HTML & CSS (Tailwind + giao diện chính, modal, Nhật ký vận hành).
- `data.js`: Danh sách quán mặc định (`DEFAULT_STORES`), khóa lưu trữ (`STORAGE_KEYS`) và hằng số cấu hình.
- `app-logic.js`: Toàn bộ logic ứng dụng, GPS/Map, sao lưu/khôi phục JSON và hệ thống Diagnostic Log.

## Cách chạy thử trên Visual Studio Code (VS Code)
1. Giải nén file `.zip` và mở thư mục bằng **VS Code** (`File -> Open Folder...`).
2. Cài extension **Live Server** (nếu chưa có), chuột phải vào `index.html` -> chọn **Open with Live Server** (hoặc mở trực tiếp `index.html` trên trình duyệt Chrome/Edge).
3. Mở DevTools (`F12` -> tab `Console`) để kiểm tra: không có lỗi cú pháp hay thiếu biến/ID.

## Cách đưa lên GitHub Pages
1. Tạo repository mới trên GitHub (hoặc mở repo hiện tại).
2. Tải cả 3 file `index.html`, `data.js`, `app-logic.js` lên **cùng thư mục gốc** của repository.
3. Vào **Settings -> Pages** -> chọn nhánh `main` (thư mục `/ (root)`) -> bấm **Save** để nhận link web app chạy ổn định trên cả PC lẫn Android.
