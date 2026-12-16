// GQ-VERSION: v67
// ============================================================================================
// data-news.js — DỮ LIỆU MẶC ĐỊNH CỦA APP "BÁO CHÍ TIN TỨC"
// Tách riêng từ data.js để giảm tải & cho phép xuất chép đè độc lập lên GitHub.
// ============================================================================================

// ===== BÁO CHÍ TIN TỨC: DANH SÁCH BÁO MẶC ĐỊNH: BẮT ĐẦU =====
// id: viết thường không dấu, không trùng nhau | name: tên hiển thị | url: link trang chủ báo | category: chuyên mục
const DEFAULT_NEWS_SOURCES = [
  { id: 'tuoitre',    name: 'Tuổi Trẻ',               url: 'https://tuoitre.vn',          category: 'Tổng hợp' },
  { id: 'vnexpress',  name: 'VnExpress',              url: 'https://vnexpress.net',       category: 'Tổng hợp' },
  { id: 'thanhnien',  name: 'Thanh Niên',             url: 'https://thanhnien.vn',        category: 'Tổng hợp' },
  { id: 'dantri',     name: 'Dân Trí',                url: 'https://dantri.com.vn',       category: 'Tổng hợp' },
  { id: 'vietnamnet', name: 'VietNamNet',             url: 'https://vietnamnet.vn',       category: 'Tổng hợp' },
  { id: 'zingnews',   name: 'Zing News',              url: 'https://zingnews.vn',         category: 'Tổng hợp' },
  { id: 'laodong',    name: 'Lao Động',               url: 'https://laodong.vn',          category: 'Tổng hợp' },
  { id: 'tienphong',  name: 'Tiền Phong',             url: 'https://tienphong.vn',        category: 'Tổng hợp' },
  { id: 'sggp',       name: 'Sài Gòn Giải Phóng',     url: 'https://sggp.org.vn',         category: 'Thời sự' },
  { id: 'plo',        name: 'Pháp Luật TP.HCM',       url: 'https://plo.vn',              category: 'Thời sự' },
  { id: 'nld',        name: 'Người Lao Động',         url: 'https://nld.com.vn',          category: 'Thời sự' },
  { id: 'vtv',        name: 'VTV News',               url: 'https://vtv.vn',              category: 'Thời sự' },
  { id: 'vietnamplus',name: 'VietnamPlus',            url: 'https://www.vietnamplus.vn',  category: 'Thời sự' },
  { id: 'cafef',      name: 'CafeF',                  url: 'https://cafef.vn',            category: 'Kinh tế' },
  { id: 'genk',       name: 'GenK',                   url: 'https://genk.vn',             category: 'Công nghệ' },
  { id: 'tinhte',     name: 'Tinh Tế',                url: 'https://tinhte.vn',           category: 'Công nghệ' },
  { id: 'kenh14',     name: 'Kênh 14',                url: 'https://kenh14.vn',           category: 'Giải trí' }
];
// ===== BÁO CHÍ TIN TỨC: DANH SÁCH BÁO MẶC ĐỊNH: KẾT THÚC =====
