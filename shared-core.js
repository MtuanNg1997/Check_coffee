// GQ-VERSION: v67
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

  const BUILD = '10/12/2026-c';   // Mã phiên bản: hiện ở chân Trang chủ để bạn biết điện thoại đã nạp đúng file mới chưa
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
  const SKIP_KEYS = new Set(['ct_ops_log_v1', 'sa_food_ops_log_v1', 'sa_news_ops_log_v1', 'ct_session_v1', 'ct_device_id_v2', 'sa_log_v1', 'sa_launcher_lastBackupAt', 'sa_launcher_exitPromptAt']);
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

  // ---------- 4b. SAO LƯU / KHÔI PHỤC RIÊNG TỪNG APP (v67) ----------
  // Mỗi app (coffee / food / news) có file sao lưu RIÊNG, độc lập với "Sao lưu chung cả 3 app" ở Trang chủ (exportAll / importAll giữ nguyên).
  // - Xuất: file backup-goc-quen-<app>-<ngày giờ>.js (nội dung là JSON gói trong 1 dòng gán biến, mở bằng trình soạn thảo vẫn đọc được).
  // - Khôi phục: nhận file .js / .json / .txt của đúng app đó; cũng nhận luôn file Sao lưu chung (chỉ lấy phần dữ liệu của app này).
  // - Khôi phục chỉ ghi đè các key của ĐÚNG app đang mở, không đụng tới 2 app còn lại.
  const APP_BACKUP_LABELS = { coffee: 'Coffee Tracking', food: 'Đồ ăn ngon', news: 'Báo chí tin tức' };
  const isAppKey = (appId, k) => {
    if (!isOurKey(k)) return false;
    if (appId === 'coffee') return k.startsWith('ct_') || k.startsWith('hl_tracker_');
    return k.startsWith('sa_' + appId + '_');
  };
  function collectApp(appId) {
    const data = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && isAppKey(appId, k)) data[k] = window.localStorage.getItem(k);
    }
    return data;
  }
  function exportApp(appId) {
    if (!APP_BACKUP_LABELS[appId]) { toast('⚠️ Không rõ app cần sao lưu'); return false; }
    try {
      const data = collectApp(appId);
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
      const payload = { kind: 'goc-quen-app-backup', app: appId, version: 1, exportedAt: d.toISOString(), keys: Object.keys(data).length, data };
      const text = '// Góc Quen - Sao lưu riêng app ' + APP_BACKUP_LABELS[appId] + ' (' + d.toLocaleString('vi-VN') + ')\n' +
        '// Khôi phục bằng nút "Khôi phục" trong tab Cài đặt của đúng app này. KHÔNG sửa nội dung bên dưới.\n' +
        'window.GOC_QUEN_APP_BACKUP = ' + JSON.stringify(payload) + ';\n';
      download(`backup-goc-quen-${appId}-${stamp}.js`, text, 'text/javascript;charset=utf-8');
      markBackedUp();
      log('info', 'BACKUP', 'Xuất sao lưu riêng ' + appId, payload.keys + ' muc');
      toast(`✅ Đã xuất sao lưu ${APP_BACKUP_LABELS[appId]} (${payload.keys} mục dữ liệu)`);
      return true;
    } catch (e) { toast('⚠️ Không xuất được sao lưu'); return false; }
  }
  // Lấy phần JSON từ file .js (có dòng gán biến) hoặc .json thuần
  function parseBackupText(text) {
    const t = String(text || '').replace(/^﻿/, '');
    try { return JSON.parse(t); } catch (e) { /* thử tách từ file .js */ }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('parse');
    return JSON.parse(t.slice(a, b + 1));
  }
  // Trả về Promise<số key đã khôi phục>
  function importApp(appId, file) {
    return new Promise((resolve, reject) => {
      if (!APP_BACKUP_LABELS[appId]) return reject(new Error('Không rõ app cần khôi phục'));
      if (!file) return reject(new Error('Chưa chọn file'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file'));
      reader.onload = () => {
        let payload;
        try { payload = parseBackupText(reader.result); } catch (e) { return reject(new Error('File sao lưu bị hỏng hoặc sai định dạng')); }
        const okKind = payload && (payload.kind === 'goc-quen-app-backup' || payload.kind === 'goc-quen-backup' || payload.kind === 'so-tay-3-trong-1-backup');
        if (!okKind || typeof payload.data !== 'object' || !payload.data) return reject(new Error('Đây không phải file sao lưu của Góc Quen'));
        if (payload.kind === 'goc-quen-app-backup' && payload.app !== appId) {
          return reject(new Error('File này là sao lưu của app "' + (APP_BACKUP_LABELS[payload.app] || payload.app) + '", không phải ' + APP_BACKUP_LABELS[appId]));
        }
        try {
          let n = 0;
          Object.keys(payload.data).forEach(k => {
            if (isAppKey(appId, k) && typeof payload.data[k] === 'string') { window.localStorage.setItem(k, payload.data[k]); n++; }
          });
          if (!n) return reject(new Error('File không có dữ liệu của ' + APP_BACKUP_LABELS[appId]));
          log('warn', 'BACKUP', 'Khôi phục riêng ' + appId, n + ' muc tu file ' + (file.name || ''));
          resolve(n);
        } catch (e) { reject(new Error('Không ghi được dữ liệu (bộ nhớ trình duyệt đầy hoặc bị tắt)')); }
      };
      reader.readAsText(file, 'utf-8');
    });
  }
  // Tải lại trang mà không bị hỏi "rời trang?" (dùng sau khi khôi phục)
  function skipExitPrompt(ms) { exitSkipUntil = Date.now() + (ms || 5000); }
  // Gắn nút cho khung "Sao lưu riêng" trong tab Cài đặt của Đồ ăn / Báo chí (id cố định trong food.html / news.html)
  function bindAppBackup(appId) {
    const bExp = document.getElementById('btnAppBackupExport');
    const bRes = document.getElementById('btnAppBackupRestore');
    const file = document.getElementById('fileAppBackup');
    const msg = document.getElementById('appBackupMsg');
    if (!bExp || !bRes || !file) return;
    const say = (ok, t) => { if (msg) { msg.style.color = ok ? '#15803d' : '#b91c1c'; msg.textContent = t; } };
    bExp.addEventListener('click', () => { if (exportApp(appId)) say(true, '✅ Đã xuất file sao lưu ' + APP_BACKUP_LABELS[appId] + '.'); });
    bRes.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files && file.files[0]; if (!f) return;
      if (!window.confirm('Khôi phục sẽ GHI ĐÈ dữ liệu của ' + APP_BACKUP_LABELS[appId] + ' trên máy này bằng dữ liệu trong file (2 app còn lại không bị ảnh hưởng). Tiếp tục?')) { file.value = ''; return; }
      importApp(appId, f).then((n) => {
        say(true, '✅ Đã khôi phục ' + n + ' mục dữ liệu. Đang tải lại app...');
        toast('✅ Đã khôi phục ' + n + ' mục dữ liệu');
        skipExitPrompt(8000);
        setTimeout(() => { window.location.reload(); }, 700);
      }, (e) => { say(false, '⚠️ ' + e.message); }).then(() => { file.value = ''; });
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

    // [MỚI] Chỉ để HIỂN THỊ: quán đã học độ đông thực tế + dung lượng nhật ký Coffee (không cảnh báo ngưỡng)
    const lsBytesOf = (k) => { try { const v = window.localStorage.getItem(k); return v === null ? 0 : (k.length + v.length) * 2; } catch (e) { return 0; } };
    const crowdLevels = ['Vắng khách', 'Vừa phải', 'Rất đông'];
    const archive30d = safeParseArr('hl_tracker_archive_30d_v1');
    const crowdObsRaw = safeParseArr('ct_crowd_observations_v1');
    const crowdObsSum = safeParseObj('ct_crowd_obs_summary_v1');
    const learnedFromCheckin = new Set();
    const learnedFromObs = new Set();
    coffeeJournal.concat(archive30d).forEach((x) => { if (x && typeof x.storeId === 'string' && crowdLevels.indexOf(x.crowdActual) >= 0) learnedFromCheckin.add(x.storeId); });
    crowdObsRaw.forEach((x) => { if (x && typeof x.storeId === 'string' && crowdLevels.indexOf(x.crowdActual) >= 0) learnedFromObs.add(x.storeId); });
    Object.keys(crowdObsSum).forEach((id) => { if (crowdObsSum[id] && crowdObsSum[id].total > 0) learnedFromObs.add(id); });
    const learnedAll = new Set();
    learnedFromCheckin.forEach((id) => learnedAll.add(id));
    learnedFromObs.forEach((id) => learnedAll.add(id));
    const learnBytes = lsBytesOf('ct_crowd_observations_v1') + lsBytesOf('ct_crowd_obs_summary_v1');
    const journalBytes = lsBytesOf('hl_tracker_journal_v1') + lsBytesOf('hl_tracker_archive_30d_v1');
    const pctOfQuota = (b) => Number(Math.min(100, (b / quotaBytes) * 100).toFixed(2));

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
      coffeeLearn: {
        storesLearned: learnedAll.size,
        storesFromCheckin: learnedFromCheckin.size,
        storesFromObservation: learnedFromObs.size,
        learnBytes,
        learnKB: Number((learnBytes / 1024).toFixed(1)),
        learnPercent: pctOfQuota(learnBytes),
        journalCount: coffeeJournal.length,
        archiveCount: archive30d.length,
        journalBytes,
        journalKB: Number((journalBytes / 1024).toFixed(1)),
        journalPercent: pctOfQuota(journalBytes)
      },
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

  // ---------- 9. NHẮC BACKUP KHI TẮT / RỜI APP (Trang chủ, Báo chí, Đồ ăn ngon) ----------
  // Khi bạn bấm dấu X đóng trang / chuyển sang app khác / tắt màn hình / thoát app mà có dữ liệu do bạn tạo,
  // một bảng "QUAN TRỌNG" hiện ra (và trình duyệt hỏi "rời trang?") để nhắc bạn backup.
  // - Báo chí / Đồ ăn: 2 nút "Về Trang chủ để Sao lưu" và "OK, tôi đã backup rồi".
  // - Trang chủ (launcher): đếm dữ liệu của CẢ 3 app; 2 nút "Xuất sao lưu cả 3 app ngay" và "OK, tôi đã backup rồi".
  // - Coffee Tracking có bảng nhắc riêng trong coffee.html/coffee.js (đã thêm 2 nút tương tự), nên enter('coffee') không cài bảng này.
  // - Dùng chung công tắc "Nhắc backup khi tắt/rời trang" của Coffee (key ct_exit_backup_reminder_v1); mặc định bật.
  // - ĐÃ BỎ luật cũ "bấm OK / xuất sao lưu => 30 phút không nhắc lại; tối đa 1 lần / 5 phút": giờ cứ đóng trang là nhắc.
  const EXIT_DATA_KEYS = {
    news: ['customSources', 'hiddenDefaults', 'favs', 'later', 'catsCustom', 'catsOver', 'catsDeleted'],
    food: ['customPins', 'hiddenDefaults', 'provsCustom', 'provsOver', 'provsDeleted']
  };
  // Các key dữ liệu do người dùng tạo của Coffee (giống hàm hasAnyUserData() trong coffee.js) - dùng để Trang chủ đếm dữ liệu Coffee.
  const COFFEE_EXIT_KEYS = ['hl_tracker_journal_v1', 'hl_tracker_archive_30d_v1', 'hl_tracker_custom_stores_v1', 'hl_tracker_sockets_v1',
    'hl_tracker_store_names_v1', 'ct_store_sizes_v1', 'ct_store_areas_v1', 'ct_store_addresses_v1', 'ct_custom_groups_v1', 'ct_pinned_stores_v1'];
  let exitSkipUntil = 0, exitAppId = '', exitInstalled = false;

  function markBackedUp() { launcherStore.set('lastBackupAt', Date.now()); }

  function exitDataCount(appId) {
    if (appId === 'launcher') {   // Trang chủ: cộng dữ liệu của cả 3 app
      const coffeeN = COFFEE_EXIT_KEYS.reduce((n, k) => {
        try {
          const v = JSON.parse(window.localStorage.getItem(k));
          return n + (Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0));
        } catch (e) { return n; }
      }, 0);
      return coffeeN + exitDataCount('news') + exitDataCount('food');
    }
    const db = store(appId);
    return (EXIT_DATA_KEYS[appId] || []).reduce((n, k) => {
      const v = db.get(k, null);
      return n + (Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : 0));
    }, 0);
  }
  function exitReminderEnabled() {
    try { const v = JSON.parse(window.localStorage.getItem('ct_exit_backup_reminder_v1')); return typeof v === 'boolean' ? v : true; } catch (e) { return true; }
  }
  // Không còn "30 phút không nhắc lại" và "tối đa 1 lần / 5 phút".
  // Báo chí / Đồ ăn: LUÔN nhắc khi công tắc đang bật (kể cả khi chưa có dữ liệu riêng, vì có thể bạn vừa sửa mà chưa lưu ra file).
  // Trang chủ: chỉ nhắc khi cả 3 app có dữ liệu.
  function needBackupNow(appId) {
    if (!exitReminderEnabled()) return false;
    return appId === 'launcher' ? exitDataCount(appId) > 0 : true;
  }

  // Thanh nhắc cố định dưới tiêu đề (chỉ Báo chí & Đồ ăn). Bấm bất kỳ nút nào trong thanh là một cú bấm THẬT của bạn,
  // nên Chrome mới cho phép hiện hộp hỏi "Rời trang?" khi bạn bấm dấu X (Chrome bỏ qua hộp này nếu bạn chưa tương tác với trang).
  function showBackupBar() {
    if (document.getElementById('saBackupBar') || !exitReminderEnabled()) return;
    const bar = document.createElement('div');
    bar.id = 'saBackupBar';
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;background:#fef3c7;color:#78350f;' +
      'border-bottom:1px solid #fcd34d;padding:6px 12px;font:700 11px/1.35 Inter,system-ui,sans-serif';
    const btn = 'font:inherit;font-weight:800;padding:5px 10px;border-radius:9999px;cursor:pointer;';
    bar.innerHTML = '<span>💾 Nhớ xuất sao lưu trước khi tắt app:</span>' +
      '<button type="button" id="saBarExport" style="' + btn + 'border:0;background:#53382C;color:#fff">⬇ Xuất ngay</button>' +
      '<button type="button" id="saBarOk" style="' + btn + 'border:1px solid rgba(120,53,15,.35);background:#fff;color:#78350f">Đã hiểu ✕</button>';
    const host = document.querySelector('body > div.sticky') || document.querySelector('body > header');
    if (host) host.appendChild(bar);
    else { const m = document.querySelector('main'); if (m) m.insertBefore(bar, m.firstChild); else document.body.insertBefore(bar, document.body.firstChild); }
    bar.querySelector('#saBarExport').addEventListener('click', () => { exportAll(); });
    bar.querySelector('#saBarOk').addEventListener('click', () => { bar.remove(); log('info', 'BACKUP', 'Bấm "Đã hiểu" ở thanh nhắc backup', curApp); });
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
        '<div id="saExitHint" style="font-size:11px;color:rgba(83,56,44,.6);margin-top:10px;line-height:1.4">Dữ liệu chỉ nằm trên trình duyệt của máy này. Ở Trang chủ, bấm "⬇ Xuất sao lưu" để lưu file .json.</div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('#saExitHome').addEventListener('click', () => {
      hideExitModal();
      if (curApp === 'launcher') exportAll(); else goHomeToBackup();   // Trang chủ: xuất sao lưu ngay; app khác: nhảy về Trang chủ
    });
    el.querySelector('#saExitOk').addEventListener('click', () => { markBackedUp(); hideExitModal(); log('info', 'BACKUP', 'Bấm OK đã backup', curApp); toast('✅ Ghi nhận — đã đóng nhắc nhở'); });
    return el;
  }
  function hideExitModal() { const el = document.getElementById('saExitModal'); if (el) el.style.display = 'none'; }
  function showExitModal(appId, reason) {
    const el = buildExitModal();
    const isHome = appId === 'launcher';
    const appName = isHome ? SUITE_NAME : ((getApp(appId) || {}).name || appId);
    const n = exitDataCount(appId);
    el.querySelector('#saExitSummary').textContent = (isHome ? 'Bạn đang đóng hoặc chuyển sang nền trang ' : 'Bạn đang rời hoặc chuyển sang nền ') + appName +
      (n > 0 ? '. Có ' + n + ' mục dữ liệu do bạn tạo/sửa trên máy này' + (isHome ? ' (cả 3 app)' : '') : '. Hãy chắc chắn bạn đã sao lưu dữ liệu') + '. Nếu chưa sao lưu, dữ liệu có thể mất khi xóa dữ liệu trình duyệt hoặc đổi máy.';
    el.querySelector('#saExitHome').textContent = isHome ? '⬇ Xuất sao lưu cả 3 app ngay' : '🏠 Về Trang chủ để Sao lưu';
    el.querySelector('#saExitHint').textContent = isHome
      ? 'Dữ liệu chỉ nằm trên trình duyệt của máy này. Bấm "Xuất sao lưu" để lưu file .json trước khi đóng trang.'
      : 'Dữ liệu chỉ nằm trên trình duyệt của máy này. Ở Trang chủ, bấm "⬇ Xuất sao lưu" để lưu file .json.';
    el.style.display = 'flex';
    log('warn', 'BACKUP', 'Hiện nhắc backup trước khi tắt', 'ly do=' + reason + ' so muc=' + n);
  }
  function setupExitReminder(appId) {
    if (exitInstalled || !(EXIT_DATA_KEYS[appId] || appId === 'launcher')) return;   // coffee: không cài (coffee có bảng nhắc riêng)
    exitInstalled = true; exitAppId = appId;
    if (appId !== 'launcher') showBackupBar();   // thanh nhắc chỉ ở Báo chí & Đồ ăn
    document.addEventListener('click', (e) => {            // bấm link nội bộ (về Trang chủ, sang app khác) không bị hỏi "rời trang?"
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (a && a.origin === window.location.origin) exitSkipUntil = Date.now() + 5000;
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && Date.now() > exitSkipUntil && needBackupNow(appId)) showExitModal(appId, 'an app');
    });
    window.addEventListener('beforeunload', (e) => {
      if (Date.now() < exitSkipUntil || !needBackupNow(appId)) return;
      e.preventDefault(); e.returnValue = 'Bạn đã backup dữ liệu chưa?';
    });
  }

  // ---------- 10. DỌN TẤT CẢ BỘ NHỚ TẠM CỦA CẢ 3 APP (Clear All LocalStorage của Góc Quen) ----------
  // Xóa MỌI key dữ liệu của 3 app (ct_*, hl_tracker_*, sa_*), trừ khóa hệ thống (log, mã thiết bị). KHÔNG dùng localStorage.clear() vì cùng tên miền
  // github.io có thể còn web khác của bạn. Trả về số key đã xóa. Sau đó nên tải lại trang để nhận dữ liệu gốc mới từ GitHub.
  // keepCoffeeJournal (mặc định true): GIỮ LẠI Nhật ký Coffee và ô lưu trữ đáo hạn.
  // keepCoffeeGroups (mặc định true): GIỮ LẠI nhóm Coffee tự tạo và tên thương hiệu đã tự chỉnh.
  const KEEP_JOURNAL_KEYS = ['hl_tracker_journal_v1', 'hl_tracker_archive_30d_v1'];
  // Khóa HỆ THỐNG: KHÔNG BAO GIỜ bị xóa khi dọn (nhật ký chung + nhật ký riêng 3 app + mã thiết bị).
  // Nhật ký là vòng đệm tối đa 500 dòng nên không thể phình to; muốn xóa thì dùng nút "🗑 Xóa" trong trang Nhật ký.
  const KEEP_SYSTEM_KEYS = ['sa_log_v1', 'ct_ops_log_v1', 'sa_food_ops_log_v1', 'sa_news_ops_log_v1', 'ct_device_id_v2'];
  const KEEP_COFFEE_GROUP_KEYS = ['ct_custom_groups_v1', 'ct_store_brands_v1'];
  // keepCoffeeLearned (mặc định true): GIỮ LẠI dữ liệu học độ đông từ quan sát ngoại quan (bản ghi gần nhất + dữ liệu tổng hợp).
  const KEEP_COFFEE_LEARN_KEYS = ['ct_crowd_observations_v1', 'ct_crowd_obs_summary_v1'];
  function clearAllAppData(keepCoffeeJournal, keepCoffeeGroups, keepCoffeeLearned) {
    const keep = keepCoffeeJournal !== false;
    const keepGroups = keepCoffeeGroups !== false;
    const keepLearned = keepCoffeeLearned !== false;
    let n = 0;
    try {
      const keys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && (k.startsWith('ct_') || k.startsWith('hl_tracker_') || k.startsWith('sa_')) && !KEEP_SYSTEM_KEYS.includes(k) && !(keep && KEEP_JOURNAL_KEYS.includes(k)) && !(keepGroups && KEEP_COFFEE_GROUP_KEYS.includes(k)) && !(keepLearned && KEEP_COFFEE_LEARN_KEYS.includes(k))) keys.push(k);
      }
      keys.forEach(k => { try { window.localStorage.removeItem(k); n++; } catch (e) {} });
    } catch (e) {}
    exitSkipUntil = Date.now() + 5000;   // tải lại trang không bị hỏi "rời trang?"
    log('warn', 'RESET-ALL', 'Dọn TẤT CẢ bộ nhớ tạm của 3 app & nhận dữ liệu mới từ GitHub', 'so key da xoa=' + n + (keep ? ' (giu nhat ky coffee)' : ' (xoa ca nhat ky coffee)') + (keepGroups ? ' (giu nhom coffee)' : ' (xoa nhom coffee)') + (keepLearned ? ' (giu du lieu hoc ngoai quan)' : ' (xoa du lieu hoc ngoai quan)'));
    return n;
  }

  window.SuperApp = Object.freeze({
    SUITE_NAME, HOME_FILE, APPS, BUILD,
    getApp, enter, lastApp, goHome,
    store, exportAll, importAll, exportApp, importApp, bindAppBackup, skipExitPrompt,
    escapeHTML, safeUrl, toast, download,
    parseLatLngFromText, isShortMapsLink,
    log, logRead, logClear, logText, taxonomy, pagerHtml,
    getStorageStats,
    markBackedUp, goHomeToBackup, clearAllAppData
  });
})();
