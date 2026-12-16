// GQ-VERSION: v65
// ============================================================================================
// food.js  —  LOGIC RIÊNG CỦA APP "ĐỒ ĂN NGON"
// Quán ngon được GOM THEO TỈNH THÀNH (giống chuyên mục của app Báo chí). Bấm vào quán là mở Google Maps thật.
// Dùng chung: shared-core.js (SuperApp) và data.js (DEFAULT_FOOD_PINS). Không đụng gì tới coffee.
// Toàn bộ code nằm trong (() => { ... })() nên tên biến/hàm ở đây không bao giờ trùng với file khác.
// Không dùng onclick="..." trong HTML: mọi nút được bắt bằng "ủy quyền sự kiện" ở cuối file.
//
// Dữ liệu lưu trong localStorage (tiền tố sa_food_, tự động nằm trong Sao lưu chung ở Trang chủ):
//   customPins    : ghim bạn tự thêm              [{id,name,province,note,lat,lng,mapsUrl,addedAt}]  (lat/lng có thể null nếu chỉ có link)
//   hiddenDefaults: id ghim mẫu (data.js) đã xoá  [id,...]
//   provsCustom / provsDeleted / provsOver : tỉnh thành (xem taxonomy() trong shared-core.js)
// Khi số ghim lên hàng nghìn, chỉ cần đổi 2 hàm loadPins()/savePins() sang IndexedDB, phần còn lại giữ nguyên.
// Nhật ký: mọi thao tác chính ghi vào SuperApp.log (xem ở Trang chủ -> Nhật ký chung, lọc "🍜 Đồ ăn ngon").
// ============================================================================================
(() => {
  'use strict';
  const SA = window.SuperApp;
  if (!SA) { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:16px">Không tải được shared-core.js</p>'); return; }
  SA.enter('food');

  const PAGE_SIZE = 20;                       // mỗi trang 20 quán
  const FALLBACK = 'Khác';                    // nhóm mặc định cho quán chưa có tỉnh thành
  const db = SA.store('food');
  const T = SA.taxonomy(db, 'provs', FALLBACK);
  const esc = SA.escapeHTML;
  const $ = (id) => document.getElementById(id);
  // ---------- Nhật ký chẩn đoán riêng Đồ ăn ngon (300 dòng) ----------
  // Tách khỏi sa_log_v1 để mỗi ứng dụng có vòng đệm độc lập, không ghi đè log của app khác.
  const DIAG_KEY = 'sa_food_ops_log_v1';
  const DIAG_MAX = 300;
  const DIAG_SESSION = 'gq_food_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  let diagBuffer = null;
  const diagRead = () => {
    if (diagBuffer) return diagBuffer;
    try {
      const parsed = JSON.parse(localStorage.getItem(DIAG_KEY) || '[]');
      diagBuffer = Array.isArray(parsed) ? parsed.slice(-DIAG_MAX) : [];
    } catch (_) { diagBuffer = []; }
    return diagBuffer;
  };
  const diagWrite = () => {
    try { localStorage.setItem(DIAG_KEY, JSON.stringify(diagRead().slice(-DIAG_MAX))); } catch (_) {}
  };
  const diagRecord = (level, tag, message, detail, extra) => {
    try {
      const now = Date.now();
      const row = {
        t: now, iso: new Date(now).toISOString(), sid: DIAG_SESSION,
        app: 'food', l: level || 'info', c: String(tag || 'APP').slice(0, 40),
        m: String(message || '').slice(0, 300),
        d: typeof detail === 'string' ? detail.slice(0, 700) : (() => {
          try { const encoded = JSON.stringify(detail); return String(encoded === undefined ? detail : encoded).slice(0, 700); } catch (_) { return String(detail).slice(0, 700); }
        })()
      };
      if (extra && extra.stack) row.stack = String(extra.stack).slice(0, 1200);
      if (extra && extra.where) row.where = String(extra.where).slice(0, 240);
      const buf = diagRead(); buf.push(row);
      if (buf.length > DIAG_MAX) buf.splice(0, buf.length - DIAG_MAX);
      diagWrite();
    } catch (_) {}
  };
  const diagTarget = (el) => {
    if (!el) return 'unknown';
    const node = el.closest ? (el.closest('button,a,[role="button"],input,select,textarea,[data-action],[id]') || el) : el;
    const text = String(node.innerText || node.value || node.getAttribute && (node.getAttribute('aria-label') || node.getAttribute('title')) || '').replace(/\\s+/g, ' ').trim().slice(0, 100);
    return `tag=${node.tagName || ''} id=${node.id || ''} class=${String(node.className || '').slice(0, 100)} text="${text}" href=${node.href || ''}`;
  };
  document.addEventListener('click', (event) => {
    diagRecord('info', 'CLICK', 'Người dùng click', diagTarget(event.target));
  }, true);
  window.addEventListener('error', (event) => {
    diagRecord('error', 'JS-ERROR', event.message || 'Lỗi JavaScript',
      `file=${event.filename || ''} line=${event.lineno || 0} col=${event.colno || 0}`,
      { stack: event.error && event.error.stack });
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    diagRecord('error', 'PROMISE', reason && reason.message || String(reason),
      'Promise không được xử lý', { stack: reason && reason.stack });
  });
  window.addEventListener('offline', () => diagRecord('warn', 'NETWORK', 'Mất kết nối mạng'));
  window.addEventListener('online', () => diagRecord('info', 'NETWORK', 'Kết nối mạng trở lại'));
  // API đọc/xuất nhật ký phục vụ kiểm tra từ DevTools: window.GocQuenDiagnostics.food.read()/text()/clear()
  const diagApi = {
    read: () => diagRead().slice(),
    text: () => diagRead().map(x => `[${x.iso}] [${x.l}] [${x.c}] ${x.m} ${x.d || ''} ${x.stack || ''}`).join('\\n'),
    clear: () => { diagBuffer = []; diagWrite(); },
    key: DIAG_KEY,
    limit: DIAG_MAX
  };
  window.GocQuenDiagnostics = window.GocQuenDiagnostics || {};
  window.GocQuenDiagnostics.food = diagApi;
  diagRecord('info', 'APP', 'Mở ứng dụng', `version=food protocol=${location.protocol} viewport=${window.innerWidth}x${window.innerHeight} online=${navigator.onLine}`);
  const log = (lv, tag, msg, d) => {
    diagRecord(lv, tag, msg, d);
    SA.log(lv, tag, msg, d);
  };
  const defaults = (typeof DEFAULT_FOOD_PINS !== 'undefined' && Array.isArray(DEFAULT_FOOD_PINS)) ? DEFAULT_FOOD_PINS : [];
  const arr = (v) => Array.isArray(v) ? v : [];

  // ---------- Dữ liệu ----------
  const loadPins = () => arr(db.get('customPins', []));
  const savePins = () => { db.set('customPins', S.custom); db.set('hiddenDefaults', S.hidden); T.save(); };

  const S = {
    tab: 'map', prov: 'Tất cả', q: '', page: 1,
    custom: loadPins(), hidden: arr(db.get('hiddenDefaults', [])),
    me: null,        // vị trí GPS hiện tại {lat,lng,acc,at}
    picked: null     // toạ độ đang chọn ở form Ghim {lat,lng}
  };
  const allPins = () => defaults.filter(d => !S.hidden.includes(d.id)).map(d => Object.assign({ builtin: true }, d))
    .concat(S.custom.map(c => Object.assign({ builtin: false }, c)));
  const provOf = (p) => T.of(p.id, p.province);
  const provNames = () => T.names(allPins().map(provOf));                 // không gồm 'Khác'
  const usesFallback = () => allPins().some(p => provOf(p) === FALLBACK);
  const newId = () => 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const hasLL = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const fmt = (n) => Number(n).toFixed(5);

  // Link mở Google Maps: ưu tiên link bạn đã dán; không có thì dùng toạ độ; không có nữa thì tìm theo tên + tỉnh
  const gmapsOf = (p) => SA.safeUrl(p.mapsUrl)
    || (hasLL(p) ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((p.name || '') + ' ' + (p.province || ''))}`);

  function distKm(a, b) {
    const R = 6371, rad = (x) => x * Math.PI / 180, dLa = rad(b.lat - a.lat), dLn = rad(b.lng - a.lng);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const fmtDist = (km) => km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;

  // ---------- GPS ----------
  function getPosition(onOk, tag) {
    if (!navigator.geolocation) { SA.toast('Máy không hỗ trợ định vị'); log('warn', 'GPS', 'Máy không hỗ trợ định vị'); return; }
    SA.toast('Đang lấy vị trí...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const me = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0), at: Date.now() };
        log(me.acc > 3000 ? 'warn' : 'info', 'GPS', `Lấy vị trí (${tag}) sai số ${me.acc} m`, `${fmt(me.lat)},${fmt(me.lng)}`);
        onOk(me);
      },
      (err) => {
        SA.toast('Không lấy được vị trí (hãy cho phép định vị cho trang này)');
        log('warn', 'GPS', `Lỗi định vị (${tag})`, `code=${err && err.code} ${err && err.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  }

  function renderGps() {
    const on = !!S.me;
    $('gpsOff').classList.toggle('hidden', !on);
    $('gpsBtn').textContent = on ? '↻ Cập nhật vị trí GPS' : '📍 GPS Maps: vị trí của tôi';
    const bn = $('gpsBanner');
    bn.classList.toggle('hidden', !on);
    if (!on) return;
    const me = S.me, link = `https://www.google.com/maps/search/?api=1&query=${me.lat},${me.lng}`;
    bn.innerHTML = `<div class="font-bold">📍 Bạn đang ở: ${fmt(me.lat)}, ${fmt(me.lng)} <span class="font-medium text-hl-brown/65">(sai số ~${me.acc} m)</span></div>` +
      (me.acc > 3000 ? '<div class="text-amber-700 font-semibold">⚠️ GPS chưa ổn định (sai số lớn), khoảng cách chỉ mang tính tham khảo.</div>' : '') +
      `<div class="flex flex-wrap gap-2"><a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="font-bold px-3 py-1.5 rounded-lg bg-app text-white">Nhảy tới vị trí của tôi trên Google Maps ↗</a></div>` +
      '<div class="text-hl-brown/70">Danh sách bên dưới đang sắp xếp quán gần bạn nhất lên đầu.</div>';
  }

  // ---------- Chuyển tab ----------
  function switchTab(tab) {
    S.tab = tab;
    $('tabMap').classList.toggle('hidden', tab !== 'map');
    $('tabAdd').classList.toggle('hidden', tab !== 'add');
    $('tabSettings').classList.toggle('hidden', tab !== 'settings');
    document.querySelectorAll('.navbtn').forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('text-app', on); b.classList.toggle('font-bold', on);
      b.classList.toggle('text-hl-brown/55', !on); b.classList.toggle('font-medium', !on);
    });
    window.scrollTo({ top: 0 });
  }

  // ---------- Vẽ giao diện ----------
  function chipHtml(c, label) {
    const on = c === S.prov;
    return `<button type="button" data-prov="${esc(c)}" class="text-xs font-bold px-3 py-1.5 rounded-full border ${on ? 'bg-app text-white border-app' : 'bg-white text-hl-brown border-hl-brown/20'}">${esc(label || c)}</button>`;
  }

  function renderChips() {
    const pins = allPins(), names = provNames();
    if (S.prov !== 'Tất cả' && S.prov !== FALLBACK && !names.includes(S.prov)) S.prov = 'Tất cả';
    const cnt = (n) => pins.filter(p => provOf(p) === n).length;
    $('foodChips').innerHTML = chipHtml('Tất cả', `Tất cả (${pins.length})`) + names.map(n => chipHtml(n, `${n} (${cnt(n)})`)).join('')
      + (usesFallback() ? chipHtml(FALLBACK, `${FALLBACK} (${cnt(FALLBACK)})`) : '');
    $('provinceList').innerHTML = T.names(pins.map(provOf)).map(n => `<option value="${esc(n)}"></option>`).join('');
  }

  function renderList() {
    const q = S.q.trim().toLowerCase();
    let items = allPins().filter(p => (S.prov === 'Tất cả' || provOf(p) === S.prov)
      && (!q || (p.name + ' ' + (p.note || '') + ' ' + provOf(p)).toLowerCase().includes(q)));
    if (S.me) {
      items = items.map(p => ({ p, d: hasLL(p) ? distKm(S.me, p) : Infinity })).sort((a, b) => a.d - b.d).map(x => Object.assign({}, x.p, { _d: x.d }));
    }
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (S.page > pages) S.page = pages;
    const slice = items.slice((S.page - 1) * PAGE_SIZE, S.page * PAGE_SIZE);
    const names = provNames();
    const opt = (cur) => names.concat(FALLBACK).map(n => `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
    $('foodList').innerHTML = slice.length ? slice.map(p => `
      <div class="bg-white rounded-2xl border border-hl-brown/12 shadow-sm p-3">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <div class="text-sm font-extrabold text-hl-brown break-words">${esc(p.name)}</div>
            <div class="text-[11px] text-hl-brown/65 mt-0.5 break-words">${p.note ? esc(p.note) : '<span class="italic">Chưa có ghi chú</span>'}${p.builtin ? ' • <span class="text-app font-bold">mẫu</span>' : ''}</div>
          </div>
          ${Number.isFinite(p._d) ? `<span class="shrink-0 text-[11px] font-extrabold px-2 py-1 rounded-lg bg-app-soft text-app">${fmtDist(p._d)}</span>` : ''}
        </div>
        <span class="inline-block mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-app-soft text-app">${esc(provOf(p))}</span>
        <div class="flex flex-wrap items-center gap-2 mt-2">
          <a href="${esc(gmapsOf(p))}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-app text-white">🗺️ Mở Google Maps ↗</a>
          <select data-act="move" data-id="${esc(p.id)}" aria-label="Chuyển ${esc(p.name)} sang tỉnh thành khác" class="field !w-auto max-w-[34%] !py-1.5 !text-[11px]">${opt(provOf(p))}</select>
          <button type="button" data-act="del" data-id="${esc(p.id)}" class="ml-auto text-[11px] font-bold px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200">Xóa</button>
        </div>
      </div>`).join('') : `<div class="text-center text-xs text-hl-brown/60 py-10">${allPins().length ? 'Không có quán nào khớp bộ lọc.' : 'Chưa có ghim nào. Sang tab Ghim quán để ghim quán đầu tiên.'}</div>`;
    const pg = SA.pagerHtml(S.page, items.length, PAGE_SIZE);
    $('foodPagerTop').innerHTML = pg; $('foodPagerBottom').innerHTML = pg;
  }

  function renderSettings() {
    const pins = allPins(), names = provNames();
    const cnt = (n) => pins.filter(p => provOf(p) === n).length;
    $('provManage').innerHTML = names.map(n => `<div class="flex items-center gap-2 py-2">
        <div class="min-w-0 flex-1 text-xs font-bold text-hl-brown truncate">${esc(n)} <span class="font-medium text-hl-brown/55">(${cnt(n)} quán)</span></div>
        <button type="button" data-act="del-prov" data-name="${esc(n)}" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200">Xóa</button></div>`).join('')
      + `<div class="py-2 text-xs text-hl-brown/60">${esc(FALLBACK)} <span>(${cnt(FALLBACK)} quán, mặc định, không xóa được)</span></div>`;
    const samples = pins.filter(p => p.builtin).length;
    $('foodStats').innerHTML = `Tổng <b>${pins.length}</b> ghim: <b>${pins.length - samples}</b> của bạn, <b>${samples}</b> ghim mẫu.<br>Trải trên <b>${names.length}</b> tỉnh/thành.`;
    $('foodHeaderStat').textContent = `${pins.length} quán đã ghim • ${names.length} tỉnh/thành`;
  }

  function renderAll() { renderChips(); renderList(); renderSettings(); renderGps(); }

  // ---------- Ghim quán mới ----------
  function setPicked(lat, lng, why) {
    S.picked = { lat, lng };
    $('pinCoord').textContent = `${fmt(lat)}, ${fmt(lng)}`;
    if (why) $('pinHint').textContent = '✅ ' + why + '. Điền tên quán rồi bấm "Ghim".';
  }

  function onLinkInput() {
    const t = $('pinLink').value.trim();
    if (!t) return;
    const ll = SA.parseLatLngFromText(t);
    if (ll) setPicked(ll.lat, ll.lng, 'Đã đọc được toạ độ từ link');
    else if (SA.isShortMapsLink(t)) { S.picked = null; $('pinCoord').textContent = 'Link rút gọn: chưa có toạ độ'; $('pinHint').textContent = '✅ Link rút gọn vẫn lưu và mở được. Quán sẽ không hiện khoảng cách (cần toạ độ). Muốn có khoảng cách: dùng link dài hoặc bấm "Vị trí của tôi" khi đang ở quán.'; }
    else if (/^https?:\/\//i.test(t)) { $('pinHint').textContent = 'Link này không chứa toạ độ, quán vẫn lưu được và mở theo link.'; }
    else { $('pinHint').textContent = 'Chưa đọc được toạ độ trong nội dung này. Dùng link Google Maps, hoặc "vĩ độ, kinh độ".'; log('warn', 'GHIM', 'Không đọc được toạ độ', t.slice(0, 80)); }
  }

  function savePin() {
    const name = $('pinName').value.trim();
    const link = $('pinLink').value.trim();
    const url = /^https?:\/\//i.test(link) ? SA.safeUrl(link) : '';
    if (!name) { SA.toast('⚠️ Nhập tên quán'); return; }
    if (!S.picked && !url) { SA.toast('⚠️ Cần link Google Maps hoặc toạ độ'); log('warn', 'GHIM', 'Thiếu link/toạ độ', name); return; }
    const prov = T.add($('pinProvince').value) || FALLBACK;
    const hadCoords = !!S.picked;
    S.custom.push({ id: newId(), name, province: prov, note: $('pinNote').value.trim(),
      lat: S.picked ? S.picked.lat : null, lng: S.picked ? S.picked.lng : null, mapsUrl: url, addedAt: Date.now() });
    savePins();
    ['pinLink', 'pinName', 'pinNote'].forEach(id => { $(id).value = ''; });
    S.picked = null; $('pinCoord').textContent = 'Chưa có toạ độ';
    $('pinHint').textContent = 'Đã ghim! Có thể ghim tiếp quán khác.';
    renderAll(); SA.toast('📌 Đã ghim ' + name);
    log('info', 'GHIM', 'Thêm quán', `${name} | ${prov} | coords=${hadCoords}`);
  }

  // ---------- Sự kiện ----------
  function onClick(e) {
    const nav = e.target.closest('.navbtn'); if (nav) { switchTab(nav.dataset.tab); return; }
    const pg = e.target.closest('[data-page]'); if (pg && !pg.disabled) { S.page = Number(pg.dataset.page) || 1; renderList(); window.scrollTo({ top: 0 }); return; }
    const chip = e.target.closest('[data-prov]'); if (chip) { S.prov = chip.dataset.prov; S.page = 1; renderChips(); renderList(); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT') return;
    const id = b.dataset.id;
    if (b.dataset.act === 'del') {
      const p = allPins().find(x => x.id === id); if (!p) return;
      if (!confirm(`Xóa quán "${p.name}"?`)) return;
      if (p.builtin) S.hidden.push(id); else S.custom = S.custom.filter(x => x.id !== id);
      savePins(); renderAll(); SA.toast('Đã xóa quán'); log('info', 'GHIM', 'Xóa quán', `${p.name} builtin=${p.builtin}`);
    } else if (b.dataset.act === 'del-prov') {
      const n = b.dataset.name;
      if (!confirm(`Xóa tỉnh thành "${n}"?\nCác quán bên trong sẽ chuyển sang "${FALLBACK}".`)) return;
      T.remove(n); if (S.prov === n) S.prov = 'Tất cả';
      savePins(); renderAll(); log('info', 'TINH-THANH', 'Xóa tỉnh thành', n);
    }
  }
  document.addEventListener('click', onClick);
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-act="move"]'); if (!sel) return;
    if (T.move(sel.dataset.id, sel.value)) { savePins(); renderAll(); log('info', 'TINH-THANH', 'Chuyển quán sang tỉnh', `${sel.dataset.id} -> ${sel.value}`); }
  });

  function addProvince() {
    const n = T.add($('provNew').value);
    if (!n) { SA.toast('⚠️ Tên tỉnh thành không hợp lệ'); return; }
    savePins(); $('provNew').value = ''; renderAll(); SA.toast('✅ Đã tạo ' + n); log('info', 'TINH-THANH', 'Tạo tỉnh thành', n);
  }

  $('gpsBtn').addEventListener('click', () => getPosition((me) => { S.me = me; S.page = 1; renderAll(); }, 'tab Bản đồ'));
  $('gpsOff').addEventListener('click', () => { S.me = null; renderAll(); log('info', 'GPS', 'Tắt sắp xếp theo GPS'); });
  $('pinGps').addEventListener('click', () => getPosition((me) => setPicked(me.lat, me.lng, 'Đã lấy vị trí của bạn'), 'form Ghim'));
  $('pinLink').addEventListener('input', onLinkInput);
  $('pinLink').addEventListener('paste', () => setTimeout(onLinkInput, 0));
  $('pinSave').addEventListener('click', savePin);
  $('foodSearch').addEventListener('input', (e) => { S.q = e.target.value; S.page = 1; renderList(); });
  $('provAdd').addEventListener('click', addProvince);
  $('provNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') addProvince(); });
  function exportDataFoodJs() {
    const merged = allPins().map(p => ({
      id: p.id,
      name: p.name,
      province: provOf(p),
      note: p.note || '',
      lat: Number.isFinite(p.lat) ? p.lat : null,
      lng: Number.isFinite(p.lng) ? p.lng : null,
      mapsUrl: p.mapsUrl || ''
    }));
    const body = merged.map(p => '  ' + JSON.stringify(p)).join(',\n');
    const content = [
      '// ============================================================================================',
      '// data-food.js — DỮ LIỆU MẶC ĐỊNH CỦA APP "ĐỒ ĂN NGON"',
      '// Xuất tự động từ app Đồ ăn ngon (' + new Date().toLocaleString('vi-VN') + ') • Tổng ' + merged.length + ' quán',
      '// ============================================================================================',
      '',
      '// ===== ĐỒ ĂN NGON: GHIM MẪU: BẮT ĐẦU =====',
      'const DEFAULT_FOOD_PINS = [',
      body,
      '];',
      '// ===== ĐỒ ĂN NGON: GHIM MẪU: KẾT THÚC =====',
      ''
    ].join('\n');
    SA.download('data-food.js', content, 'application/javascript;charset=utf-8');
    SA.toast('🧾 Đã xuất data-food.js (' + merged.length + ' quán)');
    log('info', 'EXPORT', 'Xuất data-food.js', merged.length + ' quán');
  }
  const btnExportFood = $('btnExportDataFoodJs');
  if (btnExportFood) btnExportFood.addEventListener('click', exportDataFoodJs);

  function openResetTempModal() {
    const modal = $('resetTempModal');
    if (modal) modal.classList.remove('hidden');
  }
  function closeResetTempModal() {
    const modal = $('resetTempModal');
    if (modal) modal.classList.add('hidden');
  }
  function confirmResetTempFood() {
    log('warn', 'RESET-TEMP', 'Dọn bộ nhớ tạm Đồ ăn ngon & nhận dữ liệu mới từ GitHub', `custom=${S.custom.length} hidden=${S.hidden.length}`);
    ['customPins', 'hiddenDefaults', 'provsCustom', 'provsDeleted', 'provsOver'].forEach(k => db.remove(k));
    S.custom = [];
    S.hidden = [];
    T.custom = [];
    T.deleted = [];
    T.over = {};
    closeResetTempModal();
    SA.toast('🔄 Đã dọn bộ nhớ tạm! Đang tải lại dữ liệu mới từ GitHub...');
    setTimeout(() => { window.location.reload(); }, 450);
  }
  const btnResetTempFood = $('btnResetTempFood');
  if (btnResetTempFood) btnResetTempFood.addEventListener('click', openResetTempModal);
  const btnResetTempCloseX = $('btnResetTempCloseX');
  if (btnResetTempCloseX) btnResetTempCloseX.addEventListener('click', closeResetTempModal);
  const btnResetTempCancel = $('btnResetTempCancel');
  if (btnResetTempCancel) btnResetTempCancel.addEventListener('click', closeResetTempModal);
  const btnResetTempConfirm = $('btnResetTempConfirm');
  if (btnResetTempConfirm) btnResetTempConfirm.addEventListener('click', confirmResetTempFood);
  const resetTempModalEl = $('resetTempModal');
  if (resetTempModalEl) {
    resetTempModalEl.addEventListener('click', (e) => {
      if (e.target === resetTempModalEl) closeResetTempModal();
    });
  }

  $('btnRestoreSamples').addEventListener('click', () => { S.hidden = []; savePins(); renderAll(); SA.toast('Đã hiện lại ghim mẫu'); });
  $('btnClearMine').addEventListener('click', () => {
    if (!S.custom.length) { SA.toast('Bạn chưa có ghim nào'); return; }
    if (!confirm(`Xóa TOÀN BỘ ${S.custom.length} ghim của bạn? Không thể hoàn tác (trừ khi có file sao lưu).`)) return;
    log('info', 'GHIM', 'Xóa tất cả ghim của tôi', String(S.custom.length));
    S.custom = []; savePins(); renderAll(); SA.toast('Đã xóa các ghim của bạn');
  });

  SA.bindAppBackup('food');

  renderAll();
})();
