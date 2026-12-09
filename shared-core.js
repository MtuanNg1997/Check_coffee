// ============================================================================================
// shared-core.js  —  "CẦU NỐI" CHUNG CỦA 3 APP (Coffee Tracking • Báo chí tin tức • Đồ ăn ngon)
// --------------------------------------------------------------------------------------------
// File này RẤT NHẸ và chỉ làm 4 việc chung:
//   1. Danh sách app (SuperApp.APPS): launcher đọc danh sách này để vẽ 3 nút lớn. Thêm app thứ 4 = thêm 1 dòng.
//   2. Điều hướng: mỗi app gọi SuperApp.enter('id') khi mở -> launcher biết "app mở gần nhất".
//   3. Lưu trữ có tiền tố riêng cho từng app (SuperApp.store('news')) -> news/food KHÔNG BAO GIỜ đụng key của coffee.
//   4. Sao lưu / Khôi phục TOÀN BỘ dữ liệu cả 3 app thành 1 file .json (SuperApp.exportAll / importAll).
// Ngoài ra có vài hàm tiện ích dùng chung: escapeHTML, safeUrl, toast, parseLatLngFromText.
//
// QUAN TRỌNG: toàn bộ code nằm trong (() => { ... })() nên KHÔNG tạo biến toàn cục nào ngoài
// "window.SuperApp" -> không thể trùng tên với hàng nghìn biến/hàm của coffee.js.
// ============================================================================================
(() => {
  'use strict';

  const SUITE_NAME = 'Góc Quen';   // Tên hiển thị trên Trang chủ (sửa tuỳ ý)
  const HOME_FILE = 'index.html';            // Trang chủ (launcher)

  // ---------- 1. DANH SÁCH APP ----------
  // Muốn thêm app: thêm 1 dòng ở đây + tạo file xxx.html / xxx.js. Launcher tự hiện thêm nút.
  const APPS = [
    { id: 'coffee', name: 'Coffee Tracking', desc: 'Tìm quán, giờ vắng, quy mô & ổ cắm', file: 'coffee.html', emoji: '☕', color: '#B22830' },
    { id: 'news',   name: 'Báo chí tin tức', desc: 'Link tất cả trang báo, bấm là đọc',     file: 'news.html',   emoji: '📰', color: '#25507A' },
    { id: 'food',   name: 'Đồ ăn ngon',      desc: 'Bản đồ ghim quán ngon khắp Miền Nam',   file: 'food.html',   emoji: '🍜', color: '#C2571A' }
  ];

  // ---------- Tiện ích nhỏ ----------
  const escapeHTML = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // Chỉ cho phép link http/https (chặn javascript: ...). Trả về chuỗi URL sạch hoặc '' nếu không hợp lệ.
  // Người dùng gõ "vnexpress.net" (thiếu https://) vẫn được tự thêm.
  function safeUrl(raw) {
    let t = String(raw || '').trim();
    if (!t) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
    try {
      const u = new URL(t);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      if (!u.hostname.includes('.')) return '';
      return u.href;
    } catch (e) { return ''; }
  }

  let toastTimer = null;
  function toast(msg) {
    let el = document.getElementById('saToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'saToast';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:calc(92px + env(safe-area-inset-bottom));transform:translateX(-50%);' +
        'z-index:9999;background:#53382C;color:#fff;font:600 12px Inter,system-ui,sans-serif;padding:10px 16px;border-radius:9999px;' +
        'box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:90vw;text-align:center;transition:opacity .2s;opacity:0;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.opacity = '0'; }, 2600);
  }

  // ---------- 3. LƯU TRỮ CÓ TIỀN TỐ ----------
  // SuperApp.store('news') -> { get(key, mặc định), set(key, giá trị), remove(key) }
  // Key thật trong trình duyệt sẽ là  sa_news_<key>  (sa = super app). Coffee giữ nguyên key cũ (ct_..., hl_tracker_...).
  function store(appId) {
    const prefix = 'sa_' + appId + '_';
    return {
      get(key, fallback) {
        try {
          const raw = window.localStorage.getItem(prefix + key);
          return raw == null ? fallback : JSON.parse(raw);
        } catch (e) { return fallback; }
      },
      set(key, value) {
        try { window.localStorage.setItem(prefix + key, JSON.stringify(value)); return true; }
        catch (e) { log('error', 'LUU', 'Lỗi ghi localStorage', prefix + key + ' ' + (e && e.name)); toast('⚠️ Không lưu được (bộ nhớ trình duyệt đầy hoặc bị tắt)'); return false; }
      },
      remove(key) { try { window.localStorage.removeItem(prefix + key); } catch (e) {} }
    };
  }

  // ---------- 2. ĐIỀU HƯỚNG ----------
  const launcherStore = store('launcher');
  function getApp(id) { return APPS.find(a => a.id === id) || null; }
  // Mỗi app gọi dòng này khi mở: SuperApp.enter('news')
  function enter(id) {
    curApp = id;
    if (getApp(id)) launcherStore.set('lastApp', { id, at: Date.now() });
    installErrorHandlers();
    setupExitReminder(id);
    log('info', 'APP', 'Mở ' + id, `man=${window.innerWidth}x${window.innerHeight} ${location.protocol}`);
  }
  function lastApp() { const v = launcherStore.get('lastApp', null); return v && getApp(v.id) ? v : null; }
  function goHome() { window.location.href = './' + HOME_FILE; }

  // ---------- 4. SAO LƯU / KHÔI PHỤC TOÀN BỘ ----------
  // Gom mọi key của cả 3 app: coffee (ct_*, hl_tracker_*) + news/food (sa_*).
  // Bỏ qua các key chỉ của riêng từng máy: nhật ký lỗi (ct_ops_log_v1), phiên gần nhất (ct_session_v1), mã thiết bị (ct_device_id_v2).
  const SKIP_KEYS = new Set(['ct_ops_log_v1', 'ct_session_v1', 'ct_device_id_v2', 'sa_log_v1', 'sa_launcher_lastBackupAt', 'sa_launcher_exitPromptAt']);
  const isOurKey = (k) => !SKIP_KEYS.has(k) && (k.startsWith('ct_') || k.startsWith('hl_tracker_') || k.startsWith('sa_'));

  function collectAll() {
    const data = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && isOurKey(k)) data[k] = window.localStorage.getItem(k);
    }
    return data;
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function exportAll() {
    try {
      const data = collectAll();
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
      const payload = { kind: 'goc-quen-backup', version: 1, exportedAt: d.toISOString(), keys: Object.keys(data).length, data };
      download(`backup-goc-quen-${stamp}.json`, JSON.stringify(payload));
      markBackedUp();
      toast(`✅ Đã xuất sao lưu (${payload.keys} mục dữ liệu)`);
      return true;
    } catch (e) { toast('⚠️ Không xuất được sao lưu'); return false; }
  }

  // Đọc file .json người dùng chọn rồi ghi đè lại các key. Trả về Promise<số key đã khôi phục>.
  function importAll(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('Chưa chọn file'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file'));
      reader.onload = () => {
        try {
          const payload = JSON.parse(String(reader.result || ''));
          if (!payload || (payload.kind !== 'goc-quen-backup' && payload.kind !== 'so-tay-3-trong-1-backup') || typeof payload.data !== 'object' || !payload.data) {
            return reject(new Error('Đây không phải file sao lưu của Góc Quen'));
          }
          let n = 0;
          Object.keys(payload.data).forEach(k => {
            if (isOurKey(k) && typeof payload.data[k] === 'string') { window.localStorage.setItem(k, payload.data[k]); n++; }
          });
          resolve(n);
        } catch (e) { reject(new Error('File sao lưu bị hỏng hoặc sai định dạng')); }
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  // ---------- Đọc toạ độ từ link Google Maps / chữ "lat, lng" ----------
  // Hỗ trợ: "10.7725, 106.6980" | .../@10.77,106.69,17z | ...!3d10.77!4d106.69 | ?q=10.77,106.69 | ll=10.77,106.69
  // KHÔNG hỗ trợ link rút gọn (maps.app.goo.gl / goo.gl/maps): trình duyệt không được phép mở rộng link đó.
  // -> Với link rút gọn: mở link, rồi copy link dài trên thanh địa chỉ (hoặc chọn toạ độ trên bản đồ).
  function parseLatLngFromText(text) {
    const t = decodeURIComponent(String(text || '').replace(/%(?![0-9A-Fa-f]{2})/g, '%25'));
    const ok = (la, ln) => Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
    const pats = [
      /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
      /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
      /[?&](?:q|ll|query|destination|center)=(-?\d{1,2}\.\d+)[,+ ]+(-?\d{1,3}\.\d+)/,
      /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/
    ];
    for (const re of pats) {
      const m = t.match(re);
      if (m) { const la = parseFloat(m[1]), ln = parseFloat(m[2]); if (ok(la, ln)) return { lat: la, lng: ln }; }
    }
    return null;
  }
  const isShortMapsLink = (t) => /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(String(t || ''));


  // ---------- 5. NHẬT KÝ CHUNG (log) ----------
  // Mọi app ghi vào CÙNG một vòng đệm 500 dòng (key sa_log_v1) nhưng mỗi dòng gắn nhãn app (a: coffee / news / food / launcher),
  // nên trang Nhật ký ở Trang chủ lọc riêng từng app được. Log KHÔNG nằm trong file Sao lưu.
  // Cách dùng trong code của app:  SuperApp.log('info' | 'warn' | 'error', 'THẺ-NGẮN', 'Nội dung', chi_tiết_không_bắt_buộc)
  const LOG_KEY = 'sa_log_v1', LOG_MAX = 500;
  let curApp = 'launcher', handlersOn = false;

  function logRead() {
    try { const v = JSON.parse(window.localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function log(level, tag, msg, detail) {
    try {
      let d = '';
      if (detail !== undefined && detail !== null) { try { d = typeof detail === 'string' ? detail : JSON.stringify(detail); } catch (e) { d = String(detail); } }
      const buf = logRead();
      buf.push({ t: Date.now(), a: curApp, l: level || 'info', g: String(tag || '').slice(0, 20), m: String(msg == null ? '' : msg).slice(0, 300), d: d.slice(0, 600) });
      while (buf.length > LOG_MAX) buf.shift();
      window.localStorage.setItem(LOG_KEY, JSON.stringify(buf));
    } catch (e) { /* log hỏng không được làm hỏng app */ }
  }
  function logClear(app) {
    try {
      if (!app || app === 'all') window.localStorage.removeItem(LOG_KEY);
      else window.localStorage.setItem(LOG_KEY, JSON.stringify(logRead().filter(x => x.a !== app)));
    } catch (e) {}
  }
  function logText(app, onlyProblems) {
    const pad = (n) => String(n).padStart(2, '0');
    return logRead().filter(x => (!app || app === 'all' || x.a === app) && (!onlyProblems || x.l !== 'info')).map(x => {
      const d = new Date(x.t);
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} [${x.a}] ${String(x.l).toUpperCase()} ${x.g} - ${x.m}${x.d ? ' | ' + x.d : ''}`;
    }).join('\n');
  }
  function installErrorHandlers() {
    if (handlersOn) return; handlersOn = true;
    window.addEventListener('error', (e) => log('error', 'JS', e.message || 'Lỗi script',
      `${String(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}${e.error && e.error.stack ? ' | ' + String(e.error.stack).split('\n').slice(0, 3).join(' / ') : ''}`));
    window.addEventListener('unhandledrejection', (e) => log('error', 'PROMISE', (e.reason && e.reason.message) || String(e.reason),
      e.reason && e.reason.stack ? String(e.reason.stack).split('\n').slice(0, 3).join(' / ') : ''));
    window.addEventListener('offline', () => log('warn', 'MANG', 'Mất mạng'));
    window.addEventListener('online', () => log('info', 'MANG', 'Có mạng lại'));
  }

  // ---------- 6. PHÂN NHÓM (chuyên mục của Báo / tỉnh thành của Đồ ăn) ----------
  // Dùng chung cho news.js (key 'cats', nhóm mặc định 'Khác') và food.js (key 'provs', nhóm mặc định 'Khác').
  //  - custom : nhóm do bạn tạo (kể cả nhóm đang trống)
  //  - deleted: nhóm đã xoá (kể cả nhóm có sẵn trong data.js). Mục đang ở nhóm bị xoá sẽ rơi về nhóm 'Khác', KHÔNG bị xoá theo.
  //  - over   : {id mục: tên nhóm} khi bạn chuyển mục sang nhóm khác
  function taxonomy(db, key, fallback) {
    const arr = (v) => Array.isArray(v) ? v : [];
    const T = { custom: arr(db.get(key + 'Custom', [])), deleted: arr(db.get(key + 'Deleted', [])), over: {}, fallback };
    const o = db.get(key + 'Over', {}); if (o && typeof o === 'object' && !Array.isArray(o)) T.over = o;
    T.save = () => { db.set(key + 'Custom', T.custom); db.set(key + 'Deleted', T.deleted); db.set(key + 'Over', T.over); };
    T.of = (id, raw) => { const g = T.over[id] || raw || ''; return (!g || T.deleted.includes(g)) ? fallback : g; };
    T.names = (usedNames) => {
      const set = new Set(T.custom.filter(n => !T.deleted.includes(n)));
      usedNames.forEach(n => { if (n && n !== fallback) set.add(n); });
      return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
    };
    T.add = (raw) => {
      const n = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      if (!n || n === fallback) return '';
      T.deleted = T.deleted.filter(x => x !== n);
      if (!T.custom.includes(n)) T.custom.push(n);
      return n;
    };
    T.remove = (n) => { if (n === fallback) return; T.custom = T.custom.filter(x => x !== n); if (!T.deleted.includes(n)) T.deleted.push(n); };
    T.move = (id, name) => { const n = name === fallback ? fallback : T.add(name); if (!n) return false; T.over[id] = n; return true; };
    return T;
  }

  // ---------- 7. PHÂN TRANG (giống Coffee Tracking: dải nút số cuộn ngang) ----------
  // Trả về HTML dải nút; app tự bắt click vào [data-page="số"]. Dùng class Tailwind (bg-app = màu riêng từng app).
  function pagerHtml(page, total, size) {
    const pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) return '';
    const b = (label, p, on, off) => `<button type="button" data-page="${p}"${off ? ' disabled' : ''} class="shrink-0 min-w-[38px] h-9 px-2.5 rounded-xl text-xs font-bold border ` +
      `${on ? 'bg-app text-white border-app' : 'bg-white text-hl-brown border-hl-brown/20'} ${off ? 'opacity-40' : 'active:scale-95'}">${label}</button>`;
    let nums = '';
    for (let i = 1; i <= pages; i++) nums += b(i, i, i === page, false);
    return `<div class="pt-1"><div class="text-[11px] font-semibold text-hl-brown/70 px-1 pb-1">Trang ${page}/${pages} • ${total} mục (${size} mục/trang)</div>` +
      `<div class="flex items-center gap-1.5 overflow-x-scroll pb-1" style="scrollbar-width:thin">${b('‹ Trước', page - 1, false, page <= 1)}${nums}${b('Sau ›', page + 1, false, page >= pages)}</div></div>`;
  }

  // ---------- 8. ĐO DUNG LƯỢNG LOCALSTORAGE & ĐẾM DỮ LIỆU ĐANG LƯU LOCAL ----------
  function getStorageStats(quotaMB = 5, safeRatio = 0.6) {
    const quotaBytes = quotaMB * 1024 * 1024;
    const safeBytes = quotaBytes * safeRatio;
    let usedBytes = 0;
    const breakdown = { coffee: 0, food: 0, news: 0, logsAndSystem: 0 };

    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i) || '';
        const v = window.localStorage.getItem(k) || '';
        const bytes = (k.length + v.length) * 2; // UTF-16: 2 bytes/ký tự
        usedBytes += bytes;
        if (k.includes('ops_log') || k.startsWith('sa_log')) {
          breakdown.logsAndSystem += bytes;
        } else if (k.startsWith('ct_') || k.startsWith('hl_tracker_')) {
          breakdown.coffee += bytes;
        } else if (k.startsWith('sa_food_')) {
          breakdown.food += bytes;
        } else if (k.startsWith('sa_news_')) {
          breakdown.news += bytes;
        } else {
          breakdown.logsAndSystem += bytes;
        }
      }
    } catch (e) {}

    const safeParseArr = (k) => {
      try { const v = JSON.parse(window.localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
    };
    const safeParseObj = (k) => {
      try { const v = JSON.parse(window.localStorage.getItem(k) || '{}'); return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; } catch (e) { return {}; }
    };

    const coffeeCustom = safeParseArr('hl_tracker_custom_stores_v1');
    const coffeeJournal = safeParseArr('hl_tracker_journal_v1');
    const coffeeCoordOver = Object.keys(safeParseObj('ct_store_coords_v1')).length;
    const foodCustom = safeParseArr('sa_food_customPins');
    const newsCustom = safeParseArr('sa_news_customSources');
    const newsLater = safeParseArr('sa_news_later');

    const freeBytes = Math.max(0, quotaBytes - usedBytes);
    const usedPercent = Math.min(100, (usedBytes / quotaBytes) * 100);
    const freePercent = Math.max(0, 100 - usedPercent);

    return {
      quotaMB,
      safePercent: Math.round(safeRatio * 100),
      safeLimitMB: (safeBytes / (1024 * 1024)).toFixed(2),
      usedBytes,
      freeBytes,
      usedMB: (usedBytes / (1024 * 1024)).toFixed(2),
      freeMB: (freeBytes / (1024 * 1024)).toFixed(2),
      usedKB: Math.round(usedBytes / 1024),
      freeKB: Math.round(freeBytes / 1024),
      usedPercent: Number(usedPercent.toFixed(1)),
      freePercent: Number(freePercent.toFixed(1)),
      isOverSafeLimit: usedBytes >= safeBytes,
      breakdown,
      pendingLocal: {
        coffeeStores: coffeeCustom.length,
        coffeeCoordEdits: coffeeCoordOver,
        coffeeJournal: coffeeJournal.length,
        foodPins: foodCustom.length,
        newsSources: newsCustom.length,
        newsLater: newsLater.length,
        totalPendingExports: coffeeCustom.length + foodCustom.length + newsCustom.length
      }
    };
  }

  // ---------- 9. NHẮC BACKUP KHI TẮT / RỜI APP (Báo chí, Đồ ăn ngon) ----------
  // Khi bạn chuyển sang app khác / tắt màn hình / thoát app mà có dữ liệu do bạn tạo và chưa sao lưu gần đây,
  // một bảng "QUAN TRỌNG" hiện ra với 2 nút: "Về Trang chủ để Sao lưu" và "OK, tôi đã backup rồi".
  // - Coffee Tracking có bảng nhắc riêng trong coffee.html/coffee.js (đã thêm 2 nút tương tự), nên enter('coffee') không cài bảng này.
  // - Dùng chung công tắc "Nhắc backup khi tắt/rời trang" của Coffee (key ct_exit_backup_reminder_v1); mặc định bật.
  // - Bấm OK hoặc xuất sao lưu ở Trang chủ => 30 phút không nhắc lại. Nhắc tối đa 1 lần / 5 phút.
  const EXIT_DATA_KEYS = {
    news: ['customSources', 'hiddenDefaults', 'favs', 'later', 'catsCustom', 'catsOver', 'catsDeleted'],
    food: ['customPins', 'hiddenDefaults', 'provsCustom', 'provsOver', 'provsDeleted']
  };
  // const EXIT_QUIET_MS = 30 * 60 * 1000, EXIT_THROTTLE_MS = 5 * 60 * 1000;
  const EXIT_QUIET_MS = 30 * 60 * 1000, EXIT_THROTTLE_MS = 5 * 60 * 1000;
  let exitSkipUntil = 0, exitAppId = '', exitInstalled = false;

  function markBackedUp() { launcherStore.set('lastBackupAt', Date.now()); }

  function exitDataCount(appId) {
    const db = store(appId);
    return (EXIT_DATA_KEYS[appId] || []).reduce((n, k) => {
      const v = db.get(k, null);
      return n + (Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0));
    }, 0);
  }
  function exitReminderEnabled() {
    try { const v = JSON.parse(window.localStorage.getItem('ct_exit_backup_reminder_v1')); return typeof v === 'boolean' ? v : true; } catch (e) { return true; }
  }
  function needBackupNow(appId, withThrottle) {
    if (!exitReminderEnabled() || exitDataCount(appId) <= 0) return false;
    const now = Date.now();
    const last = launcherStore.get('lastBackupAt', 0) || 0;
    if (now - last < EXIT_QUIET_MS) return false;
    if (withThrottle && now - (launcherStore.get('exitPromptAt', 0) || 0) < EXIT_THROTTLE_MS) return false;
    return true;
  }
  // Về Trang chủ và tự cuộn tới khung "Sao lưu" (không bị hỏi "rời trang?" thêm lần nữa)
  function goHomeToBackup() {
    exitSkipUntil = Date.now() + 5000;
    log('info', 'BACKUP', 'Nhảy về Trang chủ để sao lưu', curApp);
    window.location.href = './' + HOME_FILE + '#backup';
  }
  function buildExitModal() {
    let el = document.getElementById('saExitModal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'saExitModal';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-modal', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.65);display:none;align-items:center;justify-content:center;padding:14px;font-family:Inter,system-ui,sans-serif';
    el.innerHTML =
      '<div style="background:#fff;width:100%;max-width:26rem;border-radius:24px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.35);border:2px solid #f59e0b">' +
        '<div style="display:flex;gap:12px;align-items:flex-start">' +
          '<div style="flex:none;width:44px;height:44px;border-radius:14px;background:#fef3c7;display:flex;align-items:center;justify-content:center;font-size:22px">⚠️</div>' +
          '<div><div style="font-size:16px;font-weight:800;color:#53382C;line-height:1.25">QUAN TRỌNG: hãy backup trước khi tắt app!</div>' +
          '<div id="saExitSummary" style="font-size:12px;line-height:1.5;color:rgba(83,56,44,.85);margin-top:6px"></div></div>' +
        '</div>' +
        '<div style="display:grid;gap:10px;margin-top:16px">' +
          '<button type="button" id="saExitHome" style="font:inherit;font-size:13px;font-weight:800;padding:14px;border-radius:16px;border:0;background:#53382C;color:#fff;cursor:pointer">🏠 Về Trang chủ để Sao lưu</button>' +
          '<button type="button" id="saExitOk" style="font:inherit;font-size:13px;font-weight:800;padding:14px;border-radius:16px;border:1px solid rgba(83,56,44,.25);background:#F1E8DF;color:#53382C;cursor:pointer">✅ OK, tôi đã backup rồi</button>' +
        '</div>' +
        '<div style="font-size:11px;color:rgba(83,56,44,.6);margin-top:10px;line-height:1.4">Dữ liệu chỉ nằm trên trình duyệt của máy này. Ở Trang chủ, bấm "⬇ Xuất sao lưu" để lưu file .json.</div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#saExitHome').addEventListener('click', () => { hideExitModal(); goHomeToBackup(); });
    el.querySelector('#saExitOk').addEventListener('click', () => { markBackedUp(); hideExitModal(); log('info', 'BACKUP', 'Bấm OK đã backup', curApp); toast('✅ Ghi nhận — sẽ nhắc lại sau 30 phút'); });
    return el;
  }
  function hideExitModal() { const el = document.getElementById('saExitModal'); if (el) el.style.display = 'none'; }
  function showExitModal(appId, reason) {
    const el = buildExitModal();
    const appName = (getApp(appId) || {}).name || appId;
    const n = exitDataCount(appId);
    el.querySelector('#saExitSummary').textContent = 'Bạn đang rời hoặc chuyển sang nền ' + appName + '. Có ' + n + ' mục dữ liệu do bạn tạo/sửa trên máy này. Nếu chưa sao lưu, dữ liệu có thể mất khi xóa dữ liệu trình duyệt hoặc đổi máy.';
    el.style.display = 'flex';
    launcherStore.set('exitPromptAt', Date.now());
    log('warn', 'BACKUP', 'Hiện nhắc backup trước khi tắt', 'ly do=' + reason + ' so muc=' + n);
  }
  function setupExitReminder(appId) {
    if (exitInstalled || !EXIT_DATA_KEYS[appId]) return;   // launcher & coffee: không cài (coffee có bảng nhắc riêng)
    exitInstalled = true; exitAppId = appId;
    document.addEventListener('click', (e) => {            // bấm link nội bộ (về Trang chủ, sang app khác) không bị hỏi "rời trang?"
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a && a.origin === window.location.origin) exitSkipUntil = Date.now() + 5000;
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && Date.now() > exitSkipUntil && needBackupNow(appId, true)) showExitModal(appId, 'an app');
    });
    window.addEventListener('beforeunload', (e) => {
      if (Date.now() < exitSkipUntil || !needBackupNow(appId, false)) return;
      e.preventDefault(); e.returnValue = 'Bạn đã backup dữ liệu chưa?';
    });
  }

  window.SuperApp = Object.freeze({
    SUITE_NAME, HOME_FILE, APPS,
    getApp, enter, lastApp, goHome,
    store, exportAll, importAll,
    escapeHTML, safeUrl, toast, download,
    parseLatLngFromText, isShortMapsLink,
    log, logRead, logClear, logText, taxonomy, pagerHtml,
    getStorageStats,
    markBackedUp, goHomeToBackup
  });
})();
