các file ảnh trong mục này không được xóa hoặc bỏ vì nó là logo của toàn bộ page - xóa sẽ mất logo của app

nếu không mở đươc file data của 3 app riêng 
chọn chuột phải vào data bất kì → tab General → kéo xuống dưới cùng click Unblock

5.1. Quy trình đồng bộ dữ liệu quán cà phê mới vào data.js trên GitHub
•	Bước 1 — Thêm/sửa quán trên giao diện web: Bạn thêm quán cà phê mới, sửa địa chỉ hoặc ghim lại tọa độ chuẩn trên điện thoại hoặc laptop.
•	Bước 2 — Xuất file data.js đã gộp: Vào tab 'Cài đặt & App' → kéo xuống cuối khung 'Xuất & Đồng bộ File Backup' → bấm nút màu tím '🧾 Xuất data.js (toàn bộ quán)'.
•	Bước 3 — Tải đè lên GitHub: Mở kho lưu trữ trên GitHub (MtuanNg1997/Check_coffee) → bấm 'Add file' → 'Upload files' → kéo thả tệp data.js vừa tải về vào và bấm 'Commit changes'.
•	Bước 4 — Đồng bộ trên thiết bị khác: Sau khi GitHub cập nhật xong (khoảng 1–2 phút), mở trang web trên thiết bị khác và tải lại trang (F5) để nhận dữ liệu mặc định mới.
5.2. Quy trình cập nhật phiên bản Source Code mới (Nâng Version)
•	Bước 1 — Xuất bộ source đang chạy: Vào tab 'Cài đặt & App' → mục 'Quản lý Source Code & Version (GitHub)' → bấm '⬇ Export 3 file gốc' để tải đồng thời coffee.html, data.js và coffee.js hiện tại về máy.
•	Bước 2 — Nạp file đã chỉnh sửa: Sau khi sửa code xong, bấm '📂 Chọn file (.html / .js)' để nạp 1, 2 hoặc cả 3 file vừa sửa vào ứng dụng.
•	Bước 3 — Xác nhận tăng số Version: Hệ thống sẽ bật khung cảnh báo vàng gợi ý nâng phiên bản (ví dụ từ v65 lên v66). Bạn kiểm tra tên version mới trong ô nhập liệu.
•	Bước 4 — Đóng gói & Đẩy lên GitHub: Bấm '⚡ Update & Xuất file Version mới' để app tự động đồng bộ mã phiên bản mới vào bên trong các file và tải về máy, sau đó kéo thả các file này ghi đè lên GitHub.
