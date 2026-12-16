// GQ-VERSION: v66
// ============================================================================================
// data-food.js — DỮ LIỆU MẶC ĐỊNH CỦA APP "ĐỒ ĂN NGON"
// Tách riêng từ data.js để giảm tải & cho phép xuất chép đè độc lập lên GitHub.
// ============================================================================================

// ===== ĐỒ ĂN NGON: GHIM MẪU: BẮT ĐẦU =====
// 3 ghim MẪU để bản đồ không trống khi mở lần đầu (toạ độ gần đúng, chỉ để xem thử) - cứ xoá trong tab "Đã ghim" khi đã có quán thật.
// id | name | province (tỉnh/thành) | note (món/ghi chú) | lat, lng (vĩ độ, kinh độ) | mapsUrl (link Google Maps, có thể để rỗng '')
const DEFAULT_FOOD_PINS = [
  { id: 'mau-benthanh',  name: 'Chợ Bến Thành (ghim mẫu)',       province: 'TP.HCM',  note: 'Ghim mẫu: khu ăn uống trong chợ', lat: 10.7725, lng: 106.6980, mapsUrl: '' },
  { id: 'mau-vinhkhanh', name: 'Phố ẩm thực Vĩnh Khánh (ghim mẫu)', province: 'TP.HCM', note: 'Ghim mẫu: ốc, hải sản buổi tối', lat: 10.7614, lng: 106.7041, mapsUrl: '' },
  { id: 'mau-cairang',   name: 'Chợ nổi Cái Răng (ghim mẫu)',     province: 'Cần Thơ', note: 'Ghim mẫu: hủ tiếu, trái cây trên ghe', lat: 10.0049, lng: 105.7488, mapsUrl: '' }
];
// ===== ĐỒ ĂN NGON: GHIM MẪU: KẾT THÚC =====
