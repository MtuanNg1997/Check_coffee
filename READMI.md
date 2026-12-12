các file ảnh trong mục này không được xóa hoặc bỏ vì nó là logo của toàn bộ page - xóa sẽ mất logo của app

nếu không mở đươc file data của 3 app riêng 
chọn chuột phải vào data bất kì → tab General → kéo xuống dưới cùng click Unblock

5.1. Quy trình đồng bộ dữ liệu quán cà phê mới vào data.js trên GitHub
•	Bước 1 — Thêm/sửa quán trên giao diện web: Bạn thêm quán cà phê mới, sửa địa chỉ hoặc ghim lại tọa độ chuẩn trên điện thoại hoặc laptop.
•	Bước 2 — Xuất file data.js đã gộp: Vào tab 'Cài đặt & App' → kéo xuống cuối khung 'Xuất & Đồng bộ File Backup' → bấm nút màu tím '🧾 Xuất data.js (toàn bộ quán)'.
•	Bước 3 — Tải đè lên GitHub: Mở kho lưu trữ trên GitHub (MtuanNg1997/Check_coffee) → bấm 'Add file' → 'Upload files' → kéo thả tệp data.js vừa tải về vào và bấm 'Commit changes'.
•	Bước 4 — Đồng bộ trên thiết bị khác: Sau khi GitHub cập nhật xong (khoảng 1–2 phút), mở trang web trên thiết bị khác và tải lại trang (F5) để nhận dữ liệu mặc định mới.
5.2. Quy trình cập nhật phiên bản Source Code mới (Nâng Version) - nút nay nằm ở TRANG CHỦ (index.html), đã bỏ khỏi Coffee Tracking
•	Bước 1 — Chọn file nguồn: mở Trang chủ → khung '🚀 Update Version cả 3 app'. Mở qua GitHub Pages / Live Server thì app tự đọc source; mở trực tiếp từ ổ đĩa (file://) thì bấm '📂 Chọn file nguồn' rồi chọn các file .html/.js (index, shared-core, coffee, data, food, data-food, news, data-news).
•	Bước 2 — Bấm '⚡ Update Version & Xuất file': app so dòng code cũ/mới ở cả 3 app và soát dấu/comment version. Không có gì thay đổi → nút khóa và báo 'Hiện tại là version mới nhất'. Thay đổi từ 200 dòng trở lên ở bất kỳ file nào → hiện cảnh báo mức cao nhất 'File nguồn của bạn đã có thay đổi hơn 200 dòng code, xin hãy update lên version mới'.
•	Bước 3 — Nhập version mới (gợi ý v65 → v66) rồi OK: app sửa mọi chỗ version (APP_VERSION, nhãn hiển thị, comment lệch) và tải về các file đã sửa. Nút '🔍 Chỉ kiểm tra' chỉ báo cáo, không xuất file; nút '♻ Đặt mốc so sánh' lấy file đang chọn làm 'code cũ'.
•	Bước 4 — Kéo thả các file vừa tải ghi đè lên thư mục / GitHub (https://github.com/MtuanNg1997/Check_coffee).
