// GQ-VERSION: v66
// ============================================================================================
// news.js  —  LOGIC RIÊNG CỦA APP "BÁO CHÍ TIN TỨC"
// Dùng chung: shared-core.js (SuperApp) và data.js (DEFAULT_NEWS_SOURCES). Không đụng gì tới coffee.
// Toàn bộ code nằm trong (() => { ... })() nên tên biến/hàm ở đây không bao giờ trùng với file khác.
// Không dùng onclick="..." trong HTML: mọi nút được bắt bằng "ủy quyền sự kiện" ở cuối file.
//
// Dữ liệu lưu trong localStorage (tiền tố sa_news_, tự động nằm trong Sao lưu chung ở Trang chủ):
//   customSources : báo bạn tự thêm            [{id,name,url,category}]
//   hiddenDefaults: id báo mặc định đã xóa      [id,...]
//   favs          : id các báo yêu thích       [id,...]
//   later         : bài đọc sau                [{id,url,title,category,addedAt,read}]
//   catsCustom / catsDeleted / catsOver : chuyên mục (xem taxonomy() trong shared-core.js)
// Nhật ký: mọi thao tác chính ghi vào SuperApp.log (xem ở Trang chủ -> Nhật ký chung, lọc "📰 Báo chí tin tức").
// ============================================================================================
(() => {
  'use strict';
  const SA = window.SuperApp;
  if (!SA) { document.body.insertAdjacentHTML('afterbegin', '<p style="padding:16px">Không tải được shared-core.js</p>'); return; }
  SA.enter('news');

  const PAGE_SIZE = 20;                       // mỗi trang 20 báo
  const FALLBACK = 'Khác';                    // chuyên mục mặc định của báo chưa có chuyên mục
  const db = SA.store('news');
  const T = SA.taxonomy(db, 'cats', FALLBACK);
  const esc = SA.escapeHTML;
  const $ = (id) => document.getElementById(id);
  // ---------- Nhật ký chẩn đoán riêng Báo chí tin tức (300 dòng) ----------
  // Tách khỏi sa_log_v1 để mỗi ứng dụng có vòng đệm độc lập, không ghi đè log của app khác.
  const DIAG_KEY = 'sa_news_ops_log_v1';
  const DIAG_MAX = 300;
  const DIAG_SESSION = 'gq_news_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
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
        app: 'news', l: level || 'info', c: String(tag || 'APP').slice(0, 40),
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
  // API đọc/xuất nhật ký phục vụ kiểm tra từ DevTools: window.GocQuenDiagnostics.news.read()/text()/clear()
  const diagApi = {
    read: () => diagRead().slice(),
    text: () => diagRead().map(x => `[${x.iso}] [${x.l}] [${x.c}] ${x.m} ${x.d || ''} ${x.stack || ''}`).join('\\n'),
    clear: () => { diagBuffer = []; diagWrite(); },
    key: DIAG_KEY,
    limit: DIAG_MAX
  };
  window.GocQuenDiagnostics = window.GocQuenDiagnostics || {};
  window.GocQuenDiagnostics.news = diagApi;
  diagRecord('info', 'APP', 'Mở ứng dụng', `version=news protocol=${location.protocol} viewport=${window.innerWidth}x${window.innerHeight} online=${navigator.onLine}`);
  const log = (lv, tag, msg, d) => {
    diagRecord(lv, tag, msg, d);
    SA.log(lv, tag, msg, d);
  };
  const defaults = (typeof DEFAULT_NEWS_SOURCES !== 'undefined' && Array.isArray(DEFAULT_NEWS_SOURCES)) ? DEFAULT_NEWS_SOURCES : [];
  if (!defaults.length) log('warn', 'DATA', 'Không thấy DEFAULT_NEWS_SOURCES trong data-news.js');

  const arr = (v) => Array.isArray(v) ? v : [];
  const S = {
    tab: 'explore', cat: 'Tất cả', q: '', page: 1,
    custom: arr(db.get('customSources', [])),
    hidden: arr(db.get('hiddenDefaults', [])),
    favs: arr(db.get('favs', [])),
    later: arr(db.get('later', []))
  };

  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } };
  const newId = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const allSources = () => defaults.map(d => Object.assign({ builtin: true }, d)).concat(S.custom.map(c => Object.assign({ builtin: false }, c)));
  const visibleSources = () => allSources().filter(s => !(s.builtin && S.hidden.includes(s.id)));
  const catOf = (s) => T.of(s.id, s.category);
  const catNames = () => T.names(visibleSources().map(catOf));          // không gồm 'Khác'
  const usesFallback = () => visibleSources().some(s => catOf(s) === FALLBACK);
  const save = () => { db.set('customSources', S.custom); db.set('hiddenDefaults', S.hidden); db.set('favs', S.favs); db.set('later', S.later); T.save(); };

  // ---------- Chuyển tab ----------
  function switchTab(tab) {
    S.tab = tab;
    ['explore', 'later', 'settings'].forEach(t => { $('tab' + t.charAt(0).toUpperCase() + t.slice(1)).classList.toggle('hidden', t !== tab); });
    document.querySelectorAll('.navbtn').forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('text-app', on); b.classList.toggle('font-bold', on);
      b.classList.toggle('text-hl-brown/55', !on); b.classList.toggle('font-medium', !on);
    });
    window.scrollTo({ top: 0 });
  }

  // ---------- Vẽ giao diện ----------
  function chipHtml(c, label) {
    const on = c === S.cat;
    return `<button type="button" data-cat="${esc(c)}" class="text-xs font-bold px-3 py-1.5 rounded-full border ${on ? 'bg-app text-white border-app' : 'bg-white text-hl-brown border-hl-brown/20'}">${esc(label || c)}</button>`;
  }
  function renderChips() {
    const names = catNames();
    if (S.cat !== 'Tất cả' && S.cat !== '⭐ Yêu thích' && S.cat !== FALLBACK && !names.includes(S.cat)) S.cat = 'Tất cả';
    $('newsChips').innerHTML = chipHtml('Tất cả') + chipHtml('⭐ Yêu thích') + names.map(n => chipHtml(n)).join('') + (usesFallback() ? chipHtml(FALLBACK) : '');
    const opts = T.names(visibleSources().map(catOf).concat(S.later.map(l => l.category))).map(c => `<option value="${esc(c)}"></option>`).join('');
    $('newsCatList').innerHTML = opts;
  }

  function renderExplore() {
    const q = S.q.trim().toLowerCase();
    let list = visibleSources().filter(s => {
      if (S.cat === '⭐ Yêu thích') { if (!S.favs.includes(s.id)) return false; }
      else if (S.cat !== 'Tất cả' && catOf(s) !== S.cat) return false;
      if (q && !(s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q))) return false;
      return true;
    });
    list = list.map((s, i) => ({ s, i })).sort((a, b) => (S.favs.includes(b.s.id) - S.favs.includes(a.s.id)) || (a.i - b.i)).map(x => x.s);
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (S.page > pages) S.page = pages;
    const slice = list.slice((S.page - 1) * PAGE_SIZE, S.page * PAGE_SIZE);
    $('newsList').innerHTML = slice.length ? slice.map(s => {
      const fav = S.favs.includes(s.id), url = SA.safeUrl(s.url);
      return `<div class="bg-white rounded-2xl border border-hl-brown/12 shadow-sm flex items-stretch overflow-hidden">
        <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="flex-1 min-w-0 p-3.5 active:bg-app-soft transition-colors">
          <div class="text-sm font-extrabold text-hl-brown truncate">${esc(s.name)}</div>
          <div class="text-[11px] text-hl-brown/60 truncate mt-0.5">${esc(hostOf(url))}</div>
          <span class="inline-block mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-app-soft text-app">${esc(catOf(s))}</span>
        </a>
        <button type="button" data-act="fav" data-id="${esc(s.id)}" aria-label="${fav ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}" aria-pressed="${fav}"
          class="w-12 shrink-0 text-xl ${fav ? 'text-amber-500' : 'text-hl-brown/30'} border-l border-hl-brown/10 active:bg-hl-sand">${fav ? '★' : '☆'}</button>
        <button type="button" data-act="del-src" data-id="${esc(s.id)}" aria-label="Xóa ${esc(s.name)}"
          class="w-12 shrink-0 text-[11px] font-bold text-red-700 bg-red-50/60 border-l border-hl-brown/10 active:bg-red-100">🗑<br>Xóa</button>
      </div>`;
    }).join('') : `<div class="text-center text-xs text-hl-brown/60 py-10">Không có báo nào khớp. Thử bỏ bộ lọc, hoặc thêm báo ở tab Cài đặt.</div>`;
    const pg = SA.pagerHtml(S.page, list.length, PAGE_SIZE);
    $('newsPagerTop').innerHTML = pg; $('newsPagerBottom').innerHTML = pg;
  }

  function renderLater() {
    const hideRead = $('laterHideRead').checked;
    const items = S.later.slice().sort((a, b) => (a.read - b.read) || (b.addedAt - a.addedAt)).filter(l => !(hideRead && l.read));
    $('laterList').innerHTML = items.length ? items.map(l => {
      const url = SA.safeUrl(l.url), d = new Date(l.addedAt);
      return `<div class="bg-white rounded-2xl border border-hl-brown/12 shadow-sm p-3 ${l.read ? 'opacity-60' : ''}">
        <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="block">
          <div class="text-sm font-bold text-hl-brown leading-snug break-words ${l.read ? 'line-through' : ''}">${esc(l.title || hostOf(url))}</div>
          <div class="text-[11px] text-hl-brown/60 truncate mt-0.5">${esc(hostOf(url))} • ${d.getDate()}/${d.getMonth() + 1}${l.category ? ' • ' + esc(l.category) : ''}</div>
        </a>
        <div class="flex gap-2 mt-2">
          <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-app text-white">Đọc ↗</a>
          <button type="button" data-act="read" data-id="${esc(l.id)}" class="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-hl-sand text-hl-brown border border-hl-brown/15">${l.read ? 'Đánh dấu chưa đọc' : '✓ Đã đọc'}</button>
          <button type="button" data-act="del-later" data-id="${esc(l.id)}" class="ml-auto text-[11px] font-bold px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200">Xóa</button>
        </div>
      </div>`;
    }).join('') : `<div class="text-center text-xs text-hl-brown/60 py-10">${S.later.length ? 'Tất cả bài đã đọc.' : 'Chưa có bài nào. Dán link ở khung phía trên để lưu.'}</div>`;
  }

  function renderSettings() {
    const vis = visibleSources(), names = catNames();
    const count = (c) => vis.filter(s => catOf(s) === c).length;
    $('catManage').innerHTML = names.map(c => `<div class="flex items-center gap-2 py-2">
        <div class="min-w-0 flex-1 text-xs font-bold text-hl-brown truncate">${esc(c)} <span class="font-medium text-hl-brown/55">(${count(c)} báo)</span></div>
        <button type="button" data-act="del-cat" data-name="${esc(c)}" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200">Xóa</button></div>`).join('')
      + `<div class="py-2 text-xs text-hl-brown/60">${esc(FALLBACK)} <span>(${count(FALLBACK)} báo, mặc định, không xóa được)</span></div>`;
    const opt = (cur) => names.concat(FALLBACK).map(n => `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
    $('srcManage').innerHTML = vis.map(s => `<div class="flex items-center gap-2 py-2">
        <div class="min-w-0 flex-1"><div class="text-xs font-bold text-hl-brown truncate">${esc(s.name)}${s.builtin ? '' : ' <span class="text-[10px] text-app">(của bạn)</span>'}</div>
        <div class="text-[11px] text-hl-brown/55 truncate">${esc(hostOf(s.url))}</div></div>
        <select data-act="move-src" data-id="${esc(s.id)}" aria-label="Chuyên mục của ${esc(s.name)}" class="field !w-auto max-w-[38%] !py-1.5 !text-[11px]">${opt(catOf(s))}</select>
        <button type="button" data-act="del-src" data-id="${esc(s.id)}" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200">Xóa</button></div>`).join('')
      || '<div class="py-3 text-xs text-hl-brown/60">Chưa có báo nào.</div>';
    const rb = $('srcRestore');
    rb.classList.toggle('hidden', !S.hidden.length);
    rb.textContent = `↩ Khôi phục ${S.hidden.length} báo mặc định đã xóa`;
  }

  function renderHeader() {
    const unread = S.later.filter(l => !l.read).length;
    $('newsHeaderStat').textContent = `${visibleSources().length} trang báo • ${unread} bài chờ đọc`;
    const b = $('laterBadge');
    b.textContent = unread > 99 ? '99+' : String(unread);
    b.classList.toggle('hidden', unread === 0);
  }

  function renderAll() { renderChips(); renderExplore(); renderLater(); renderSettings(); renderHeader(); }

  // ---------- Hành động ----------
  function addLater() {
    const url = SA.safeUrl($('laterUrl').value);
    if (!url) { SA.toast('⚠️ Link không hợp lệ (cần dạng https://...)'); log('warn', 'DOC-SAU', 'Link không hợp lệ', $('laterUrl').value.slice(0, 80)); return; }
    if (S.later.some(l => l.url === url)) { SA.toast('Bài này đã có trong danh sách'); return; }
    const cat = T.add($('laterCat').value);
    S.later.push({ id: newId('l'), url, title: $('laterTitle').value.trim(), category: cat, addedAt: Date.now(), read: false });
    save(); $('laterUrl').value = ''; $('laterTitle').value = ''; renderAll(); SA.toast('🔖 Đã lưu để đọc sau');
    log('info', 'DOC-SAU', 'Lưu bài đọc sau', hostOf(url));
  }

  async function pasteFromClipboard() {
    try {
      const t = (await navigator.clipboard.readText() || '').trim();
      const m = t.match(/https?:\/\/\S+/i);
      if (m) { $('laterUrl').value = m[0]; SA.toast('Đã dán link'); } else SA.toast('Clipboard không có link');
    } catch (e) { SA.toast('Trình duyệt chặn đọc clipboard: hãy dán tay vào ô'); log('warn', 'DOC-SAU', 'Không đọc được clipboard', e && e.name); }
  }

  function addSource() {
    const name = $('srcName').value.trim(), url = SA.safeUrl($('srcUrl').value);
    if (!name) { SA.toast('⚠️ Nhập tên báo'); return; }
    if (!url) { SA.toast('⚠️ Link không hợp lệ'); log('warn', 'BAO', 'Link báo không hợp lệ', $('srcUrl').value.slice(0, 80)); return; }
    const cat = T.add($('srcCat').value) || FALLBACK;
    S.custom.push({ id: newId('c'), name, url, category: cat });
    save(); $('srcName').value = ''; $('srcUrl').value = ''; $('srcCat').value = ''; renderAll(); SA.toast('✅ Đã thêm ' + name);
    log('info', 'BAO', 'Thêm báo', `${name} | ${hostOf(url)} | ${cat}`);
  }

  function addCategory() {
    const n = T.add($('catNew').value);
    if (!n) { SA.toast('⚠️ Tên chuyên mục không hợp lệ'); return; }
    save(); $('catNew').value = ''; renderAll(); SA.toast('✅ Đã tạo chuyên mục ' + n); log('info', 'CHUYEN-MUC', 'Tạo chuyên mục', n);
  }

  function deleteSource(id) {
    const s = allSources().find(x => x.id === id); if (!s) return;
    if (!confirm(`Xóa báo "${s.name}"?` + (s.builtin ? '\n(Báo mặc định có thể khôi phục ở tab Cài đặt.)' : ''))) return;
    if (s.builtin) S.hidden = S.hidden.concat(id); else S.custom = S.custom.filter(x => x.id !== id);
    S.favs = S.favs.filter(x => x !== id);
    save(); renderAll(); SA.toast('Đã xóa ' + s.name); log('info', 'BAO', 'Xóa báo', `${s.name} builtin=${s.builtin}`);
  }

  function onClick(e) {
    const nav = e.target.closest('.navbtn'); if (nav) { switchTab(nav.dataset.tab); return; }
    const pg = e.target.closest('[data-page]'); if (pg && !pg.disabled) { S.page = Number(pg.dataset.page) || 1; renderExplore(); window.scrollTo({ top: 0 }); return; }
    const chip = e.target.closest('[data-cat]'); if (chip) { S.cat = chip.dataset.cat; S.page = 1; renderChips(); renderExplore(); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT') return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'fav': S.favs = S.favs.includes(id) ? S.favs.filter(x => x !== id) : S.favs.concat(id); break;
      case 'read': { const l = S.later.find(x => x.id === id); if (l) l.read = !l.read; break; }
      case 'del-later': if (!confirm('Xóa bài này khỏi danh sách đọc sau?')) return; S.later = S.later.filter(x => x.id !== id); log('info', 'DOC-SAU', 'Xóa bài đọc sau'); break;
      case 'del-src': deleteSource(id); return;
      case 'del-cat': {
        const n = b.dataset.name;
        if (!confirm(`Xóa chuyên mục "${n}"?\nCác báo bên trong sẽ chuyển sang "${FALLBACK}".`)) return;
        T.remove(n); if (S.cat === n) S.cat = 'Tất cả'; log('info', 'CHUYEN-MUC', 'Xóa chuyên mục', n); break;
      }
      default: return;
    }
    save(); renderAll();
  }

  document.addEventListener('click', onClick);
  document.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-act="move-src"]'); if (!sel) return;
    if (T.move(sel.dataset.id, sel.value)) { save(); renderAll(); log('info', 'CHUYEN-MUC', 'Chuyển báo sang chuyên mục', `${sel.dataset.id} -> ${sel.value}`); }
  });
  $('newsSearch').addEventListener('input', (e) => { S.q = e.target.value; S.page = 1; renderExplore(); });
  $('laterHideRead').addEventListener('change', renderLater);
  $('laterSave').addEventListener('click', addLater);
  $('laterPaste').addEventListener('click', pasteFromClipboard);
  $('laterUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') addLater(); });
  $('srcAdd').addEventListener('click', addSource);
  $('catAdd').addEventListener('click', addCategory);
  $('catNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCategory(); });
  function exportDataNewsJs() {
    const merged = visibleSources().map(s => ({
      id: s.id,
      name: s.name,
      url: s.url,
      category: catOf(s)
    }));
    const body = merged.map(s => '  ' + JSON.stringify(s)).join(',\n');
    const content = [
      '// ============================================================================================',
      '// data-news.js — DỮ LIỆU MẶC ĐỊNH CỦA APP "BÁO CHÍ TIN TỨC"',
      '// Xuất tự động từ app Báo chí tin tức (' + new Date().toLocaleString('vi-VN') + ') • Tổng ' + merged.length + ' trang báo',
      '// ============================================================================================',
      '',
      '// ===== BÁO CHÍ TIN TỨC: DANH SÁCH BÁO MẶC ĐỊNH: BẮT ĐẦU =====',
      'const DEFAULT_NEWS_SOURCES = [',
      body,
      '];',
      '// ===== BÁO CHÍ TIN TỨC: DANH SÁCH BÁO MẶC ĐỊNH: KẾT THÚC =====',
      ''
    ].join('\n');
    SA.download('data-news.js', content, 'application/javascript;charset=utf-8');
    SA.toast('🧾 Đã xuất data-news.js (' + merged.length + ' trang báo)');
    log('info', 'EXPORT', 'Xuất data-news.js', merged.length + ' trang báo');
  }
  const btnExportNews = $('btnExportDataNewsJs');
  if (btnExportNews) btnExportNews.addEventListener('click', exportDataNewsJs);

  function openResetTempModal() {
    const modal = $('resetTempModal');
    if (modal) modal.classList.remove('hidden');
  }
  function closeResetTempModal() {
    const modal = $('resetTempModal');
    if (modal) modal.classList.add('hidden');
  }
  function confirmResetTempNews() {
    log('warn', 'RESET-TEMP', 'Dọn bộ nhớ tạm Báo chí & nhận dữ liệu mới từ GitHub', `custom=${S.custom.length} hidden=${S.hidden.length}`);
    ['customSources', 'hiddenDefaults', 'catsCustom', 'catsDeleted', 'catsOver'].forEach(k => db.remove(k));
    S.custom = [];
    S.hidden = [];
    T.custom = [];
    T.deleted = [];
    T.over = {};
    closeResetTempModal();
    SA.toast('🔄 Đã dọn bộ nhớ tạm! Đang tải lại dữ liệu mới từ GitHub...');
    setTimeout(() => { window.location.reload(); }, 450);
  }
  const btnResetTempNews = $('btnResetTempNews');
  if (btnResetTempNews) btnResetTempNews.addEventListener('click', openResetTempModal);
  const btnResetTempCloseX = $('btnResetTempCloseX');
  if (btnResetTempCloseX) btnResetTempCloseX.addEventListener('click', closeResetTempModal);
  const btnResetTempCancel = $('btnResetTempCancel');
  if (btnResetTempCancel) btnResetTempCancel.addEventListener('click', closeResetTempModal);
  const btnResetTempConfirm = $('btnResetTempConfirm');
  if (btnResetTempConfirm) btnResetTempConfirm.addEventListener('click', confirmResetTempNews);
  const resetTempModalEl = $('resetTempModal');
  if (resetTempModalEl) {
    resetTempModalEl.addEventListener('click', (e) => {
      if (e.target === resetTempModalEl) closeResetTempModal();
    });
  }

  $('srcRestore').addEventListener('click', () => { const n = S.hidden.length; S.hidden = []; save(); renderAll(); SA.toast(`Đã khôi phục ${n} báo`); log('info', 'BAO', 'Khôi phục báo mặc định', String(n)); });

  SA.bindAppBackup('news');

  renderAll();
})();
