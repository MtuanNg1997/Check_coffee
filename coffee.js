// ============================================================
// Coffee Tracking (v67) - Toàn bộ logic ứng dụng & Chẩn đoán mật độ đa nhân tố
// Cập nhật từ coffee-tracking-v61-github (v67)
// ============================================================

/* ===== DIAGNOSTIC LOG / ERROR RECORDER v42 =====
       - Ring buffer 300 dòng gần nhất trong localStorage (ct_ops_log_v1), không nằm trong file Backup.
       - Gắn sessionId + versionTag + ISO/ms timestamp + tóm tắt trạng thái ứng dụng (state snapshot).
       - Bắt toàn bộ window.onerror (kèm error.stack, filename, lineno, colno) và window.unhandledrejection (kèm reason.stack).
       - Hỗ trợ copy 1 chạm, tải file .txt hoặc .json đầy đủ context để chẩn đoán lỗi nhanh nhất. */
    const OPS_LOG_KEY = 'ct_ops_log_v1';
    const OPS_LOG_MAX = 300;
    const DIAG_VERSION_TAG = 'coffee-tracking-github [v67]';
    const DIAG_SESSION_ID = 'ses_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const DIAG_STARTED_AT_MS = Date.now();

    let opsLogBuf = null;
    let opsLogTimer = null;
    let opsLogFilter = 'all';
    let lastErrorSummary = null;

    function opsLogLoad() {
      if (opsLogBuf) return opsLogBuf;
      try {
        const raw = JSON.parse(window.localStorage.getItem(OPS_LOG_KEY) || '[]');
        opsLogBuf = Array.isArray(raw) ? raw : [];
      } catch (e) {
        opsLogBuf = [];
      }
      return opsLogBuf;
    }

    function opsLogFlush() {
      clearTimeout(opsLogTimer);
      opsLogTimer = null;
      try {
        window.localStorage.setItem(OPS_LOG_KEY, JSON.stringify(opsLogLoad()));
      } catch (e) {
        // Bỏ qua nếu bộ nhớ đầy hoặc bị chặn
      }
    }

    function getCompactStateSnapshot() {
      try {
        if (typeof state === 'undefined' || !state) return null;
        return {
          tab: state.activeTab,
          brand: state.selectedBrand,
          groupId: state.selectedGroupId,
          subBrand: state.selectedSubBrandKey,
          socket: state.socketFilter,
          size: state.sizeFilter,
          crowd: state.crowdFilter,
          page: state.currentStorePage,
          simHour: state.simulatedHour,
          hasLoc: Boolean(state.userLocation),
          sortDist: Boolean(state.sortByDistance),
          journalCnt: Array.isArray(state.journal) ? state.journal.length : 0,
          archive30dCnt: Array.isArray(state.archive30d) ? state.archive30d.length : 0,
          customStoresCnt: Array.isArray(state.customStores) ? state.customStores.length : 0,
          customGroupsCnt: Array.isArray(state.customGroups) ? state.customGroups.length : 0,
          pinnedCnt: Array.isArray(state.pinnedStoreIds) ? state.pinnedStoreIds.length : 0,
          deletedIdsCnt: state.deletedIds ? Object.keys(state.deletedIds).length : 0,
          clockAnomaly: state.clockAnomaly || null,
          deviceId: state.deviceId || null
        };
      } catch (e) {
        return null;
      }
    }

    function formatStackSnippet(stackStr) {
      if (!stackStr || typeof stackStr !== 'string') return '';
      return stackStr
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .slice(0, 6)
        .join(' <- ');
    }

    function opsLog(level, cat, msg, data, extra) {
      try {
        // [GÓC QUEN] Chép cảnh báo/lỗi/mở app sang Nhật ký chung ở Trang chủ (không ảnh hưởng nhật ký riêng của Coffee)
        try { if (window.SuperApp && (level === 'warn' || level === 'error' || cat === 'APP')) window.SuperApp.log(level, cat, msg, data); } catch (e0) {}
        const buf = opsLogLoad();
        const nowMs = Date.now();
        let d = '';
        if (data !== undefined && data !== null) {
          try {
            d = typeof data === 'string' ? data : JSON.stringify(data);
          } catch (e) {
            d = String(data);
          }
        }
        const entry = {
          t: nowMs,
          iso: new Date(nowMs).toISOString(),
          sid: DIAG_SESSION_ID,
          l: level || 'info',
          c: String(cat || 'APP').slice(0, 24),
          m: String(msg || '').slice(0, 240),
          d: d.slice(0, 450)
        };
        if (extra && extra.stack) {
          entry.stack = formatStackSnippet(extra.stack).slice(0, 600);
        }
        if (extra && extra.where) {
          entry.where = String(extra.where).slice(0, 180);
        }
        if (extra && extra.snap) {
          entry.snap = extra.snap;
        }
        if (level === 'error') {
          lastErrorSummary = {
            at: new Date(nowMs).toISOString(),
            cat: entry.c,
            msg: entry.m,
            detail: entry.d,
            where: entry.where || '',
            stack: entry.stack || ''
          };
        }
        buf.push(entry);
        if (buf.length > OPS_LOG_MAX) {
          buf.splice(0, buf.length - OPS_LOG_MAX);
        }
        if (!opsLogTimer) {
          opsLogTimer = setTimeout(opsLogFlush, 350);
        }
        const page = document.getElementById('opsLogPage');
        if (page && !page.classList.contains('hidden')) {
          renderOpsLog();
        }
      } catch (e) {}
    }

    function opsLogAction(actionName, summaryObj, level = 'info') {
      const snap = getCompactStateSnapshot();
      opsLog(level, 'ACTION', actionName, summaryObj, { snap });
    }

    function opsFmtTime(ms) {
      const d = new Date(ms);
      const p = (n, w = 2) => String(n).padStart(w, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
    }

    function getEnvironmentReport() {
      const off = -new Date().getTimezoneOffset();
      const sign = off >= 0 ? '+' : '-';
      const absOff = Math.abs(off);
      const tzOffset = `UTC${sign}${String(Math.floor(absOff / 60)).padStart(2, '0')}:${String(absOff % 60).padStart(2, '0')}`;
      return {
        fileAndVersion: DIAG_VERSION_TAG,
        sessionId: DIAG_SESSION_ID,
        sessionAgeSec: Math.round((Date.now() - DIAG_STARTED_AT_MS) / 1000),
        exportedAtIso: new Date().toISOString(),
        exportedAtLocal: opsFmtTime(Date.now()),
        tzOffset,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown',
        protocol: window.location ? window.location.protocol : 'unknown',
        href: window.location ? String(window.location.href).split('#')[0].slice(0, 140) : 'unknown',
        viewport: `${window.innerWidth || 0}x${window.innerHeight || 0} (dpr=${window.devicePixelRatio || 1})`,
        screen: `${(window.screen && window.screen.width) || 0}x${(window.screen && window.screen.height) || 0}`,
        online: navigator.onLine,
        language: navigator.language || '',
        platform: navigator.platform || '',
        userAgent: navigator.userAgent || '',
        stateSnapshot: getCompactStateSnapshot(),
        uiReport: (typeof getUiDiagnosticReport === 'function') ? getUiDiagnosticReport() : null,
        lastError: lastErrorSummary
      };
    }

    function opsLogToText(onlyErrors = false) {
      const env = getEnvironmentReport();
      const all = opsLogLoad();
      const rows = onlyErrors ? all.filter(e => e.l === 'error' || e.l === 'warn') : all;
      const headerLines = [
        '=== COFFEE TRACKING DIAGNOSTIC LOG ===',
        `File/Version : ${env.fileAndVersion}`,
        `Session ID   : ${env.sessionId} (active ${env.sessionAgeSec}s)`,
        `Exported At  : ${env.exportedAtLocal} (${env.exportedAtIso}) | ${env.timeZone} (${env.tzOffset})`,
        `URL/Protocol : ${env.protocol} | ${env.href}`,
        `Viewport/Scr : ${env.viewport} | screen=${env.screen} | online=${env.online}`,
        `User-Agent   : ${env.userAgent}`,
        `State Snap   : ${env.stateSnapshot ? JSON.stringify(env.stateSnapshot) : 'n/a'}`,
        `UI Report    : ${env.uiReport ? JSON.stringify(env.uiReport) : 'n/a'}`,
        `Last Error   : ${env.lastError ? JSON.stringify(env.lastError) : 'none'}`,
        `Entries      : showing ${rows.length}/${all.length} (ringMax=${OPS_LOG_MAX})`,
        '-'.repeat(68)
      ];
      const bodyLines = rows.map(e => {
        const localStr = opsFmtTime(e.t);
        const isoShort = e.iso ? e.iso.slice(11, 23) : '';
        const lvl = String(e.l || 'info').toUpperCase().padEnd(5);
        let line = `${localStr} [${isoShort}Z] [${lvl}] ${e.c}: ${e.m}`;
        if (e.where) line += ` @ ${e.where}`;
        if (e.d) line += ` | ${e.d}`;
        if (e.stack) line += `\n    STACK: ${e.stack}`;
        if (e.snap) line += `\n    SNAP : ${JSON.stringify(e.snap)}`;
        return line;
      });
      return headerLines.join('\n') + '\n' + bodyLines.join('\n');
    }

    function opsLogToJsonPayload() {
      return {
        ...getEnvironmentReport(),
        logCount: opsLogLoad().length,
        logs: opsLogLoad()
      };
    }

    // ==================== (v67) LOG GIAO DIỆN: kiểm tra DOM/ID/tràn khung/modal/tài nguyên lỗi ====================
    const UI_CRITICAL_IDS = [
      'detailModal', 'checkinModal', 'opsLogPage', 'opsLogList', 'appVersionBadge', 'searchInput',
      'modalCrowdClusterBadge', 'modalChartDayType', 'modalChartDayTabs', 'modalCrowdStatusBadge',
      'modalCrowdDiagnosticBox', 'crowdChartBars'
    ];
    const uiResourceErrors = [];

    function uiElDesc(el) {
      try {
        const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).slice(0, 3).join('.');
        return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`;
      } catch (e) {
        return '?';
      }
    }

    function getUiDiagnosticReport() {
      const rep = { ok: true };
      try {
        rep.missingIds = UI_CRITICAL_IDS.filter(id => !document.getElementById(id));
        const idCount = {};
        document.querySelectorAll('[id]').forEach(el => { idCount[el.id] = (idCount[el.id] || 0) + 1; });
        rep.duplicateIds = Object.keys(idCount).filter(k => idCount[k] > 1);
        rep.openOverlays = Array.from(document.querySelectorAll('div[id$="Modal"], div[id$="Page"]'))
          .filter(el => !el.classList.contains('hidden')).map(el => el.id);
        const de = document.documentElement;
        rep.hScroll = de.scrollWidth > de.clientWidth + 1;
        rep.scrollSize = `${de.scrollWidth}x${de.scrollHeight}`;
        const vw = window.innerWidth || de.clientWidth || 0;
        const wide = [];
        const all = document.body ? document.body.querySelectorAll('*') : [];
        const lim = Math.min(all.length, 2500);
        for (let i = 0; i < lim && wide.length < 5; i++) {
          const el = all[i];
          if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.right > vw + 2) wide.push(`${uiElDesc(el)} right=${Math.round(r.right)}`);
        }
        rep.overflowEls = wide;
        const probe = document.createElement('div');
        probe.className = 'hidden';
        document.body.appendChild(probe);
        rep.tailwindOk = getComputedStyle(probe).display === 'none';
        probe.remove();
        const bars = document.getElementById('crowdChartBars');
        const badge = document.getElementById('modalCrowdStatusBadge');
        rep.chart = {
          dayIdx: state.modalChartDayIdx,
          bars: bars ? bars.children.length : -1,
          statusBadge: badge ? badge.textContent.trim().slice(0, 40) : null,
          dayTabs: document.querySelectorAll('[id^="btnChartDay"]').length
        };
        rep.resourceErrors = uiResourceErrors.slice(-8);
        rep.ok = rep.missingIds.length === 0 && rep.duplicateIds.length === 0 && !rep.hScroll && rep.tailwindOk && uiResourceErrors.length === 0;
      } catch (e) {
        rep.ok = false;
        rep.reportError = String(e && e.message || e);
      }
      return rep;
    }

    function uiLogToText() {
      opsLogFlush();
      const env = getEnvironmentReport();
      const rows = opsLogLoad().filter(e => String(e.c || '').indexOf('UI-') === 0 || e.l === 'error' || e.l === 'warn');
      const head = [
        '=== COFFEE TRACKING UI LOG (giao diện) ===',
        `File/Version : ${env.fileAndVersion}`,
        `Exported At  : ${env.exportedAtLocal} | ${env.timeZone} (${env.tzOffset})`,
        `Viewport/Scr : ${env.viewport} | screen=${env.screen} | online=${env.online}`,
        `User-Agent   : ${env.userAgent}`,
        `UI Report    : ${JSON.stringify(env.uiReport)}`,
        `State Snap   : ${env.stateSnapshot ? JSON.stringify(env.stateSnapshot) : 'n/a'}`,
        `Entries      : ${rows.length} (UI + Cảnh báo + Lỗi)`,
        '-'.repeat(68)
      ];
      const body = rows.map(e => {
        let line = `${opsFmtTime(e.t)} [${String(e.l || 'info').toUpperCase().padEnd(5)}] ${e.c}: ${e.m}`;
        if (e.where) line += ` @ ${e.where}`;
        if (e.d) line += ` | ${e.d}`;
        if (e.stack) line += `\n    STACK: ${e.stack}`;
        return line;
      });
      return head.join('\n') + '\n' + body.join('\n');
    }

    async function copyUiLog() {
      const text = uiLogToText();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          showToast('Đã copy Log Giao diện — dán thẳng vào chat!');
          return;
        }
      } catch (e) {}
      if (fallbackCopyText(text)) showToast('Đã copy Log Giao diện — dán thẳng vào chat!');
      else showToast('Không copy tự động được, hãy bấm "Tải .txt" hoặc "Tải .json".');
    }

    function runUiAudit(reason) {
      const r = getUiDiagnosticReport();
      const bad = r.missingIds.length || r.duplicateIds.length || r.hScroll || !r.tailwindOk;
      opsLog(bad ? 'warn' : 'info', 'UI-KIEM-TRA', `Kiểm tra giao diện (${reason || 'thủ công'}): ${bad ? 'CÓ VẤN ĐỀ' : 'ổn'}`, {
        missing: r.missingIds, dup: r.duplicateIds, hScroll: r.hScroll, over: r.overflowEls, tw: r.tailwindOk, open: r.openOverlays
      });
      return r;
    }

    function initUiWatch() {
      try {
        window.addEventListener('error', ev => {
          const t = ev && ev.target;
          if (!t || t === window || !t.tagName) return;
          const src = t.src || t.href || '';
          uiResourceErrors.push(`${t.tagName.toLowerCase()}:${String(src).slice(0, 100)}`);
          opsLog('error', 'UI-TAI-NGUYEN', `Không tải được ${t.tagName.toLowerCase()}`, { src: String(src).slice(0, 160) });
          opsLogFlush();
        }, true);
        document.addEventListener('securitypolicyviolation', ev => {
          opsLog('error', 'UI-CSP', 'Bị chặn bởi CSP', { directive: ev.violatedDirective, blocked: String(ev.blockedURI || '').slice(0, 120) });
        });
        if (typeof MutationObserver === 'function') {
          ['detailModal', 'checkinModal', 'opsLogPage'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            let wasHidden = el.classList.contains('hidden');
            new MutationObserver(() => {
              const nowHidden = el.classList.contains('hidden');
              if (nowHidden !== wasHidden) {
                wasHidden = nowHidden;
                opsLog('info', 'UI-MODAL', `${id} ${nowHidden ? 'đóng' : 'mở'}`, { store: state.activeModalStoreId || '' });
              }
            }).observe(el, { attributes: true, attributeFilter: ['class'] });
          });
        }
        window.addEventListener('resize', () => {
          clearTimeout(initUiWatch._rt);
          initUiWatch._rt = setTimeout(() => opsLog('info', 'UI-RESIZE', 'Đổi kích thước màn hình', { vp: `${window.innerWidth}x${window.innerHeight}` }), 600);
        });
        setTimeout(() => runUiAudit('khởi động'), 1800);
      } catch (e) {
        opsLog('error', 'UI-WATCH', 'initUiWatch lỗi: ' + (e && e.message || e));
      }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUiWatch);
    else initUiWatch();

    function renderOpsLog() {
      const list = document.getElementById('opsLogList');
      if (!list) return;
      const all = opsLogLoad();
      const rows = (opsLogFilter === 'err' ? all.filter(e => e.l !== 'info') : all).slice(-200).reverse();
      const esc = x => String(x).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      const metaEl = document.getElementById('opsLogMeta');
      if (metaEl) {
        metaEl.textContent = `${DIAG_VERSION_TAG} • Session: ${DIAG_SESSION_ID} • ${window.innerWidth}x${window.innerHeight}`;
      }
      list.innerHTML = rows.length ? rows.map(e => {
        const col = e.l === 'error'
          ? 'text-red-800 bg-red-50 border border-red-200'
          : (e.l === 'warn'
            ? 'text-amber-900 bg-amber-50 border border-amber-200'
            : 'text-slate-800 bg-white/80 border border-slate-200/70');
        return `<div class="px-2.5 py-1.5 rounded-lg ${col} break-words space-y-0.5">` +
          `<div><span class="opacity-65">${esc(opsFmtTime(e.t))}</span> <b>[${esc(String(e.l || 'info').toUpperCase())}]</b> <b>${esc(e.c)}</b> ${esc(e.m)}${e.where ? ` <span class="text-[10px] opacity-75">@ ${esc(e.where)}</span>` : ''}</div>` +
          `${e.d ? `<div class="text-[10px] opacity-85">${esc(e.d)}</div>` : ''}` +
          `${e.stack ? `<div class="text-[10px] text-red-700 font-semibold">STACK: ${esc(e.stack)}</div>` : ''}` +
          `${e.snap ? `<div class="text-[10px] text-slate-600">SNAP: ${esc(JSON.stringify(e.snap))}</div>` : ''}` +
          `</div>`;
      }).join('') : '<p class="text-xs text-slate-500 p-3">Chưa có dòng log nào.</p>';

      const cnt = document.getElementById('opsLogCount');
      if (cnt) {
        const errCnt = all.filter(x => x.l === 'error').length;
        cnt.textContent = `${all.length} dòng (${errCnt} lỗi) • hiện ${rows.length} • ${Math.round(JSON.stringify(all).length / 1024)} KB`;
      }
      ['all', 'err'].forEach(k => {
        const b = document.getElementById('opsFilter_' + k);
        if (b) {
          b.className = 'text-xs font-bold px-3 py-1.5 rounded-xl border ' +
            (opsLogFilter === k ? 'bg-hl-brown text-white border-hl-brown' : 'bg-white text-hl-brown border-hl-brown/20');
        }
      });
    }

    function openOpsLogPage() {
      opsLogFlush();
      document.getElementById('opsLogPage').classList.remove('hidden');
      renderOpsLog();
    }
    function closeOpsLogPage() {
      document.getElementById('opsLogPage').classList.add('hidden');
    }
    function setOpsFilter(k) {
      opsLogFilter = k;
      renderOpsLog();
    }
    function clearOpsLog() {
      if (!confirm('Xóa toàn bộ nhật ký vận hành & lỗi?')) return;
      opsLogBuf = [];
      lastErrorSummary = null;
      opsLogFlush();
      renderOpsLog();
    }

    function fallbackCopyText(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      ta.remove();
      return ok;
    }

    async function copyOpsLog(onlyErrors = false) {
      opsLogFlush();
      const text = opsLogToText(onlyErrors);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          showToast(onlyErrors ? 'Đã copy log Lỗi/Cảnh báo — dán thẳng vào chat!' : 'Đã copy toàn bộ Debug Log — dán thẳng vào chat!');
          return;
        }
      } catch (e) {}
      if (fallbackCopyText(text)) {
        showToast(onlyErrors ? 'Đã copy log Lỗi/Cảnh báo — dán thẳng vào chat!' : 'Đã copy toàn bộ Debug Log — dán thẳng vào chat!');
      } else {
        showToast('Không copy tự động được, hãy bấm "Tải .txt" hoặc "Tải .json".');
      }
    }

    function downloadOpsLog() {
      opsLogFlush();
      try {
        const url = URL.createObjectURL(new Blob([opsLogToText(false)], { type: 'text/plain;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `coffee-tracking-diag-${APP_VERSION}-${new Date().toISOString().slice(0, 10)}.txt`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Đã tải file log (.txt)');
      } catch (e) {
        showToast('Không tải được file .txt.');
      }
    }

    function downloadOpsLogJson() {
      opsLogFlush();
      try {
        const jsonStr = JSON.stringify(opsLogToJsonPayload(), null, 2);
        const url = URL.createObjectURL(new Blob([jsonStr], { type: 'application/json;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `coffee-tracking-diag-${APP_VERSION}-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Đã tải file chẩn đoán (.json)');
      } catch (e) {
        showToast('Không tải được file .json.');
      }
    }

    window.addEventListener('error', ev => {
      const fileShort = (ev.filename || '').split('/').pop() || 'inline';
      const loc = `${fileShort}:${ev.lineno || 0}:${ev.colno || 0}`;
      const stack = (ev.error && ev.error.stack) ? ev.error.stack : '';
      opsLog('error', 'LOI-JS', ev.message || 'Uncaught error', { where: loc, name: ev.error && ev.error.name }, {
        where: loc,
        stack,
        snap: getCompactStateSnapshot()
      });
      opsLogFlush();
    });

    window.addEventListener('unhandledrejection', ev => {
      const reason = ev.reason;
      const msg = (reason && reason.message) ? reason.message : String(reason || 'Unhandled promise rejection');
      const stack = (reason && reason.stack) ? reason.stack : '';
      opsLog('error', 'LOI-PROMISE', msg, { type: typeof reason }, {
        where: 'promise.rejection',
        stack,
        snap: getCompactStateSnapshot()
      });
      opsLogFlush();
    });

    window.addEventListener('online', () => opsLog('info', 'MANG', 'Có mạng trở lại'));
    window.addEventListener('offline', () => opsLog('warn', 'MANG', 'Mất mạng'));
    window.addEventListener('pagehide', opsLogFlush);
    document.addEventListener('visibilitychange', () => {
      opsLog('info', 'APP', document.visibilityState === 'hidden' ? 'Ẩn app / chuyển ứng dụng' : 'Quay lại app', { snap: getCompactStateSnapshot() });
      if (document.visibilityState === 'hidden') opsLogFlush();
    });

    document.addEventListener('click', ev => {
      try {
        const el = ev.target && ev.target.closest ? ev.target.closest('button,a,label,select,[onclick]') : null;
        if (!el || el.closest('#opsLogPage')) return;
        const fn = ((el.getAttribute('onclick') || '').match(/^\s*([A-Za-z_$][\w$.]*)/) || [])[1] || '';
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
        opsLog('info', 'BAM', `${el.tagName.toLowerCase()} "${txt}"`, fn ? { fn } : undefined);
      } catch (e) {}
    }, true);

    document.addEventListener('change', ev => {
      try {
        const el = ev.target;
        if (!el || el.closest('#opsLogPage')) return;
        if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio') {
          opsLog('info', 'DOI', `${el.tagName.toLowerCase()}#${el.id || el.name || ''}`, {
            val: el.type === 'checkbox' ? el.checked : String(el.value).slice(0, 48)
          });
        }
      } catch (e) {}
    }, true);

    let opsSearchTimer = null;
    document.addEventListener('input', ev => {
      if (ev.target && ev.target.id === 'searchInput') {
        clearTimeout(opsSearchTimer);
        opsSearchTimer = setTimeout(() => {
          opsLog('info', 'TIM-KIEM', 'Gõ ô tìm kiếm', { len: String(ev.target.value || '').length });
        }, 800);
      }
    }, true);

// ==================== LOGIC CHÍNH CỦA ỨNG DỤNG ====================

let state = {
      activeTab: 'explore',
      selectedBrand: 'all',
      deleteGroupDismissedForBrand: null,
      highlightedBrand: null,
      socketFilter: 'all',
      sizeFilter: 'all',
      crowdFilter: 'all',
      visitedFilter: false,
      observedFilter: false, // Lọc quán đã học từ quan sát ngoại quan thực tế
      currentStorePage: 1,
      pinnedStoreIds: [],
      // [MỚI] Lưu danh sách tên thương hiệu đã ghim & từ khóa đang gõ ở ô search thương hiệu
      pinnedBrands: [],
      brandSearchQuery: '',
      areaOverrides: {},
      addressOverrides: {},
      customGroups: [],
      selectedGroupId: null,
      selectedSubBrandKey: null,
      groupClipboard: null,
      transferCtx: null,
      groupNameCtx: null,
      searchQuery: '',
      simulatedHour: null,
      crowdWeather: 'normal',
      crowdFlashSale: false,
      crowdNewTrend: false,
      userLocation: null,
      sortByDistance: false,
      mixMode: false,
      mixedOrderMap: {},
      smartQuietSort: false,
      smartQuietCollapsed: false,
      deviceId: '',
      journal: [],           // Chỉ chứa mục còn hạn (now < expiresAtMs)
      crowdObservations: [], // Quan sát bên ngoài; không tạo check-in/visitStats
      crowdObsSummary: {}, // Dữ liệu học tổng hợp từ quan sát cũ: { storeId: { name, area, total, last, hours: { 'giờ': { n, sum } } } }
      archive30d: [],        // Lưu an toàn xuống ổ ngay khi quá hạn (now >= expiresAtMs)
      deletedIds: {},        // { [id]: deletedAtMs } -> Chống hồi sinh mục đã xóa khi nạp file cũ
      visitStats: {},        // { [storeId]: { count, lastVisitMs } } -> Giữ trọn đời nếu chọn
      visitBadgeMode: 'persistent', // 'persistent' | '30days'
      clockAnomaly: null,    // 'backward' | 'forward' | null
      archiveExpanded: false,
      // [MỚI] Lưu từ khóa lọc tên quán trong Nhật ký & danh sách quán đang mở Accordion
      journalFilterQuery: '',
      expandedJournalStores: {},
      customStores: [],
      hiddenDefaultStoreIds: [],
      socketOverrides: {},
      homePin: {
        lat: 10.822883,
        lng: 106.565423,
        label: 'Nhà (Ghim cố định)',
        url: "https://www.google.com/maps/place/10%C2%B049'22.4%22N+106%C2%B033'55.5%22E/@10.8229234,106.5653078,21z/data=!4m4!3m3!8m2!3d10.822883!4d106.565423?entry=ttu&g_ep=EgoyMDI2MTEyMy4wIKXMDSoASAFQAw%3D%3D"
      },
      deviatedStoresAudit: [],
      fixAllRunning: false,
      fixAllCancel: false,
      nameOverrides: {},
      brandOverrides: {},
      sizeOverrides: {},
      coordOverrides: {},
      verifiedCoords: {},
      manualFlaggedCoords: {},
      exitBackupReminder: true,
      activeModalStoreId: null,
      modalChartDayType: 'weekday',
      modalChartDayIdx: 0, // v67: 0=T2 ... 6=CN (biểu đồ 7 ngày)
      manualSizeOverrideInAddModal: false
    };

    function getOrCreateDeviceId() {
      try {
        let id = window.localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
        if (!id) {
          id = 'dev_' + Math.random().toString(36).slice(2, 8) + '_' + Date.now().toString(36);
          window.localStorage.setItem(STORAGE_KEYS.DEVICE_ID, id);
        }
        return id;
      } catch (e) {
        return 'dev_temp_' + Math.random().toString(36).slice(2, 8);
      }
    }

    // Chuẩn hóa mỗi mục nhật ký theo nguyên tắc bất biến:
    // { id, checkinAtMs, expiresAtMs, updatedAtMs, tz }
    function normalizeJournalEntry(raw, fallbackMs) {
      const safeFallback = (typeof fallbackMs === 'number' && Number.isFinite(fallbackMs)) ? fallbackMs : Date.now();
      let checkinAtMs = null;

      if (typeof raw?.checkinAtMs === 'number' && Number.isFinite(raw.checkinAtMs)) {
        checkinAtMs = raw.checkinAtMs;
      } else if (typeof raw?.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)) {
        checkinAtMs = raw.createdAtMs;
      } else if (raw?.visitedAt) {
        const parsed = Date.parse(raw.visitedAt);
        if (!Number.isNaN(parsed)) checkinAtMs = parsed;
      }

      if (checkinAtMs === null) {
        checkinAtMs = safeFallback;
      }

      const expiresAtMs = (typeof raw?.expiresAtMs === 'number' && Number.isFinite(raw.expiresAtMs))
        ? raw.expiresAtMs
        : (checkinAtMs + RETENTION_MS);

      const updatedAtMs = (typeof raw?.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs))
        ? raw.updatedAtMs
        : checkinAtMs;

      return {
        ...raw,
        id: raw?.id || ('log_' + checkinAtMs + '_' + Math.random().toString(36).slice(2, 6)),
        checkinAtMs,
        expiresAtMs,
        updatedAtMs,
        tz: raw?.tz || DEFAULT_TZ
      };
    }

    function getOverdueDays(entry, nowMs = Date.now()) {
      if (!entry || typeof entry.expiresAtMs !== 'number') return 0;
      if (nowMs < entry.expiresAtMs) return 0;
      return Math.floor((nowMs - entry.expiresAtMs) / MS_PER_DAY);
    }

    function getDaysRemaining(entry, nowMs = Date.now()) {
      if (!entry || typeof entry.expiresAtMs !== 'number') return RETENTION_DAYS;
      if (nowMs >= entry.expiresAtMs) return 0;
      return Math.ceil((entry.expiresAtMs - nowMs) / MS_PER_DAY);
    }

    // ==================== 5. BẢO VỆ KHỎI ĐỒNG HỒ MÁY SAI (lastSeenMs) ====================
    function checkSystemClockHealth(nowMs = Date.now(), bypassForwardWarning = false) {
      let lastSeenMs = 0;
      try {
        lastSeenMs = Number(window.localStorage.getItem(STORAGE_KEYS.LAST_SEEN_MS) || '0');
      } catch (e) {}

      if (lastSeenMs > 0) {
        // 1. Đồng hồ bị lùi hơn 1 ngày
        if (nowMs < lastSeenMs - CLOCK_BACKWARD_THRESHOLD_MS) {
          const diffDays = Math.ceil((lastSeenMs - nowMs) / MS_PER_DAY);
          state.clockAnomaly = 'backward';
          showBanner(
            'error',
            '⚠️ Giờ máy có vẻ sai (Bị lùi ' + diffDays + ' ngày)',
            'Đồng hồ thiết bị đang lùi so với lần mở gần nhất. Hệ thống tạm dừng tự động chuyển mục vào lưu trữ để tránh sai lệch hạn.',
            `<button onclick="recheckClockAndSweep()" class="bg-hl-red text-white font-bold px-2.5 py-1 rounded-lg">Kiểm tra lại giờ</button>`
          );
          return false;
        }

        // 2. Đồng hồ nhảy tới trước hơn 60 ngày
        if (!bypassForwardWarning && nowMs > lastSeenMs + CLOCK_FORWARD_JUMP_THRESHOLD_MS) {
          const jumpDays = Math.floor((nowMs - lastSeenMs) / MS_PER_DAY);
          state.clockAnomaly = 'forward';
          showBanner(
            'warning',
            '⚠️ Phát hiện đồng hồ nhảy tới trước ' + jumpDays + ' ngày',
            'Tạm dừng tự động chuyển nhật ký sang ô lưu trữ để tránh chỉnh nhầm ngày trên máy làm đáo hạn toàn bộ nhật ký.',
            `<button onclick="confirmForwardClockAndSweep()" class="bg-amber-800 text-white font-bold px-2.5 py-1 rounded-lg">Xác nhận giờ đúng & Quét hạn</button>`
          );
          return false;
        }
      }

      state.clockAnomaly = null;
      try {
        if (nowMs > lastSeenMs) {
          window.localStorage.setItem(STORAGE_KEYS.LAST_SEEN_MS, String(nowMs));
        }
      } catch (e) {}
      return true;
    }

    function recheckClockAndSweep() {
      const ok = checkSystemClockHealth(Date.now(), false);
      if (ok) {
        dismissBanner();
        sweepExpiredEntriesSafely(Date.now(), true);
        showToast('Đồng hồ thiết bị hợp lệ!');
      }
    }

    function confirmForwardClockAndSweep() {
      const nowMs = Date.now();
      try {
        window.localStorage.setItem(STORAGE_KEYS.LAST_SEEN_MS, String(nowMs));
      } catch (e) {}
      state.clockAnomaly = null;
      dismissBanner();
      sweepExpiredEntriesSafely(nowMs, true);
      showToast('Đã xác nhận đồng hồ & cập nhật trạng thái đáo hạn!');
    }

    // ==================== 3. SỬA LỖI MẤT DỮ LIỆU: LƯU AN TOÀN XUỐNG Ổ TRƯỚC KHI HỎI ====================
    function sweepExpiredEntriesSafely(nowMs = Date.now(), openModalIfNew = true) {
      if (state.clockAnomaly) return 0;

      const stillActive = [];
      const newlyExpired = [];

      for (const rawItem of state.journal) {
        const item = normalizeJournalEntry(rawItem, nowMs);
        if (state.deletedIds[item.id]) continue;

        if (nowMs >= item.expiresAtMs) {
          newlyExpired.push(item);
        } else {
          stillActive.push(item);
        }
      }

      if (newlyExpired.length > 0) {
        const archiveMap = new Map();
        for (const a of state.archive30d) {
          const normA = normalizeJournalEntry(a, nowMs);
          if (!state.deletedIds[normA.id]) archiveMap.set(normA.id, normA);
        }
        for (const exp of newlyExpired) {
          const prev = archiveMap.get(exp.id);
          if (!prev || exp.updatedAtMs >= prev.updatedAtMs) {
            archiveMap.set(exp.id, exp);
          }
        }

        state.journal = stillActive.sort((a, b) => b.checkinAtMs - a.checkinAtMs);
        state.archive30d = Array.from(archiveMap.values()).sort((a, b) => b.checkinAtMs - a.checkinAtMs);

        // GHI NGAY XUỐNG Ổ TRƯỚC KHI HIỆN HỘP THOẠI -> ĐÓNG TAB GIỮA CHỪNG KHÔNG MẤT GÌ
        safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
        safeSaveJSON(STORAGE_KEYS.ARCHIVE_30D, state.archive30d);

        if (openModalIfNew) {
          openRetentionPromptModal();
        }
      }

      return newlyExpired.length;
    }

    function openRetentionPromptModal() {
      if (!state.archive30d || state.archive30d.length === 0) return;
      const nowMs = Date.now();
      const count = state.archive30d.length;
      const maxOverdue = Math.max(...state.archive30d.map(e => getOverdueDays(e, nowMs)));
      const overdueText = maxOverdue > 0 ? ` (mục lâu nhất đã quá hạn ${maxOverdue} ngày)` : ' (vừa đạt mốc 30 ngày)';

      document.getElementById('retentionPromptSummary').textContent =
        `Hiện có ${count} mục nhật ký đã đáo hạn 30 ngày${overdueText} trong Ô lưu trữ riêng. Bạn muốn giữ lại để xem sau hay xóa thật?`;
      document.getElementById('retentionPromptModal').classList.remove('hidden');
    }

    function keepArchiveAndCloseModal() {
      closeModal('retentionPromptModal');
      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      renderRetentionUI();
      showToast('Đã giữ nguyên trong Ô lưu trữ riêng!');
    }

    // CHỈ KHI BẤM XÓA TƯỜNG MINH DỮ LIỆU MỚI BỊ XÓA THẬT + GHI VÀO deletedIds
    function confirmDeleteArchive30d() {
      opsLogAction('confirmDeleteArchive30d', { archiveCount: Array.isArray(state.archive30d) ? state.archive30d.length : 0 }, 'warn');
      const nowMs = Date.now();
      const deletedCount = state.archive30d.length;
      for (const item of state.archive30d) {
        if (item && item.id) {
          state.deletedIds[item.id] = nowMs;
        }
      }
      state.archive30d = [];
      state.archiveExpanded = false;

      safeSaveJSON(STORAGE_KEYS.ARCHIVE_30D, state.archive30d);
      safeSaveJSON(STORAGE_KEYS.DELETED_IDS, state.deletedIds);

      closeModal('retentionPromptModal');
      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      renderRetentionUI();
      showToast(`Đã xóa thật ${deletedCount} mục đã đáo hạn!`);
    }

    function deleteArchive30dBox() {
      if (!state.archive30d.length) return;
      if (!window.confirm(`Xóa vĩnh viễn ${state.archive30d.length} mục đã đáo hạn trong Ô lưu trữ?`)) return;
      confirmDeleteArchive30d();
    }

    function toggleArchive30dList() {
      state.archiveExpanded = !state.archiveExpanded;
      renderArchive30dBox();
    }

    function renderRetentionUI() {
      const archiveCount = state.archive30d.length;
      const badge = document.getElementById('retentionEligibleBadge');
      const btnPrompt = document.getElementById('btnOpenRetentionPrompt');
      const desc = document.getElementById('retentionStatusDesc');

      if (badge) {
        badge.textContent = archiveCount > 0 ? `${archiveCount} mục đã đáo hạn` : '0 mục đã đáo hạn';
        badge.className = archiveCount > 0
          ? 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950'
          : 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-hl-sand text-hl-brown';
      }

      if (btnPrompt) {
        btnPrompt.classList.toggle('hidden', archiveCount === 0);
      }

      if (desc) {
        desc.innerHTML = archiveCount > 0
          ? `Có <strong>${archiveCount} mục</strong> đã đáo hạn 30 ngày được bảo vệ an toàn trong Ô lưu trữ bên dưới. Nhấn nút để chọn giữ lại hoặc xóa thật.`
          : `Mỗi nhật ký lưu cố định mốc <strong>checkinAtMs</strong> &amp; <strong>expiresAtMs (+30 ngày)</strong> bất biến. Dù tắt app nhiều ngày hay chuyển máy, ngày đáo hạn không đổi.`;
      }

      renderArchive30dBox();
    }

    function renderArchive30dBox() {
      const box = document.getElementById('archive30dBox');
      const title = document.getElementById('archive30dTitle');
      const listEl = document.getElementById('archive30dItemsContainer');
      const btnToggle = document.getElementById('btnToggleArchiveList');

      if (!box) return;
      const count = state.archive30d.length;
      if (count === 0) {
        box.classList.add('hidden');
        return;
      }

      const nowMs = Date.now();
      box.classList.remove('hidden');
      if (title) title.textContent = `Dữ liệu đã đáo hạn (${count} mục)`;
      if (btnToggle) btnToggle.textContent = state.archiveExpanded ? 'Ẩn bớt' : 'Xem';

      if (listEl) {
        listEl.classList.toggle('hidden', !state.archiveExpanded);
        if (state.archiveExpanded) {
          listEl.innerHTML = state.archive30d.map(entry => {
            const overdueDays = getOverdueDays(entry, nowMs);
            const overdueLabel = overdueDays > 0 ? ` • Đã quá hạn ${overdueDays} ngày` : ' • Vừa đáo hạn hôm nay';
            return `
              <div class="bg-white rounded-xl p-2.5 border border-amber-200 text-xs space-y-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <span class="font-bold text-hl-brown">${escapeHTML(entry.storeName)}</span>
                  <span class="text-[10px] font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded">${formatTimestampInTz(entry.checkinAtMs, entry.tz)}${overdueLabel}</span>
                </div>
                <p class="text-[11px] text-hl-brown/75">${escapeHTML(entry.crowdActual)} • ${escapeHTML(entry.socketActual)}</p>
                ${entry.note ? `<p class="text-[11px] text-hl-brown/85 italic">“${escapeHTML(entry.note)}”</p>` : ''}
              </div>
            `;
          }).join('');
        }
      }
    }

    // ==================== 6. TÙY CHỌN "ĐÃ ĐI NX" (visitStats) ====================
    function rebuildVisitStatsFromEntries() {
      opsLogAction('rebuildVisitStatsFromEntries', { journalCount: state.journal?.length || 0, archiveCount: state.archive30d?.length || 0, mode: state.visitBadgeMode });
      const map = Object.assign({}, state.visitStats);
      const allEntries = [...state.journal, ...state.archive30d];
      const countByStore = {};
      const lastByStore = {};

      for (const e of allEntries) {
        if (!e || !e.storeId) continue;
        countByStore[e.storeId] = (countByStore[e.storeId] || 0) + 1;
        const ts = e.checkinAtMs || 0;
        if (!lastByStore[e.storeId] || ts > lastByStore[e.storeId]) {
          lastByStore[e.storeId] = ts;
        }
      }

      for (const [storeId, cnt] of Object.entries(countByStore)) {
        const prev = map[storeId] || { count: 0, lastVisitMs: 0 };
        map[storeId] = {
          count: Math.max(prev.count || 0, cnt),
          lastVisitMs: Math.max(prev.lastVisitMs || 0, lastByStore[storeId] || 0)
        };
      }

      state.visitStats = map;
      safeSaveJSON(STORAGE_KEYS.VISIT_STATS, state.visitStats);
    }

    // Số lần quán đã được học từ quan sát ngoại quan (bản ghi thô gần nhất + dữ liệu tổng hợp). Không liên quan check-in.
    function getStoreObservedCount(storeId) {
      const rawN = (Array.isArray(state.crowdObservations) ? state.crowdObservations : []).filter(o => o && o.storeId === storeId).length;
      const sumN = Number(state.crowdObsSummary && state.crowdObsSummary[storeId] && state.crowdObsSummary[storeId].total) || 0;
      return rawN + sumN;
    }

    function getStoreLastObservedMs(storeId) {
      let last = Number(state.crowdObsSummary && state.crowdObsSummary[storeId] && state.crowdObsSummary[storeId].last) || 0;
      for (const o of (Array.isArray(state.crowdObservations) ? state.crowdObservations : [])) {
        if (!o || o.storeId !== storeId) continue;
        const ms = Number(o.observedAtMs || o.checkinAtMs) || 0;
        if (ms > last) last = ms;
      }
      return last;
    }

    function getStoreVisitCount(storeId) {
      if (state.visitBadgeMode === '30days') {
        return state.journal.filter(j => j.storeId === storeId).length;
      }
      const stat = state.visitStats[storeId];
      const liveCount = [...state.journal, ...state.archive30d].filter(j => j.storeId === storeId).length;
      return Math.max(stat?.count || 0, liveCount);
    }

    // Lần check-in gần nhất (chỉ tính check-in, không cần check-out). Check-in mới hơn luôn ghi đè.
    function getStoreLastSeenMs(storeId) {
      let last = 0;
      if (state.visitBadgeMode !== '30days') {
        last = Number(state.visitStats[storeId]?.lastVisitMs) || 0;
        (state.archive30d || []).forEach(j => { if (j.storeId === storeId && Number(j.checkinAtMs) > last) last = Number(j.checkinAtMs); });
      }
      (state.journal || []).forEach(j => { if (j.storeId === storeId && Number(j.checkinAtMs) > last) last = Number(j.checkinAtMs); });
      return last;
    }

    function formatLastSeenLabel(storeId) {
      const ms = getStoreLastSeenMs(storeId);
      return ms > 0 ? `last seen ${formatDateShortInTz(ms, DEFAULT_TZ)}` : '';
    }

    // Nhãn "✓ Đã đi Nx - last seen dd/mm/yyyy" trong header cửa sổ Biểu đồ giờ - dùng ĐÚNG nguồn số liệu & định dạng như thẻ quán bên ngoài.
    function renderModalVisitBadge(storeId) {
      const badgeEl = document.getElementById('modalVisitBadge');
      if (!badgeEl) return;
      const visitCount = getStoreVisitCount(storeId);
      if (visitCount > 0) {
        const lastSeen = formatLastSeenLabel(storeId);
        badgeEl.textContent = `✓ Đã đi ${visitCount}x${lastSeen ? ' - ' + lastSeen : ''}`;
        badgeEl.classList.remove('hidden');
      } else {
        badgeEl.textContent = '';
        badgeEl.classList.add('hidden');
      }
    }

    function toggleVisitedFilter() {
      resetStorePage();
      state.visitedFilter = !state.visitedFilter;
      renderStoreList();
    }

    function toggleObservedFilter() {
      resetStorePage();
      state.observedFilter = !state.observedFilter;
      renderStoreList();
    }

    function changeVisitBadgeMode(mode) {
      state.visitBadgeMode = mode === '30days' ? '30days' : 'persistent';
      safeSaveJSON(STORAGE_KEYS.VISIT_BADGE_MODE, state.visitBadgeMode);
      renderStoreList();
      showToast(state.visitBadgeMode === 'persistent'
        ? 'Đã chọn: Giữ số lần "Đã đi Nx" trọn đời'
        : 'Đã chọn: Reset "Đã đi Nx" sau 30 ngày');
    }

    // ==================== HIỂN THỊ MỐC UTC THEO MÚI GIỜ ====================
    function formatTimestampInTz(ms, tz = DEFAULT_TZ) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
      try {
        const d = new Date(ms);
        const fmt = new Intl.DateTimeFormat('vi-VN', {
          timeZone: tz || DEFAULT_TZ,
          hour: '2-digit', minute: '2-digit',
          day: '2-digit', month: '2-digit', year: 'numeric',
          hour12: false
        });
        const parts = fmt.formatToParts(d).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
        return `${parts.hour}:${parts.minute} • ${parts.day}/${parts.month}/${parts.year}`;
      } catch (e) {
        const d = new Date(ms);
        const pad = n => String(n).padStart(2, '0');
        return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
      }
    }

    function formatDateShortInTz(ms, tz = DEFAULT_TZ) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
      try {
        const d = new Date(ms);
        const fmt = new Intl.DateTimeFormat('vi-VN', {
          timeZone: tz || DEFAULT_TZ,
          day: '2-digit', month: '2-digit', year: 'numeric'
        });
        return fmt.format(d);
      } catch (e) {
        const d = new Date(ms);
        const pad = n => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
      }
    }

    function normalizeVietnamese(str) {
      if (!str) return '';
      return str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
    }

    function titleCaseWord(word) {
      if (!word) return '';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }

    // Chuẩn hóa key thương hiệu để gom chung nhóm bất kể viết HOA/thường/dấu cách (ví dụ: NOVA COFFEE, Nova coffee, Nova Coffee -> chung 1 nhóm; HIGHLANDS, HighLands, high lands -> Highlands)
    function getBrandCanonicalKey(brandLabel) {
      const norm = normalizeVietnamese(brandLabel)
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!norm) return 'khac';
      const compact = norm.replace(/\s+/g, '');
      if (compact.includes('highland') || compact.includes('hightland')) return 'highlands';
      if (compact.includes('katinat')) return 'katinat';
      if (compact.includes('thecoffeehouse') || compact.includes('thecoffehouse')) return 'thecoffeehouse';
      if (compact.includes('trungnguyen')) return 'trungnguyen';
      if (compact.includes('phuclong')) return 'phuclong';
      if (compact.includes('starbuck')) return 'starbucks';
      if (compact.includes('cheesecoffee')) return 'cheesecoffee';
      if (compact.includes('congcafe') || compact.includes('congcaphe')) return 'congcaphe';
      return compact;
    }

    // Format hiển thị chuẩn Title Case cho tên nhóm thương hiệu (không để dính toàn chữ HOA như NOVA COFFEE)
    function formatBrandDisplayTitle(rawStr) {
      const tokens = String(rawStr || '')
        .replace(/[^0-9A-Za-zÀ-ỹ\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean);
      if (!tokens.length) return 'Khác';
      return tokens.map(tok => titleCaseWord(tok)).join(' ');
    }

    function classifyCoffeeBrand(name) {
      const raw = String(name || '').trim();
      if (!raw) return 'Khác';
      const norm = normalizeVietnamese(raw).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      const compact = norm.replace(/\s+/g, '');

      // Nhận diện thương hiệu phổ biến không phân biệt HOA/thường hay khoảng trắng thừa (HIGHLANDS, HighLands, high lands -> Highlands)
      if (norm.includes('highlands') || norm.includes('hight lands') || norm.includes('hightlands') || norm.includes('high land') || compact.includes('highlands') || compact.includes('hightlands') || compact.includes('highland')) return 'Highlands';
      if (norm.includes('katinat') || compact.includes('katinat')) return 'Katinat';
      if (norm.includes('the coffee house') || norm.includes('the coffe house') || compact.includes('thecoffeehouse') || compact.includes('thecoffehouse')) return 'The Coffee House';
      if (norm.includes('trung nguyen') || compact.includes('trungnguyen')) return 'Trung Nguyên';
      if (norm.includes('phuc long') || compact.includes('phuclong')) return 'Phúc Long';
      if (norm.includes('starbucks') || compact.includes('starbucks')) return 'Starbucks';
      if (norm.includes('cheese coffee') || compact.includes('cheesecoffee')) return 'Cheese Coffee';
      if (norm.includes('cong ca phe') || norm.includes('cong cafe') || compact.includes('congcaphe') || compact.includes('congcafe')) return 'Cộng Cà Phê';

      const cleanTokens = raw.replace(/[^0-9A-Za-zÀ-ỹ\s-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (cleanTokens.length === 0) return 'Khác';
      const firstTwoNorm = normalizeVietnamese(`${cleanTokens[0]} ${cleanTokens[1] || ''}`).trim();
      const takeCount = (firstTwoNorm === 'the coffee' || firstTwoNorm === 'the coffe') && cleanTokens.length >= 3 ? 3 : Math.min(2, cleanTokens.length);
      // Luôn chuẩn hóa Title Case (ví dụ: "NOVA COFFEE", "Nova coffee", "Nova Coffee" -> đều thành "Nova Coffee")
      return cleanTokens.slice(0, takeCount).map(tok => titleCaseWord(tok)).join(' ') || 'Khác';
    }
// =========================================================================
    // [NÂNG CẤP v67] BỘ MÁY TỰ ĐỘNG CHUẨN HÓA MẶT BẰNG & QUY MÔ CHO TOÀN BỘ 137 QUÁN
    // - Tự quét tên quán, địa chỉ, khu vực, ghi chú ổ cắm để phân loại chuẩn thực địa.
    // - Tự động áp dụng cho cả 137 quán (trừ những quán bạn đã bấm "Sửa quy mô" bằng tay).
    // =========================================================================
    function inferSmartStoreProfile({ name = '', address = '', area = '', district = '', storeType = '', socketNote = '', socketLevel = '', rawSmartText = '' }) {
      const brand = classifyCoffeeBrand(name);
      // Gộp toàn bộ thông tin chữ của quán và bỏ dấu tiếng Việt để dò từ khóa chính xác
      const combinedNorm = normalizeVietnamese(`${name} ${address} ${area} ${district} ${storeType} ${socketNote} ${rawSmartText}`)
        .replace(/[^a-z0-9\s\/-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      // --- BƯỚC 1: NHẬN DIỆN LOẠI HÌNH MẶT BẰNG THỰC TẾ (storeType) ---
      let detectedStoreType = 'Streetfront mặt tiền';

      // Nhóm 1: Nằm trong Trung tâm thương mại / Siêu thị / Tòa nhà phức hợp
      if (/\b(aeon|mall|trung tam thuong mai|tttm|plaza|vincom|gigamall|crescent|takashimaya|estella|lotte|emart|van hanh|parcel|tang tret|tang [1-5]|lau [1-5] sf|khu mua sam|sieu thi|coopmart|big c|go!|nowzone|hung vuong plaza|sc vivo|landmark)\b/.test(combinedNorm)) {
        detectedStoreType = 'Trung tâm thương mại';
      }
      // Nhóm 2: Quán 2 tầng trở lên / Có lầu / Sân thượng
      else if (/\b([2-6]\s*tang|[2-6]\s*lau|nhieu tang|nhieu lau|tang lau|tren lau|tang 2|lau 1|lau 2|san thuong|rooftop)\b/.test(combinedNorm)) {
        detectedStoreType = 'Streetfront 2 tầng';
      }
      // Nhóm 3: Mặt bằng không gian lớn / Sân vườn / Biệt thự / Góc 2 mặt tiền
      else if (/\b(khong gian lon|rong rai|mat bang lon|san vuon|garden|biet thu|villa|flagship|signature|celadon|2 mat tien|goc 2 mat tien|goc nga tu|ven song)\b/.test(combinedNorm)) {
        detectedStoreType = 'Streetfront không gian lớn';
      }
      // Nhóm 4: Nằm trong Khu dân cư / Chung cư / Hẻm / Nội khu
      else if (/\b(khu dan cu|kdc|noi khu|chung cu|cu xa|block|thap [a-z0-9]|duong so \d|hem|ngo|vinh loc|binh hung hoa|ten lua|an lac|tan tao|trung my tay|thoi an)\b/.test(combinedNorm)) {
        detectedStoreType = 'Khu dân cư';
      }

      // --- BƯỚC 2: CHẤM ĐIỂM QUY MÔ (LỚN / VỪA / NHỎ) & SỨC CHỨA ---
      let score = 0;

      // 2.1 Điểm nền theo loại mặt bằng
      if (detectedStoreType === 'Streetfront không gian lớn') score += 2.4;
      else if (detectedStoreType === 'Streetfront 2 tầng') score += 1.8;
      else if (detectedStoreType === 'Trung tâm thương mại') score -= 1.3;
      else if (detectedStoreType === 'Khu dân cư') score -= 0.8;

      // 2.2 Điểm cộng từ số nhà ghép liền kề (VD: 183-185, 110-112 -> mặt tiền ngang 8-12m rất rộng)
      if (/\b\d{1,4}\s*[-–]\s*\d{1,4}\b/.test(combinedNorm)) {
        score += 1.4;
      }

      // 2.3 Điểm cộng/trừ theo mật độ ổ cắm thực tế (quán nhiều ổ cắm thường bố trí bàn dài/nhiều tầng)
      if (socketLevel === 'high') score += 0.7;
      else if (socketLevel === 'low') score -= 0.7;

      // 2.4 Từ khóa không gian lớn
      if (/\b([2-6]\s*tang|[2-6]\s*lau|san vuon|garden|biet thu|villa|rong rai|mat bang lon|2 mat tien|goc 2 mat tien|ban dai)\b/.test(combinedNorm)) {
        score += 2.0;
      }

      // 2.5 Từ khóa không gian nhỏ / mang đi
      if (/\b(ki-?ot|kios|mini|nho|nho gon|ti hon|xe day|take away|takeaway|hem nho|trong hem|tang lung|chi co vai|booth|quay)\b/.test(combinedNorm)) {
        score -= 2.3;
      }

      // 2.6 Đặc trưng chuỗi thương hiệu tại TP.HCM
      if (brand === 'Katinat' || brand === 'The Coffee House' || brand === 'Trung Nguyên' || brand === 'Cheese Coffee') {
        if (detectedStoreType !== 'Trung tâm thương mại' && !/\b(mini|ki-?ot|nho|take away)\b/.test(combinedNorm)) {
          score += 0.8; // Các chuỗi này thường thuê mặt bằng góc/nhà phố khá rộng
        }
      } else if (brand === 'Passio' || brand === 'Milano' || brand === 'Viva Star') {
        score -= 0.6; // Các chuỗi này thiên về mặt bằng vừa & nhỏ
      }

      // --- BƯỚC 3: QUY ĐỔI RA QUY MÔ & SỨC CHỨA ---
      let sizeCategory = 'medium';
      let capacityEstimate = '~40-65 người (ước lượng)';
      let confidence = '78%';

      if (score >= 1.4) {
        sizeCategory = 'large';
        capacityEstimate = score >= 2.8 ? '~85-130 người (ước lượng)' : '~70-105 người (ước lượng)';
        confidence = '85%';
      } else if (score <= -1.1) {
        sizeCategory = 'small';
        capacityEstimate = score <= -2.2 ? '~15-28 người (ước lượng)' : '~25-40 người (ước lượng)';
        confidence = '83%';
      }

      const sizeNameVN = sizeCategory === 'large' ? 'Lớn' : (sizeCategory === 'small' ? 'Nhỏ' : 'Vừa');
      return {
        storeType: detectedStoreType,
        sizeCategory,
        capacityEstimate,
        reasonText: `Tự động chuẩn hóa: ${detectedStoreType} • Quy mô ${sizeNameVN} (độ tin cậy ~${confidence})`
      };
    }

    function inferSmartSizeAndCapacity(params) {
      return inferSmartStoreProfile(params || {});
    }

    function inferSizeFromStoreType(storeType) {
      return inferSmartStoreProfile({ storeType }).sizeCategory;
    }
    function runSmartSizeInference(forceApply = false) {
      const sizeSelect = document.getElementById('newStoreSizeCategory');
      const capInput = document.getElementById('newStoreCapacityEst');
      const reasonEl = document.getElementById('sizeInferenceReason');
      if (!sizeSelect || !capInput) return;
      if (forceApply) state.manualSizeOverrideInAddModal = false;
      const inferred = inferSmartSizeAndCapacity({
        name: document.getElementById('newStoreName')?.value || '',
        address: document.getElementById('newStoreAddress')?.value || '',
        area: document.getElementById('newStoreArea')?.value || '',
        district: document.getElementById('newStoreDistrict')?.value || '',
        storeType: document.getElementById('newStoreType')?.value || '',
        socketNote: document.getElementById('newStoreSocketNote')?.value || '',
        rawSmartText: document.getElementById('gmapsSmartInput')?.value || ''
      });
      if (reasonEl) reasonEl.textContent = inferred.reasonText;
      if (!state.manualSizeOverrideInAddModal) {
        // [MỚI] Tự động nhảy luôn ô chọn "Loại hình mặt bằng" theo tên & địa chỉ vừa nhập
const typeSelect = document.getElementById('newStoreType');
if (typeSelect && inferred.storeType && !state.manualTypeOverrideInAddModal) {
  typeSelect.value = inferred.storeType;
}
        sizeSelect.value = inferred.sizeCategory;
        capInput.value = inferred.capacityEstimate;
      }
    }

    function handleManualSizeChange() {
      state.manualSizeOverrideInAddModal = true;
      const sizeCat = document.getElementById('newStoreSizeCategory').value;
      const capInput = document.getElementById('newStoreCapacityEst');
      if (capInput) capInput.value = getSizeInfo(sizeCat).capacity;
      runSmartSizeInference(false);
    }

    function updateNewStoreBrandPreview() {
      const inp = document.getElementById('newStoreName');
      const badge = document.getElementById('newStoreBrandPreview');
      if (!inp || !badge) return;
      const val = inp.value.trim();
      badge.textContent = val ? `Ô thương hiệu: ${classifyCoffeeBrand(val)}` : 'Ô thương hiệu: —';
    }

    function scrollBrandChips(deltaX) {
      const container = document.getElementById('brandFilterChips');
      if (container) container.scrollBy({ left: deltaX, behavior: 'smooth' });
    }

    function scrollBrandChipIntoView(brandKey) {
      const container = document.getElementById('brandFilterChips');
      if (!container) return;
      const target = container.querySelector(`[data-brand-key="${CSS.escape(brandKey)}"]`);
      if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }

    function isStorageAvailable() {
      try {
        const testKey = '__ct_storage_test__';
        window.localStorage.setItem(testKey, '1');
        window.localStorage.removeItem(testKey);
        return true;
      } catch (e) { return false; }
    }

    function safeLoadJSON(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed !== null && typeof parsed === 'object' ? parsed : fallback;
      } catch (err) { return fallback; }
    }

    function safeSaveJSON(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (err) {
        opsLog('error', 'LUU', 'Lỗi ghi localStorage', `${key} ${err && err.name}`);
        showBanner('warning', 'Trình duyệt đang chặn lưu tự động', 'Bạn đang dùng Tab ẩn danh hoặc bộ nhớ đầy. Hãy dùng nút "Xuất Backup (.json)" để lưu dữ liệu.');
        return false;
      }
    }

    function getSizeInfo(sizeCategory, capacityEstimate) {
      if (sizeCategory === 'large') return { label: '🏢 Quy mô Lớn', shortLabel: 'Lớn', capacity: capacityEstimate || '~70-110 người (ước lượng)', badgeClass: 'bg-indigo-50 text-indigo-800 border border-indigo-200' };
      if (sizeCategory === 'small') return { label: '☕ Quy mô Nhỏ', shortLabel: 'Nhỏ', capacity: capacityEstimate || '~25-40 người (ước lượng)', badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200' };
      return { label: '🏠 Quy mô Vừa', shortLabel: 'Vừa', capacity: capacityEstimate || '~40-65 người (ước lượng)', badgeClass: 'bg-teal-50 text-teal-800 border border-teal-200' };
    }

 
    function openEditStoreSizeModal(event, storeId) {
      if (event) event.stopPropagation();
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      document.getElementById('editStoreSizeId').value = store.id;
      document.getElementById('editSizeModalStoreName').textContent = store.name;
      document.getElementById('editStoreSizeSelect').value = store.sizeCategory;
      document.getElementById('editStoreCapacityInput').value = store.capacityEstimate;
      document.getElementById('editStoreSizeModal').classList.remove('hidden');
    }

    function suggestCapacityForEditSize() {
      const sizeVal = document.getElementById('editStoreSizeSelect').value;
      const capInput = document.getElementById('editStoreCapacityInput');
      if (capInput) capInput.value = getSizeInfo(sizeVal).capacity;
    }

    function saveStoreSizeOverride(event) {
      event.preventDefault();
      const storeId = document.getElementById('editStoreSizeId').value;
      const sizeCategory = document.getElementById('editStoreSizeSelect').value;
      const capacityEstimate = document.getElementById('editStoreCapacityInput').value.trim() || getSizeInfo(sizeCategory).capacity;
      if (!storeId) return;
      state.sizeOverrides[storeId] = { sizeCategory, capacityEstimate };
      safeSaveJSON(STORAGE_KEYS.SIZE_OVERRIDES, state.sizeOverrides);
      closeModal('editStoreSizeModal');
      renderStoreList();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) openStoreDetailModal(storeId);
      showToast('Đã cập nhật quy mô & sức chứa!');
    }

    function resetStoreSizeOverride() {
      const storeId = document.getElementById('editStoreSizeId').value;
      if (!storeId) return;
      delete state.sizeOverrides[storeId];
      safeSaveJSON(STORAGE_KEYS.SIZE_OVERRIDES, state.sizeOverrides);
      closeModal('editStoreSizeModal');
      renderStoreList();
      showToast('Đã khôi phục quy mô gốc!');
    }

    function hasAnyUserData() {
      return (state.journal && state.journal.length > 0)
        || (state.archive30d && state.archive30d.length > 0)
        || (state.customStores && state.customStores.length > 0)
        || Object.keys(state.socketOverrides || {}).length > 0
        || Object.keys(state.nameOverrides || {}).length > 0
        || Object.keys(state.sizeOverrides || {}).length > 0
        || Object.keys(state.areaOverrides || {}).length > 0
        || Object.keys(state.addressOverrides || {}).length > 0
        || (state.customGroups && state.customGroups.length > 0)
        || (state.pinnedStoreIds && state.pinnedStoreIds.length > 0);
    }

    function maybePromptExitBackup(reason = 'leave') {
      if (!state.exitBackupReminder || !hasAnyUserData()) return;
      const nowMs = Date.now();
      let lastPromptMs = 0;
      try { lastPromptMs = Number(window.localStorage.getItem(STORAGE_KEYS.LAST_BACKUP_PROMPT_MS) || '0'); } catch (e) {}
      if (nowMs - lastPromptMs < 5 * 60 * 1000) return;
      try { window.localStorage.setItem(STORAGE_KEYS.LAST_BACKUP_PROMPT_MS, String(nowMs)); } catch (e) {}
      const summaryEl = document.getElementById('exitBackupSummary');
      if (summaryEl) {
        summaryEl.textContent = `Bạn đã backup chưa? Hiện có ${state.journal.length} nhật ký mới, ${state.archive30d.length} mục đã đáo hạn và ${state.customStores.length} quán tự thêm.`;
      }
      document.getElementById('exitBackupModal').classList.remove('hidden');
    }

    function dismissExitBackupModal() { closeModal('exitBackupModal'); }
    function exportBackupAndCloseModal() { exportBackupData(false); closeModal('exitBackupModal'); }

    // Nhảy về Trang chủ (launcher) để bấm "Xuất sao lưu" cho cả 3 app; tạm tắt hỏi "rời trang?" để chuyển trang mượt
    function exitBackupGoHome() {
      opsLog('info', 'BACKUP', 'Nhắc backup: nhảy về Trang chủ để sao lưu');
      state.exitBackupReminder = false;
      closeModal('exitBackupModal');
      try { SuperApp.goHomeToBackup(); } catch (e) { window.location.href = './index.html#backup'; }
    }
    // "OK, tôi đã backup rồi": ghi nhận và 30 phút không nhắc lại (cả Coffee lẫn Trang chủ)
    function exitBackupAckOk() {
      try { SuperApp.markBackedUp(); } catch (e) {}
      try { window.localStorage.setItem(STORAGE_KEYS.LAST_BACKUP_PROMPT_MS, String(Date.now() + 25 * 60 * 1000)); } catch (e) {}
      opsLog('info', 'BACKUP', 'Nhắc backup: bấm OK đã backup rồi');
      closeModal('exitBackupModal');
      showToast('✅ Ghi nhận — sẽ nhắc lại sau 30 phút');
    }

    // ===== DỌN BỘ NHỚ TẠM & NHẬN DỮ LIỆU MỚI TỪ GITHUB (giống hệt nút của Đồ ăn ngon / Báo chí) =====
    // Xóa dữ liệu "tạm" (quán thêm tay, ẩn/xóa, chỉnh sửa, nhóm tùy chỉnh) để data.js mới trên GitHub có hiệu lực.
    // GIỮ NGUYÊN: nhật ký, ô lưu trữ đáo hạn, quán/thương hiệu đã ghim, thống kê lượt xem, ghim nhà, công tắc nhắc backup.
    function openCoffeeResetTempModal() {
      const m = document.getElementById('coffeeResetTempModal');
      if (m) m.classList.remove('hidden');
    }
    function closeCoffeeResetTempModal() {
      const m = document.getElementById('coffeeResetTempModal');
      if (m) m.classList.add('hidden');
    }
    function confirmCoffeeResetTemp() {
      const keepCoffeeGroups = !!(document.getElementById('coffeeResetKeepGroups') || {}).checked;
      opsLog('warn', 'RESET-TEMP', 'Dọn bộ nhớ tạm Coffee Tracking & nhận dữ liệu mới từ GitHub',
        `custom=${(state.customStores || []).length} hidden=${(state.hiddenDefaultStoreIds || []).length} keepGroups=${keepCoffeeGroups}`);
      const resetKeys = [STORAGE_KEYS.CUSTOM_STORES, STORAGE_KEYS.HIDDEN_DEFAULT_STORES, STORAGE_KEYS.DELETED_IDS,
       STORAGE_KEYS.NAME_OVERRIDES, STORAGE_KEYS.SIZE_OVERRIDES, STORAGE_KEYS.SOCKET_OVERRIDES,
       STORAGE_KEYS.AREA_OVERRIDES, STORAGE_KEYS.COORD_OVERRIDES, STORAGE_KEYS.ADDRESS_OVERRIDES];
      if (!keepCoffeeGroups) resetKeys.push(STORAGE_KEYS.BRAND_OVERRIDES, STORAGE_KEYS.CUSTOM_GROUPS);
      resetKeys.forEach(k => { try { window.localStorage.removeItem(k); } catch (e) {} });
      // Làm rỗng dữ liệu tạm trong bộ nhớ; nhóm và tên thương hiệu tự tạo được giữ nếu checkbox đang tích.
      state.customStores = [];
      state.hiddenDefaultStoreIds = [];
      state.deletedIds = {};
      state.nameOverrides = {};
      if (!keepCoffeeGroups) state.brandOverrides = {};
      state.sizeOverrides = {};
      state.socketOverrides = {};
      state.areaOverrides = {};
      state.coordOverrides = {};
      state.addressOverrides = {};
      if (!keepCoffeeGroups) state.customGroups = [];
      state.exitBackupReminder = false; // chỉ trong bộ nhớ (không lưu): tải lại trang không bị hỏi "rời trang?"
      closeCoffeeResetTempModal();
      showToast('🔄 Đã dọn bộ nhớ tạm! Đang tải lại dữ liệu mới từ GitHub...');
      setTimeout(() => { window.location.reload(); }, 450);
    }

    function toggleExitBackupReminderSetting(enabled) {
      state.exitBackupReminder = Boolean(enabled);
      safeSaveJSON(STORAGE_KEYS.EXIT_BACKUP_REMINDER, state.exitBackupReminder);
      showToast(state.exitBackupReminder ? 'Đã bật nhắc Backup khi tắt/rời trang' : 'Đã tắt nhắc Backup');
    }

    function deleteStore(event, storeId) {
      if (event) event.stopPropagation();
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      const isCustom = Boolean(store.isCustom) || state.customStores.some(s => s.id === storeId);
      if (!window.confirm(isCustom ? `Xóa quán "${store.name}" khỏi danh sách?` : `Ẩn quán mặc định "${store.name}" khỏi danh sách?`)) return;
      if (isCustom) {
        state.customStores = state.customStores.filter(s => s.id !== storeId);
        safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
        hideDefaultStoresByIds([storeId]); // quán này có thể cũng nằm trong data.js: ẩn luôn để không hiện lại
      } else if (!state.hiddenDefaultStoreIds.includes(storeId)) {
        state.hiddenDefaultStoreIds.push(storeId);
        safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, state.hiddenDefaultStoreIds);
      }
      delete state.nameOverrides[storeId]; delete state.brandOverrides[storeId]; delete state.socketOverrides[storeId]; delete state.sizeOverrides[storeId];
      delete state.areaOverrides[storeId]; safeSaveJSON(STORAGE_KEYS.AREA_OVERRIDES, state.areaOverrides);
      if (state.addressOverrides && state.addressOverrides[storeId] !== undefined) { delete state.addressOverrides[storeId]; safeSaveJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, state.addressOverrides); }
      if (state.coordOverrides && state.coordOverrides[storeId]) { delete state.coordOverrides[storeId]; safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides); }
      if (state.verifiedCoords && state.verifiedCoords[storeId]) { delete state.verifiedCoords[storeId]; safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords); }
      if (state.manualFlaggedCoords && state.manualFlaggedCoords[storeId]) { delete state.manualFlaggedCoords[storeId]; safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords); }
      state.pinnedStoreIds = state.pinnedStoreIds.filter(id => id !== storeId); safeSaveJSON(STORAGE_KEYS.PINNED_STORES, state.pinnedStoreIds);
      safeSaveJSON(STORAGE_KEYS.NAME_OVERRIDES, state.nameOverrides);
      safeSaveJSON(STORAGE_KEYS.BRAND_OVERRIDES, state.brandOverrides);
      safeSaveJSON(STORAGE_KEYS.SOCKET_OVERRIDES, state.socketOverrides);
      safeSaveJSON(STORAGE_KEYS.SIZE_OVERRIDES, state.sizeOverrides);
      if (state.activeModalStoreId === storeId) closeModal('detailModal');
      renderBrandChips(); renderStoreList(); populateStoreSelect(); renderHiddenStoresCard();
      showToast(`Đã xóa "${store.name}"`);
    }

    // Ẩn các quán trong data.js (DEFAULT_STORES) có cùng id với quán vừa xóa khỏi bộ nhớ máy
    function hideDefaultStoresByIds(ids) {
      const list = Array.from(ids || []).filter(id => DEFAULT_STORES.some(d => d.id === id));
      if (!list.length) return;
      state.hiddenDefaultStoreIds = Array.from(new Set([...state.hiddenDefaultStoreIds, ...list]));
      safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, state.hiddenDefaultStoreIds);
    }

    function dismissDeleteBrandGroupMode() {
      if (state.selectedGroupId) state.deleteGroupDismissedForBrand = 'grp:' + state.selectedGroupId;
      else if (state.selectedBrand && state.selectedBrand !== 'all') state.deleteGroupDismissedForBrand = state.selectedBrand;
      renderBrandChips();
    }

    function openEditBrandGroupModal(brandOverride) {
      const targetBrand = (typeof brandOverride === 'string' && brandOverride) ? brandOverride : state.selectedBrand;
      if (!targetBrand || targetBrand === 'all') return;
      const targetKey = getBrandCanonicalKey(targetBrand);
      const groupStores = getBrandGroupStores(targetKey);
      if (!groupStores.length) return;
      document.getElementById('editBrandGroupOldName').value = targetBrand;
      document.getElementById('editBrandGroupNewInput').value = targetBrand;
      document.getElementById('editBrandGroupSubtitle').textContent = `Đang sửa tên nhóm "${targetBrand}" (${groupStores.length} quán)`;
      document.getElementById('editBrandGroupAffectedList').textContent = groupStores.map(s => s.name).join(' • ');
      document.getElementById('editBrandGroupModal').classList.remove('hidden');
      setTimeout(() => {
        const inp = document.getElementById('editBrandGroupNewInput');
        if (inp) { inp.focus(); inp.select(); }
      }, 60);
    }

    function saveBrandGroupRename(event) {
      event.preventDefault();
      const oldBrand = document.getElementById('editBrandGroupOldName').value;
      const rawNewBrand = document.getElementById('editBrandGroupNewInput').value.trim();
      const newBrand = formatBrandDisplayTitle(rawNewBrand);
      if (!oldBrand || !newBrand) return;
      if (oldBrand === newBrand) {
        closeModal('editBrandGroupModal');
        return;
      }

      const oldKey = getBrandCanonicalKey(oldBrand);
      const groupStores = getBrandGroupStores(oldKey);
      if (!groupStores.length) {
        closeModal('editBrandGroupModal');
        return;
      }

      const escapedOld = oldBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const prefixRegex = new RegExp('^' + escapedOld + '(?=\\s|$|[-–:])', 'i');

      groupStores.forEach(store => {
        // Cập nhật tên nhóm thương hiệu của quán
        state.brandOverrides[store.id] = newBrand;

        // Nếu tên quán bắt đầu bằng tên nhóm cũ thì cập nhật luôn phần đầu tên quán cho đồng bộ
        if (prefixRegex.test(store.name)) {
          const updatedStoreName = store.name.replace(prefixRegex, newBrand);
          const baseStore = getAllBaseStores().find(b => b.id === store.id);
          if (baseStore && updatedStoreName === baseStore.name) {
            delete state.nameOverrides[store.id];
          } else {
            state.nameOverrides[store.id] = updatedStoreName;
          }
        }
      });

      safeSaveJSON(STORAGE_KEYS.BRAND_OVERRIDES, state.brandOverrides);
      safeSaveJSON(STORAGE_KEYS.NAME_OVERRIDES, state.nameOverrides);

      relinkBrandKeyInGroups(oldKey, getBrandCanonicalKey(newBrand));
      if (state.selectedGroupId) { state.selectedSubBrandKey = getBrandCanonicalKey(newBrand); }
      else { state.selectedBrand = newBrand; }
      state.deleteGroupDismissedForBrand = null;

      closeModal('editBrandGroupModal');
      renderBrandChips();
      scrollBrandChipIntoView(newBrand);
      renderStoreList();
      populateStoreSelect();
      if (state.activeModalStoreId && !document.getElementById('detailModal').classList.contains('hidden')) {
        openStoreDetailModal(state.activeModalStoreId);
      }
      showToast(`Đã đổi tên nhóm "${oldBrand}" → "${newBrand}"!`);
    }

    function deleteSelectedBrandGroup() {
      const targetBrand = state.selectedBrand;
      if (!targetBrand || targetBrand === 'all') return;
      const targetKey = getBrandCanonicalKey(targetBrand);
      const groupStores = getBrandGroupStores(targetKey);
      if (!groupStores.length || !window.confirm(`Xóa toàn bộ nhóm "${targetBrand}" (${groupStores.length} quán)?`)) return;
      const idsToRemove = new Set(groupStores.map(s => s.id));
      const defaultIdsInGroup = groupStores.filter(s => !s.isCustom && DEFAULT_STORES.some(d => d.id === s.id)).map(s => s.id);
      state.customStores = state.customStores.filter(s => !idsToRemove.has(s.id));
      unlinkBrandKeyEverywhere(targetKey);
      safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      hideDefaultStoresByIds(idsToRemove);
      if (defaultIdsInGroup.length > 0) {
        state.hiddenDefaultStoreIds = Array.from(new Set([...state.hiddenDefaultStoreIds, ...defaultIdsInGroup]));
        safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, state.hiddenDefaultStoreIds);
      }
      state.selectedBrand = 'all'; state.deleteGroupDismissedForBrand = null;
      renderBrandChips(); renderStoreList(); populateStoreSelect(); renderHiddenStoresCard();
      showToast(`Đã xóa nhóm "${targetBrand}"!`);
    }

    function restoreHiddenDefaultStores() {
      state.hiddenDefaultStoreIds = [];
      safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, []);
      renderBrandChips(); renderStoreList(); populateStoreSelect(); renderHiddenStoresCard();
      showToast('Đã khôi phục quán mặc định!');
    }

    function renderHiddenStoresCard() {
      const card = document.getElementById('hiddenStoresCard');
      const desc = document.getElementById('hiddenStoresDesc');
      if (!card) return;
      if (!state.hiddenDefaultStoreIds.length) { card.classList.add('hidden'); return; }
      card.classList.remove('hidden');
      if (desc) desc.textContent = `Hiện đang ẩn ${state.hiddenDefaultStoreIds.length} quán mặc định.`;
    }

    function calculateDistanceKm(lat1, lon1, lat2, lon2) {
      const R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // ---- Tọa độ quán ----
    // Quán tự thêm mà không dán tọa độ sẽ bị gán tọa độ mặc định (trung tâm Q.1) => mọi quán cùng một khoảng cách (lỗi "7.2 km").
    // Các quán đó được coi là "chưa có vị trí": không hiện km giả, xếp cuối, và được tự định vị theo địa chỉ.
    const PLACEHOLDER_LAT = 10.7769, PLACEHOLDER_LNG = 106.7009;
    function hasRealCoords(s) {
      if (!s || typeof s.lat !== 'number' || typeof s.lng !== 'number' || !isFinite(s.lat) || !isFinite(s.lng)) return false;
      return !(Math.abs(s.lat - PLACEHOLDER_LAT) < 1e-6 && Math.abs(s.lng - PLACEHOLDER_LNG) < 1e-6);
    }
    const APP_VERSION = 'v67';

    // ==================== v56: NGUỒN CHUẨN = NÚT "MỞ MAPS" ====================
    // Mở Maps tìm theo TÊN + ĐỊA CHỈ nên luôn ra đúng quán. Map Live & Biểu đồ giờ phải dùng đúng đích đó.
    // Tọa độ chỉ được coi là chuẩn khi lấy từ link Mở Maps (geoSource = 'open_maps') hoặc bạn dán tay ('manual').
    const TRUSTED_GEO_SOURCES = new Set(['open_maps', 'manual', 'verified']);
    const AUTO_GEO_SOURCES = new Set(['osm', 'auto_geocode', 'auto_unverified', 'sync_map_live_open_maps']);
    const GEO_SRC_RANK = { open_maps: 5, manual: 4, verified: 3, auto_geocode: 2, osm: 1, auto_unverified: 1, default: 0 };
    function isAutoGeoSource(src) { return AUTO_GEO_SOURCES.has(src); }
    function geoSrcRank(src) { return GEO_SRC_RANK[src] || 0; }
    function isOpenMapsSynced(store) { return Boolean(store) && store.geoSource === 'open_maps'; }

    // Gộp theo thời gian: bản mới hơn thắng; bằng giờ thì nguồn đáng tin hơn thắng.
    function mergeCoordOverrideMaps(local, incoming) {
      const out = Object.assign({}, local || {});
      Object.entries(incoming || {}).forEach(([id, inc]) => {
        if (!inc || typeof inc !== 'object') return;
        const cur = out[id];
        if (!cur) { out[id] = inc; return; }
        const ct = Number(cur.updatedAtMs || 0), it = Number(inc.updatedAtMs || 0);
        if (it > ct || (it === ct && geoSrcRank(inc.geoSource) > geoSrcRank(cur.geoSource))) out[id] = inc;
      });
      return out;
    }
    function mergeStampedMaps(local, incoming, stampKey) {
      const out = Object.assign({}, local || {});
      Object.entries(incoming || {}).forEach(([id, inc]) => {
        if (!inc || typeof inc !== 'object') return;
        const cur = out[id];
        if (!cur || Number(inc[stampKey] || 0) > Number(cur[stampKey] || 0)) out[id] = inc;
      });
      return out;
    }

    // Tọa độ do v55 tự đồng bộ bằng geocoder (có thể lệch >1 km, như quán Nguyễn Thị Tú) -> hạ về "chưa đối chiếu" + đưa vào Ô Sai Số.
    function migrateAutoSyncedCoordsV56() {
      const nowMs = Date.now();
      let n = 0;
      if (!state.manualFlaggedCoords || typeof state.manualFlaggedCoords !== 'object') state.manualFlaggedCoords = {};
      if (!state.verifiedCoords || typeof state.verifiedCoords !== 'object') state.verifiedCoords = {};
      const flag = (id, lat, lng) => {
        delete state.verifiedCoords[id];
        state.manualFlaggedCoords[id] = { flaggedAtMs: nowMs, shownKm: null, lat, lng, reason: 'auto_sync_v55' };
        n++;
      };
      Object.entries(state.coordOverrides || {}).forEach(([id, ov]) => {
        if (ov && ov.geoSource === 'sync_map_live_open_maps') { ov.geoSource = 'auto_unverified'; flag(id, ov.lat, ov.lng); }
      });
      (state.customStores || []).forEach(st => {
        if (st && st.geoSource === 'sync_map_live_open_maps') { st.geoSource = 'auto_unverified'; flag(st.id, st.lat, st.lng); }
      });
      if (n > 0) {
        safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
        safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
        safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
        safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
        opsLog('warn', 'MIGRATE', 'v56: hạ tọa độ tự đồng bộ v55 về chưa đối chiếu Mở Maps', `soquan=${n}`);
      }
      return n;
    }
    // Nhiều quán khác nhau mà trùng y hệt một tọa độ (>=3 quán) => gần như chắc chắn tọa độ gán sai (ví dụ cùng 9.1 km).
    function coordKey(s) { return s.lat.toFixed(4) + ',' + s.lng.toFixed(4); }
    function getCoordCounts() {
      const counts = {};
      getAllBaseStores().forEach(s => { if (hasRealCoords(s)) { const k = coordKey(s); counts[k] = (counts[k] || 0) + 1; } });
      return counts;
    }
    // Quán đã được kiểm tra (tự tra hoặc bạn dán link) ở ĐÚNG địa chỉ hiện tại thì được tin, không quét lại.
    // Địa chỉ bị sửa sau đó => quét lại. Chỉ quán mới / chưa có vị trí / nghi trùng mới bị quét.
    function isCoordSuspicious(s, counts) {
      if (!hasRealCoords(s)) return true;
      if (s.geoAddr !== undefined && s.geoAddr !== s.address) return true;                 // địa chỉ đã đổi => quét lại
      if (TRUSTED_GEO_SOURCES.has(s.geoSource) && s.geoAddr === s.address) return false;              // bạn đã tự xác nhận
      if (s.geoSource === 'osm' && s.geoAddr === s.address) return s.geoPrecision === 'area' && (s.geoV || 0) < GEO_ALGO_VERSION; // đã tra rồi; chỉ thử cải thiện mức khu vực khi có thuật toán mới
      return Boolean(s.coordSuspect) || (counts[coordKey(s)] || 0) >= 3;
    }

    // ---- HIỆU CHUẨN VỊ TRÍ HIỆN TẠI (LIVE GPS + MỐC TỌA ĐỘ HIỆU CHUẨN) ----
    const DEFAULT_HOME_PIN = {
      lat: 10.8226522,
      lng: 106.5656393,
      label: 'Vị trí hiện tại đã hiệu chuẩn',
      url: "https://www.google.com/maps/@10.8226522,106.5656393,19.75z?entry=ttu&g_ep=EgoyMDI2MTEyMy4wIKXMDSoASAFQAw%3D%3D"
    };
    let liveGeoWatchId = null;

    function getActiveHomePin() {
      const p = state.homePin;
      if (p && typeof p.lat === 'number' && typeof p.lng === 'number' && isFinite(p.lat) && isFinite(p.lng)) {
        return p;
      }
      return DEFAULT_HOME_PIN;
    }

    function getReferenceLocationForAudit() {
      if (state.userLocation && typeof state.userLocation.lat === 'number' && typeof state.userLocation.lng === 'number' && !state.userLocation.isHomePin) {
        return { lat: state.userLocation.lat, lng: state.userLocation.lng, label: '📡 Vị trí GPS hiện tại', isLive: true };
      }
      const pin = getActiveHomePin();
      return { lat: pin.lat, lng: pin.lng, label: '📌 Tọa độ hiệu chuẩn', isLive: false };
    }
// ===== CẬP NHẬT THANH GPS TRÊN HEADER PHỤ =====
function updateHeaderGpsBadge() {
  // Lấy các thẻ HTML cần cập nhật trên Header phụ
  const gpsTextEl = document.getElementById('headerGpsText');       // Ô chữ hiển thị tọa độ GPS
  const gpsBoxEl = document.getElementById('headerGpsDisplay');     // Khung bao quanh ô tọa độ GPS
  const gmapsBtnEl = document.getElementById('headerOpenGmapsBtn'); // Nút mở Google Maps
  const gpsBtnTextEl = document.getElementById('gpsBtnText');     // Chữ bên trong nút "Tìm"
  if (!gpsTextEl) return;

  // Kiểm tra xem app đã bắt được tọa độ GPS hợp lệ chưa
  const hasValidLoc = state.userLocation && typeof state.userLocation.lat === 'number' && typeof state.userLocation.lng === 'number';
  
  // Giữ nguyên chữ ngắn gọn "Tìm ✓" (khi đã có GPS) hoặc "Tìm" (khi chưa có GPS)
  if (gpsBtnTextEl && !gpsBtnTextEl.textContent.includes('Đang') && !gpsBtnTextEl.textContent.includes('Thử')) {
    gpsBtnTextEl.textContent = hasValidLoc ? 'Tìm ✓' : 'Tìm';
  }

  if (hasValidLoc) {
    const lat = state.userLocation.lat;
    const lng = state.userLocation.lng;
    const accStr = state.userLocation.acc ? ` (±${Math.round(state.userLocation.acc)}m)` : '';
    gpsTextEl.textContent = `📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}${accStr}`;
    if (gpsBoxEl) {
      gpsBoxEl.className = 'cursor-pointer flex-1 min-w-0 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-300 bg-black/35 hover:bg-black/50 border border-emerald-400/30 px-2 py-2 rounded-xl tabular-nums truncate';
    }
    if (gmapsBtnEl) {
      const latStr = lat.toFixed(6);
      const lngStr = lng.toFixed(6);
      gmapsBtnEl.href = `https://www.google.com/maps/search/?api=1&query=${latStr},${lngStr}`;
      gmapsBtnEl.title = `Mở Google Maps kiểm tra tọa độ ${latStr}, ${lngStr}`;
      gmapsBtnEl.className = 'shrink-0 inline-flex items-center gap-1 text-[11px] font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/40 px-2.5 py-2 rounded-xl transition-colors shadow-xs';
    }
  } else {
    gpsTextEl.textContent = '📍 GPS: Chưa định vị';
    if (gpsBoxEl) {
      gpsBoxEl.className = 'cursor-pointer flex-1 min-w-0 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-[#F3E5AB] bg-black/30 hover:bg-black/45 border border-white/10 px-2 py-2 rounded-xl tabular-nums truncate';
    }
    if (gmapsBtnEl) {
      const pin = getActiveHomePin();
      gmapsBtnEl.href = `https://www.google.com/maps/search/?api=1&query=${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
      gmapsBtnEl.title = 'Chưa bấm Tìm GPS — bấm để mở vị trí mặc định trên Google Maps';
      gmapsBtnEl.className = 'shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-white/90 bg-emerald-800/80 hover:bg-emerald-700 border border-emerald-400/20 px-2.5 py-2 rounded-xl transition-colors';
    }
  }
}
// XÓA ĐẾN DÒNG NÀY

    function openHeaderGpsInGoogleMaps(event) {
      const hasValidLoc = state.userLocation && typeof state.userLocation.lat === 'number' && typeof state.userLocation.lng === 'number';
      const target = hasValidLoc ? state.userLocation : getActiveHomePin();
      const url = `https://www.google.com/maps/search/?api=1&query=${target.lat.toFixed(6)},${target.lng.toFixed(6)}`;
      const btn = document.getElementById('headerOpenGmapsBtn');
      if (btn) btn.href = url;
      opsLog('info', 'HEADER-MAPS', 'Mở Google Maps kiểm tra tọa độ GPS', `${target.lat.toFixed(6)},${target.lng.toFixed(6)} live=${Boolean(hasValidLoc)}`);
      if (!hasValidLoc) {
        showToast('Chưa định vị GPS mới — đang mở tọa độ mốc hiệu chuẩn trên Google Maps.');
      }
      return true;
    }

    function updateMixButtonUi() {
      const btn = document.getElementById('btnMixStores');
      if (!btn) return;
      if (state.mixMode) {
        btn.className = 'px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all bg-hl-red text-white border border-hl-redDark shadow-xs active:scale-95';
        btn.textContent = '🎲 Mix ✓';
      } else {
        btn.className = 'px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all bg-amber-100 text-amber-950 border border-amber-300 hover:bg-amber-200 active:scale-95';
        btn.textContent = '🎲 Mix';
      }
    }

  // =========================================================================
    // HÀM XÁO TRỘN NGẪU NHIÊN THỨ TỰ QUÁN (KHI BẤM NÚT "MIX")
    // =========================================================================
    function mixStoreOrder() {
      // 1. Lấy toàn bộ danh sách quán hiện có trong ứng dụng
      const allStores = getEnrichedStores();
      // 2. Tạo danh sách chỉ chứa mã ID của từng quán
      const ids = allStores.map(s => s.id);

      // 3. Thuật toán xáo trộn ngẫu nhiên các mã ID (Fisher-Yates Shuffle)
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = ids[i];
        ids[i] = ids[j];
        ids[j] = tmp;
      }

      // 4. Lưu thứ tự ngẫu nhiên mới vào bộ nhớ trạng thái của app
      const orderMap = {};
      ids.forEach((id, idx) => { orderMap[id] = idx; });
      state.mixedOrderMap = orderMap;
      state.mixMode = true;          // Đánh dấu đang bật chế độ Mix
      state.sortByDistance = false;  // Tạm tắt sắp xếp theo khoảng cách gần nhất

      // 5. Cập nhật lại giao diện ngay lập tức
      resetStorePage();              // Đưa danh sách về trang 1
      updateMixButtonUi();           // Đổi màu nút thành "🎲 Mix ✓"
      renderStoreList();             // Vẽ lại danh sách quán theo thứ tự vừa trộn

      // 6. Ghi âm thầm vào nhật ký lỗi/vận hành để kiểm tra khi cần
      opsLog('info', 'MIX', 'Xáo trộn ngẫu nhiên danh sách quán', `tong=${ids.length}`);

      // [ĐÃ TẮT THÔNG BÁO ĐEN] Không gọi lệnh showToast(...) ở đây nữa nên sẽ không hiện khung đen dưới màn hình
    } // <--- KẾT THÚC ĐOẠN CODE THAY THẾ

    function updateLiveGpsStatusUi() {
      updateHeaderGpsBadge();
      const statusEl = document.getElementById('liveGpsStatusText');
      const watchBtn = document.getElementById('btnToggleLiveWatch');
      if (statusEl) {
        if (state.userLocation && !state.userLocation.isHomePin) {
          const accTxt = state.userLocation.acc ? ` (±${Math.round(state.userLocation.acc)}m)` : '';
          statusEl.textContent = `📡 Đang dò theo vị trí hiện tại: ${state.userLocation.lat.toFixed(6)}, ${state.userLocation.lng.toFixed(6)}${accTxt}${liveGeoWatchId !== null ? ' • Đang bám liên tục khi di chuyển' : ''}`;
        } else {
          const pin = getActiveHomePin();
          statusEl.textContent = `📌 Đang dùng tọa độ hiệu chuẩn (${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}). Khi ra đường, bấm "Dò GPS vị trí hiện tại" để tự cập nhật theo đường đi.`;
        }
      }
      if (watchBtn) {
        watchBtn.textContent = liveGeoWatchId !== null ? '⏹ Tắt bám tọa độ di chuyển' : '🚶 Bật bám tọa độ khi di chuyển';
      }
    }

    function updateHomePinUi() {
      const pin = getActiveHomePin();
      const badge = document.getElementById('homePinCoordsBadge');
      const link = document.getElementById('homePinMapLink');
      if (badge) badge.textContent = `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;
      if (link) link.href = pin.url || `https://www.google.com/maps/@${pin.lat},${pin.lng},19.75z`;
      updateLiveGpsStatusUi();
    }

    function saveHomePinFromInput() {
      const inp = document.getElementById('homePinInput');
      const raw = String(inp ? inp.value : '').trim();
      if (!raw) {
        showToast('Hãy dán link Google Maps hoặc tọa độ (lat, lng) của vị trí hiện tại.');
        return;
      }
      const diag = diagnoseMapsInput(raw);
      if (!diag.ok) {
        showToast('⚠️ ' + diag.message);
        return;
      }
      state.homePin = {
        lat: diag.coords.lat,
        lng: diag.coords.lng,
        label: 'Vị trí hiện tại đã hiệu chuẩn',
        url: raw
      };
      state.userLocation = { lat: diag.coords.lat, lng: diag.coords.lng, acc: 5, isHomePin: false, calibratedAtMs: Date.now() };
      resetRoadCache();
      state.sortByDistance = true;
      safeSaveJSON(STORAGE_KEYS.HOME_PIN, state.homePin);
      if (inp) inp.value = '';
      updateHomePinUi();
      resetStorePage();
      renderStoreList();
      saveSessionSnapshot();
      opsLog('info', 'CAL-LOC', 'Hiệu chuẩn theo vị trí hiện tại', `${diag.coords.lat.toFixed(6)}, ${diag.coords.lng.toFixed(6)}`);
      showToast(`Đã hiệu chuẩn vị trí hiện tại: ${diag.coords.lat.toFixed(6)}, ${diag.coords.lng.toFixed(6)}`);
    }

    function useHomePinAsUserLocation() {
      const pin = getActiveHomePin();
      state.userLocation = { lat: pin.lat, lng: pin.lng, acc: 5, isHomePin: false, calibratedAtMs: Date.now() };
      resetRoadCache();
      state.sortByDistance = true;
      resetStorePage();
      renderStoreList();
      saveSessionSnapshot();
      updateLiveGpsStatusUi();
      const btnText = document.getElementById('gpsBtnText');
      if (btnText) btnText.textContent = 'Tìm ✓';
      opsLog('info', 'CAL-LOC', 'Dùng mốc hiệu chuẩn làm vị trí hiện tại', `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`);
      showToast(`Đang tính khoảng cách từ mốc hiệu chuẩn (${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)})!`);
    }

    function toggleLiveLocationWatch() {
      if (!navigator.geolocation) {
        showToast('Thiết bị không hỗ trợ GPS trực tiếp.');
        return;
      }
      if (liveGeoWatchId !== null) {
        navigator.geolocation.clearWatch(liveGeoWatchId);
        liveGeoWatchId = null;
        updateLiveGpsStatusUi();
        opsLog('info', 'GPS-WATCH', 'Đã tắt bám tọa độ khi di chuyển');
        showToast('Đã tắt chế độ bám tọa độ liên tục.');
        return;
      }
      liveGeoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, isHomePin: false };
          const movedKm = state.userLocation ? calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, next.lat, next.lng) : 999;
          state.userLocation = next;
          state.sortByDistance = true;
          if (movedKm > 0.05) {
            resetRoadCache();
            renderStoreList();
            saveSessionSnapshot();
          }
          updateLiveGpsStatusUi();
        },
        (err) => {
          opsLog('warn', 'GPS-WATCH', 'Lỗi bám tọa độ di chuyển', err ? `${err.code}: ${err.message || ''}` : '');
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      );
      updateLiveGpsStatusUi();
      opsLog('info', 'GPS-WATCH', 'Đã bật bám tọa độ khi di chuyển');
      showToast('Đã bật tự cập nhật vị trí khi bạn di chuyển ngoài đường!');
    }

    const HCM_DISTRICT_ANCHORS = [
      { keys: ['binh tan', 'ten lua', 'binh tri dong', 'binh hung hoa', 'huong lo 3', 'tan tao', 'an lac'], lat: 10.765, lng: 106.603, maxRadiusKm: 7.5 },
      { keys: ['tan phu', 'son ky', 'bo bao tan thang', 'doc lap', 'au co', 'luy ban bich', 'tay thanh', 'tan son nhi'], lat: 10.792, lng: 106.628, maxRadiusKm: 6.0 },
      { keys: ['tan binh', 'cong hoa', 'hoang van thu', 'bau cat', 'truong chinh'], lat: 10.801, lng: 106.652, maxRadiusKm: 6.0 },
      { keys: ['binh chanh', 'vinh loc', 'nu dan cong', 'su doan 9', 'quoc lo 1a'], lat: 10.770, lng: 106.565, maxRadiusKm: 11.0 },
      { keys: ['quan 5', 'q 5', 'tran hung dao', 'hung vuong', 'nguyen trai', 'an duong vuong'], lat: 10.755, lng: 106.667, maxRadiusKm: 4.5 },
      { keys: ['quan 6', 'q 6', 'nguyen van luong', 'hau giang', 'kinh duong vuong', 'minh phung'], lat: 10.748, lng: 106.635, maxRadiusKm: 4.5 },
      { keys: ['quan 10', 'q 10', 'su van hanh', '3 thang 2', 'ba thang hai', 'to hien thanh', 'ly thai to'], lat: 10.773, lng: 106.667, maxRadiusKm: 4.5 },
      { keys: ['quan 11', 'q 11', 'le dai hanh', 'lac long quan', 'hoa binh', 'minh phung'], lat: 10.763, lng: 106.650, maxRadiusKm: 4.5 },
      { keys: ['quan 1', 'q 1', 'ben thanh', 'nguyen hue', 'le loi', 'dong khoi'], lat: 10.776, lng: 106.700, maxRadiusKm: 4.5 },
      { keys: ['quan 3', 'q 3', 'vo van tan', 'nam ky khoi nghia', 'cach mang thang 8'], lat: 10.783, lng: 106.688, maxRadiusKm: 4.5 },
      { keys: ['go vap', 'quang trung', 'phan van tri', 'nguyen oanh'], lat: 10.838, lng: 106.665, maxRadiusKm: 6.5 },
      { keys: ['phu nhuan', 'phan xich long', 'nguyen van troi'], lat: 10.799, lng: 106.680, maxRadiusKm: 4.5 },
      { keys: ['quan 7', 'q 7', 'nguyen van linh', 'phu my hung', 'nguyen thi thap'], lat: 10.734, lng: 106.721, maxRadiusKm: 6.5 },
      { keys: ['quan 8', 'q 8', 'pham hung', 'ta quang buu', 'duong ba trac'], lat: 10.738, lng: 106.662, maxRadiusKm: 6.5 },
      { keys: ['quan 12', 'q 12', 'truong chinh', 'to ky', 'ha huy giap'], lat: 10.867, lng: 106.641, maxRadiusKm: 8.5 },
      { keys: ['hoc mon', 'phan van hon', 'ba diem'], lat: 10.884, lng: 106.592, maxRadiusKm: 9.5 }
    ];

    function detectDistrictAnchorForStore(store) {
      const hay = normalizeVietnamese(`${store.district || ''} ${store.area || ''} ${store.address || ''}`).replace(/[^a-z0-9\s]/g, ' ');
      for (const a of HCM_DISTRICT_ANCHORS) {
        if (a.keys.some(k => hay.includes(k))) return a;
      }
      return null;
    }

    // ==================== HỆ THỐNG XÁC THỰC VỊ TRÍ & THUẬT TOÁN DÒ SAI SỐ 2 CÁCH ====================
    // Đường & tuyến trục thực tế tại TP.HCM để thuật toán dò sai số giữa Map Live & thực tế nhận diện lệch đường/phường
    const HCM_STREET_CORRIDORS = [
      { keys: ['ten lua', 'duong so 7', 'duong so 17a', 'aeon binh tan'], lat: 10.7455, lng: 106.6130, maxKm: 2.2, label: 'Trục Tên Lửa / AEON Bình Tân' },
      { keys: ['huong lo 3', 'tan ky tan quy', 'le trong tan', 'son ky', 'bo bao tan thang'], lat: 10.7985, lng: 106.6135, maxKm: 2.8, label: 'Trục Hương Lộ 3 / Sơn Kỳ' },
      { keys: ['doc lap', 'tan thanh', 'luy ban bich', 'au co', 'nguyen son'], lat: 10.7931, lng: 106.6335, maxKm: 2.6, label: 'Trục Độc Lập / Tân Thành' },
      { keys: ['tran hung dao', 'hung vuong', 'nguyen trai', 'an duong vuong'], lat: 10.7555, lng: 106.6755, maxKm: 2.8, label: 'Trục Trần Hưng Đạo / Hùng Vương Q.5' },
      { keys: ['nguyen van luong', 'hau giang', 'kinh duong vuong', 'minh phung'], lat: 10.7465, lng: 106.6410, maxKm: 2.8, label: 'Trục Nguyễn Văn Luông / Hậu Giang Q.6' },
      { keys: ['vinh loc', 'nu dan cong', 'su doan 9', 'quoc lo 1a', 'nguyen thi tu', 'le van quoi', 'ma lo'], lat: 10.7980, lng: 106.5820, maxKm: 4.5, label: 'Trục Vĩnh Lộc / Lê Văn Quới / Bình Tân Tây' },
      { keys: ['cong hoa', 'hoang van thu', 'truong chinh', 'bau cat'], lat: 10.8015, lng: 106.6510, maxKm: 2.8, label: 'Trục Cộng Hòa / Trường Chinh' },
      { keys: ['su van hanh', '3 thang 2', 'ba thang hai', 'to hien thanh'], lat: 10.7735, lng: 106.6675, maxKm: 2.5, label: 'Trục Sư Vạn Hạnh / 3 Tháng 2 Q.10' }
    ];

    function detectStreetCorridorForStore(store) {
      const hay = normalizeVietnamese(`${store.name || ''} ${store.address || ''} ${store.area || ''}`).replace(/[^a-z0-9\s]/g, ' ');
      for (const c of HCM_STREET_CORRIDORS) {
        if (c.keys.some(k => hay.includes(k))) return c;
      }
      return null;
    }

    function isStoreCoordVerified(storeId) {
      return Boolean(state.verifiedCoords && state.verifiedCoords[storeId]);
    }

    function isStoreManuallyFlagged(storeId) {
      return Boolean(state.manualFlaggedCoords && state.manualFlaggedCoords[storeId]);
    }

    function verifyStoreCoord(event, storeId, silent = false, bulk = false) {
      if (event) event.stopPropagation();
      const found = findEditableStoreById(storeId);
      if (!found) return;
      const st = found.store;
      const nowMs = Date.now();
      if (!state.verifiedCoords || typeof state.verifiedCoords !== 'object') state.verifiedCoords = {};
      state.verifiedCoords[storeId] = {
        lat: st.lat,
        lng: st.lng,
        verifiedAtMs: nowMs,
        bulk: Boolean(bulk),
        name: (state.nameOverrides && state.nameOverrides[storeId]) || st.name
      };
      // Nếu quán từng bị đánh dấu sai km thì tự gỡ cờ sai khi người dùng đã xác thực xong
      if (state.manualFlaggedCoords && state.manualFlaggedCoords[storeId]) {
        delete state.manualFlaggedCoords[storeId];
        safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
      }
      // Đồng thời lưu dấu manual để hệ thống luôn coi tọa độ hiện tại là chuẩn xác thực
      if (found.isDefault) {
        state.coordOverrides[storeId] = {
          lat: st.lat,
          lng: st.lng,
          baselineLat: getDefaultRawBaseline(found.defaultRaw).lat,
          baselineLng: getDefaultRawBaseline(found.defaultRaw).lng,
          geoSource: (st.geoSource === 'open_maps' || st.geoSource === 'manual') ? st.geoSource : (bulk ? (st.geoSource || 'default') : 'verified'),
          updatedAtMs: nowMs
        };
        safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
      } else {
        if (st.geoSource !== 'open_maps' && st.geoSource !== 'manual' && !bulk) st.geoSource = 'verified';
        st.geoAddr = st.address;
        st.updatedAtMs = nowMs;
        delete st.coordSuspect;
        saveCustomStoresNow();
      }
      safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
      auditStoresAgainstHomePin(false);
      renderStoreList();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) {
        openStoreDetailModal(storeId);
      }
      opsLog('info', 'VERIFY', 'Xác thực tọa độ quán', `id=${storeId} name=${st.name} lat=${st.lat} lng=${st.lng}`);
      if (!silent) showToast(`✓ Đã xác thực "${st.name}" — sẽ không báo sai lệch tọa độ nữa!`);
    }

    function unverifyStoreCoord(event, storeId, silent = false) {
      if (event) event.stopPropagation();
      const found = findEditableStoreById(storeId);
      const storeName = found ? ((state.nameOverrides && state.nameOverrides[storeId]) || found.store.name) : storeId;
      if (state.verifiedCoords && state.verifiedCoords[storeId]) {
        delete state.verifiedCoords[storeId];
        safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
      }
      if (found) {
        if (found.isDefault && state.coordOverrides && state.coordOverrides[storeId] && state.coordOverrides[storeId].geoSource === 'verified') {
          state.coordOverrides[storeId].geoSource = 'manual';
          safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
        } else if (!found.isDefault && found.store.geoSource === 'verified') {
          found.store.geoSource = 'manual';
          saveCustomStoresNow();
        }
      }
      auditStoresAgainstHomePin(false);
      renderStoreList();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) {
        openStoreDetailModal(storeId);
      }
      opsLog('info', 'VERIFY', 'Xóa xác thực tọa độ quán', `id=${storeId} name=${storeName}`);
      if (!silent) showToast(`✕ Đã xóa xác thực "${storeName}" — có thể kiểm tra & xác thực lại.`);
    }

    function flagStoreWrongKm(event, storeId) {
      if (event) event.stopPropagation();
      const found = findEditableStoreById(storeId);
      if (!found) return;
      const st = found.store;
      const storeName = (state.nameOverrides && state.nameOverrides[storeId]) || st.name;
      // Nếu đang có xác thực cũ thì gỡ xác thực để đưa vào danh sách cần sửa
      if (state.verifiedCoords && state.verifiedCoords[storeId]) {
        delete state.verifiedCoords[storeId];
        safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
      }
      if (!state.manualFlaggedCoords || typeof state.manualFlaggedCoords !== 'object') state.manualFlaggedCoords = {};
      const shownKm = (state.userLocation && hasRealCoords(st))
        ? (roadCacheValid(st) ? roadCache.map[storeId] : calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, st.lat, st.lng) * ROAD_FACTOR)
        : null;
      state.manualFlaggedCoords[storeId] = {
        flaggedAtMs: Date.now(),
        shownKm: shownKm !== null ? Number(shownKm.toFixed(2)) : null,
        lat: st.lat,
        lng: st.lng
      };
      safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
      auditStoresAgainstHomePin(false);
      renderStoreList();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) {
        openStoreDetailModal(storeId);
      }
      opsLog('warn', 'FLAG-KM', 'Đánh dấu sai số km thực tế', `id=${storeId} name=${storeName} shownKm=${shownKm}`);
      showToast(`🚩 Đã đánh dấu "${storeName}" sai thực tế → đưa vào Ô Sai Số Vị Trí ở tab Cài đặt!`);
    }

    function unflagStoreWrongKm(event, storeId) {
      if (event) event.stopPropagation();
      if (state.manualFlaggedCoords && state.manualFlaggedCoords[storeId]) {
        delete state.manualFlaggedCoords[storeId];
        safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
      }
      auditStoresAgainstHomePin(false);
      renderStoreList();
      showToast('Đã gỡ đánh dấu sai km cho quán này.');
    }

    let owStandingOverrideCoords = null;

    function updateOverwriteUserCompareBox(targetCoords) {
      const box = document.getElementById('owUserCompareBox');
      const txtEl = document.getElementById('owUserCompareText');
      const standBtn = document.getElementById('owUseCurrentStandingBtn');
      if (!box || !txtEl) return;

      const uLoc = (state.userLocation && typeof state.userLocation.lat === 'number' && !state.userLocation.isHomePin)
        ? state.userLocation
        : null;

      if (!uLoc) {
        box.className = 'bg-indigo-50/90 border border-indigo-200 rounded-xl px-3 py-2 text-[11px] text-indigo-950 flex items-center justify-between gap-2 flex-wrap';
        txtEl.innerHTML = '📍 Chưa có GPS hiện tại. Bấm <b>"📍 Vị trí hiện tại"</b> để đo khoảng cách &amp; so sánh với ghim trên Map Live.';
        if (standBtn) standBtn.classList.add('hidden');
        return;
      }

      if (standBtn) standBtn.classList.remove('hidden');

      if (!targetCoords || typeof targetCoords.lat !== 'number') {
        txtEl.innerHTML = `📡 Vị trí hiện tại của bạn: <b>${uLoc.lat.toFixed(5)}, ${uLoc.lng.toFixed(5)}</b> (quán chưa có tọa độ để so sánh).`;
        return;
      }

      const straightKm = calculateDistanceKm(uLoc.lat, uLoc.lng, targetCoords.lat, targetCoords.lng);
      const roadKm = straightKm * ROAD_FACTOR;
      const meters = Math.round(straightKm * 1000);

      if (meters < 40) {
        box.className = 'bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-[11px] text-amber-950 flex items-center justify-between gap-2 flex-wrap';
        txtEl.innerHTML = `⚠️ Ghim Map Live cách vị trí hiện tại của bạn chỉ <b>${meters} m</b> (trùng chỗ đang đứng). Nếu không ngồi tại quán, hãy kiểm tra lại ghim!`;
      } else {
        box.className = 'bg-indigo-50/90 border border-indigo-200 rounded-xl px-3 py-2 text-[11px] text-indigo-950 flex items-center justify-between gap-2 flex-wrap';
        txtEl.innerHTML = `📡 Vị trí bạn: <b>${uLoc.lat.toFixed(5)}, ${uLoc.lng.toFixed(5)}</b> ↔ Map Live: cách <b>~${roadKm.toFixed(1)} km</b> (chim bay ${straightKm < 1 ? meters + 'm' : straightKm.toFixed(2) + 'km'}).`;
      }
    }

    function compareCurrentLocationInOverwriteModal() {
      const btn = document.getElementById('owCurrentLocBtn');
      const txtEl = document.getElementById('owUserCompareText');
      if (!navigator.geolocation) {
        showToast('Thiết bị không hỗ trợ GPS.');
        return;
      }
      if (btn) { btn.disabled = true; btn.innerHTML = '<span>⏳ Đang lấy...</span>'; }
      if (txtEl) txtEl.textContent = '⏳ Đang dò GPS vị trí hiện tại của bạn để so sánh với Map Live...';

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (btn) { btn.disabled = false; btn.innerHTML = '<span>📍 Vị trí hiện tại</span>'; }
          state.userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, isHomePin: false };
          resetRoadCache();
          updateLiveGpsStatusUi();
          updateOverwriteUserCompareBox(overwriteActivePreviewCoords);
          opsLog('info', 'OW-GPS', 'So sánh vị trí hiện tại trong modal', `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
          showToast('Đã cập nhật vị trí hiện tại để so sánh với Map Live!');
        },
        (err) => {
          if (btn) { btn.disabled = false; btn.innerHTML = '<span>📍 Vị trí hiện tại</span>'; }
          updateOverwriteUserCompareBox(overwriteActivePreviewCoords);
          showToast(err && err.code === 1 ? 'Chưa cấp quyền GPS cho trình duyệt.' : 'Không lấy được GPS, hãy thử lại ở nơi thoáng hơn.');
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      );
    }

    function fillCurrentStandingCoordsToInput() {
      const uLoc = (state.userLocation && typeof state.userLocation.lat === 'number' && !state.userLocation.isHomePin)
        ? state.userLocation
        : null;
      if (!uLoc) {
        compareCurrentLocationInOverwriteModal();
        return;
      }
      owStandingOverrideCoords = { lat: uLoc.lat, lng: uLoc.lng };
      const inp = document.getElementById('owCoordsInput');
      if (inp) {
        inp.value = `${uLoc.lat.toFixed(6)}, ${uLoc.lng.toFixed(6)}`;
        refreshOverwritePreview();
      }
      showToast('Đã điền tọa độ đang đứng tại quán — kiểm tra Map Live rồi bấm Lưu & Xác thực!');
    }

    function verifyCoordFromOverwriteModal() {
      if (!overwriteModalStoreId) return;
      const raw = (document.getElementById('owCoordsInput')?.value || '').trim();
      if (raw) {
        // Nếu người dùng đã dán link/tọa độ mới vào ô rồi bấm luôn "Xác thực" -> tự lưu tọa độ mới + xác thực + đóng
        confirmOverwriteCoordsModal();
        return;
      }
      verifyStoreCoord(null, overwriteModalStoreId, false);
      closeModal('overwriteCoordsModal');
    }

    function unverifyCoordFromOverwriteModal() {
      if (!overwriteModalStoreId) return;
      unverifyStoreCoord(null, overwriteModalStoreId, false);
      openOverwriteCoordsModal(overwriteModalStoreId);
    }

    function verifyAllCleanStoresBulk() {
      const allStores = getEnrichedStores();
      const deviatedIds = new Set((state.deviatedStoresAudit || []).map(x => x.store.id));
      let newlyVerified = 0;
      for (const st of allStores) {
        if (!deviatedIds.has(st.id) && !isStoreCoordVerified(st.id) && hasRealCoords(st)) {
          verifyStoreCoord(null, st.id, true, true);
          newlyVerified++;
        }
      }
      auditStoresAgainstHomePin(false);
      renderStoreList();
      showToast(newlyVerified > 0
        ? `✓ Đã xác thực hàng loạt ${newlyVerified} quán không có sai số!`
        : 'Tất cả quán sạch lỗi đều đã được xác thực rồi.');
    }

    function evaluateStoreCoordDeviation(store, coordCounts, refLoc) {
      const distFromHomeKm = hasRealCoords(store)
        ? calculateDistanceKm(refLoc.lat, refLoc.lng, store.lat, store.lng)
        : null;

      // 0. Nếu người dùng đã bấm "✓ Xác thực" cho quán này -> tuyệt đối KHÔNG bao giờ báo sai lệch tọa độ nữa
      if (isStoreCoordVerified(store.id)) {
        return {
          isDeviated: false,
          isVerified: true,
          isManualFlagged: false,
          errorScore: 0,
          severity: 99,
          distFromHomeKm,
          reasons: []
        };
      }

      const reasons = [];
      let errorScore = 0; // Điểm sai số dự đoán giữa Map Live & thực tế (càng cao càng lệch nhiều)
      const manualFlag = state.manualFlaggedCoords && state.manualFlaggedCoords[store.id];

      // CÁCH 1: Người dùng tự xác nhận sai thực tế sau khi bấm "Tìm"
      if (manualFlag) {
        const kmNote = typeof manualFlag.shownKm === 'number' ? ` (lúc kiểm tra hiện ~${manualFlag.shownKm.toFixed(1)} km)` : '';
        reasons.push(manualFlag.reason === 'auto_sync_v55' ? '[Cách 1 • Tọa độ v55 tự đồng bộ] Chưa đối chiếu Mở Maps — bấm "Sửa vị trí" → Mở Maps → copy link để chuẩn hóa' : `[Cách 1 • Bạn đánh dấu sai thực tế] Kiểm tra thực tế thấy sai số km${kmNote}`);
        errorScore += 120;
      }

      // CÁCH 2: Thuật toán dò sai số giữa Map Live & thực tế
      if (!hasRealCoords(store)) {
        reasons.push('[Cách 2 • Thiếu tọa độ] Quán chưa có tọa độ thật trên bản đồ (không tính được số km)');
        errorScore += 100;
        return { isDeviated: true, isVerified: false, isManualFlagged: Boolean(manualFlag), errorScore, severity: 1, distFromHomeKm, reasons };
      }

      if (!(store.lat > 10.3 && store.lat < 11.3 && store.lng > 106.2 && store.lng < 107.2)) {
        reasons.push('[Cách 2 • Ngoài vùng TP.HCM] Tọa độ ghim nằm ngoài ranh giới TP.HCM');
        errorScore += 95;
        return { isDeviated: true, isVerified: false, isManualFlagged: Boolean(manualFlag), errorScore, severity: 1, distFromHomeKm, reasons };
      }

      // 2a. Ghim trùng vị trí GPS hiện tại của người dùng (< 30m) khi chưa xác thực -> nghi copy nhầm GPS đứng
      if (distFromHomeKm !== null && distFromHomeKm * 1000 < 30) {
        reasons.push(`[Cách 2 • Trùng GPS đứng] Ghim chỉ cách vị trí hiện tại ${Math.round(distFromHomeKm * 1000)}m — nghi copy nhầm tọa độ đang đứng`);
        errorScore += 85;
      }

      // 2b. Trùng tọa độ với quán khác (gây lặp cùng 1 số km cho nhiều quán)
      const sameCoordCount = coordCounts[coordKey(store)] || 0;
      if (sameCoordCount >= 2) {
        const kmTxt = distFromHomeKm !== null ? `${distFromHomeKm.toFixed(1)} km` : 'cùng khoảng cách';
        reasons.push(`[Cách 2 • Trùng ghim] Trùng tọa độ với ${sameCoordCount - 1} quán khác (gây lặp cùng ${kmTxt})`);
        errorScore += 75 + (sameCoordCount - 2) * 10;
      }

      // 2c. Lệch khỏi tuyến đường / cụm trục thực tế của địa chỉ
      const corridor = detectStreetCorridorForStore(store);
      if (corridor) {
        const offCorridorKm = calculateDistanceKm(corridor.lat, corridor.lng, store.lat, store.lng);
        if (offCorridorKm > corridor.maxKm) {
          reasons.push(`[Cách 2 • Lệch tuyến đường] Ghim lệch khỏi ${corridor.label} ~${offCorridorKm.toFixed(1)} km`);
          errorScore += Math.min(80, Math.round(35 + offCorridorKm * 8));
        }
      }

      // 2d. Lệch khỏi tâm Quận / Phường ghi trong địa chỉ
      const anchor = detectDistrictAnchorForStore(store);
      if (anchor) {
        const offDistrictKm = calculateDistanceKm(anchor.lat, anchor.lng, store.lat, store.lng);
        if (offDistrictKm > anchor.maxRadiusKm) {
          reasons.push(`[Cách 2 • Sai Quận/Khu vực] Ghim lệch khỏi ${store.district || store.area} ~${offDistrictKm.toFixed(1)} km`);
          errorScore += Math.min(85, Math.round(40 + offDistrictKm * 7));
        }
      }

      // 2e. Tọa độ máy tự đoán ở cấp phường/quận (OSM area) hoặc từng định vị lỗi
      if (isAutoGeoSource(store.geoSource) && store.geoPrecision === 'area') {
        reasons.push('[Cách 2 • Tọa độ ước lượng tâm phường] Máy tự đoán theo tên phường/quận, chưa đúng số nhà trên Map Live');
        errorScore += 45;
      } else if (isAutoGeoSource(store.geoSource)) {
        reasons.push('[Cách 2 • Tọa độ tự động OSM chưa đối chiếu] Nên mở Map Live kiểm tra số nhà thực tế');
        errorScore += 25;
      } else if (store.coordSuspect) {
        reasons.push('[Cách 2 • Nghi lệch ghim] Từng định vị thất bại, cần đối chiếu Map Live');
        errorScore += 40;
      }

      // 2f. Tọa độ quá tròn (ít hơn 4 chữ số thập phân -> sai số tới vài trăm mét ngoài thực tế)
      const latDec = (String(store.lat).split('.')[1] || '').length;
      const lngDec = (String(store.lng).split('.')[1] || '').length;
      if (latDec <= 3 || lngDec <= 3) {
        reasons.push('[Cách 2 • Tọa độ làm tròn thô] Độ chính xác thấp (≤3 số lẻ, sai số thực tế ~150–500m)');
        errorScore += 30;
      }

      if (reasons.length === 0) {
        return { isDeviated: false, isVerified: false, isManualFlagged: false, errorScore: 0, severity: 99, distFromHomeKm, reasons: [] };
      }

      return {
        isDeviated: true,
        isVerified: false,
        isManualFlagged: Boolean(manualFlag),
        errorScore,
        severity: manualFlag ? 0 : (errorScore >= 70 ? 1 : (errorScore >= 40 ? 2 : 3)),
        distFromHomeKm,
        reasons
      };
    }

    function auditStoresAgainstHomePin(forceReopen = true) {
      const homePin = getReferenceLocationForAudit();
      const allStores = getEnrichedStores();
      const coordCounts = getCoordCounts();

      const deviated = [];
      let validCount = 0;
      let verifiedCount = 0;

      for (const st of allStores) {
        const res = evaluateStoreCoordDeviation(st, coordCounts, homePin);
        if (res.isVerified) verifiedCount++;
        if (res.isDeviated) {
          deviated.push({
            store: st,
            distFromHomeKm: res.distFromHomeKm,
            reasons: res.reasons,
            errorScore: res.errorScore,
            isManualFlagged: res.isManualFlagged,
            severity: res.severity,
            lastFixStatus: ''
          });
        } else {
          validCount++;
        }
      }

      // Sắp xếp ưu tiên: Cách 1 (đánh dấu sai thực tế) lên đầu -> tiếp theo là điểm sai số dự đoán cao nhất (Cách 2)
      deviated.sort((a, b) => (b.errorScore - a.errorScore) || (a.severity - b.severity) || ((a.distFromHomeKm ?? 9999) - (b.distFromHomeKm ?? 9999)));
      state.deviatedStoresAudit = deviated;

      const badge = document.getElementById('auditDeviationBadge');
      if (badge) {
        badge.textContent = deviated.length ? ` (${deviated.length} sai số)` : ' (0 sai số)';
      }
      const batchEstBadge = document.getElementById('batchAutoFixEstBadge');
      if (batchEstBadge) {
        const estSec = Math.max(2, Math.round(deviated.length * (batchAutoFixState.avgSec || 1.35)));
        batchEstBadge.textContent = deviated.length ? ` (${deviated.length} quán ≈ ${fmtDuration(estSec)})` : ' (0 quán)';
      }

      const panel = document.getElementById('auditDeviationPanel');
      const titleEl = document.getElementById('auditDeviationTitle');
      const sumEl = document.getElementById('auditDeviationSummary');

      if (panel && (forceReopen || deviated.length > 0)) {
        panel.classList.remove('hidden');
      }
      if (titleEl) {
        titleEl.textContent = deviated.length
          ? `⚠️ Ô Sai Số Vị Trí: ${deviated.length} quán cần sửa lẻ (đã xác thực ${verifiedCount} quán)`
          : `✅ Ô Sai Số Vị Trí trống: Cả ${validCount}/${allStores.length} quán đều chuẩn!`;
      }
      if (sumEl) {
        const way1Cnt = deviated.filter(x => x.isManualFlagged).length;
        const way2Cnt = deviated.filter(x => !x.isManualFlagged).length;
        sumEl.innerHTML = `Mốc đo: <b>${homePin.label} (${homePin.lat.toFixed(5)}, ${homePin.lng.toFixed(5)})</b> • Đã xác thực: <b class="text-emerald-700">${verifiedCount}</b> • Cách 1 (báo sai thực tế): <b class="text-hl-red">${way1Cnt}</b> • Cách 2 (thuật toán dò lệch): <b class="text-amber-800">${way2Cnt}</b>.`;
      }

      renderDeviatedStoresList();
      opsLog('info', 'AUDIT', 'Quét 2 cách sai số vị trí', `tong=${allStores.length} xacthuc=${verifiedCount} sailech=${deviated.length}`);
      if (forceReopen) {
        showToast(deviated.length
          ? `Tìm thấy ${deviated.length} quán trong Ô Sai Số Vị Trí (xếp theo độ lệch cao nhất).`
          : `Tuyệt vời! Không còn quán nào sai số vị trí.`);
      }
    }

    // ==================== THUẬT TOÁN SỬA TOÀN BỘ TỰ ĐỘNG (ĐA NGUỒN + ĐỒNG THUẬN TỌA ĐỘ + HIỂN THỊ THỜI GIAN) ====================
    let batchAutoFixState = {
      running: false,
      cancel: false,
      avgSec: 1.35,
      total: 0,
      done: 0,
      fixed: 0,
      verified: 0,
      failed: 0,
      startMs: 0
    };

    function stopSmartBatchAutoFix() {
      if (!batchAutoFixState.running) return;
      batchAutoFixState.cancel = true;
      showToast('⏹ Đang dừng sau quán hiện tại...');
    }

    function normalizeAddrForAutoSearch(store) {
      let addr = String(store.address || '')
        .replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/gi, '')
        .replace(/\b\d{5,6}\b/g, '')
        .replace(/,?\s*Việt Nam/gi, '')
        .replace(/(^|[\s,])Đ\.\s*/g, '$1Đường ')
        .replace(/\s+/g, ' ')
        .trim();
      const parts = addr.split(',').map(x => x.trim()).filter(Boolean);
      const brandRe = /(coffee|cafe|café|cà phê|highland|katinat|phúc long|trung nguyên|nova|viva|phoenix|league|xưởng|rich lab|plaint)/i;
      if (parts.length > 1 && brandRe.test(parts[0]) && !/^\d/.test(parts[0])) {
        parts.shift();
      }
      return parts.join(', ');
    }

    function extractHouseNumberToken(str) {
      const m = normalizeVietnamese(str).match(/(?:^|\s|so\s+)(\d{1,4}(?:\/\d{1,3})?(?:\s*-\s*\d{1,4})?)(?=\s|,|$)/);
      return m ? m[1].replace(/\s+/g, '') : '';
    }

    function scoreCandidateForStore(store, cand, anchor, corridor) {
      if (!cand || !(cand.lat > 10.3 && cand.lat < 11.3 && cand.lng > 106.2 && cand.lng < 107.2)) return -999;
      let score = cand.baseWeight || 40;
      const storeNameNorm = normalizeVietnamese(store.name);
      const storeAddrNorm = normalizeVietnamese(store.address);
      const candLabelNorm = normalizeVietnamese(cand.label || '');

      if (anchor) {
        const dDist = calculateDistanceKm(anchor.lat, anchor.lng, cand.lat, cand.lng);
        if (dDist <= anchor.maxRadiusKm) score += 25;
        else if (dDist <= anchor.maxRadiusKm + 2.5) score += 5;
        else score -= Math.round(dDist * 12);
      }

      if (corridor) {
        const dCorr = calculateDistanceKm(corridor.lat, corridor.lng, cand.lat, cand.lng);
        if (dCorr <= corridor.maxKm) score += 22;
        else score -= Math.round(dCorr * 10);
      }

      const brandNorm = normalizeVietnamese(store.brand || '');
      if (brandNorm && brandNorm !== 'khac' && candLabelNorm.includes(brandNorm)) score += 28;

      const houseNo = extractHouseNumberToken(storeAddrNorm) || extractHouseNumberToken(storeNameNorm);
      if (houseNo && candLabelNorm.includes(houseNo)) score += 26;

      const addrTokens = storeAddrNorm.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 3 && !['phuong', 'quan', 'duong', 'viet', 'nam', 'minh', 'chi'].includes(t));
      let matchedTokens = 0;
      for (const tok of addrTokens) {
        if (candLabelNorm.includes(tok)) matchedTokens++;
      }
      score += Math.min(24, matchedTokens * 6);

      const refLoc = getReferenceLocationForAudit();
      if (refLoc && calculateDistanceKm(refLoc.lat, refLoc.lng, cand.lat, cand.lng) * 1000 < 30) {
        score -= 120;
      }

      return score;
    }

    async function fetchPhotonCandidates(query) {
      const out = [];
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=10.78&lon=106.62&limit=5`;
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 6500);
        const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
        clearTimeout(timer);
        if (!res.ok) return out;
        const data = await res.json();
        if (data && Array.isArray(data.features)) {
          for (const f of data.features) {
            const c = f.geometry && f.geometry.coordinates;
            const p = f.properties || {};
            if (Array.isArray(c) && c.length >= 2) {
              const lng = Number(c[0]), lat = Number(c[1]);
              const label = [p.name, p.housenumber, p.street, p.district, p.city].filter(Boolean).join(' ');
              const isPoi = Boolean(p.osm_key === 'amenity' || p.osm_value === 'cafe' || p.housenumber);
              out.push({
                lat,
                lng,
                label,
                source: 'Photon-OSM',
                baseWeight: isPoi ? 58 : 42
              });
            }
          }
        }
      } catch (e) {}
      return out;
    }

    async function fetchNominatimCandidates(query) {
      const out = [];
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=4&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`;
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 6500);
        const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
        clearTimeout(timer);
        if (!res.ok) return out;
        const arr = await res.json();
        if (Array.isArray(arr)) {
          for (const it of arr) {
            const lat = parseFloat(it.lat), lng = parseFloat(it.lon);
            const at = String(it.addresstype || it.category || '');
            if (GEO_REJECT_TYPES.has(at)) continue;
            const isArea = GEO_AREA_TYPES.has(at);
            out.push({
              lat,
              lng,
              label: String(it.display_name || ''),
              source: 'Nominatim-OSM',
              baseWeight: isArea ? 25 : 54
            });
          }
        }
      } catch (e) {}
      return out;
    }

    async function resolveBestCoordsForStoreAuto(store) {
      const cleanAddr = normalizeAddrForAutoSearch(store);
      const customName = (state.nameOverrides && state.nameOverrides[store.id]) || store.name;
      const anchor = detectDistrictAnchorForStore(store);
      const corridor = detectStreetCorridorForStore(store);

      const q1 = `${customName}, ${cleanAddr}, Hồ Chí Minh`;
      const q2 = `${cleanAddr}, Hồ Chí Minh`;

      let candidates = await fetchPhotonCandidates(q1);
      if (candidates.length < 2 && cleanAddr) {
        const more = await fetchPhotonCandidates(q2);
        candidates = candidates.concat(more);
      }

      let scored = candidates
        .map(c => ({ ...c, score: scoreCandidateForStore(store, c, anchor, corridor) }))
        .sort((a, b) => b.score - a.score);

      if (!scored.length || scored[0].score < 72) {
        const nomCands = await fetchNominatimCandidates(q2 || q1);
        await geoSleep(950);
        if (nomCands.length) {
          candidates = candidates.concat(nomCands);
          scored = candidates
            .map(c => ({ ...c, score: scoreCandidateForStore(store, c, anchor, corridor) }))
            .sort((a, b) => b.score - a.score);
        }
      }

      if (!scored.length || scored[0].score < 45) {
        return null;
      }

      const top1 = scored[0];
      const top2 = scored[1];
      if (top2 && top2.score >= 55 && calculateDistanceKm(top1.lat, top1.lng, top2.lat, top2.lng) * 1000 < 120) {
        const w1 = Math.max(1, top1.score), w2 = Math.max(1, top2.score);
        return {
          lat: (top1.lat * w1 + top2.lat * w2) / (w1 + w2),
          lng: (top1.lng * w1 + top2.lng * w2) / (w1 + w2),
          score: Math.min(100, top1.score + 10),
          method: `${top1.source} + ${top2.source} (đồng thuận)`
        };
      }

      return {
        lat: top1.lat,
        lng: top1.lng,
        score: top1.score,
        method: top1.source
      };
    }

    function updateBatchAutoFixProgressUi() {
      const box = document.getElementById('batchAutoFixProgressBox');
      const btnStart = document.getElementById('btnAutoFixAllDeviated');
      const btnStop = document.getElementById('btnStopBatchAutoFix');
      const titleEl = document.getElementById('batchAutoFixStatusTitle');
      const etaEl = document.getElementById('batchAutoFixEtaBadge');
      const detailEl = document.getElementById('batchAutoFixDetailLine');
      const barEl = document.getElementById('batchAutoFixBar');
      const bs = batchAutoFixState;

      if (btnStart) {
        btnStart.disabled = bs.running;
        btnStart.classList.toggle('opacity-60', bs.running);
      }
      if (btnStop) btnStop.classList.toggle('hidden', !bs.running);
      if (!box) return;

      if (!bs.running && bs.total === 0) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');

      const pct = bs.total > 0 ? Math.min(100, Math.round((bs.done / bs.total) * 100)) : 0;
      const elapsedSec = Math.max(0.1, (Date.now() - bs.startMs) / 1000);
      const remaining = Math.max(0, bs.total - bs.done);
      const etaSec = remaining * bs.avgSec;

      if (barEl) barEl.style.width = `${pct}%`;

      if (bs.running) {
        if (titleEl) titleEl.textContent = `⚡ Đang sửa tự động: ${bs.done}/${bs.total} quán (${pct}%)`;
        if (etaEl) etaEl.textContent = `Còn ≈ ${fmtDuration(etaSec)}`;
        if (detailEl) {
          detailEl.innerHTML = `Đã sửa chuẩn: <b class="text-emerald-800">${bs.fixed}</b> • Chưa đủ dữ liệu số nhà: <b class="text-amber-900">${bs.failed}</b> • Tốc độ: <b>${bs.avgSec.toFixed(1)}s/quán</b> (1.000 quán ≈ ${fmtDuration(1000 * bs.avgSec)})`;
        }
      } else {
        if (titleEl) titleEl.textContent = bs.cancel
          ? `⏹ Đã dừng sửa tự động (${bs.done}/${bs.total} quán)`
          : `✅ Hoàn tất sửa tự động ${bs.done}/${bs.total} quán trong ${fmtDuration(elapsedSec)}!`;
        if (etaEl) etaEl.textContent = `Xong (${fmtDuration(elapsedSec)})`;
        if (detailEl) {
          detailEl.innerHTML = `Đã cập nhật tọa độ &amp; xác thực: <b class="text-emerald-800">${bs.fixed} quán</b> • Còn lại cần chỉnh tay trên Map Live: <b class="text-hl-red">${bs.failed} quán</b>.`;
        }
      }
    }

    async function startSmartBatchAutoFix(onlyTop20 = false) {
      if (batchAutoFixState.running) return;
      auditStoresAgainstHomePin(false);
      let targets = (state.deviatedStoresAudit || []).map(x => x.store)
        .filter(x => !(x.geoSource === 'auto_geocode' && hasRealCoords(x) && !isStoreManuallyFlagged(x.id)));
      if (onlyTop20) targets = targets.slice(0, 20);
      if (!targets.length) {
        showToast('✅ Không còn quán nào sai số vị trí cần sửa!');
        return;
      }

      const bs = batchAutoFixState;
      bs.running = true;
      bs.cancel = false;
      bs.total = targets.length;
      bs.done = 0;
      bs.fixed = 0;
      bs.verified = 0;
      bs.failed = 0;
      bs.startMs = Date.now();

      const estTotalSec = Math.max(2, Math.round(targets.length * bs.avgSec));
      opsLog('info', 'BATCH-FIX', 'Bắt đầu sửa toàn bộ tự động', `soquan=${targets.length} dukien=${fmtDuration(estTotalSec)}`);
      showToast(`⚡ Bắt đầu sửa tự động ${targets.length} quán — dự kiến ≈ ${fmtDuration(estTotalSec)}`);
      updateBatchAutoFixProgressUi();

      let dirty = false;
      for (const st of targets) {
        if (bs.cancel) break;
        const itemStart = Date.now();
        const res = await resolveBestCoordsForStoreAuto(st);
        const itemSec = Math.max(0.25, (Date.now() - itemStart) / 1000);
        bs.avgSec = bs.done === 0 ? itemSec : (bs.avgSec * 0.75 + itemSec * 0.25);

        if (res && res.lat && res.lng && res.score >= 70) {
          const prevDriftKm = hasRealCoords(st) ? calculateDistanceKm(st.lat, st.lng, res.lat, res.lng) : null;
          const applied = applyManualCoordsToStore(st.id, { lat: res.lat, lng: res.lng }, 'auto_geocode', true, '');
          if (applied) {
            bs.fixed++;
            dirty = true;
            const driftNote = prevDriftKm !== null ? ` keolech=${prevDriftKm.toFixed(2)}km` : '';
            opsLog('info', 'BATCH-FIX', 'Sửa tự động & đồng bộ Map Live/Mở Maps/Biểu đồ giờ OK', `quan=${st.name} score=${res.score} nguon=${res.method}${driftNote}`);
          } else {
            bs.failed++;
          }
        } else {
          bs.failed++;
          opsLog('warn', 'BATCH-FIX', 'Chưa tìm thấy số nhà tự động', `quan=${st.name}`);
        }

        bs.done++;
        updateBatchAutoFixProgressUi();

        if (dirty && bs.done % 5 === 0) {
          auditStoresAgainstHomePin(false);
          renderStoreList();
          dirty = false;
        }
      }

      bs.running = false;
      auditStoresAgainstHomePin(false);
      renderStoreList();
      updateGeoUi();
      updateBatchAutoFixProgressUi();

      const totalElapsed = fmtDuration((Date.now() - bs.startMs) / 1000);
      opsLog('info', 'BATCH-FIX', 'Hoàn tất sửa tự động', `sua_duoc=${bs.fixed}/${bs.total} xacthuc=${bs.verified} con_lai=${bs.failed} thoigian=${totalElapsed}`);
      showToast(`✅ Xong trong ${totalElapsed}: đã tự sửa ${bs.fixed}/${bs.total} quán (còn ${bs.failed} quán cần chỉnh tay)!`);
    }

    function renderDeviatedStoresList() {
      const listEl = document.getElementById('auditDeviatedList');
      if (!listEl) return;
      const items = state.deviatedStoresAudit || [];
      if (!items.length) {
        listEl.innerHTML = `<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 font-semibold">✅ Không có quán nào trong Ô Sai Số Vị Trí. Các quán đã bấm "✓ Xác thực" sẽ không bao giờ bị báo sai tọa độ nữa.</div>`;
        return;
      }

      const _enrMap = new Map(getEnrichedStores().map(e => [e.id, e]));
      listEl.innerHTML = items.map((item, idx) => {
        const st = item.store;
        const _en = _enrMap.get(st.id);
        const _kmTxt = (_en && getStoreKmInfo(_en)) ? fmtKm(_en, true) : (item.distFromHomeKm !== null ? `~${(item.distFromHomeKm * ROAD_FACTOR).toFixed(1)} km` : '');
        const distBadge = _kmTxt
          ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">📍 Cách hiện tại: ${_kmTxt}</span>`
          : `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-hl-red">❌ Chưa có số km</span>`;
        const sourceTag = item.isManualFlagged
          ? `<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-hl-red text-white">🚩 Cách 1: Báo sai thực tế</span>`
          : `<span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-200 text-amber-950">🎯 Cách 2: Độ lệch ${item.errorScore}đ</span>`;
        const mapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(st.name + ' ' + st.address)}`;
        return `
          <div class="bg-amber-50/70 rounded-xl p-2.5 border ${item.isManualFlagged ? 'border-hl-red/50' : 'border-amber-300'} space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1 flex-wrap">
                  <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-hl-brown text-white">#${idx + 1}</span>
                  ${sourceTag}
                  <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-hl-sand text-hl-brown">${escapeHTML(st.brand)}</span>
                  ${distBadge}
                </div>
                <p class="text-xs font-extrabold text-hl-brown mt-1 leading-snug">${escapeHTML(st.name)}</p>
                <p class="text-[11px] text-hl-brown/75 leading-snug">${escapeHTML(st.address)}</p>
              </div>
            </div>
            <div class="text-[11px] font-semibold text-hl-red bg-white/95 px-2 py-1.5 rounded-lg border border-red-200 space-y-0.5">
              ${item.reasons.map(r => `<p>• ${escapeHTML(r)}</p>`).join('')}
            </div>
            <div class="grid grid-cols-3 gap-1.5 pt-0.5">
              <button type="button" onclick="openOverwriteCoordsModal('${st.id}')" class="bg-hl-red hover:bg-hl-redDark text-white text-[11px] font-bold py-2 px-2 rounded-lg text-center shadow-2xs">✏️ Sửa vị trí</button>
              <a href="${mapsSearchUrl}" target="_blank" rel="noopener noreferrer" class="bg-white hover:bg-hl-sand text-hl-brown border border-hl-brown/20 text-[11px] font-bold py-2 px-2 rounded-lg text-center">🗺️ Xem Maps</a>
              <button type="button" onclick="verifyStoreCoord(event, '${st.id}')" class="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold py-2 px-2 rounded-lg text-center" title="Xác nhận vị trí quán này đã chính xác">✓ Xác thực</button>
            </div>
          </div>
        `;
      }).join('');
    }

    function dismissDeviatedStore(storeId) {
      verifyStoreCoord(null, storeId, false);
    }
    function runCoordDiagnostic() {
      const out = document.getElementById('coordDiagOutput'); if (!out) return;
      const all = getAllBaseStores(), counts = getCoordCounts();
      const noCoord = all.filter(s => !hasRealCoords(s)).length;
      const dup = all.filter(s => hasRealCoords(s) && counts[coordKey(s)] >= 3).length;
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      const loc = state.userLocation ? `${state.userLocation.lat.toFixed(5)}, ${state.userLocation.lng.toFixed(5)} (sai số ±${Math.round(state.userLocation.acc || 0)} m)` : 'chưa có — hãy bấm "Tìm" trước';
      updateGeoUi();
      out.innerHTML = `Phiên bản đang chạy: <b>${APP_VERSION}</b><br>Vị trí của bạn: ${loc}<br>Tổng quán: <b>${all.length}</b> • chưa có tọa độ thật: <b>${noCoord}</b> • nghi trùng tọa độ: <b>${dup}</b><br>Tọa độ trùng nhiều nhất: ${top ? `${top[0]} (${top[1]} quán)` : '—'}`;
    }
    function diagnoseMapsInput(rawText) {
      const raw = String(rawText || '').trim();
      let decoded = raw;
      try { decoded = decodeURIComponent(raw.replace(/%(?![0-9a-fA-F]{2})/g, '%25')); } catch (e) {}

      if (!raw) {
        return { ok: false, reason: 'empty', message: 'Bạn chưa dán link hoặc tọa độ nào.' };
      }

      if (/^https?:\/\//i.test(raw)) {
        const isShortLink = /(?:goo\.gl|maps\.app\.goo\.gl|g\.co|bit\.ly|tinyurl\.com|t\.co)/i.test(raw);
        if (isShortLink) {
          return {
            ok: false,
            reason: 'short_link',
            message: 'URL bạn dán là link rút gọn (goo.gl / maps.app.goo.gl) nên không có tọa độ @lat,lng trong URL. Hãy mở link trên Chrome cho tới khi URL trên thanh địa chỉ hiện dạng .../@10.7...,106.6... rồi copy lại URL đó.'
          };
        }
        const isGoogleMaps = /(?:google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i.test(raw);
        const hasPlace = /\/maps\/place\//i.test(decoded);
        const hasSearchOnly = /[?&](?:q|query)=[^&]+/i.test(decoded) && !/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.test(decoded) && !/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.test(decoded);

        const coords = parseLatLngFromText(decoded);
        if (coords && coords.sourceType === 'dir_viewport') {
          return {
            ok: false,
            reason: 'dir_no_dest',
            message: 'Link chỉ đường này không chứa tọa độ đích (chỉ có tâm màn hình = giữa tuyến đường, KHÔNG phải vị trí quán). Hãy đợi Google tải xong tuyến rồi copy URL đầy đủ (rất dài, có data=...!1d...!2d...) hoặc chạm vào ghim quán để URL có dạng /maps/place/...!3d...!4d... rồi copy lại.'
          };
        }
        if (!coords) {
          if (hasSearchOnly) {
            return {
              ok: false,
              reason: 'search_url_no_coords',
              message: 'URL chỉ là link tìm kiếm (?q=...) chưa chứa tọa độ. Hãy bấm chọn đúng địa điểm trên bản đồ để URL chuyển sang dạng có @lat,lng hoặc !3d...!4d... rồi mới copy.'
            };
          }
          if (hasPlace) {
            return {
              ok: false,
              reason: 'place_url_no_coords',
              message: 'URL có /maps/place/ nhưng thiếu tọa độ @lat,lng hoặc !3d...!4d... (thường do copy sớm khi bản đồ chưa cập nhật URL thanh địa chỉ hoặc copy nhầm nút Chia sẻ). Hãy chờ/chạm vào ghim địa điểm để thanh địa chỉ hiện @lat,lng rồi copy lại.'
            };
          }
          return {
            ok: false,
            reason: isGoogleMaps ? 'maps_missing_coords' : 'not_maps_coords',
            message: isGoogleMaps
              ? 'URL Google Maps không chứa tọa độ hợp lệ (@lat,lng hoặc !3d...!4d...). Hãy mở địa điểm trên Chrome, đợi thanh địa chỉ có dạng .../@10.8,106.6... rồi copy.'
              : 'Chuỗi bạn dán không phải link Google Maps có tọa độ và cũng không phải cặp tọa độ lat,lng hợp lệ.'
          };
        }

        if (Math.abs(coords.lat) > 90 || Math.abs(coords.lng) > 180) {
          return {
            ok: false,
            reason: 'out_of_range',
            message: `Tọa độ ngoài phạm vi hợp lệ (${coords.lat}, ${coords.lng}).`
          };
        }

        const inHcmArea = (coords.lat > 10.2 && coords.lat < 11.4 && coords.lng > 106.1 && coords.lng < 107.3);
        return {
          ok: true,
          coords,
          inHcmArea,
          warning: inHcmArea ? '' : `Lưu ý: Tọa độ (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}) nằm ngoài khu vực TP.HCM mở rộng — hãy kiểm tra lại có chọn nhầm quán khác không.`
        };
      }

      const coords = parseLatLngFromText(decoded);
      if (coords) {
        const inHcmArea = (coords.lat > 10.2 && coords.lat < 11.4 && coords.lng > 106.1 && coords.lng < 107.3);
        return {
          ok: true,
          coords,
          inHcmArea,
          warning: inHcmArea ? '' : `Lưu ý: Tọa độ (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}) nằm ngoài khu vực TP.HCM mở rộng.`
        };
      }

      return {
        ok: false,
        reason: 'invalid_format',
        message: 'Sai định dạng URL hoặc tọa độ. Hãy dán URL đầy đủ của Google Maps (có @lat,lng hoặc !3d...!4d...) hoặc tọa độ dạng "10.77, 106.69".'
      };
    }

    function decodeMapsUrlDeep(text) {
      let t = String(text || '');
      for (let i = 0; i < 3; i++) {
        try {
          const next = decodeURIComponent(t.replace(/%(?![0-9a-fA-F]{2})/g, '%25'));
          if (next === t) break;
          t = next;
        } catch (e) { break; }
      }
      return t;
    }

    function parseLatLngFromText(text) {
      const t = decodeMapsUrlDeep(text);
      // v56: link chỉ đường (/maps/dir/) -> tọa độ ĐÍCH nằm ở cặp !1d<lng>!2d<lat> CUỐI (cặp đầu là điểm xuất phát)
      if (/\/maps\/dir\//i.test(t)) {
        const dirPairs = [...t.matchAll(/!1d(-?\d{1,3}\.\d+)!2d(-?\d{1,2}\.\d+)/g)];
        if (dirPairs.length > 0) {
          const lastPair = dirPairs[dirPairs.length - 1];
          const dLng = parseFloat(lastPair[1]), dLat = parseFloat(lastPair[2]);
          if (Math.abs(dLat) <= 90 && Math.abs(dLng) <= 180) return { lat: dLat, lng: dLng, sourceType: 'dir_dest_data' };
        }
      }
      // Ưu tiên 1: Tọa độ ghim thực (!8m2!3d...!4d..., !3d...!4d... hoặc !2d...!3d...)
      const pin8mMatches = [...t.matchAll(/!8m2!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g)];
      if (pin8mMatches.length > 0) {
        const last = pin8mMatches[pin8mMatches.length - 1];
        const lat = parseFloat(last[1]), lng = parseFloat(last[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'pin3d' };
      }
      const pin3dMatches = [...t.matchAll(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g)];
      if (pin3dMatches.length > 0) {
        const last = pin3dMatches[pin3dMatches.length - 1];
        const lat = parseFloat(last[1]), lng = parseFloat(last[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'pin3d' };
      }
      const pin2dMatches = [...t.matchAll(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/g)];
      if (pin2dMatches.length > 0) {
        const last = pin2dMatches[pin2dMatches.length - 1];
        const lat = parseFloat(last[2]), lng = parseFloat(last[1]);
        if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'pin2d' };
      }

      // Ưu tiên 2: Link chỉ đường /maps/dir/<origin>/<destination>/@viewport -> BỎ QUA origin, chỉ lấy destination (hoặc @viewport nếu destination là tên quán)
      const dirMatch = t.match(/\/maps\/dir\/([^?#]+)/i);
      if (dirMatch) {
        const segs = dirMatch[1].split('/').filter(Boolean);
        for (let i = segs.length - 1; i >= 1; i--) {
          if (segs[i].startsWith('@')) continue;
          const m = segs[i].match(/^(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})$/);
          if (m) {
            const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
            if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'dir_dest' };
          }
        }
        const atInDir = t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
        if (atInDir) {
          const lat = parseFloat(atInDir[1]), lng = parseFloat(atInDir[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'dir_viewport' };
        }
      }

      // Ưu tiên 3: Tham số đích danh (?destination=, ?daddr=, ?q=lat,lng, ?ll=lat,lng) trước tâm bản đồ @lat,lng
      const qDestMatch = t.match(/[?&](?:destination|daddr|q|ll|query|center|sll)=(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/);
      if (qDestMatch) {
        const lat = parseFloat(qDestMatch[1]), lng = parseFloat(qDestMatch[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'query_coord' };
      }

      // Ưu tiên 4: Tâm bản đồ @lat,lng hoặc cặp số tọa độ thuần
      const pats = [
        /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
        /(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/
      ];
      for (let i = 0; i < pats.length; i++) {
        const m = t.match(pats[i]);
        if (m) {
          const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, sourceType: 'coord' };
        }
      }
      return null;
    }

    function extractPlaceNameFromAnyMapsUrl(text) {
      const t = decodeMapsUrlDeep(text);
      const placeM = t.match(/\/maps\/place\/([^\/@?]+)/i);
      if (placeM) return placeM[1].replace(/\+/g, ' ').trim();
      const dirM = t.match(/\/maps\/dir\/([^?#]+)/i);
      if (dirM) {
        const segs = dirM[1].split('/').filter(s => s && !s.startsWith('@') && !s.startsWith('data='));
        if (segs.length >= 2) {
          const dest = segs[segs.length - 1].replace(/\+/g, ' ').trim();
          if (!/^-?\d+\.\d+\s*,\s*\+?-?\d+\.\d+$/.test(dest)) return dest;
        }
      }
      return '';
    }

    // v56: MỘT câu truy vấn duy nhất (tên + địa chỉ) cho Mở Maps, Map Live, Đi ngay -> luôn trùng nhau
    function getStoreMapQueryText(store) {
      const nm = (state.nameOverrides && store.id && state.nameOverrides[store.id]) || store.name || '';
      const addr = String(store.address || '').replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b,?/gi, '').replace(/\s+/g, ' ').trim();
      return (nm + ' ' + addr).trim();
    }

    function buildOpenMapsPlaceSearchUrl(store) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(getStoreMapQueryText(store))}`;
    }

    // Map Live: đích đến là TÊN + ĐỊA CHỈ quán (đúng như Mở Maps), không dùng lat,lng đã lưu (có thể sai) nữa.
    function buildSmartMapsLiveUrl(store) {
      const dest = encodeURIComponent(getStoreMapQueryText(store));
      if (state.userLocation && typeof state.userLocation.lat === 'number') {
        const origin = `${state.userLocation.lat},${state.userLocation.lng}`;
        return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${dest}&travelmode=driving`;
      }
      return buildOpenMapsPlaceSearchUrl(store);
    }

    // Mở Maps -> copy link -> quay lại app: tự dán link vừa copy vào ô tọa độ để bạn kiểm tra & lưu.
    let owAwaitingMapsStoreId = null;
    let owLastClipTried = '';

    function syncStoreFromOpenMaps(storeId) {
      const found = findEditableStoreById(storeId);
      if (!found) return;
      closeModal('detailModal');
      openOverwriteCoordsModal(storeId);
      owAwaitingMapsStoreId = storeId;
      owLastClipTried = '';
      window.open(buildOpenMapsPlaceSearchUrl(found.store), '_blank', 'noopener,noreferrer');
      showToast('Đã mở Maps: chạm đúng quán → copy URL → quay lại app, link sẽ tự dán.');
      opsLog('info', 'SYNC-MAP', 'Bắt đầu đồng bộ theo Mở Maps', `quan=${found.store.name}`);
    }

    // v57: KHÔNG gọi readText() khi chưa được cấp quyền -> hết bảng "Xem văn bản và hình ảnh đã sao chép".
    // Chỉ đọc clipboard khi quyền đã 'granted' (không bao giờ tự bật hộp thoại), chỉ 1 lần mỗi lần quay lại,
    // và tự tắt chế độ chờ khi đóng bảng tọa độ. Nếu chưa có quyền: chỉ nhắc dán tay (không hỏi quyền).
    let owClipBusy = false;
    let owClipHintShown = false;
    async function tryAutoCaptureMapsClipboard() {
      const modal = document.getElementById('overwriteCoordsModal');
      if (!modal || modal.classList.contains('hidden') || !overwriteModalStoreId) { owAwaitingMapsStoreId = null; return; }
      if (!owAwaitingMapsStoreId || owAwaitingMapsStoreId !== overwriteModalStoreId) return;
      const inp = document.getElementById('owCoordsInput');
      if (!inp || inp.value.trim()) { owAwaitingMapsStoreId = null; return; }
      if (owClipBusy) return;
      owClipBusy = true;
      try {
        let granted = false;
        try {
          if (navigator.permissions && navigator.permissions.query && location.protocol !== 'file:') {
            const st = await navigator.permissions.query({ name: 'clipboard-read' });
            granted = st && st.state === 'granted';
          }
        } catch (e) { granted = false; }
        if (!granted || !navigator.clipboard || !navigator.clipboard.readText) {
          owAwaitingMapsStoreId = null; // dừng chờ: không hiện hộp xin quyền nữa
          if (!owClipHintShown) { owClipHintShown = true; showToast('Dán link vừa copy từ Maps vào ô tọa độ (nhấn giữ → Dán).'); }
          return;
        }
        const text = String((await navigator.clipboard.readText()) || '').trim();
        owAwaitingMapsStoreId = null; // chỉ thử 1 lần mỗi lần quay lại
        if (!text || text === owLastClipTried) return;
        owLastClipTried = text;
        if (!/google\.[a-z.]+\/maps|maps\.google|goo\.gl|^-?\d{1,2}\.\d+\s*,/i.test(text)) return;
        inp.value = text;
        refreshOverwritePreview();
        const diag = diagnoseMapsInput(text);
        showToast(diag.ok ? '✓ Đã tự dán link vừa copy từ Mở Maps — kiểm tra bản đồ rồi bấm Lưu.' : '⚠️ Link vừa copy chưa có tọa độ đích — xem hướng dẫn trong khung xem trước.');
      } catch (e) { owAwaitingMapsStoreId = null; }
      finally { owClipBusy = false; }
    }
    window.addEventListener('focus', () => { if (owAwaitingMapsStoreId) setTimeout(tryAutoCaptureMapsClipboard, 250); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && owAwaitingMapsStoreId) setTimeout(tryAutoCaptureMapsClipboard, 250); });

    // Tọa độ gốc (baseline) của quán trong data.js: ưu tiên baselineLat/Lng ghi sẵn, không có thì dùng lat/lng
    function getDefaultRawBaseline(defRaw) {
      const okLat = defRaw && typeof defRaw.baselineLat === 'number' && isFinite(defRaw.baselineLat);
      const okLng = defRaw && typeof defRaw.baselineLng === 'number' && isFinite(defRaw.baselineLng);
      return { lat: (okLat && okLng) ? defRaw.baselineLat : defRaw.lat, lng: (okLat && okLng) ? defRaw.baselineLng : defRaw.lng };
    }

    // Địa chỉ đã sửa tay cho quán mặc định (lưu trong addressOverrides); trả '' nếu chưa sửa
    function getAddressOverrideFor(storeId) {
      const v = state.addressOverrides && state.addressOverrides[storeId];
      return (typeof v === 'string' && v.trim()) ? v.trim() : '';
    }

    function findEditableStoreById(storeId) {
      if (!storeId) return null;
      const custom = (state.customStores || []).find(x => x.id === storeId);
      if (custom) return { store: custom, isDefault: false };
      const defRaw = DEFAULT_STORES.find(x => x.id === storeId);
      if (defRaw) {
        const ov = state.coordOverrides && state.coordOverrides[storeId];
        const addrOv = getAddressOverrideFor(storeId);
        const hydrated = {
          ...defRaw,
          address: addrOv || defRaw.address,
          baselineLat: (ov && typeof ov.baselineLat === 'number') ? ov.baselineLat : getDefaultRawBaseline(defRaw).lat,
          baselineLng: (ov && typeof ov.baselineLng === 'number') ? ov.baselineLng : getDefaultRawBaseline(defRaw).lng,
          lat: (ov && typeof ov.lat === 'number') ? ov.lat : defRaw.lat,
          lng: (ov && typeof ov.lng === 'number') ? ov.lng : defRaw.lng,
          geoSource: (ov && ov.geoSource) ? ov.geoSource : (defRaw.geoSource || 'default'),
          isDefault: true
        };
        return { store: hydrated, isDefault: true, defaultRaw: defRaw };
      }
      return null;
    }

    function ensureStoreBaselineCoords(st) {
      if (!st) return null;
      if (typeof st.baselineLat === 'number' && typeof st.baselineLng === 'number' && isFinite(st.baselineLat) && isFinite(st.baselineLng)) {
        return { lat: st.baselineLat, lng: st.baselineLng };
      }
      // Không bao giờ phong tọa độ tự động đoán từ OSM (geoSource === 'osm') làm tọa độ gốc (Baseline)
      if (hasRealCoords(st) && !isAutoGeoSource(st.geoSource)) {
        st.baselineLat = st.lat;
        st.baselineLng = st.lng;
        return { lat: st.baselineLat, lng: st.baselineLng };
      }
      return null;
    }

    function checkSelfGpsBug(st, newCoords, rawInput = '') {
      if (!state.userLocation || !newCoords) return { blocked: false };
      const distFromUserM = calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, newCoords.lat, newCoords.lng) * 1000;
      const decoded = decodeMapsUrlDeep(rawInput);
      const hasPinTag = /!3d-?\d+\.\d+!4d-?\d+\.\d+|!2d-?\d+\.\d+!3d-?\d+\.\d+/.test(decoded);
      const hasAtViewport = /@-?\d+\.\d+,-?\d+\.\d+/.test(decoded);

      if (!hasPinTag && hasAtViewport && distFromUserM < 120) {
        const base = ensureStoreBaselineCoords(st);
        const baseFar = !base || (calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, base.lat, base.lng) * 1000 > 250);
        if (baseFar) {
          return {
            blocked: true,
            distFromUserM: Math.round(distFromUserM),
            message: `URL bạn dán chỉ mới chứa tâm màn hình (@lat,lng) trùng ngay vị trí GPS hiện tại của bạn (cách ${Math.round(distFromUserM)} m), chưa có tọa độ ghim quán (!3d...!4d...). Hãy chạm vào ghim đỏ của quán trên Google Maps rồi copy lại.`
          };
        }
      }

      if (distFromUserM >= 80) return { blocked: false, distFromUserM };
      const base = ensureStoreBaselineCoords(st);
      if (base) {
        const baseFromUserM = calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, base.lat, base.lng) * 1000;
        if (baseFromUserM <= 250) {
          return { blocked: false, distFromUserM };
        }
      }
      return {
        blocked: true,
        distFromUserM: Math.round(distFromUserM),
        message: `Tọa độ bạn dán (${newCoords.lat.toFixed(5)}, ${newCoords.lng.toFixed(5)}) chỉ cách vị trí GPS hiện tại của bạn ${Math.round(distFromUserM)} m — đây là tọa độ nơi bạn đang đứng (do copy nhầm URL trước khi chạm vào ghim quán trên Google Maps). Hệ thống đã chặn ghi đè để tránh lỗi 0.0 km.`
      };
    }

    function applyManualCoordsToStore(storeId, coords, sourceLabel = 'manual', bypassSelfGpsCheck = false, rawInput = '') {
      const found = findEditableStoreById(storeId);
      if (!found || !coords) return false;
      const st = found.store;
      ensureStoreBaselineCoords(st);
      if (!bypassSelfGpsCheck) {
        const gpsCheck = checkSelfGpsBug(st, coords, rawInput);
        if (gpsCheck.blocked) {
          opsLog('warn', 'LINK', 'Chặn lưu nhầm GPS người dùng (0.0km bug)', `quan=${st.name} distUser=${gpsCheck.distFromUserM}m`);
          showBanner('error', '🛑 Đã chặn tọa độ trùng vị trí GPS của bạn!', gpsCheck.message);
          window.alert(`🛑 CHẶN GHI ĐÈ TỌA ĐỘ TRÙNG VỊ TRÍ CỦA BẠN\n\nQuán: ${st.name}\n${gpsCheck.message}\n\nCách lấy đúng tọa độ quán trên Google Maps:\n1. Mở quán trên Chrome, chạm đúng vào biểu tượng/ghim đỏ của quán (để hiện thẻ thông tin quán ở dưới cùng).\n2. Kiểm tra trên URL có đoạn !3d10.xxx!4d106.xxx rồi mới copy.`);
          return false;
        }
      }

      if (found.isDefault) {
        const defRaw = found.defaultRaw;
        if (!state.coordOverrides || typeof state.coordOverrides !== 'object') state.coordOverrides = {};
        state.coordOverrides[storeId] = {
          lat: coords.lat,
          lng: coords.lng,
          baselineLat: getDefaultRawBaseline(defRaw).lat,
          baselineLng: getDefaultRawBaseline(defRaw).lng,
          geoSource: sourceLabel,
          updatedAtMs: Date.now()
        };
        safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
      } else {
        st.lat = coords.lat;
        st.lng = coords.lng;
        st.geoSource = sourceLabel;
        st.geoAddr = st.address;
        st.updatedAtMs = Date.now();
        delete st.coordSuspect;
        delete st.geoTry;
        safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      }

      if (state.manualFlaggedCoords && state.manualFlaggedCoords[storeId]) {
        delete state.manualFlaggedCoords[storeId];
        safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
      }
      if (state.verifiedCoords && state.verifiedCoords[storeId]) {
        state.verifiedCoords[storeId] = {
          ...state.verifiedCoords[storeId],
          lat: coords.lat,
          lng: coords.lng,
          verifiedAtMs: Date.now()
        };
        safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
      }
      if (roadCache && roadCache.map) {
        delete roadCache.map[storeId];
        if (roadCache.tried && typeof roadCache.tried.delete === 'function') roadCache.tried.delete(storeId);
      }
      auditStoresAgainstHomePin(false);
      renderStoreList();
      updateGeoUi();
      return true;
    }

    let overwriteModalStoreId = null;
    let overwriteMapType = 'm'; // 'm' = road map, 'k' = satellite
    let overwriteActivePreviewCoords = null;

    function formatDeltaDistance(meters) {
      if (!Number.isFinite(meters)) return '';
      return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`;
    }

    function updateOverwriteLiveMap(lat, lng, labelText, subHintText) {
      const frame = document.getElementById('owLiveMapFrame');
      const labelEl = document.getElementById('owLiveMapLabel');
      const subEl = document.getElementById('owLiveMapSubHint');
      const extEl = document.getElementById('owLiveMapExternalPin');
      if (labelEl && labelText) labelEl.textContent = labelText;
      if (subEl && subHintText) subEl.textContent = subHintText;
      if (typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng)) {
        overwriteActivePreviewCoords = { lat, lng };
        const q = `${lat.toFixed(6)},${lng.toFixed(6)}`;
        if (frame) {
          frame.src = `https://maps.google.com/maps?q=${encodeURIComponent(q)}&t=${overwriteMapType}&z=17&ie=UTF8&iwloc=&output=embed`;
        }
        if (extEl) {
          extEl.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
        }
        updateOverwriteUserCompareBox(overwriteActivePreviewCoords);
      }
    }

    function setOverwriteMapType(mapType) {
      overwriteMapType = mapType === 'k' ? 'k' : 'm';
      const roadBtn = document.getElementById('owMapTypeRoadBtn');
      const satBtn = document.getElementById('owMapTypeSatBtn');
      if (roadBtn) roadBtn.className = `px-2 py-0.5 rounded font-bold ${overwriteMapType === 'm' ? 'bg-hl-brown text-white' : 'text-hl-brown hover:bg-hl-brown/10'}`;
      if (satBtn) satBtn.className = `px-2 py-0.5 rounded font-bold ${overwriteMapType === 'k' ? 'bg-hl-brown text-white' : 'text-hl-brown hover:bg-hl-brown/10'}`;
      if (overwriteActivePreviewCoords) {
        updateOverwriteLiveMap(overwriteActivePreviewCoords.lat, overwriteActivePreviewCoords.lng);
      }
    }

    function openOverwriteCoordsModal(storeId) {
      const found = findEditableStoreById(storeId);
      if (!found) {
        showToast('Không tìm thấy thông tin quán để chỉnh tọa độ.');
        return;
      }
      const st = found.store;
      overwriteModalStoreId = st.id;
      const base = ensureStoreBaselineCoords(st);
      const customName = (state.nameOverrides && state.nameOverrides[st.id]) || st.name;

      document.getElementById('owStoreTitle').textContent = customName;
      document.getElementById('owStoreAddr').textContent = st.address;
      const kindBadge = document.getElementById('owStoreKindBadge');
      if (kindBadge) {
        kindBadge.textContent = found.isDefault ? 'Quán mặc định' : 'Quán tự thêm';
        kindBadge.className = found.isDefault
          ? 'text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 border border-sky-200'
          : 'text-[10px] font-bold px-2 py-0.5 rounded-md bg-hl-sand text-hl-brown';
      }

      const baseLabel = document.getElementById('owBaselineLabel');
      if (baseLabel) {
        baseLabel.textContent = isAutoGeoSource(st.geoSource) ? 'Tọa độ gốc (Chưa có — OSM tự đoán)' : 'Tọa độ gốc (Baseline)';
      }
      document.getElementById('owBaselineCoords').textContent = base ? `${base.lat.toFixed(5)}, ${base.lng.toFixed(5)}` : 'Chưa xác thực';
      document.getElementById('owCurrentCoords').textContent = hasRealCoords(st)
        ? `${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}${isAutoGeoSource(st.geoSource) ? ' (OSM)' : ''}`
        : 'Chưa có';

      const openMapsBtn = document.getElementById('owOpenGmapsBtn');
      if (openMapsBtn) {
        openMapsBtn.href = buildOpenMapsPlaceSearchUrl(st);
      }

      if (hasRealCoords(st)) {
        updateOverwriteLiveMap(
          st.lat,
          st.lng,
          `🗺️ Map Live vị trí đang lưu (${st.lat.toFixed(5)}, ${st.lng.toFixed(5)})`,
          isAutoGeoSource(st.geoSource)
            ? '⚠️ Vị trí này do máy tự đoán (OSM), hãy kiểm tra trên bản đồ và dán link chuẩn nếu lệch.'
            : 'Đang hiển thị ghim hiện tại trên bản đồ thực tế.'
        );
      }

      document.getElementById('owCoordsInput').value = '';
      const restoreBtn = document.getElementById('btnRestoreBaselineModal');
      if (restoreBtn) restoreBtn.disabled = !base;
      const isVer = isStoreCoordVerified(st.id);
      const btnOwVer = document.getElementById('btnOwVerifyCoord');
      const btnOwUnver = document.getElementById('btnOwUnverifyCoord');
      if (btnOwVer) btnOwVer.classList.toggle('hidden', isVer);
      if (btnOwUnver) btnOwUnver.classList.toggle('hidden', !isVer);
      refreshOverwritePreview();
      document.getElementById('overwriteCoordsModal').classList.remove('hidden');
    }

    async function pasteIntoOverwriteModal(autoSave = false) {
      try {
        const text = await navigator.clipboard.readText();
        if (!text || !text.trim()) {
          showToast('Clipboard đang trống — hãy copy link trên Google Maps trước.');
          return;
        }
        document.getElementById('owCoordsInput').value = text.trim();
        refreshOverwritePreview();
        if (autoSave) {
          const diag = diagnoseMapsInput(text.trim());
          if (diag.ok) {
            confirmOverwriteCoordsModal();
          } else {
            showToast('Đã dán link nhưng chưa có tọa độ hợp lệ — xem hướng dẫn bên dưới.');
          }
        }
      } catch (e) {
        showToast('Trình duyệt chặn đọc Clipboard tự động — hãy nhấn giữ vào ô nhập và chọn Dán.');
      }
    }

    function refreshOverwritePreview() {
      const found = findEditableStoreById(overwriteModalStoreId);
      const box = document.getElementById('owPreviewBox');
      const statusEl = document.getElementById('owPreviewStatus');
      const deltaEl = document.getElementById('owPreviewDelta');
      if (!found || !box || !statusEl || !deltaEl) return;
      const st = found.store;

      const raw = document.getElementById('owCoordsInput').value.trim();
      if (!raw) {
        box.className = 'bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 space-y-1';
        statusEl.textContent = '1. Bấm "Mở quán trên Maps" → 2. Chạm đúng ghim quán & copy link → 3. Bấm "Dán & Lưu 1 chạm".';
        deltaEl.textContent = 'Ưu tiên trích xuất tọa độ ghim thực (!3d...!4d...) trước tọa độ tâm màn hình (@lat,lng).';
        if (hasRealCoords(st)) {
          updateOverwriteLiveMap(
            st.lat,
            st.lng,
            `🗺️ Map Live vị trí đang lưu (${st.lat.toFixed(5)}, ${st.lng.toFixed(5)})`,
            isAutoGeoSource(st.geoSource)
              ? '⚠️ Vị trí này do máy tự đoán (OSM), hãy đối chiếu bản đồ phía trên.'
              : 'Đang hiển thị ghim hiện tại của quán trên bản đồ thực tế.'
          );
        }
        return;
      }

      const diag = diagnoseMapsInput(raw);
      if (!diag.ok) {
        box.className = 'bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-900 space-y-1';
        statusEl.textContent = '⚠️ ' + diag.message;
        deltaEl.textContent = '';
        return;
      }

      // Cập nhật ngay bản đồ Map Live sang tọa độ mới để kiểm tra bằng mắt
      updateOverwriteLiveMap(
        diag.coords.lat,
        diag.coords.lng,
        `🆕 Xem trước vị trí mới (${diag.coords.lat.toFixed(5)}, ${diag.coords.lng.toFixed(5)})`,
        'Kiểm tra ghim trên bản đồ phía trên có đúng mặt tiền quán chưa trước khi bấm Lưu.'
      );

      const gpsCheck = checkSelfGpsBug(st, diag.coords, raw);
      if (gpsCheck.blocked) {
        box.className = 'bg-red-50 border border-red-300 rounded-xl p-3 text-xs text-red-900 space-y-1';
        statusEl.textContent = '🛑 Cảnh báo lưu nhầm GPS của bạn!';
        deltaEl.textContent = gpsCheck.message;
        return;
      }

      const base = ensureStoreBaselineCoords(st);
      const decoded = decodeMapsUrlDeep(raw);
      const hasPinTag = /!3d-?\d+\.\d+!4d-?\d+\.\d+|!2d-?\d+\.\d+!3d-?\d+\.\d+/.test(decoded);
      const sourceNote = hasPinTag ? ' (tọa độ ghim !3d!4d chuẩn)' : ' (tọa độ @lat,lng)';

      const dupWarn = findDuplicateStoreAtCoords(st.id, diag.coords);
      const userDistStr = (state.userLocation && typeof state.userLocation.lat === 'number')
        ? ` • Cách bạn hiện tại: ~${calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, diag.coords.lat, diag.coords.lng).toFixed(1)} km (đường chim bay)`
        : '';

      if (dupWarn) {
        box.className = 'bg-red-50 border border-red-300 rounded-xl p-3 text-xs text-red-900 space-y-1';
        statusEl.textContent = `⚠️ Cảnh báo: Tọa độ này trùng khít với quán "${dupWarn.name}" (cách ${dupWarn.distM}m)!`;
        deltaEl.textContent = `Có thể bạn đang dán nhầm link cũ của "${dupWarn.name}" trong clipboard. Hãy copy lại link mới của "${st.name}".`;
      } else if (base) {
        const diffM = calculateDistanceKm(base.lat, base.lng, diag.coords.lat, diag.coords.lng) * 1000;
        const hint = diffM <= 150
          ? `Tinh chỉnh ghim gần vị trí gốc (lệch ${formatDeltaDistance(diffM)}).`
          : `Hiệu chỉnh vị trí mới lệch ${formatDeltaDistance(diffM)} so với tọa độ gốc.`;
        box.className = diffM > 500
          ? 'bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 space-y-1'
          : 'bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 space-y-1';
        statusEl.textContent = `✓ Tọa độ hợp lệ: ${diag.coords.lat.toFixed(5)}, ${diag.coords.lng.toFixed(5)}${sourceNote}`;
        deltaEl.textContent = hint + userDistStr + (diag.warning ? ` • ${diag.warning}` : '');
      } else {
        box.className = 'bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 space-y-1';
        statusEl.textContent = `✓ Tọa độ hợp lệ: ${diag.coords.lat.toFixed(5)}, ${diag.coords.lng.toFixed(5)}${sourceNote}`;
        deltaEl.textContent = (diag.warning || 'Sẽ lưu làm tọa độ gốc (baseline) xác thực cho quán này.') + userDistStr;
      }
    }

    function findDuplicateStoreAtCoords(targetStoreId, coords) {
      if (!coords) return null;
      const all = getAllBaseStores();
      for (const s of all) {
        if (s.id === targetStoreId || !hasRealCoords(s)) continue;
        const distM = calculateDistanceKm(s.lat, s.lng, coords.lat, coords.lng) * 1000;
        if (distM < 15) {
          const nm = (state.nameOverrides && state.nameOverrides[s.id]) || s.name;
          return { store: s, name: nm, distM: Math.round(distM) };
        }
      }
      return null;
    }

    async function autoLookupCoordsForOverwriteModal() {
      const found = findEditableStoreById(overwriteModalStoreId);
      const statusEl = document.getElementById('owPreviewStatus');
      const deltaEl = document.getElementById('owPreviewDelta');
      const box = document.getElementById('owPreviewBox');
      const btn = document.getElementById('owAutoLookupBtn');
      if (!found || !statusEl) return;

      const st = found.store;
      const customName = (state.nameOverrides && state.nameOverrides[st.id]) || st.name;
      if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang dò...'; }
      if (box) box.className = 'bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 space-y-1';
      statusEl.textContent = '⏳ Đang tìm tọa độ chính xác theo Tên quán & Địa chỉ...';
      if (deltaEl) deltaEl.textContent = '';

      const cleanAddr = String(st.address || '')
        .replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/gi, '')
        .replace(/,?\s*Việt Nam/gi, '')
        .trim();

      const queries = [`${customName}, ${cleanAddr}`, cleanAddr];
      let foundCoord = null;
      let foundLabel = '';

      for (const q of queries) {
        try {
          const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=10.78&lon=106.62&limit=3`;
          const res = await fetch(url);
          const data = await res.json();
          if (data && Array.isArray(data.features)) {
            for (const f of data.features) {
              const coordsArr = f.geometry && f.geometry.coordinates;
              if (Array.isArray(coordsArr) && coordsArr.length >= 2) {
                const lng = Number(coordsArr[0]), lat = Number(coordsArr[1]);
                if (lat > 10.3 && lat < 11.3 && lng > 106.2 && lng < 107.2) {
                  foundCoord = { lat, lng };
                  foundLabel = [f.properties && f.properties.name, f.properties && f.properties.street, f.properties && f.properties.district].filter(Boolean).join(', ');
                  break;
                }
              }
            }
          }
          if (foundCoord) break;
        } catch (e) {}
      }

      if (btn) { btn.disabled = false; btn.textContent = '🔍 Tự dò tọa độ'; }

      if (foundCoord) {
        const inp = document.getElementById('owCoordsInput');
        if (inp) inp.value = `${foundCoord.lat.toFixed(6)}, ${foundCoord.lng.toFixed(6)}`;
        refreshOverwritePreview();
        if (deltaEl && foundLabel) {
          deltaEl.textContent += ` • Khớp điểm: ${foundLabel}`;
        }
        opsLog('info', 'LINK', 'Tự dò tọa độ thành công', `quan=${customName} lat=${foundCoord.lat.toFixed(5)} lng=${foundCoord.lng.toFixed(5)}`);
      } else {
        if (box) box.className = 'bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 space-y-1';
        statusEl.textContent = '⚠️ Chưa tự tìm thấy số nhà này. Hãy bấm "🗺️ Mở Maps" → chạm giữ 1 giây đúng vị trí quán để thả ghim đỏ → copy tọa độ/link dán vào đây.';
      }
    }

    function confirmOverwriteCoordsModal() {
      const found = findEditableStoreById(overwriteModalStoreId);
      if (!found) return;
      const st = found.store;
      const raw = document.getElementById('owCoordsInput').value.trim();
      const diag = diagnoseMapsInput(raw);
      if (!diag.ok) {
        opsLog('warn', 'LINK', 'URL/tọa độ không hợp lệ khi Dán đè', `quan=${st.name} ly_do=${diag.reason}`);
        refreshOverwritePreview();
        return;
      }
      const dupStore = findDuplicateStoreAtCoords(st.id, diag.coords);
      if (dupStore) {
        const proceed = window.confirm(`⚠️ CẢNH BÁO TRÙNG TỌA ĐỘ QUÁN KHÁC\n\nTọa độ bạn vừa dán (${diag.coords.lat.toFixed(5)}, ${diag.coords.lng.toFixed(5)}) trùng khít với quán "${dupStore.name}" (cách ${dupStore.distM}m) — có thể do bạn chưa copy link mới mà dán nhầm link cũ trong bộ nhớ tạm.\n\nBạn vẫn chắc chắn muốn lưu tọa độ này cho "${st.name}" chứ?`);
        if (!proceed) {
          opsLog('warn', 'LINK', 'Hủy lưu do trùng tọa độ quán khác', `quan=${st.name} trung=${dupStore.name}`);
          return;
        }
      }
      const isStandingMatch = Boolean(owStandingOverrideCoords && Math.abs(owStandingOverrideCoords.lat - diag.coords.lat) < 1e-5 && Math.abs(owStandingOverrideCoords.lng - diag.coords.lng) < 1e-5);
      const ok = applyManualCoordsToStore(st.id, diag.coords, isStandingMatch ? 'manual' : 'open_maps', isStandingMatch, raw);
      owStandingOverrideCoords = null;
      if (!ok) return;
      // Tự động xác thực luôn tọa độ mới vừa lưu & đóng cửa sổ để không phải mở lại
      verifyStoreCoord(null, st.id, true);
      opsLog('info', 'LINK', 'Lưu tọa độ mới + Tự động xác thực', `quan=${st.name} macDinh=${found.isDefault} lat=${diag.coords.lat.toFixed(5)} lng=${diag.coords.lng.toFixed(5)}`);
      closeModal('overwriteCoordsModal');
      showToast(`✓ Đã lưu tọa độ mới (${diag.coords.lat.toFixed(4)}, ${diag.coords.lng.toFixed(4)}) & tự động xác thực!`);
    }

    function restoreBaselineCoordsForModal() {
      const found = findEditableStoreById(overwriteModalStoreId);
      if (!found) return;
      const st = found.store;
      const base = ensureStoreBaselineCoords(st);
      if (!base) {
        showToast('Quán này chưa có tọa độ gốc để khôi phục.');
        return;
      }
      if (found.isDefault) {
        if (state.coordOverrides && state.coordOverrides[st.id]) {
          delete state.coordOverrides[st.id];
          safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
        }
      } else {
        st.lat = base.lat;
        st.lng = base.lng;
        st.geoSource = 'manual';
        st.geoAddr = st.address;
        delete st.coordSuspect;
        delete st.geoTry;
        safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      }
      if (roadCache && roadCache.map) {
        delete roadCache.map[st.id];
        if (roadCache.tried && typeof roadCache.tried.delete === 'function') roadCache.tried.delete(st.id);
      }
      renderStoreList();
      updateGeoUi();
      closeModal('overwriteCoordsModal');
      opsLog('info', 'LINK', 'Khôi phục tọa độ gốc', `quan=${st.name} lat=${base.lat.toFixed(5)} lng=${base.lng.toFixed(5)}`);
      showToast(`Đã khôi phục tọa độ gốc (${base.lat.toFixed(4)}, ${base.lng.toFixed(4)})!`);
    }

    function promptSetStoreCoords(storeId) {
      openOverwriteCoordsModal(storeId);
    }
    // ---- Định vị quán theo địa chỉ (OpenStreetMap / Nominatim) ----
    const GEO_ALGO_VERSION = 3; // tăng số này khi cải tiến thuật toán => quán từng thất bại sẽ được thử lại tự động 1 lần
    let geocodeState = { running: false, cancel: false, tried: new Set(), avgSec: 2.0, run: null, last: null };
    const geoSleep = ms => new Promise(r => setTimeout(r, ms));
    function fmtDuration(sec) {
      sec = Math.max(0, Math.round(sec));
      if (sec < 60) return `${sec} giây`;
      const m = Math.floor(sec / 60), r = sec % 60;
      return r ? `${m} phút ${r} giây` : `${m} phút`;
    }
    // Làm sạch địa chỉ kiểu Google: bỏ Plus Code (QHWC+F3J), bỏ tên quán đứng đầu, bỏ phần sau dấu "/", gộp "827, Âu Cơ" => "827 Âu Cơ"
    function cleanAddressParts(store) {
      let a = String(store.address || '');
      a = a.replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/gi, '')
           .replace(/\b\d{5,6}\b/g, '').replace(/Việt Nam/gi, '').replace(/(^|[\s,])Đ\.\s*/g, '$1Đường ');
      let parts = a.split(',').map(x => x.replace(/\s+/g, ' ').trim()).map(x => /^\D[^\/]*\//.test(x) ? x.split('/')[0].trim() : x).filter(Boolean);
      const brandRe = /(coffee|cafe|café|cà phê|highland|katinat|phúc long|trung nguyên|nova|viva|phoenix|league|xưởng|rich lab|plaint)/i;
      if (parts.length > 1 && brandRe.test(parts[0]) && !/^\d/.test(parts[0])) parts.shift();
      if (parts.length > 1 && /^[\d\-]+[A-Za-z]?$/.test(parts[0])) parts.splice(0, 2, parts[0] + ' ' + parts[1]);
      return parts.filter(x => !/^(Hồ Chí Minh|TP\.? ?HCM|HCM)$/i.test(x));
    }
    function buildGeocodeQueries(store) {
      const p = cleanAddressParts(store), qs = [];
      // Cách hỏi 0: giữ nguyên tên quán + địa chỉ (chỉ bỏ Plus Code/mã bưu chính) để OpenStreetMap tìm theo tên địa điểm
      const orig = String(store.address || '').replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b,?/gi, '').replace(/\b\d{5,6}\b/g, '').replace(/,?\s*Việt Nam/gi, '').replace(/(^|[\s,])Đ\.\s*/g, '$1Đường ').replace(/\s+/g, ' ').trim();
      if (orig) qs.push(orig);
      if (p.length) {
        qs.push(p.join(', ') + ', Hồ Chí Minh');
        qs.push(p.slice(0, 2).join(', ') + ', Hồ Chí Minh');
        const noNum = p[0].replace(/^[\d\-A-Za-z]{1,8}\s+/, '');
        if (noNum && noNum !== p[0]) qs.push(noNum + (p[1] ? ', ' + p[1] : '') + ', Hồ Chí Minh');
      }
      return Array.from(new Set(qs)).slice(0, 4);
    }
    async function nominatimSearch(q) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&accept-language=vi&q=' + encodeURIComponent(q));
          if (res.status === 429 || res.status === 403) { opsLog('warn', 'GEO', 'Nominatim giới hạn tốc độ, chờ 6 giây', 'http=' + res.status); await geoSleep(6000); continue; }
          const arr = await res.json();
          await geoSleep(1100); // Nominatim: tối đa 1 yêu cầu/giây
          return { net: true, item: Array.isArray(arr) ? arr[0] : null };
        } catch (e) { await geoSleep(1100); return { net: false, err: String(e && e.message || e) }; }
      }
      return { net: false, err: 'bị giới hạn' };
    }
    const GEO_REJECT_TYPES = new Set(['city', 'state', 'county', 'country', 'province', 'region', 'municipality', 'town', 'administrative']);
    const GEO_AREA_TYPES = new Set(['suburb', 'quarter', 'neighbourhood', 'city_district', 'district', 'village', 'hamlet', 'borough', 'ward', 'locality']);
    function pendingGeoStores(force) {
      const cc = getCoordCounts();
      return (state.customStores || []).filter(s => isCoordSuspicious(s, cc) && String(s.address || '').trim()
        && (force || (!geocodeState.tried.has(s.id) && !(s.geoTry && s.geoTry.v === GEO_ALGO_VERSION && s.geoTry.n >= 1))));
    }
    function saveCustomStoresNow() { safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores); }
    async function geocodePendingStores(force = false) {
      if (geocodeState.running || typeof fetch !== 'function') return;
      const pending = pendingGeoStores(force);
      if (!pending.length) { updateGeoUi(); if (force) showToast('Không có quán nào cần định vị lại.'); return; }
      const gs = geocodeState;
      gs.running = true; gs.cancel = false;
      const run = gs.run = { total: pending.length, done: 0, ok: 0, area: 0, fail: 0, startMs: Date.now() };
      opsLog('info', 'GEO', 'Bắt đầu định vị theo địa chỉ', `soquan=${pending.length} dukien=${fmtDuration(pending.length * gs.avgSec)} thuattoan=v${GEO_ALGO_VERSION}`);
      showToast(`Đang định vị ${pending.length} quán — dự kiến ≈ ${fmtDuration(pending.length * gs.avgSec)}. Theo dõi tiến độ ở tab Cài đặt.`);
      updateGeoUi();
      let sinceSave = 0, netFailRun = 0;
      for (const st of pending) {
        if (gs.cancel) break;
        gs.tried.add(st.id);
        let best = null, bestFine = false, gotReply = false;
        for (const q of buildGeocodeQueries(st)) {
          const r = await nominatimSearch(q);
          if (r.net) gotReply = true;
          const it = r.item;
          if (!it) continue;
          const lat = parseFloat(it.lat), lng = parseFloat(it.lon), at = String(it.addresstype || it.category || '');
          if (!(lat > 10.3 && lat < 11.3 && lng > 106.2 && lng < 107.2)) continue; // chỉ nhận vùng TP.HCM mở rộng
          if (GEO_REJECT_TYPES.has(at)) continue;
          if (GEO_AREA_TYPES.has(at)) { if (!best) best = { lat, lng, area: true }; continue; }
          best = { lat, lng, area: false }; bestFine = true; break;
        }
        netFailRun = gotReply ? 0 : netFailRun + 1;
        if (best) {
          st.lat = best.lat; st.lng = best.lng; st.geoSource = 'osm'; st.geoPrecision = best.area ? 'area' : 'street'; st.geoAddr = st.address; st.geoV = GEO_ALGO_VERSION;
          delete st.coordSuspect; delete st.geoTry; run.ok++; if (best.area) run.area++; sinceSave++;
        } else {
          st.geoTry = { v: GEO_ALGO_VERSION, n: ((st.geoTry && st.geoTry.v === GEO_ALGO_VERSION) ? st.geoTry.n : 0) + 1 };
          if (hasRealCoords(st)) st.coordSuspect = true;
          run.fail++; sinceSave++;
        }
        run.done++;
        if (run.done >= 3) gs.avgSec = (Date.now() - run.startMs) / 1000 / run.done;
        opsLog(best ? 'info' : 'warn', 'GEO', best ? (best.area ? 'Định vị mức khu vực (kém chính xác)' : 'Định vị được') : 'Không định vị được', `${st.name} | ${String(st.address || '').slice(0, 60)}`);
        updateGeoUi();
        if (sinceSave >= 3) { saveCustomStoresNow(); sinceSave = 0; renderStoreList(); }
        if (netFailRun >= 5) { opsLog('warn', 'GEO', 'Dừng vì mất kết nối liên tiếp', `da xu ly ${run.done}/${run.total}`); showToast('Mất kết nối mạng, đã dừng định vị. Bấm lại khi có mạng.'); break; }
      }
      if (sinceSave > 0) saveCustomStoresNow();
      gs.running = false;
      run.endMs = Date.now(); gs.last = run;
      opsLog('info', 'GEO', gs.cancel ? 'Đã dừng định vị' : 'Kết thúc định vị', `duoc=${run.ok}/${run.total} (khuvuc=${run.area}) thatbai=${run.fail} mat=${fmtDuration((run.endMs - run.startMs) / 1000)}`);
      renderStoreList(); updateGeoUi();
      showToast(`Định vị xong: được ${run.ok}/${run.total} quán, chưa được ${run.fail}. Quán chưa được: bấm "Dán link" ở Cài đặt.`);
    }
    // ---- Dán nhiều link Google Maps một lần: tự lấy tọa độ + tự khớp tên quán ----
    function extractPlaceNameFromMapsUrl(u) {
      const m = String(u).match(/\/maps\/place\/([^\/@?]+)/);
      if (!m) return '';
      try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1].replace(/\+/g, ' '); }
    }
    function nameTokens(x) { return Array.from(new Set(normalizeVietnamese(String(x)).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean))); }
    function nameSimilarity(a, b) {
      const A = nameTokens(a), B = nameTokens(b); if (!A.length || !B.length) return 0;
      const setB = new Set(B); const inter = A.filter(t => setB.has(t)).length;
      return 2 * inter / (A.length + B.length);
    }
    function applyBulkMapsLinks() {
      const ta = document.getElementById('geoBulkInput'), out = document.getElementById('geoBulkResult');
      const rawLines = String(ta ? ta.value : '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (!rawLines.length) {
        if (out) out.innerHTML = '<span class="text-amber-900 font-semibold">⚠️ Chưa có dữ liệu. Hãy dán các URL Google Maps đầy đủ (mỗi link một dòng).</span>';
        return;
      }
      const stores = getAllBaseStores();
      let ok = 0;
      const invalidLines = [], noMatch = [], ambiguous = [], blockedGps = [], outOfAreaWarnings = [];

      rawLines.forEach((line, idx) => {
        const diag = diagnoseMapsInput(line);
        if (!diag.ok) {
          invalidLines.push(`Dòng ${idx + 1}: ${diag.message}`);
          return;
        }
        const nm = extractPlaceNameFromMapsUrl(line);
        let targetStore = null;

        if (nm) {
          const scored = stores.map(st => ({ st, sc: nameSimilarity(st.name, nm) + (isCoordSuspicious(st, getCoordCounts()) ? 0.02 : 0) })).sort((a, b) => b.sc - a.sc);
          const best = scored[0], second = scored[1];
          if (!best || best.sc < 0.6) {
            noMatch.push(`${nm.slice(0, 45)} (độ khớp cao nhất: ${best ? Math.round(best.sc * 100) : 0}%)`);
            return;
          }
          if (second && best.sc - second.sc < 0.05) {
            ambiguous.push(`${nm.slice(0, 45)} (khớp gần giống cả "${best.st.name}" và "${second.st.name}")`);
            return;
          }
          targetStore = best.st;
        } else {
          // Link Android không có /maps/place/<Name>/ -> khớp theo quán gần nhất <= 1.2 km quanh tọa độ gốc (baseline)
          const nearby = stores
            .map(st => {
              const base = ensureStoreBaselineCoords(st);
              const km = base ? calculateDistanceKm(base.lat, base.lng, diag.coords.lat, diag.coords.lng) : 9999;
              return { st, km };
            })
            .filter(x => x.km <= 1.2)
            .sort((a, b) => a.km - b.km);
          if (!nearby.length) {
            noMatch.push(`Dòng ${idx + 1} (link không có tên quán và không có quán nào trong bán kính 1.2 km quanh tọa độ dán vào)`);
            return;
          }
          if (nearby.length > 1 && (nearby[1].km - nearby[0].km) < 0.08) {
            ambiguous.push(`Dòng ${idx + 1} (gần cả "${nearby[0].st.name}" và "${nearby[1].st.name}" trong 80 m)`);
            return;
          }
          targetStore = nearby[0].st;
        }

        ensureStoreBaselineCoords(targetStore);
        const gpsCheck = checkSelfGpsBug(targetStore, diag.coords);
        if (gpsCheck.blocked) {
          blockedGps.push(`Dòng ${idx + 1} (${targetStore.name}): trùng vị trí GPS của bạn (${gpsCheck.distFromUserM} m)`);
          return;
        }

        if (!applyManualCoordsToStore(targetStore.id, diag.coords, 'open_maps', true, line)) return;
        ok++;
        if (diag.warning) outOfAreaWarnings.push(`${targetStore.name}: ${diag.warning}`);
      });

      if (ok) { saveCustomStoresNow(); renderStoreList(); }
      opsLog('info', 'LINK', 'Dán nhiều link Maps', `dong=${rawLines.length} duoc=${ok} sai_url=${invalidLines.length} chan_gps=${blockedGps.length} khongkhop=${noMatch.length} matdinh=${ambiguous.length}`);
      updateGeoUi();

      const parts = [`Đã gán vị trí cho <b>${ok}</b>/${rawLines.length} dòng.`];
      if (blockedGps.length) parts.push(`<div class="mt-1 text-red-800 font-semibold">🛑 Chặn lưu nhầm GPS của bạn (${blockedGps.length}):<br>• ${blockedGps.map(escapeHTML).join('<br>• ')}</div>`);
      if (invalidLines.length) parts.push(`<div class="mt-1 text-red-800 font-semibold">⚠️ URL/dữ liệu chưa đúng (${invalidLines.length}):<br>• ${invalidLines.map(escapeHTML).join('<br>• ')}</div>`);
      if (noMatch.length) parts.push(`<div class="mt-1 text-amber-900">• Không khớp quán nào: ${noMatch.map(escapeHTML).join('; ')}</div>`);
      if (ambiguous.length) parts.push(`<div class="mt-1 text-amber-900">• Khớp nhiều quán, bỏ qua: ${ambiguous.map(escapeHTML).join('; ')}</div>`);
      if (outOfAreaWarnings.length) parts.push(`<div class="mt-1 text-amber-900">• Cảnh báo tọa độ: ${outOfAreaWarnings.map(escapeHTML).join('; ')}</div>`);
      if (out) out.innerHTML = parts.join('');
      if (ok && ta && !blockedGps.length && !invalidLines.length && !noMatch.length && !ambiguous.length) ta.value = '';
    }
    function stopGeocoding() { geocodeState.cancel = true; showToast('Đang dừng sau quán hiện tại...'); }
    function relocateSuspiciousStores() { geocodeState.tried = new Set(); geocodePendingStores(true); }
    function updateGeoUi() {
      try {
        const gs = geocodeState, est = document.getElementById('geoBtnEst'), box = document.getElementById('geoProgress'), stopBtn = document.getElementById('geoStopBtn'), fl = document.getElementById('geoFailedList');
        const need = pendingGeoStores(true).length;
        if (est) est.textContent = gs.running ? ' — đang chạy...' : (need ? ` (${need} quán ≈ ${fmtDuration(need * gs.avgSec)})` : ' (không có quán cần xử lý)');
        if (stopBtn) stopBtn.classList.toggle('hidden', !gs.running);
        if (box) {
          if (gs.running && gs.run) {
            const r = gs.run, left = (r.total - r.done) * gs.avgSec, pct = Math.round(r.done / r.total * 100);
            box.innerHTML = `<div>Đang định vị <b>${r.done}/${r.total}</b> • được <b>${r.ok}</b>${r.area ? ` (${r.area} mức khu vực)` : ''} • chưa được <b>${r.fail}</b></div><div>Còn khoảng <b>≈ ${fmtDuration(left)}</b> (tốc độ ~${gs.avgSec.toFixed(1)} giây/quán). Hãy để app mở ở màn hình này.</div><div class="h-2 bg-sky-100 rounded-full overflow-hidden mt-1"><div class="h-2 bg-sky-600" style="width:${pct}%"></div></div>`;
          } else if (gs.last) {
            const r = gs.last;
            box.innerHTML = `Lần chạy gần nhất: được <b>${r.ok}/${r.total}</b> quán (mất ${fmtDuration((r.endMs - r.startMs) / 1000)}), chưa được <b>${r.fail}</b>.`;
          } else box.textContent = '';
        }
        if (fl) {
          const bad = gs.running ? [] : pendingGeoStores(true).slice(0, 40);
          fl.innerHTML = bad.length ? `<p class="font-bold mt-2">Quán chưa có vị trí đúng (${need}${need > 40 ? ', hiện 40 quán đầu' : ''}):</p><p class="text-[11px] opacity-80">Bấm "Mở Maps" bằng Chrome, chạm vào địa điểm để thanh địa chỉ có dạng …/@10.8,106.6… (hoặc !3d...!4d...), copy toàn bộ URL rồi bấm "Dán link". Link rút gọn (goo.gl / maps.app.goo.gl) hoặc link tìm kiếm không có tọa độ sẽ bị cảnh báo.</p>` + bad.map(x => `<div class="flex items-center justify-between gap-2 py-1 border-t border-sky-100"><span class="truncate">${escapeHTML(x.name)}</span><span class="shrink-0 flex gap-1"><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.name + ' ' + x.address)}" class="px-2 py-1 rounded-lg bg-white border border-sky-300 text-sky-900 font-bold">Mở Maps</a><button onclick="promptSetStoreCoords('${x.id}')" class="px-2 py-1 rounded-lg bg-sky-700 text-white font-bold">Dán link</button></span></div>`).join('') : '';
        }
      } catch (e) {}
    }

    // ---- Khôi phục phiên khi trình duyệt tải lại trang (ví dụ quay về từ Google Maps) ----
    let pendingRestore = null;
    function saveSessionSnapshot() {
      try {
        window.localStorage.setItem('ct_session_v1', JSON.stringify({ t: Date.now(), loc: state.userLocation, sort: state.sortByDistance, brand: state.selectedBrand, group: state.selectedGroupId, sub: state.selectedSubBrandKey, page: state.currentStorePage, tab: state.activeTab, crowd: state.crowdFilter, visited: !!state.visitedFilter, observed: !!state.observedFilter, y: Math.round(window.scrollY || 0) }));
      } catch (e) {}
    }
    function restoreSessionSnapshot() {
      try {
        const snap = JSON.parse(window.localStorage.getItem('ct_session_v1') || 'null');
        if (!snap || Date.now() - snap.t > 6 * 3600 * 1000) return;
        const fresh = Date.now() - snap.t < 30 * 60 * 1000;
        if (fresh && snap.loc && typeof snap.loc.lat === 'number') { state.userLocation = snap.loc; state.sortByDistance = Boolean(snap.sort); resetRoadCache(); updateHeaderGpsBadge(); }
        if (snap.group && getGroupById(snap.group)) { state.selectedGroupId = snap.group; state.selectedBrand = 'all'; state.selectedSubBrandKey = snap.sub || null; }
        else if (snap.brand) state.selectedBrand = snap.brand;
        if (['all', 'quiet', 'moderate', 'busy', 'pinned'].includes(snap.crowd)) state.crowdFilter = snap.crowd;
        state.visitedFilter = snap.visited === true;
        state.observedFilter = snap.observed === true;
        state.currentStorePage = Math.max(1, snap.page || 1);
        pendingRestore = { tab: snap.tab, y: snap.y };
        opsLog('info', 'PHIEN', 'Khôi phục phiên sau khi tải lại', `tuoi=${Math.round((Date.now() - snap.t) / 1000)}s vitri=${fresh && snap.loc ? 'co' : 'khong'} trang=${snap.page} tab=${snap.tab}`);
      } catch (e) {}
    }
    function applyRestoredView() {
      if (!pendingRestore) return;
      const r = pendingRestore; pendingRestore = null;
      if (r.tab && r.tab !== 'explore' && typeof switchTab === 'function') switchTab(r.tab);
      else if (r.y) setTimeout(() => window.scrollTo(0, r.y), 300);
    }
    window.addEventListener('pagehide', () => { saveSessionSnapshot(); if (geocodeState.running) saveCustomStoresNow(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { saveSessionSnapshot(); if (geocodeState.running) saveCustomStoresNow(); } });
    document.addEventListener('click', ev => { try { if (ev.target.closest && ev.target.closest('a[href*="google.com/maps"]')) saveSessionSnapshot(); } catch (e) {} }, true);

    // ---- Khoảng cách đường đi thực tế sát Google Maps (OSRM + hiệu chỉnh sai số cực thấp) ----
    // Trong nội thành (đường thẳng/trục chính hoặc đi xe máy như trên Google Maps), tỷ lệ thực tế / đường chim bay chỉ ~1.13 - 1.15
    // (thay vì 1.3 khiến 8.1 km chim bay bị đội lên ~10.5 km). Khi có dữ liệu OSRM, lấy tuyến ngắn nhất và hiệu chỉnh sát tuyến xe máy Google Maps.
    const ROAD_FACTOR = 1.14;
    const OSRM_MOTO_SCALE = 1.0; // v52: dùng nguyên quãng đường OSRM, không co lại
    const OSRM_TABLE_URL = 'https://router.project-osrm.org/table/v1/driving/';
    const OSRM_ROUTE_URL = 'https://router.project-osrm.org/route/v1/driving/';
    let roadCache = { map: {}, tried: new Set(), busy: false, failedNotified: false, originKey: '' };
    function roadCoordKey(s) { return `${Number(s.lat).toFixed(5)},${Number(s.lng).toFixed(5)}`; }
    function roadCacheValid(s) { return Boolean(roadCache.keys && roadCache.keys[s.id] === roadCoordKey(s) && typeof roadCache.map[s.id] === 'number'); }
    function setRoadCache(s, km) { roadCache.map[s.id] = km; if (!roadCache.keys) roadCache.keys = {}; roadCache.keys[s.id] = roadCoordKey(s); }
    function resetRoadCache() { roadCache = { map: {}, keys: {}, tried: new Set(), busy: false, failedNotified: false, originKey: state.userLocation ? `${state.userLocation.lat.toFixed(4)},${state.userLocation.lng.toFixed(4)}` : '' }; try { setTimeout(() => { const m = document.getElementById('detailModal'); if (state.activeModalStoreId && m && !m.classList.contains('hidden')) { renderModalDistance(); refreshModalRouteDistance(false); } }, 0); } catch (e) {} }

    function calibrateMapRoadKm(straightKm, rawRoadKm) {
      if (!(typeof rawRoadKm === 'number' && rawRoadKm > 0)) return straightKm * ROAD_FACTOR;
      // v52: lấy đúng quãng đường tuyến NHANH NHẤT của OSRM (giống tuyến Google Maps đề xuất đầu tiên).
      // Bản cũ kẹp trần ở đường chim bay x1.19 nên khi có sông/kênh phải đi vòng vẫn chỉ hiện ~1.7 km.
      return Math.max(straightKm, rawRoadKm * OSRM_MOTO_SCALE);
    }

    async function fetchRoadDistancesFor(storeList) {
      const loc = state.userLocation;
      if (!loc || roadCache.busy || typeof fetch !== 'function') return;
      const todo = storeList.filter(s => !s.distanceUnknown && !roadCacheValid(s) && !roadCache.tried.has(s.id + '@' + roadCoordKey(s))).slice(0, 80);
      if (!todo.length) return;
      const cache = roadCache;
      cache.busy = true;
      todo.forEach(s => cache.tried.add(s.id + '@' + roadCoordKey(s)));
      const coords = [`${loc.lng},${loc.lat}`, ...todo.map(s => `${s.lng},${s.lat}`)].join(';');
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 10000);
      let gotAny = false;
      const t0 = Date.now(); let httpStatus = '-', osrmCode = '-', errMsg = '';
      try {
        const res = await fetch(`${OSRM_TABLE_URL}${coords}?sources=0&annotations=distance`, ctrl ? { signal: ctrl.signal } : undefined);
        httpStatus = res.status;
        const data = await res.json();
        osrmCode = data && data.code;
        if (data && data.code === 'Ok' && data.distances && data.distances[0]) {
          data.distances[0].forEach((m, i) => {
            if (i > 0 && typeof m === 'number' && m > 0) {
              const stObj = todo[i - 1];
              const straight = calculateDistanceKm(loc.lat, loc.lng, stObj.lat, stObj.lng);
              roadCache === cache && setRoadCache(stObj, calibrateMapRoadKm(straight, m / 1000));
              gotAny = true;
            }
          });
        }
      } catch (e) { errMsg = (e && e.name === 'AbortError') ? 'qua han 10s' : String(e && e.message || e); }
      clearTimeout(timer);
      opsLog(gotAny ? 'info' : 'warn', 'OSRM', gotAny ? 'Lấy quãng đường thật sát Maps OK' : 'Không lấy được quãng đường thật', `quan=${todo.length} http=${httpStatus} code=${osrmCode} ${Date.now() - t0}ms ${errMsg}`);
      cache.busy = false;
      if (cache !== roadCache) return; // vị trí đã đổi trong lúc chờ
      if (gotAny) { renderStoreList(); refreshModalDistance(); }
      else if (!cache.failedNotified) { cache.failedNotified = true; showToast('Chưa lấy được quãng đường thực tế, đang hiện ước lượng (~).'); }
    }

    // ==================== v57: MỘT NGUỒN DUY NHẤT CHO SỐ KM ====================
    // Thẻ quán, Kèo vắng, Biểu đồ giờ, Cài đặt & App đều dùng getStoreKmInfo()/fmtKm() => luôn cùng một số.
    const streetCheckCache = {}; // "lat,lng" -> { road, ok: true|false|null }
    function normVi(t) { return String(t || '').toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ,.\/\-]/g, ' ').replace(/\s+/g, ' ').trim(); }
    function extractStreetFromAddress(addr) {
      const n = normVi(addr);
      if (!n) return '';
      let seg = n.split(',')[0].trim();
      seg = seg.replace(/^(so\s+)?[\d\/\-a-z]*\d[\d\/\-a-z]*\s+/, '').replace(/^(duong|d\.|d |street|st\.|pho|quoc lo|ql|tinh lo|tl|dt)\s*/, '').trim();
      if (/^(hem|ngo|ngach|kiet|lo|ap|khu|toa|chung cu|cc|block|tang|ward|phuong|p\.|q\.|quan)\b/.test(seg)) return '';
      return seg.length >= 3 ? seg : '';
    }
    function streetMatches(street, road) {
      const a = normVi(street).replace(/^(duong|d\.)\s*/, ''), b = normVi(road).replace(/^(duong|d\.)\s*/, '');
      if (!a || !b) return null;
      if (a.includes(b) || b.includes(a)) return true;
      const ta = a.split(' ').filter(x => x.length > 1), tb = new Set(b.split(' '));
      if (!ta.length) return null;
      return ta.filter(x => tb.has(x)).length / ta.length >= 0.6;
    }
    function isCoordTrusted(store) {
      const src = store && store.geoSource;
      if (src === 'open_maps' || src === 'manual') return true;
      const v = state.verifiedCoords && state.verifiedCoords[store.id];
      return Boolean(v && !v.bulk && src === 'verified');
    }
    function getStoreKmInfo(store) {
      if (!store || store.distanceKm === null || store.distanceKm === undefined || store.distanceUnknown) return null;
      const sc = streetCheckCache[`${Number(store.lat).toFixed(5)},${Number(store.lng).toFixed(5)}`];
      const streetBad = Boolean(sc && sc.ok === false);
      const auto = isAutoGeoSource(store.geoSource);
      const warn = streetBad || auto || Boolean(isStoreManuallyFlagged(store.id));
      const straight = state.userLocation ? calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, store.lat, store.lng) : null;
      return { km: store.distanceKm, isRoad: Boolean(store.distanceIsRoad), straightKm: straight, streetBad, roadName: sc && sc.road || '', auto, warn, trusted: isCoordTrusted(store) };
    }
    function fmtKm(store, withWarn) {
      const i = getStoreKmInfo(store);
      if (!i) return '';
      return `${i.isRoad ? '' : '~'}${i.km.toFixed(1)} km${withWarn && i.warn ? ' ⚠' : ''}`;
    }
    function originLabel() {
      const u = state.userLocation;
      if (!u) return '';
      if (u.isHomePin) return 'ghim nhà';
      if (u.calibratedAtMs) return 'vị trí đã hiệu chuẩn';
      return `GPS${u.acc ? ' ±' + Math.round(u.acc) + 'm' : ''}`;
    }
    async function checkStoreStreetPlausibility(store) {
      try {
        if (!store || !hasRealCoords(store) || typeof fetch !== 'function') return;
        const key = `${Number(store.lat).toFixed(5)},${Number(store.lng).toFixed(5)}`;
        if (streetCheckCache[key]) return;
        streetCheckCache[key] = { road: '', ok: null, pending: true };
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 8000);
        let road = '';
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=vi&lat=${store.lat}&lon=${store.lng}`, ctrl ? { signal: ctrl.signal } : undefined);
          const d = await res.json();
          road = (d && d.address && (d.address.road || d.address.pedestrian || d.address.residential)) || '';
        } catch (e) {}
        clearTimeout(timer);
        const street = extractStreetFromAddress(store.address);
        const ok = (road && street) ? streetMatches(street, road) : null;
        streetCheckCache[key] = { road, ok };
        if (ok === false) opsLog('warn', 'STREET', 'Tọa độ không khớp tên đường trong địa chỉ', `quan=${store.name} diachi=${street} toado_nam_tren=${road}`);
        if (state.activeModalStoreId === store.id) renderModalDistance();
        renderStoreList();
      } catch (e) {}
    }

    function getAllBaseStores() {
      const customList = Array.isArray(state.customStores) ? state.customStores : [];
      // Quán có cả trong bộ nhớ máy (customStores) lẫn trong data.js: ưu tiên bản trên máy, không hiện trùng
      const customIdSet = new Set(customList.map(s => s && s.id));
      const visibleDefaults = DEFAULT_STORES
        .filter(s => !state.hiddenDefaultStoreIds.includes(s.id) && !customIdSet.has(s.id))
        .map(s0 => {
          // Địa chỉ đã sửa tay (addressOverrides) được áp lên quán mặc định; giữ nguyên tọa độ nếu không phải tọa độ OSM tự đoán
          const addrNew = getAddressOverrideFor(s0.id);
          const s = addrNew
            ? { ...s0, address: addrNew, ...((s0.geoAddr !== undefined && !isAutoGeoSource(s0.geoSource)) ? { geoAddr: addrNew } : {}) }
            : s0;
          const ov = state.coordOverrides && state.coordOverrides[s.id];
          if (ov && typeof ov.lat === 'number' && typeof ov.lng === 'number' && isFinite(ov.lat) && isFinite(ov.lng)) {
            return {
              ...s,
              baselineLat: typeof ov.baselineLat === 'number' ? ov.baselineLat : getDefaultRawBaseline(s).lat,
              baselineLng: typeof ov.baselineLng === 'number' ? ov.baselineLng : getDefaultRawBaseline(s).lng,
              lat: ov.lat,
              lng: ov.lng,
              geoSource: ov.geoSource || 'manual',
              geoAddr: s.address,
              isCoordCustomized: true
            };
          }
          return {
            ...s,
            baselineLat: getDefaultRawBaseline(s).lat,
            baselineLng: getDefaultRawBaseline(s).lng,
            geoSource: s.geoSource || 'default'
          };
        });
      return [...customList, ...visibleDefaults];
    }

    function getEnrichedStores() {
      const canonicalDisplayMap = new Map();
      const coordCounts = getCoordCounts();
      const rawEnriched = getAllBaseStores().map(store => {
        const socketOverride = state.socketOverrides[store.id];
        const customName = state.nameOverrides[store.id];
        const sizeOverride = state.sizeOverrides[store.id];
        const areaOverride = state.areaOverrides[store.id];
        const finalName = (typeof customName === 'string' && customName.trim()) ? customName.trim() : store.name;
        const customBrand = state.brandOverrides[store.id];
        const hasCustomBrand = typeof customBrand === 'string' && customBrand.trim().length > 0;
        const rawBrand = hasCustomBrand ? customBrand.trim() : classifyCoffeeBrand(finalName);
        const brandKey = getBrandCanonicalKey(rawBrand);

        if (!canonicalDisplayMap.has(brandKey) || hasCustomBrand) {
          canonicalDisplayMap.set(brandKey, hasCustomBrand ? rawBrand : formatBrandDisplayTitle(rawBrand));
        }

// Kiểm tra xem tọa độ của quán có hợp lệ không
        const coordsOk = !isCoordSuspicious(store, coordCounts);
        
        // Kiểm tra xem quán này đã được xác thực chuẩn (từ Mở Maps / tay) hay chỉ là máy tự đoán
        const isTrusted = isCoordTrusted(store);

        // Tính khoảng cách đường chim bay (km) từ vị trí của bạn tới quán
        const straightKm = (state.userLocation && coordsOk) 
          ? calculateDistanceKm(state.userLocation.lat, state.userLocation.lng, store.lat, store.lng) 
          : null;
          
        // Lấy khoảng cách đường chạy xe thực tế từ bộ nhớ đệm OSRM (nếu đã tải xong)
        const roadKm = (state.userLocation && coordsOk && roadCacheValid(store)) 
          ? roadCache.map[store.id] 
          : null;
          
        // Nếu chưa có đường chạy xe thực tế, tạm tính bằng đường chim bay nhân hệ số 1.14
        let distance = straightKm === null ? null : (roadKm !== null ? roadKm : straightKm * ROAD_FACTOR);
        const distanceIsRoad = roadKm !== null;

        // [CHỐNG NHẢY TOP SAI] Nếu quán có khoảng cách quá gần (< 0.5 km) 
        // NHƯNG tọa độ lại là đồ tự đoán (chưa xác thực Mở Maps), cộng thêm 0.3km phạt 
        // để nhường vị trí Top 1 cho những quán đã được xác thực chuẩn xác (như Trung Nguyên Legend)
        if (distance !== null && distance < 0.5 && !isTrusted) {
          distance += 0.3; 
        }
// [GIẢI PHÁP 1] Chạy nhận diện thông minh dựa trên dữ liệu thực tế của quán
       // =========================================================================
        // [NÂNG CẤP v67] ÁP DỤNG TỰ ĐỘNG CHO TOÀN BỘ 137 QUÁN
        // - Tự tính lại Mặt bằng + Quy mô cho tất cả quán chưa chỉnh tay
        // =========================================================================
        const finalSocketLevel = socketOverride ? socketOverride.socketLevel : store.socketLevel;
        const finalSocketNote = socketOverride ? socketOverride.socketNote : store.socketNote;
        const finalArea = (typeof areaOverride === 'string' && areaOverride.trim()) ? areaOverride.trim() : store.area;

        const autoProfile = inferSmartStoreProfile({
          name: finalName,
          address: store.address,
          area: finalArea,
          district: store.district,
          storeType: store.storeType,
          socketNote: finalSocketNote,
          socketLevel: finalSocketLevel
        });

        // 1. Mặt bằng: Tự động dùng mặt bằng chuẩn hóa mới nếu mặt bằng cũ ghi chung chung
        const isGenericType = !store.storeType || ['Streetfront', 'Streetfront mặt tiền', 'Cà phê', 'Quán cà phê'].includes(store.storeType.trim());
        const finalStoreType = isGenericType ? autoProfile.storeType : store.storeType;

        // 2. Quy mô & Sức chứa:
        //    - Nếu bạn đã chỉnh tay (lưu trong sizeOverrides) -> Giữ 100% lựa chọn tay của bạn.
        //    - Nếu chưa chỉnh tay -> Tự động cập nhật theo thuật toán mới cho cả 137 quán!
        const hasManualSizeEdit = Boolean(sizeOverride && sizeOverride.sizeCategory);
        const sizeCat = hasManualSizeEdit ? sizeOverride.sizeCategory : autoProfile.sizeCategory;
        const rawCap = hasManualSizeEdit ? sizeOverride.capacityEstimate : autoProfile.capacityEstimate;
        const sizeInfo = getSizeInfo(sizeCat, rawCap);

        return {
          ...store, originalName: store.name, name: finalName, brandKey, rawBrand,
          storeType: finalStoreType,
          area: finalArea,
          originalArea: store.area,
          isAreaCustomized: Boolean(typeof areaOverride === 'string' && areaOverride.trim() && areaOverride.trim() !== store.area),
          isCustom: Boolean(store.isCustom) || state.customStores.some(c => c.id === store.id),
          isNameCustomized: Boolean(customName && customName.trim() && customName.trim() !== store.name),
          isSizeCustomized: hasManualSizeEdit, sizeCategory: sizeCat,
          sizeLabel: sizeInfo.label, sizeShortLabel: sizeInfo.shortLabel, sizeBadgeClass: sizeInfo.badgeClass,
          capacityEstimate: sizeInfo.capacity,
          socketLevel: finalSocketLevel,
          socketNote: finalSocketNote,
          isSocketCustomized: Boolean(socketOverride), distanceKm: distance, distanceIsRoad, distanceUnknown: !coordsOk
        };
      });

      return rawEnriched.map(item => ({
        ...item,
        brand: canonicalDisplayMap.get(item.brandKey) || item.rawBrand
      }));
    }

    // ==================== NHÓM TỰ ĐẶT TÊN (CUSTOM GROUPS) ====================
    // Nhóm tự đặt tên lưu danh sách nhóm thương hiệu liên kết (brandKeys) -> nhóm con bên trong và nhóm thương hiệu bên ngoài
    // là MỘT dữ liệu duy nhất: thêm/sửa/xóa/đổi tên quán ở đâu cũng cập nhật cả hai. Đổi tên nhóm không ảnh hưởng thành viên.
    function newGroupId() {
      return 'grp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    function normalizeGroupList(raw) {
      const out = [];
      const seen = new Set();
      (Array.isArray(raw) ? raw : []).forEach(g => {
        if (!g || typeof g.id !== 'string' || seen.has(g.id)) return;
        const brandKeys = Array.from(new Set((Array.isArray(g.brandKeys) ? g.brandKeys : []).filter(x => typeof x === 'string' && x)));
        // Dữ liệu bản cũ lưu theo ID quán -> giữ lại tạm để migrateLegacyGroups() đổi sang liên kết thương hiệu
        const legacyStoreIds = Array.from(new Set([
          ...(Array.isArray(g.legacyStoreIds) ? g.legacyStoreIds : []),
          ...(Array.isArray(g.storeIds) ? g.storeIds : [])
        ].filter(x => typeof x === 'string')));
        const createdAtMs = Number(g.createdAtMs) || Date.now();
        // (v67) Quán lẻ: chỉ chép đúng quán được chọn vào nhóm, không kéo theo cả nhóm thương hiệu
        const storeMemberIds = Array.from(new Set((Array.isArray(g.storeMemberIds) ? g.storeMemberIds : []).filter(x => typeof x === 'string' && x)));
        seen.add(g.id);
        out.push({
          id: g.id,
          name: String(g.name || 'Nhóm').trim() || 'Nhóm',
          brandKeys,
          storeMemberIds,
          legacyStoreIds,
          createdAtMs,
          updatedAtMs: Number(g.updatedAtMs) || createdAtMs
        });
      });
      return out;
    }

    function mergeCustomGroupLists(existing, incoming, deletedMap) {
      const del = deletedMap || {};
      const map = new Map();
      normalizeGroupList(existing).forEach(g => { if (!del[g.id]) map.set(g.id, g); });
      normalizeGroupList(incoming).forEach(g => {
        if (del[g.id]) return;
        const prev = map.get(g.id);
        if (!prev) { map.set(g.id, g); return; }
        const newer = g.updatedAtMs > prev.updatedAtMs ? g : prev;
        const older = newer === g ? prev : g;
        // Gộp thêm dữ liệu cũ chưa migrate của bản còn lại để không mất quán
        map.set(g.id, { ...newer, legacyStoreIds: Array.from(new Set([...(newer.legacyStoreIds || []), ...((older.brandKeys && older.brandKeys.length) ? [] : (older.legacyStoreIds || []))])) });
      });
      return Array.from(map.values());
    }

    function saveCustomGroups() { safeSaveJSON(STORAGE_KEYS.CUSTOM_GROUPS, state.customGroups); }
    function getGroupById(id) { return state.customGroups.find(g => g.id === id) || null; }

    // Đã bỏ khái niệm "ẩn quán khỏi nhóm thương hiệu": Copy hay Di chuyển đều đồng bộ, nhóm thương hiệu bên ngoài luôn đầy đủ
    function getMovedStoreIdSet() {
      return new Set();
    }

    // Quán thuộc một nhóm thương hiệu (bỏ các quán đã được "di chuyển" sang nhóm tự đặt tên)
    function getBrandGroupStores(brandKey) {
      const moved = getMovedStoreIdSet();
      return getEnrichedStores().filter(s => s.brandKey === brandKey && !moved.has(s.id));
    }

    // Thành viên "hiện có" của nhóm (quán đã xóa/ẩn không được đếm)
    // Thành viên nhóm = toàn bộ quán thuộc các nhóm thương hiệu được liên kết (luôn đồng bộ với bên ngoài)
    function getGroupMemberStores(group, enrichedList) {
      const keys = new Set(group.brandKeys || []);
      const ids = new Set(group.storeMemberIds || []);
      return (enrichedList || getEnrichedStores()).filter(s => keys.has(s.brandKey) || ids.has(s.id));
    }

    // (v67) Quán có thuộc nhóm không: theo cả nhóm thương hiệu liên kết HOẶC theo quán lẻ được chép riêng
    function isStoreInGroup(group, store) {
      if (!group || !store) return false;
      return (group.brandKeys || []).includes(store.brandKey) || (group.storeMemberIds || []).includes(store.id);
    }

    function groupNameExists(name, excludeId = null) {
      const key = normalizeStoreComparisonText(name);
      return state.customGroups.some(g => g.id !== excludeId && normalizeStoreComparisonText(g.name) === key);
    }

    function renderStoreGroupChips(brandKey) {
      const groups = state.customGroups.filter(g => (g.brandKeys || []).includes(brandKey));
      if (!groups.length) return '';
      const shown = groups.slice(0, 2).map(g => `<span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">📁 ${escapeHTML(g.name)}</span>`).join('');
      const more = groups.length > 2 ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200">+${groups.length - 2}</span>` : '';
      return shown + more;
    }

    function updateGroupWidget(show, allStores) {
      const widget = document.getElementById('deleteBrandGroupWidget');
      if (!widget) return;
      widget.classList.toggle('hidden', !show);
      const rmSubBtn = document.getElementById('btnRemoveSubGroup');
      ['btnRemoveSubGroup', 'btnEditSubGroup', 'btnDeleteSubGroup'].forEach(id => { const b = document.getElementById(id); if (b) b.classList.toggle('hidden', !(state.selectedGroupId && state.selectedSubBrandKey)); });
      if (!show) return;
      const label = document.getElementById('groupWidgetLabel');
      if (!label) return;
      if (state.selectedGroupId) {
        const g = getGroupById(state.selectedGroupId);
        const gMembers = g ? getGroupMemberStores(g, allStores) : [];
        const gSubCnt = g ? getGroupSubGroups(g, allStores).length : 0;
        label.textContent = g ? `📁 ${g.name} • ${gSubCnt} nhóm • ${gMembers.length} quán` : '';
      } else {
        const key = getBrandCanonicalKey(state.selectedBrand);
        const moved = getMovedStoreIdSet();
        const cnt = allStores.filter(s => s.brandKey === key && !moved.has(s.id)).length;
        label.textContent = `${state.selectedBrand} • ${cnt} quán`;
      }
    }

    function renderBrandChips() {
      const container = document.getElementById('brandFilterChips');
      if (!container) return;
      const allStores = getEnrichedStores();
      const movedSet = getMovedStoreIdSet();
      const visibleStores = allStores.filter(s => !movedSet.has(s.id));
      const dynamicBrands = Array.from(new Set(visibleStores.map(s => s.brand).filter(Boolean)));

      if (state.selectedGroupId && !getGroupById(state.selectedGroupId)) {
        state.selectedGroupId = null;
        state.deleteGroupDismissedForBrand = null;
      }
      if (state.selectedGroupId) state.selectedBrand = 'all';
      else state.selectedSubBrandKey = null;

      const selectedKey = state.selectedBrand === 'all' ? 'all' : getBrandCanonicalKey(state.selectedBrand);
      const matchedBrand = selectedKey === 'all' ? 'all' : dynamicBrands.find(b => getBrandCanonicalKey(b) === selectedKey);
      if (state.selectedBrand !== 'all' && !matchedBrand) {
        state.selectedBrand = 'all'; state.deleteGroupDismissedForBrand = null;
      } else if (matchedBrand && matchedBrand !== state.selectedBrand) {
        state.selectedBrand = matchedBrand;
      }

      const activeKey = state.selectedGroupId ? ('grp:' + state.selectedGroupId) : state.selectedBrand;
      const showWidget = activeKey !== 'all' && state.deleteGroupDismissedForBrand !== activeKey;
      renderGroupSubChips(allStores);
      updateGroupWidget(showWidget, allStores);

      const baseCls = 'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 select-none ';
      const allActive = state.selectedBrand === 'all' && !state.selectedGroupId;
      const parts = [];
      parts.push(`<button type="button" data-brand-key="all" onclick="selectBrand('all')" class="${baseCls}${allActive ? 'bg-hl-brown text-white shadow-sm' : 'bg-hl-cream text-hl-brown border border-hl-brown/15 hover:bg-hl-sand'}">${escapeHTML(`Tất cả (${allStores.length})`)}</button>`);

      // Nhóm tự đặt tên: nằm ngay sau "Tất cả"
      state.customGroups.forEach(g => {
        const active = state.selectedGroupId === g.id;
        const cnt = getGroupSubGroups(g, allStores).length;
        parts.push(`<button type="button" data-brand-key="grp:${g.id}" onclick="selectGroup('${g.id}')" class="${baseCls}${active ? 'bg-hl-red text-white shadow-sm' : 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'}">${escapeHTML(`📁 ${g.name} (${cnt})`)}</button>`);
      });

      // Nhóm thương hiệu tự tách
      dynamicBrands.forEach(b => {
        const key = getBrandCanonicalKey(b);
        const active = !state.selectedGroupId && state.selectedBrand !== 'all' && getBrandCanonicalKey(state.selectedBrand) === key;
        const encodedKey = encodeURIComponent(b);
        const label = `${b} (${visibleStores.filter(s => s.brandKey === key).length})`;
        parts.push(`<button type="button" data-brand-key="${escapeHTML(b)}" onclick="selectBrand(decodeURIComponent('${encodedKey}'))" class="${baseCls}${active ? 'bg-hl-brown text-white shadow-sm' : 'bg-hl-cream text-hl-brown border border-hl-brown/15 hover:bg-hl-sand'}">${escapeHTML(label)}</button>`);
      });
      container.innerHTML = parts.join('');
      renderClipboardBar();
      // [MỚI] Cập nhật lại thanh hiển thị các thương hiệu đã ghim mỗi khi vẽ lại danh sách
      renderPinnedBrandsBar();
    }

    function selectBrand(brandKey) {
      resetStorePage();
      const prevActive = state.selectedGroupId ? ('grp:' + state.selectedGroupId) : (state.selectedBrand === 'all' ? 'all' : getBrandCanonicalKey(state.selectedBrand));
      const nextActive = brandKey === 'all' ? 'all' : getBrandCanonicalKey(brandKey);
      state.selectedSubBrandKey = null;
      if (prevActive !== nextActive) state.deleteGroupDismissedForBrand = null;
      state.selectedGroupId = null;
      state.selectedBrand = brandKey;
      renderBrandChips(); scrollBrandChipIntoView(brandKey); renderStoreList();
    }
// =========================================================================
    // [MỚI] TÍNH NĂNG SEARCH THƯƠNG HIỆU (GỢI Ý TỪ DATA.JS) & GHIM THƯƠNG HIỆU
    // =========================================================================

    // 1. Hàm lấy danh sách tất cả thương hiệu hiện có trong data.js (và quán tự thêm)
    function getAvailableBrandSuggestions() {
      const allStores = getEnrichedStores();
      const brandMap = new Map();

      allStores.forEach(store => {
        if (!store.brand) return;
        const key = store.brandKey;
        if (!brandMap.has(key)) {
          // Lấy tên hiển thị đầy đủ (ví dụ: nếu là Highlands thì gợi ý rõ "Highlands Coffee")
          const fullSampleName = (store.brand === 'Highlands') ? 'Highlands Coffee' : store.brand;
          brandMap.set(key, {
            brandKey: key,
            brandLabel: store.brand,       // Tên nhóm chuẩn trong app (vd: "Highlands")
            displayTitle: fullSampleName,  // Tên gợi ý dễ hiểu (vd: "Highlands Coffee")
            count: 0,
            sampleStoreNames: []
          });
        }
        const entry = brandMap.get(key);
        entry.count += 1;
        if (entry.sampleStoreNames.length < 2) {
          entry.sampleStoreNames.push(store.name);
        }
      });

      return Array.from(brandMap.values());
    }

    // 2. Hàm chạy mỗi khi bạn gõ chữ vào ô "Tìm nhanh thương hiệu"
    function handleBrandSearchInput(rawVal) {
      state.brandSearchQuery = rawVal;
      const clearBtn = document.getElementById('btnClearBrandSearch');
      const dropdown = document.getElementById('brandSuggestDropdown');
      if (!dropdown) return;

      const trimmed = String(rawVal || '').trim();
      if (clearBtn) clearBtn.classList.toggle('hidden', !trimmed);

      // Nếu ô trống thì ẩn hộp gợi ý
      if (!trimmed) {
        dropdown.classList.add('hidden');
        dropdown.innerHTML = '';
        return;
      }

      const normQuery = normalizeVietnamese(trimmed);
      const allBrands = getAvailableBrandSuggestions();

      // Lọc các thương hiệu khớp với từ khóa (vd: "high" -> khớp "Highlands Coffee")
      const matches = allBrands.filter(b => {
        const hay = normalizeVietnamese(`${b.brandLabel} ${b.displayTitle} ${b.sampleStoreNames.join(' ')}`);
        return hay.includes(normQuery);
      });

      if (matches.length === 0) {
        dropdown.innerHTML = `<div class="px-3 py-2 text-xs text-hl-brown/65">Không thấy thương hiệu "${escapeHTML(trimmed)}" trong data.js</div>`;
        dropdown.classList.remove('hidden');
        return;
      }

      // Vẽ danh sách gợi ý xổ xuống
      dropdown.innerHTML = matches.map(m => {
        const isAlreadyPinned = (state.pinnedBrands || []).some(p => getBrandCanonicalKey(p.brandLabel) === m.brandKey);
        return `
          <div class="flex items-center justify-between gap-2 px-3 py-2 hover:bg-hl-cream cursor-pointer transition-colors">
            <div onclick="chooseSuggestedBrand('${encodeURIComponent(m.brandLabel)}', '${encodeURIComponent(m.displayTitle)}')" class="flex-1 min-w-0">
              <p class="text-xs font-extrabold text-hl-brown truncate">☕ ${escapeHTML(m.displayTitle)}</p>
              <p class="text-[10px] text-hl-brown/65 truncate">Có ${m.count} quán • Vd: ${escapeHTML(m.sampleStoreNames[0] || '')}</p>
            </div>
            <button
              type="button"
              onclick="togglePinBrandDirect(event, '${encodeURIComponent(m.brandLabel)}', '${encodeURIComponent(m.displayTitle)}')"
              class="shrink-0 text-[11px] font-bold px-2 py-1 rounded-lg border ${isAlreadyPinned ? 'bg-yellow-300 text-yellow-950 border-yellow-500' : 'bg-hl-sand text-hl-brown border-hl-brown/15 hover:bg-yellow-100'}"
            >
              ${isAlreadyPinned ? '📌 Đã ghim' : '📌 Ghim'}
            </button>
          </div>
        `;
      }).join('');

      dropdown.classList.remove('hidden');
    }

    // 3. Khi bấm chọn 1 dòng gợi ý trong danh sách xổ xuống
    function chooseSuggestedBrand(encodedBrandLabel, encodedDisplayTitle) {
      const brandLabel = decodeURIComponent(encodedBrandLabel);
      const displayTitle = decodeURIComponent(encodedDisplayTitle);

      // Điền tên đầy đủ vào ô search để bạn thấy rõ quán đã chọn
      const inputEl = document.getElementById('brandSearchInput');
      if (inputEl) inputEl.value = displayTitle;
      state.brandSearchQuery = displayTitle;

      const clearBtn = document.getElementById('btnClearBrandSearch');
      if (clearBtn) clearBtn.classList.remove('hidden');

      // Ẩn hộp gợi ý và lọc danh sách quán theo thương hiệu đó ngay lập tức
      const dropdown = document.getElementById('brandSuggestDropdown');
      if (dropdown) dropdown.classList.add('hidden');

      selectBrand(brandLabel);
    }

    // 4. Nút xóa nhanh nội dung ô search thương hiệu
    function clearBrandSearchInput() {
      const inputEl = document.getElementById('brandSearchInput');
      if (inputEl) inputEl.value = '';
      state.brandSearchQuery = '';
      const clearBtn = document.getElementById('btnClearBrandSearch');
      if (clearBtn) clearBtn.classList.add('hidden');
      const dropdown = document.getElementById('brandSuggestDropdown');
      if (dropdown) dropdown.classList.add('hidden');
    }

    // 5. Khi bấm nút "📌 Ghim" bên cạnh ô search thương hiệu
    function pinCurrentSearchedBrand() {
      const inputEl = document.getElementById('brandSearchInput');
      const rawText = (inputEl ? inputEl.value : state.brandSearchQuery || '').trim();
      const allBrands = getAvailableBrandSuggestions();

      let targetBrand = null;

      // Trường hợp A: Bạn đang gõ chữ trong ô search (vd: "high" hoặc "Highlands Coffee")
      if (rawText) {
        const norm = normalizeVietnamese(rawText);
        targetBrand = allBrands.find(b =>
          normalizeVietnamese(b.displayTitle) === norm ||
          normalizeVietnamese(b.brandLabel) === norm ||
          normalizeVietnamese(b.displayTitle).includes(norm)
        );
      }

      // Trường hợp B: Ô search đang trống nhưng bạn đang bấm chọn 1 chip thương hiệu bên dưới
      if (!targetBrand && state.selectedBrand && state.selectedBrand !== 'all') {
        const selKey = getBrandCanonicalKey(state.selectedBrand);
        targetBrand = allBrands.find(b => b.brandKey === selKey);
      }

      if (!targetBrand) {
        showToast('⚠️ Hãy gõ hoặc chọn một thương hiệu (vd: Highlands) trước khi bấm Ghim!');
        if (inputEl) inputEl.focus();
        return;
      }

      // Lưu thương hiệu vào danh sách Ghim
      addBrandToPinnedList(targetBrand.brandLabel, targetBrand.displayTitle);

      // Ẩn hộp gợi ý nếu đang mở
      const dropdown = document.getElementById('brandSuggestDropdown');
      if (dropdown) dropdown.classList.add('hidden');
    }

    // 6. Ghim / Bỏ ghim trực tiếp từ nút bên trong hộp gợi ý
    function togglePinBrandDirect(event, encodedBrandLabel, encodedDisplayTitle) {
      if (event) event.stopPropagation();
      const brandLabel = decodeURIComponent(encodedBrandLabel);
      const displayTitle = decodeURIComponent(encodedDisplayTitle);
      const key = getBrandCanonicalKey(brandLabel);

      const existsIdx = (state.pinnedBrands || []).findIndex(item => getBrandCanonicalKey(item.brandLabel) === key);
      if (existsIdx >= 0) {
        state.pinnedBrands.splice(existsIdx, 1);
        safeSaveJSON(STORAGE_KEYS.PINNED_BRANDS, state.pinnedBrands);
        renderPinnedBrandsBar();
        handleBrandSearchInput(state.brandSearchQuery);
        showToast(`Đã bỏ ghim ${displayTitle}`);
      } else {
        addBrandToPinnedList(brandLabel, displayTitle);
        handleBrandSearchInput(state.brandSearchQuery);
      }
    }

    // 7. Hàm lưu thương hiệu vào bộ nhớ máy & hiển thị ngay dưới ô search
    function addBrandToPinnedList(brandLabel, displayTitle) {
      if (!Array.isArray(state.pinnedBrands)) state.pinnedBrands = [];
      const key = getBrandCanonicalKey(brandLabel);
      const already = state.pinnedBrands.some(item => getBrandCanonicalKey(item.brandLabel) === key);

      if (already) {
        showToast(`📌 "${displayTitle}" đã được ghim sẵn bên dưới rồi!`);
        selectBrand(brandLabel);
        return;
      }

      state.pinnedBrands.push({
        brandLabel: brandLabel,     // Tên nhóm dùng để lọc quán (vd: "Highlands")
        displayTitle: displayTitle  // Tên hiển thị trên thẻ ghim (vd: "Highlands Coffee")
      });

      safeSaveJSON(STORAGE_KEYS.PINNED_BRANDS, state.pinnedBrands);
      renderPinnedBrandsBar();
      selectBrand(brandLabel);
      showToast(`📌 Đã ghim "${displayTitle}" ngay dưới ô tìm kiếm!`);
    }

    // 8. Hàm xóa 1 thương hiệu khỏi thanh Ghim khi bấm dấu ✕ trên thẻ ghim
    function unpinBrandItem(event, encodedBrandLabel) {
      if (event) event.stopPropagation();
      const brandLabel = decodeURIComponent(encodedBrandLabel);
      const key = getBrandCanonicalKey(brandLabel);
      state.pinnedBrands = (state.pinnedBrands || []).filter(item => getBrandCanonicalKey(item.brandLabel) !== key);
      safeSaveJSON(STORAGE_KEYS.PINNED_BRANDS, state.pinnedBrands);
      renderPinnedBrandsBar();
      showToast(`Đã gỡ ghim ${brandLabel}`);
    }

    // 9. Hàm vẽ danh sách thương hiệu đã ghim nằm ngay dưới ô search
    function renderPinnedBrandsBar() {
      const bar = document.getElementById('pinnedBrandsBar');
      const listEl = document.getElementById('pinnedBrandsList');
      if (!bar || !listEl) return;

      const list = Array.isArray(state.pinnedBrands) ? state.pinnedBrands : [];
      if (list.length === 0) {
        bar.classList.add('hidden');
        listEl.innerHTML = '';
        return;
      }

      bar.classList.remove('hidden');
      listEl.innerHTML = list.map(item => {
        const isActive = !state.selectedGroupId && state.selectedBrand !== 'all' &&
          getBrandCanonicalKey(state.selectedBrand) === getBrandCanonicalKey(item.brandLabel);
        const encoded = encodeURIComponent(item.brandLabel);

        return `
          <div class="inline-flex items-center rounded-lg border text-xs font-bold overflow-hidden transition-all ${isActive ? 'bg-hl-red text-white border-hl-redDark shadow-xs' : 'bg-white text-hl-brown border-yellow-400 hover:bg-yellow-100'}">
            <button
              type="button"
              onclick="selectBrand(decodeURIComponent('${encoded}'))"
              class="px-2.5 py-1 flex items-center gap-1"
              title="Bấm để lọc nhanh các quán ${escapeHTML(item.displayTitle)}"
            >
              <span>☕ ${escapeHTML(item.displayTitle)}</span>
            </button>
            <button
              type="button"
              onclick="unpinBrandItem(event, '${encoded}')"
              class="px-1.5 py-1 text-[10px] opacity-75 hover:opacity-100 border-l ${isActive ? 'border-white/25' : 'border-yellow-300'}"
              title="Bỏ ghim"
            >✕</button>
          </div>
        `;
      }).join('');
    }

    // Tự động đóng hộp gợi ý khi bấm chuột/chạm ra vùng ngoài
    document.addEventListener('click', (ev) => {
      const dropdown = document.getElementById('brandSuggestDropdown');
      const inputEl = document.getElementById('brandSearchInput');
      if (!dropdown || dropdown.classList.contains('hidden')) return;
      if (ev.target !== inputEl && !dropdown.contains(ev.target)) {
        dropdown.classList.add('hidden');
      }
    });
    function selectGroup(groupId) {
      resetStorePage();
      const prevActive = state.selectedGroupId ? ('grp:' + state.selectedGroupId) : state.selectedBrand;
      if (prevActive !== 'grp:' + groupId) { state.deleteGroupDismissedForBrand = null; state.selectedSubBrandKey = null; }
      state.selectedGroupId = groupId;
      state.selectedBrand = 'all';
      renderBrandChips(); scrollBrandChipIntoView('grp:' + groupId); renderStoreList();
    }

    // ---- Nhóm con: các nhóm thương hiệu nằm bên trong một nhóm tự đặt tên ----
    // Ví dụ "Coffee sáng (3)" gồm Viva Star (11), Nova Coffee (8), Katinat (10).
    function getGroupSubGroups(group, enrichedList) {
      const map = new Map();
      getGroupMemberStores(group, enrichedList).forEach(s => {
        if (!map.has(s.brandKey)) map.set(s.brandKey, { brandKey: s.brandKey, brand: s.brand, stores: [] });
        map.get(s.brandKey).stores.push(s);
      });
      return Array.from(map.values()).sort((a, b) => (b.stores.length - a.stores.length) || String(a.brand).localeCompare(String(b.brand), 'vi'));
    }

    function renderGroupSubChips(allStores) {
      const wrap = document.getElementById('groupSubChipsRow');
      const row = document.getElementById('groupSubChips');
      if (!wrap || !row) return;
      const g = getGroupById(state.selectedGroupId);
      if (!g) { wrap.classList.add('hidden'); row.innerHTML = ''; return; }
      const subs = getGroupSubGroups(g, allStores);
      if (state.selectedSubBrandKey && !subs.some(s => s.brandKey === state.selectedSubBrandKey)) state.selectedSubBrandKey = null;
      wrap.classList.remove('hidden');
      if (!subs.length) {
        row.innerHTML = '<span class="text-[11px] font-semibold text-hl-brown/65 px-1 py-1.5 whitespace-nowrap">Nhóm đang trống. Dùng Copy/Cắt rồi Dán hoặc "Chép/Chuyển sang nhóm…" để thêm.</span>';
        return;
      }
      const total = subs.reduce((n, s) => n + s.stores.length, 0);
      const baseCls = 'px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 select-none ';
      const parts = [`<button type="button" onclick="selectSubGroup('all')" class="${baseCls}${!state.selectedSubBrandKey ? 'bg-hl-red text-white shadow-sm' : 'bg-amber-50 text-amber-950 border border-amber-300 hover:bg-amber-100'}">${escapeHTML(`Tất cả (${total})`)}</button>`];
      subs.forEach(s => {
        const active = state.selectedSubBrandKey === s.brandKey;
        parts.push(`<button type="button" onclick="selectSubGroup('${escapeHTML(s.brandKey)}')" class="${baseCls}${active ? 'bg-hl-brown text-white shadow-sm' : 'bg-hl-cream text-hl-brown border border-hl-brown/15 hover:bg-hl-sand'}">${escapeHTML(`${s.brand} (${s.stores.length})`)}</button>`);
      });
      row.innerHTML = parts.join('');
    }

    function selectSubGroup(brandKey) {
      resetStorePage();
      state.selectedSubBrandKey = (brandKey === 'all' || state.selectedSubBrandKey === brandKey) ? null : brandKey;
      renderBrandChips();
      renderStoreList();
    }

    function scrollSubChips(deltaX) {
      const el = document.getElementById('groupSubChips');
      if (el) el.scrollBy({ left: deltaX, behavior: 'smooth' });
    }

    function removeSelectedSubGroup() {
      const g = getGroupById(state.selectedGroupId);
      const key = state.selectedSubBrandKey;
      if (!g || !key) return;
      const sub = getGroupSubGroups(g).find(s => s.brandKey === key);
      unlinkBrandFromSelectedGroup(key, sub ? sub.brand : 'Nhóm con');
    }

    // ---- Liên kết nhóm thương hiệu <-> nhóm con (đồng bộ trong/ngoài) ----
    function countStoresForBrandKeys(keys, enrichedList) {
      const set = new Set(keys || []);
      return (enrichedList || getEnrichedStores()).filter(s => set.has(s.brandKey)).length;
    }

    // Đổi sang cơ chế liên kết thương hiệu cho dữ liệu nhóm cũ (lưu theo ID quán)
    function migrateLegacyGroups() {
      let changed = false;
      const keyById = new Map(getEnrichedStores().map(s => [s.id, s.brandKey]));
      state.customGroups.forEach(g => {
        if (g.legacyStoreIds && g.legacyStoreIds.length) {
          const keys = new Set(g.brandKeys || []);
          g.legacyStoreIds.forEach(id => { const k = keyById.get(id); if (k) keys.add(k); });
          g.brandKeys = Array.from(keys);
          g.legacyStoreIds = [];
          changed = true;
        }
      });
      if (changed) saveCustomGroups();
    }

    // Đổi tên nhóm thương hiệu -> mọi nhóm tự đặt tên chứa nó đi theo tên/khóa mới
    function relinkBrandKeyInGroups(oldKey, newKey) {
      if (!oldKey || !newKey || oldKey === newKey) return;
      let changed = false;
      state.customGroups.forEach(g => {
        const keys = g.brandKeys || [];
        if (keys.includes(oldKey)) {
          g.brandKeys = Array.from(new Set(keys.map(k => (k === oldKey ? newKey : k))));
          g.updatedAtMs = Date.now();
          changed = true;
        }
      });
      if (state.selectedSubBrandKey === oldKey) state.selectedSubBrandKey = newKey;
      if (changed) saveCustomGroups();
    }

    function unlinkBrandKeyEverywhere(brandKey) {
      let changed = false;
      state.customGroups.forEach(g => {
        if ((g.brandKeys || []).includes(brandKey)) {
          g.brandKeys = g.brandKeys.filter(k => k !== brandKey);
          g.updatedAtMs = Date.now();
          changed = true;
        }
      });
      if (state.selectedSubBrandKey === brandKey) state.selectedSubBrandKey = null;
      if (changed) saveCustomGroups();
    }

    function unlinkBrandFromSelectedGroup(brandKey, brandLabel) {
      const g = getGroupById(state.selectedGroupId);
      if (!g || !brandKey) return;
      const n = getGroupMemberStores(g).filter(s => s.brandKey === brandKey).length;
      if (!window.confirm(`Gỡ nhóm con "${brandLabel}" (${n} quán) khỏi nhóm "${g.name}"? Các quán và nhóm thương hiệu bên ngoài vẫn giữ nguyên.`)) return;
      g.brandKeys = (g.brandKeys || []).filter(k => k !== brandKey);
      // (v67) gỡ luôn các quán lẻ thuộc nhóm thương hiệu này
      const brandStoreIds = new Set(getEnrichedStores().filter(s => s.brandKey === brandKey).map(s => s.id));
      g.storeMemberIds = (g.storeMemberIds || []).filter(id => !brandStoreIds.has(id));
      g.updatedAtMs = Date.now();
      saveCustomGroups();
      state.selectedSubBrandKey = null;
      resetStorePage();
      renderBrandChips(); renderStoreList();
      showToast(`Đã gỡ nhóm con "${brandLabel}" khỏi "${g.name}"`);
    }

    function openEditSubGroup() {
      const g = getGroupById(state.selectedGroupId);
      const key = state.selectedSubBrandKey;
      if (!g || !key) return;
      const sub = getGroupSubGroups(g).find(s => s.brandKey === key);
      if (sub) openEditBrandGroupModal(sub.brand);
    }

    // Xóa nhóm thương hiệu (nhóm con) ở cả bên trong lẫn bên ngoài
    function deleteSubGroupEverywhere() {
      const g = getGroupById(state.selectedGroupId);
      const key = state.selectedSubBrandKey;
      if (!g || !key) return;
      const stores = getEnrichedStores().filter(s => s.brandKey === key);
      if (!stores.length) return;
      const label = stores[0].brand;
      if (!window.confirm(`XÓA nhóm thương hiệu "${label}" (${stores.length} quán) ở CẢ BÊN TRONG lẫn BÊN NGOÀI?\nCác quán thuộc nhóm này sẽ bị xóa khỏi danh sách. Nếu chỉ muốn gỡ khỏi "${g.name}", hãy chọn "Gỡ nhóm con".`)) return;
      const ids = new Set(stores.map(s => s.id));
      state.customStores = state.customStores.filter(s => !ids.has(s.id));
      safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      const defaultIds = stores.filter(s => DEFAULT_STORES.some(d => d.id === s.id)).map(s => s.id);
      if (defaultIds.length) {
        state.hiddenDefaultStoreIds = Array.from(new Set([...state.hiddenDefaultStoreIds, ...defaultIds]));
        safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, state.hiddenDefaultStoreIds);
      }
      state.pinnedStoreIds = state.pinnedStoreIds.filter(id => !ids.has(id));
      safeSaveJSON(STORAGE_KEYS.PINNED_STORES, state.pinnedStoreIds);
      unlinkBrandKeyEverywhere(key);
      state.selectedSubBrandKey = null;
      resetStorePage();
      renderBrandChips(); renderStoreList(); populateStoreSelect(); renderHiddenStoresCard();
      showToast(`Đã xóa nhóm "${label}" ở cả trong lẫn ngoài!`);
    }

    // ---- Tạo / đổi tên / xóa nhóm tự đặt tên ----
    function openGroupNameModal(kind, groupId = null) {
      const g = kind === 'rename' ? getGroupById(groupId) : null;
      if (kind === 'rename' && !g) return;
      state.groupNameCtx = { kind, groupId };
      document.getElementById('groupNameModalTitle').textContent = kind === 'rename' ? 'Đổi tên nhóm' : 'Tạo nhóm mới';
      document.getElementById('groupNameModalSubtitle').textContent = kind === 'rename'
        ? `Đang sửa nhóm "${g.name}" (${getGroupMemberStores(g).length} quán). Thành viên bên trong vẫn giữ nguyên.`
        : 'Nhóm trống, sau đó dùng Copy/Dán hoặc "Chép/Chuyển sang nhóm…" để thêm quán.';
      document.getElementById('groupNameSubmitBtn').textContent = kind === 'rename' ? 'Lưu tên nhóm' : 'Tạo nhóm';
      const inp = document.getElementById('groupNameInput');
      inp.value = g ? g.name : '';
      document.getElementById('groupNameModal').classList.remove('hidden');
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
    }

    function submitGroupName(event) {
      event.preventDefault();
      const ctx = state.groupNameCtx;
      if (!ctx) return;
      const name = document.getElementById('groupNameInput').value.trim();
      if (!name) return;
      if (groupNameExists(name, ctx.kind === 'rename' ? ctx.groupId : null)) {
        showToast(`⚠️ Đã có nhóm tên "${name}" rồi!`);
        return;
      }
      const nowMs = Date.now();
      if (ctx.kind === 'rename') {
        const g = getGroupById(ctx.groupId);
        if (!g) { closeModal('groupNameModal'); return; }
        const oldName = g.name;
        g.name = name; // chỉ đổi tên, các nhóm con liên kết giữ nguyên
        g.updatedAtMs = nowMs;
        saveCustomGroups();
        closeModal('groupNameModal');
        renderBrandChips(); scrollBrandChipIntoView('grp:' + g.id); renderStoreList();
        showToast(`Đã đổi tên nhóm "${oldName}" → "${name}"!`);
      } else {
        const g = { id: newGroupId(), name, brandKeys: [], storeMemberIds: [], legacyStoreIds: [], createdAtMs: nowMs, updatedAtMs: nowMs };
        state.customGroups.unshift(g);
        saveCustomGroups();
        closeModal('groupNameModal');
        selectGroup(g.id);
        showToast(`Đã tạo nhóm "${name}"!`);
      }
    }

    function deleteCustomGroup(groupId) {
      const g = getGroupById(groupId);
      if (!g) return;
      const subCnt = getGroupSubGroups(g).length;
      const cnt = getGroupMemberStores(g).length;
      if (!window.confirm(`Xóa nhóm "${g.name}" (${subCnt} nhóm • ${cnt} quán)? Các quán và nhóm thương hiệu bên ngoài KHÔNG bị xóa, chỉ xóa nhóm tự đặt tên.`)) return;
      state.customGroups = state.customGroups.filter(x => x.id !== groupId);
      state.deletedIds[groupId] = Date.now(); // chống hồi sinh khi nạp backup cũ
      saveCustomGroups();
      safeSaveJSON(STORAGE_KEYS.DELETED_IDS, state.deletedIds);
      if (state.groupClipboard && state.groupClipboard.sourceGroupId === groupId) state.groupClipboard.sourceGroupId = null;
      if (state.selectedGroupId === groupId) { state.selectedGroupId = null; state.selectedSubBrandKey = null; state.deleteGroupDismissedForBrand = null; }
      resetStorePage();
      renderBrandChips(); renderStoreList();
      showToast(`Đã xóa nhóm "${g.name}"!`);
    }

    function openEditSelectedGroup() {
      if (state.selectedGroupId) openGroupNameModal('rename', state.selectedGroupId);
      else openEditBrandGroupModal();
    }

    function deleteSelectedGroupAny() {
      if (state.selectedGroupId) deleteCustomGroup(state.selectedGroupId);
      else deleteSelectedBrandGroup();
    }

    // Trong nhóm, quán luôn đi theo nhóm thương hiệu của nó -> gỡ = gỡ cả nhóm con (quán không bị xóa)
    function removeStoreFromSelectedGroup(event, storeId) {
      if (event) event.stopPropagation();
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      const g = getGroupById(state.selectedGroupId);
      // (v67) Quán được chép lẻ (không liên kết cả hãng) -> chỉ gỡ đúng quán này
      if (g && (g.storeMemberIds || []).includes(storeId) && !(g.brandKeys || []).includes(store.brandKey)) {
        g.storeMemberIds = g.storeMemberIds.filter(id => id !== storeId);
        g.updatedAtMs = Date.now();
        saveCustomGroups();
        resetStorePage();
        renderBrandChips(); renderStoreList();
        showToast(`Đã gỡ quán "${store.name}" khỏi "${g.name}"`);
        return;
      }
      unlinkBrandFromSelectedGroup(store.brandKey, store.brand);
    }

    // ---- Copy / Cắt / Dán nhóm ----
    function getSelectionGroupContext() {
      const enriched = getEnrichedStores();
      if (state.selectedGroupId) {
        const g = getGroupById(state.selectedGroupId);
        if (!g) return null;
        const members = getGroupMemberStores(g, enriched);
        if (state.selectedSubBrandKey) {
          const sub = members.filter(s => s.brandKey === state.selectedSubBrandKey);
          const subWhole = (g.brandKeys || []).includes(state.selectedSubBrandKey);
          return { sourceType: 'group', sourceGroupId: g.id, label: `${sub.length ? sub[0].brand : 'Nhóm con'} (trong ${g.name})`, brandKeys: (sub.length && subWhole) ? [state.selectedSubBrandKey] : [], storeIds: (sub.length && !subWhole) ? sub.map(s => s.id) : [] };
        }
        const wholeKeys = Array.from(new Set(members.filter(s => (g.brandKeys || []).includes(s.brandKey)).map(s => s.brandKey)));
        const looseIds = members.filter(s => !(g.brandKeys || []).includes(s.brandKey)).map(s => s.id);
        return { sourceType: 'group', sourceGroupId: g.id, label: g.name, brandKeys: wholeKeys, storeIds: looseIds };
      }
      if (state.selectedBrand !== 'all') {
        const key = getBrandCanonicalKey(state.selectedBrand);
        const has = enriched.some(s => s.brandKey === key);
        return { sourceType: 'brand', sourceGroupId: null, label: state.selectedBrand, brandKeys: has ? [key] : [], storeIds: [] };
      }
      return null;
    }

    // (v67) Tiện ích đếm cho thao tác chép/chuyển (hỗ trợ cả nhóm thương hiệu lẫn quán lẻ)
    function getTransferStores(ctx, enrichedList) {
      const keys = new Set((ctx && ctx.brandKeys) || []);
      const ids = new Set((ctx && ctx.storeIds) || []);
      return (enrichedList || getEnrichedStores()).filter(s => keys.has(s.brandKey) || ids.has(s.id));
    }
    function countTransferStores(ctx) { return getTransferStores(ctx).length; }
    function getTransferBrandCount(ctx) { return new Set(getTransferStores(ctx).map(s => s.brandKey)).size; }
    function transferCtxHasItems(ctx) { return !!ctx && (((ctx.brandKeys || []).length > 0) || ((ctx.storeIds || []).length > 0)) && countTransferStores(ctx) > 0; }

    function copyGroupToClipboard(mode) {
      const ctx = getSelectionGroupContext();
      if (!ctx || !transferCtxHasItems(ctx)) { showToast('Nhóm đang trống, chưa có gì để copy'); return; }
      state.groupClipboard = { mode, brandKeys: ctx.brandKeys, storeIds: ctx.storeIds || [], label: ctx.label, sourceType: ctx.sourceType, sourceGroupId: ctx.sourceGroupId };
      renderClipboardBar();
      const n = countTransferStores(ctx);
      const bn = getTransferBrandCount(ctx);
      showToast(mode === 'move'
        ? `✂️ Đã cắt "${ctx.label}" (${bn} nhóm • ${n} quán). Chọn nhóm đích rồi bấm Dán`
        : `📋 Đã copy "${ctx.label}" (${bn} nhóm • ${n} quán). Chọn nhóm đích rồi bấm Dán`);
    }

    function renderClipboardBar() {
      const bar = document.getElementById('groupClipboardBar');
      const text = document.getElementById('groupClipboardText');
      if (!bar || !text) return;
      const cb = state.groupClipboard;
      if (!cb) { bar.classList.add('hidden'); return; }
      text.textContent = `${cb.mode === 'move' ? '✂️ Đã cắt' : '📋 Đã copy'}: ${cb.label} (${getTransferBrandCount(cb)} nhóm • ${countTransferStores(cb)} quán)`;
      bar.classList.remove('hidden');
    }

    function clearGroupClipboard() {
      state.groupClipboard = null;
      renderClipboardBar();
    }

    function pasteClipboard() {
      const cb = state.groupClipboard;
      if (!cb) { showToast('Clipboard đang trống'); return; }
      const target = getGroupById(state.selectedGroupId);
      if (target) {
        if (cb.mode === 'move' && cb.sourceType === 'group' && cb.sourceGroupId === target.id) {
          showToast('Nhóm con đã nằm sẵn trong nhóm này rồi'); return;
        }
        applyTransfer(target, { brandKeys: cb.brandKeys, storeIds: cb.storeIds || [], label: cb.label, sourceType: cb.sourceType, sourceGroupId: cb.sourceGroupId, mode: cb.mode });
        saveCustomGroups();
        if (cb.mode === 'move') state.groupClipboard = null;
        renderBrandChips(); renderStoreList();
        showToast(`${cb.mode === 'move' ? 'Đã di chuyển' : 'Đã dán'} ${getTransferBrandCount(cb)} nhóm con (${countTransferStores(cb)} quán) vào "${target.name}"!`);
      } else {
        openGroupTransferModal({ brandKeys: cb.brandKeys, storeIds: cb.storeIds || [], label: cb.label, sourceType: cb.sourceType, sourceGroupId: cb.sourceGroupId, mode: cb.mode, fromClipboard: true });
      }
    }

    // Liên kết nhóm thương hiệu vào nhóm đích. Copy hay Di chuyển đều giữ nhóm thương hiệu bên ngoài nguyên vẹn;
    // "Di chuyển" từ một nhóm tự đặt tên khác thì chỉ gỡ liên kết ở nhóm nguồn.
    function applyTransfer(target, ctx) {
      const keys = new Set(target.brandKeys || []);
      (ctx.brandKeys || []).forEach(k => keys.add(k));
      target.brandKeys = Array.from(keys);
      // (v67) Quán lẻ: chỉ thêm đúng các quán được chọn (bỏ qua quán đã nằm sẵn trong cả hãng liên kết)
      const loose = new Set(target.storeMemberIds || []);
      if ((ctx.storeIds || []).length) {
        const keyById = new Map(getEnrichedStores().map(s => [s.id, s.brandKey]));
        ctx.storeIds.forEach(id => { if (!keys.has(keyById.get(id))) loose.add(id); });
      }
      target.storeMemberIds = Array.from(loose);
      target.updatedAtMs = Date.now();
      if (ctx.mode === 'move' && ctx.sourceType === 'group') {
        const source = getGroupById(ctx.sourceGroupId);
        if (source && source.id !== target.id) {
          const rm = new Set(ctx.brandKeys || []);
          source.brandKeys = (source.brandKeys || []).filter(k => !rm.has(k));
          const rmIds = new Set(ctx.storeIds || []);
          source.storeMemberIds = (source.storeMemberIds || []).filter(id => !rmIds.has(id));
          source.updatedAtMs = Date.now();
        }
      }
    }

    // ---- Hộp thoại Chép / Di chuyển sang nhóm ----
    function openTransferForSelection() {
      const ctx = getSelectionGroupContext();
      if (!ctx || !transferCtxHasItems(ctx)) { showToast('Nhóm đang trống, chưa có gì để chuyển'); return; }
      openGroupTransferModal({ ...ctx, mode: 'copy' });
    }

    function openGroupTransferModal(ctx) {
      state.transferCtx = ctx;
      const sel = document.getElementById('transferTargetSelect');
      const targets = state.customGroups.filter(g => !(ctx.sourceType === 'group' && g.id === ctx.sourceGroupId));
      const options = targets.map(g => `<option value="${g.id}">📁 ${escapeHTML(g.name)} (${getGroupSubGroups(g).length} nhóm • ${getGroupMemberStores(g).length} quán)</option>`);
      options.push('<option value="__new__">➕ Tạo nhóm mới…</option>');
      sel.innerHTML = options.join('');
      const preferred = (state.selectedGroupId && state.selectedGroupId !== ctx.sourceGroupId && getGroupById(state.selectedGroupId)) ? state.selectedGroupId : null;
      sel.value = preferred || (targets.length ? targets[0].id : '__new__');
      document.getElementById('transferNewGroupName').value = '';
      // (v67) Khi mở từ 1 quán: cho chọn "Chỉ quán này" (mặc định) hoặc "Cả nhóm thương hiệu"
      const scopeWrap = document.getElementById('transferScopeWrap');
      if (scopeWrap) {
        const sc = ctx.scopeChoice || null;
        scopeWrap.classList.toggle('hidden', !sc);
        if (sc) {
          const brandCnt = getEnrichedStores().filter(s => s.brandKey === sc.brandKey).length;
          const lblStore = document.getElementById('transferScopeStoreLabel');
          const lblBrand = document.getElementById('transferScopeBrandLabel');
          if (lblStore) lblStore.textContent = `Chỉ riêng quán "${sc.storeName}" (1 quán)`;
          if (lblBrand) lblBrand.textContent = `Chép toàn bộ nhóm "${sc.brandLabel}" (${brandCnt} quán)`;
          const r = document.querySelector('input[name="transferScope"][value="store"]');
          if (r) r.checked = true;
          ctx.brandKeys = [];
          ctx.storeIds = [sc.storeId];
        }
      }
      renderTransferPreview(ctx);
      const radio = document.querySelector(`input[name="transferMode"][value="${ctx.mode === 'move' ? 'move' : 'copy'}"]`);
      if (radio) radio.checked = true;
      onTransferTargetChange();
      document.getElementById('groupTransferModal').classList.remove('hidden');
    }

    // (v67) Vẽ lại phần tóm tắt + danh sách quán sẽ chuyển theo ngữ cảnh hiện tại
    function renderTransferPreview(ctx) {
      const previewByBrand = new Map();
      getTransferStores(ctx).forEach(s => {
        if (!previewByBrand.has(s.brandKey)) previewByBrand.set(s.brandKey, { brand: s.brand, names: [] });
        previewByBrand.get(s.brandKey).names.push(s.name);
      });
      const total = Array.from(previewByBrand.values()).reduce((n, b) => n + b.names.length, 0);
      document.getElementById('transferSummary').textContent = `${ctx.label} • ${previewByBrand.size} nhóm • ${total} quán`;
      const previewEl = document.getElementById('transferMembersPreview');
      previewEl.classList.add('whitespace-pre-line');
      previewEl.textContent = Array.from(previewByBrand.values()).map(b => `${b.brand} (${b.names.length}): ${b.names.join(' • ')}`).join('\n') || '(trống)';
    }

    function onTransferScopeChange() {
      const ctx = state.transferCtx;
      if (!ctx || !ctx.scopeChoice) return;
      const el = document.querySelector('input[name="transferScope"]:checked');
      const wholeBrand = !!el && el.value === 'brand';
      ctx.brandKeys = wholeBrand ? [ctx.scopeChoice.brandKey] : [];
      ctx.storeIds = wholeBrand ? [] : [ctx.scopeChoice.storeId];
      renderTransferPreview(ctx);
    }

    function onTransferTargetChange() {
      const isNew = document.getElementById('transferTargetSelect').value === '__new__';
      document.getElementById('transferNewNameWrap').classList.toggle('hidden', !isNew);
      if (isNew) setTimeout(() => { const i = document.getElementById('transferNewGroupName'); if (i) i.focus(); }, 40);
    }

    function submitGroupTransfer(event) {
      event.preventDefault();
      const ctx = state.transferCtx;
      if (!ctx) return;
      const modeEl = document.querySelector('input[name="transferMode"]:checked');
      ctx.mode = modeEl ? modeEl.value : 'copy';
      if (ctx.scopeChoice) onTransferScopeChange(); // chốt lại lựa chọn phạm vi (chỉ quán / cả nhóm) trước khi thực hiện
      const targetVal = document.getElementById('transferTargetSelect').value;
      let target = null;
      if (targetVal === '__new__') {
        const name = document.getElementById('transferNewGroupName').value.trim();
        if (!name) { showToast('Hãy nhập tên nhóm mới'); return; }
        if (groupNameExists(name)) { showToast(`⚠️ Đã có nhóm tên "${name}" rồi!`); return; }
        const nowMs = Date.now();
        target = { id: newGroupId(), name, brandKeys: [], storeMemberIds: [], legacyStoreIds: [], createdAtMs: nowMs, updatedAtMs: nowMs };
        state.customGroups.unshift(target);
      } else {
        target = getGroupById(targetVal);
      }
      if (!target) return;
      applyTransfer(target, ctx);
      saveCustomGroups();
      if (ctx.fromClipboard && ctx.mode === 'move') state.groupClipboard = null;
      closeModal('groupTransferModal');
      state.transferCtx = null;
      selectGroup(target.id);
      showToast(`${ctx.mode === 'move' ? 'Đã di chuyển' : 'Đã thêm'} ${getTransferBrandCount(ctx)} nhóm con (${countTransferStores(ctx)} quán) vào "${target.name}"!`);
    }

    // ==================== SỬA KHU VỰC HIỂN THỊ ====================
    function openEditStoreAreaModal(event, storeId) {
      if (event) event.stopPropagation();
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      document.getElementById('editStoreAreaId').value = store.id;
      document.getElementById('editAreaModalStoreName').textContent = store.name;
      document.getElementById('editStoreAreaInput').value = store.area;
      document.getElementById('editStoreAreaOriginal').textContent = store.originalArea || store.area;
      document.getElementById('editStoreAreaModal').classList.remove('hidden');
      setTimeout(() => { const i = document.getElementById('editStoreAreaInput'); if (i) { i.focus(); i.select(); } }, 60);
    }

    function refreshAfterAreaChange(storeId) {
      renderStoreList();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) openStoreDetailModal(storeId);
    }

    function saveStoreAreaOverride(event) {
      event.preventDefault();
      const storeId = document.getElementById('editStoreAreaId').value;
      const newArea = document.getElementById('editStoreAreaInput').value.trim();
      if (!storeId || !newArea) return;
      const baseStore = getAllBaseStores().find(s => s.id === storeId);
      if (baseStore && newArea === baseStore.area) delete state.areaOverrides[storeId];
      else state.areaOverrides[storeId] = newArea;
      safeSaveJSON(STORAGE_KEYS.AREA_OVERRIDES, state.areaOverrides);
      closeModal('editStoreAreaModal');
      refreshAfterAreaChange(storeId);
      showToast('Đã cập nhật khu vực hiển thị!');
    }

    function resetStoreAreaOverride() {
      const storeId = document.getElementById('editStoreAreaId').value;
      if (!storeId) return;
      delete state.areaOverrides[storeId];
      safeSaveJSON(STORAGE_KEYS.AREA_OVERRIDES, state.areaOverrides);
      closeModal('editStoreAreaModal');
      refreshAfterAreaChange(storeId);
      showToast('Đã khôi phục khu vực gốc!');
    }
    function normalizeStoreComparisonText(str) {
      return normalizeVietnamese(str)
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function stripBrandPrefixForMatch(normStr, brandLabel = '') {
      let stripped = normStr
        .replace(/^(highlands coffee|highlands|hightlands|the coffee house|the coffe house|katinat coffee|katinat|phuc long coffee|phuc long|starbucks coffee|starbucks|trung nguyen legend|trung nguyen|passio coffee|passio|cheese coffee|cong ca phe|cong cafe|koi the|gong cha)\b\s*/g, '')
        .trim();
      if (brandLabel) {
        const normBrand = normalizeStoreComparisonText(brandLabel);
        if (normBrand && stripped.startsWith(normBrand)) {
          stripped = stripped.slice(normBrand.length).trim();
        }
      }
      stripped = stripped.replace(/^(coffee|quan ca phe|ca phe|cafe)\b\s*/g, '').trim();
      return stripped;
    }

    function findDuplicateStoreByName(inputName, excludeStoreId = null) {
      const normInput = normalizeStoreComparisonText(inputName);
      if (!normInput || normInput.length < 2) return null;
      const inputBrand = classifyCoffeeBrand(inputName);
      const inputBrandKey = getBrandCanonicalKey(inputBrand);
      const inputBranch = stripBrandPrefixForMatch(normInput, inputBrand);

      const allStores = getEnrichedStores();
      for (const s of allStores) {
        if (excludeStoreId && s.id === excludeStoreId) continue;
        const normExisting = normalizeStoreComparisonText(s.name);
        if (!normExisting) continue;

        // 1. Trùng hoàn toàn (bất kể hoa thường, dấu, ký tự gạch ngang)
        if (normInput === normExisting) {
          return { store: s, reason: 'trùng tên hoàn toàn' };
        }

        const existingBranch = stripBrandPrefixForMatch(normExisting, s.brand);
        const sameBrand = (inputBrandKey === s.brandKey);

        // 2. Chỉ báo trùng cụm tên khi KHÔNG phải trường hợp 1 bên chỉ có tên thương hiệu chung chung (ví dụ "NOVA COFFEE")
        // còn bên kia có thêm tên chi nhánh/đường cụ thể (ví dụ "Nova Coffee Lê Đình Thụ")
        if (normInput.length >= 4 && (normExisting.includes(normInput) || normInput.includes(normExisting))) {
          const oneIsBrandOnly = sameBrand && (!inputBranch || !existingBranch);
          if (!oneIsBrandOnly) {
            return { store: s, reason: 'trùng cụm tên / từ khóa chung' };
          }
        }

        // 3. Cùng thương hiệu và cả 2 đều có phần tên nhánh/đường cụ thể trùng hoặc chứa nhau
        if (sameBrand && inputBranch.length >= 3 && existingBranch.length >= 3) {
          if (existingBranch.includes(inputBranch) || inputBranch.includes(existingBranch)) {
            return { store: s, reason: 'trùng nhánh / khu vực cùng thương hiệu' };
          }
        }
      }
      return null;
    }

    function checkAddStoreDuplicateLive() {
      const nameVal = document.getElementById('newStoreName')?.value || '';
      const alertBox = document.getElementById('newStoreDuplicateAlert');
      if (!alertBox) return null;
      const dup = findDuplicateStoreByName(nameVal, null);
      if (dup) {
        alertBox.textContent = `⚠️ Đã có coffee tên này rồi: "${dup.store.name}" (${dup.store.area}).`;
        alertBox.classList.remove('hidden');
      } else {
        alertBox.classList.add('hidden');
        alertBox.textContent = '';
      }
      return dup;
    }

    function checkEditStoreDuplicateLive() {
      const storeId = document.getElementById('editStoreNameId')?.value || null;
      const nameVal = document.getElementById('editStoreNameInput')?.value || '';
      const alertBox = document.getElementById('editStoreDuplicateAlert');
      if (!alertBox) return null;
      const dup = findDuplicateStoreByName(nameVal, storeId);
      if (dup) {
        alertBox.textContent = `⚠️ Đã có coffee tên này rồi: "${dup.store.name}" (${dup.store.area}).`;
        alertBox.classList.remove('hidden');
      } else {
        alertBox.classList.add('hidden');
        alertBox.textContent = '';
      }
      return dup;
    }

    function openEditStoreNameModal(event, storeId) {
      if (event) event.stopPropagation();
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      document.getElementById('editStoreNameId').value = store.id;
      document.getElementById('editStoreNameInput').value = store.name;
      document.getElementById('editStoreFixedAddress').textContent = store.address;
      const alertBox = document.getElementById('editStoreDuplicateAlert');
      if (alertBox) { alertBox.classList.add('hidden'); alertBox.textContent = ''; }
      document.getElementById('editStoreNameModal').classList.remove('hidden');
    }

    function saveStoreNameOverride(event) {
      event.preventDefault();
      const storeId = document.getElementById('editStoreNameId').value;
      const newName = document.getElementById('editStoreNameInput').value.trim();
      if (!storeId || !newName) return;
      const dup = findDuplicateStoreByName(newName, storeId);
      if (dup) {
        checkEditStoreDuplicateLive();
        showToast(`⚠️ Đã có coffee tên này rồi: "${dup.store.name}"!`);
        return;
      }
      const baseStore = getAllBaseStores().find(s => s.id === storeId);
      if (baseStore && newName === baseStore.name) delete state.nameOverrides[storeId];
      else state.nameOverrides[storeId] = newName;
      delete state.brandOverrides[storeId];
      safeSaveJSON(STORAGE_KEYS.NAME_OVERRIDES, state.nameOverrides);
      safeSaveJSON(STORAGE_KEYS.BRAND_OVERRIDES, state.brandOverrides);
      closeModal('editStoreNameModal'); renderBrandChips(); renderStoreList(); populateStoreSelect();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) openStoreDetailModal(storeId);
      showToast('Đã đổi tên quán!');
    }

    function resetStoreNameOverride() {
      const storeId = document.getElementById('editStoreNameId').value;
      if (!storeId) return;
      delete state.nameOverrides[storeId];
      delete state.brandOverrides[storeId];
      safeSaveJSON(STORAGE_KEYS.NAME_OVERRIDES, state.nameOverrides);
      safeSaveJSON(STORAGE_KEYS.BRAND_OVERRIDES, state.brandOverrides);
      closeModal('editStoreNameModal'); renderBrandChips(); renderStoreList(); populateStoreSelect();
      showToast('Đã khôi phục tên gốc!');
    }

    // ==================== SỬA ĐỊA CHỈ QUÁN (v67) ====================
    // Dùng khi quán bị ghim trùng địa chỉ / vị trí quán khác: sửa chữ địa chỉ và (tuỳ chọn) ghim lại tọa độ.
    // - Quán trong data.js: lưu vào state.addressOverrides (không đụng data.js) và tọa độ vào coordOverrides.
    // - Quán tự thêm trên máy: sửa trực tiếp trong customStores.
    function updateEditAddressMapsLink() {
      const btn = document.getElementById('editStoreAddressMapsBtn');
      const storeId = (document.getElementById('editStoreAddressId') || {}).value;
      if (!btn || !storeId) return;
      const found = findEditableStoreById(storeId);
      if (!found) return;
      const nm = (state.nameOverrides && state.nameOverrides[storeId]) || found.store.name;
      const addr = (document.getElementById('editStoreAddressInput').value || '').trim() || found.store.address || '';
      btn.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${nm}, ${addr}`.trim())}`;
    }

    function openEditStoreAddressModal(event, storeId) {
      if (event) event.stopPropagation();
      const found = findEditableStoreById(storeId);
      if (!found) { showToast('Không tìm thấy quán để sửa địa chỉ.'); return; }
      const st = found.store;
      const displayName = (state.nameOverrides && state.nameOverrides[st.id]) || st.name;
      document.getElementById('editStoreAddressId').value = st.id;
      document.getElementById('editStoreAddressStoreName').textContent = displayName;
      document.getElementById('editStoreAddressInput').value = st.address || '';
      document.getElementById('editStoreAddressCurrent').textContent = st.address || '—';
      document.getElementById('editStoreAddressCoords').textContent = hasRealCoords(st)
        ? `Tọa độ đang ghim: ${st.lat.toFixed(5)}, ${st.lng.toFixed(5)}`
        : 'Tọa độ đang ghim: chưa có';
      document.getElementById('editStoreAddressCoordsInput').value = '';
      const dupBox = document.getElementById('editStoreAddressDupAlert');
      const dup = hasRealCoords(st) ? findDuplicateStoreAtCoords(st.id, { lat: st.lat, lng: st.lng }) : null;
      if (dupBox) {
        if (dup) {
          dupBox.textContent = `⚠️ Vị trí đang ghim trùng với quán "${dup.name}" (cách ${dup.distM} m). Hãy dán link / tọa độ đúng của quán này vào ô bên dưới rồi lưu.`;
          dupBox.classList.remove('hidden');
        } else {
          dupBox.classList.add('hidden');
          dupBox.textContent = '';
        }
      }
      const resetBtn = document.getElementById('btnResetStoreAddress');
      if (resetBtn) resetBtn.classList.toggle('hidden', !(found.isDefault && getAddressOverrideFor(st.id)));
      updateEditAddressMapsLink();
      document.getElementById('editStoreAddressModal').classList.remove('hidden');
    }

    // pinAfter = true: lưu địa chỉ xong mở luôn cửa sổ "Sửa vị trí" (có sẵn nút Tự dò tọa độ / Mở Maps) nếu chưa dán tọa độ mới
    function saveStoreAddressOverride(event, pinAfter = false) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      const storeId = document.getElementById('editStoreAddressId').value;
      const newAddr = document.getElementById('editStoreAddressInput').value.replace(/\s+/g, ' ').trim();
      if (!storeId) return;
      if (!newAddr) { showToast('Hãy nhập địa chỉ mới của quán.'); return; }
      const found = findEditableStoreById(storeId);
      if (!found) return;
      const st = found.store;

      const rawCoords = document.getElementById('editStoreAddressCoordsInput').value.trim();
      let newCoords = null;
      if (rawCoords) {
        const diag = diagnoseMapsInput(rawCoords);
        if (!diag.ok) {
          showToast(`⚠️ ${diag.message || 'Link / tọa độ chưa hợp lệ. Kiểm tra lại hoặc để trống.'}`);
          opsLog('warn', 'LINK', 'Sửa địa chỉ: link/tọa độ không hợp lệ', `quan=${st.name} ly_do=${diag.reason}`);
          return;
        }
        newCoords = diag.coords;
        const dupStore = findDuplicateStoreAtCoords(storeId, newCoords);
        if (dupStore && !window.confirm(`⚠️ Tọa độ vừa dán (${newCoords.lat.toFixed(5)}, ${newCoords.lng.toFixed(5)}) trùng với quán "${dupStore.name}" (cách ${dupStore.distM} m).\n\nBạn vẫn chắc chắn muốn lưu cho "${st.name}" chứ?`)) {
          return;
        }
      }

      const oldAddr = st.address || '';
      if (found.isDefault) {
        const orig = (DEFAULT_STORES.find(d => d.id === storeId) || {}).address || '';
        if (newAddr === orig) delete state.addressOverrides[storeId];
        else state.addressOverrides[storeId] = newAddr;
        safeSaveJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, state.addressOverrides);
      } else {
        st.address = newAddr;
        // Giữ nguyên tọa độ đang có (không để app tự quét lại theo địa chỉ) — trừ tọa độ OSM tự đoán thì để quét lại theo địa chỉ mới
        if (st.geoAddr !== undefined && !isAutoGeoSource(st.geoSource)) st.geoAddr = newAddr;
        st.updatedAtMs = Date.now();
        safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      }
      opsLog('info', 'LINK', 'Sửa địa chỉ quán', `quan=${st.name} cu="${oldAddr}" moi="${newAddr}" macDinh=${found.isDefault} ghimLai=${Boolean(newCoords)}`);

      if (newCoords) {
        const ok = applyManualCoordsToStore(storeId, newCoords, 'open_maps', false, rawCoords);
        if (ok) verifyStoreCoord(null, storeId, true);
      }

      closeModal('editStoreAddressModal');
      renderStoreList();
      updateGeoUi();
      updateDataJsStatusUi();
      const detailOpen = state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden');
      if (pinAfter && !newCoords) {
        if (detailOpen) closeModal('detailModal');
        openOverwriteCoordsModal(storeId);
        showToast('Đã lưu địa chỉ — hãy ghim lại vị trí quán (Tự dò tọa độ hoặc dán link Maps).');
        return;
      }
      if (detailOpen) openStoreDetailModal(storeId);
      showToast(newCoords
        ? `✓ Đã lưu địa chỉ & ghim lại vị trí (${newCoords.lat.toFixed(4)}, ${newCoords.lng.toFixed(4)})!`
        : 'Đã lưu địa chỉ (giữ nguyên tọa độ). Cần ghim lại vị trí thì bấm "Lưu & ghim lại vị trí".');
    }

    function resetStoreAddressOverride() {
      const storeId = document.getElementById('editStoreAddressId').value;
      if (!storeId) return;
      if (state.addressOverrides && state.addressOverrides[storeId] !== undefined) {
        delete state.addressOverrides[storeId];
        safeSaveJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, state.addressOverrides);
      }
      closeModal('editStoreAddressModal');
      renderStoreList();
      updateGeoUi();
      updateDataJsStatusUi();
      if (state.activeModalStoreId === storeId && !document.getElementById('detailModal').classList.contains('hidden')) openStoreDetailModal(storeId);
      showToast('Đã khôi phục địa chỉ gốc!');
    }

    // ==================== XUẤT data.js (v67) ====================
    // Trình duyệt không tự ghi đè file trong GitHub được, nên app gom TOÀN BỘ quán hiện tại (data.js + quán mới thêm +
    // các chỉnh sửa tên / địa chỉ / khu vực / ổ cắm / tọa độ) thành file data.js mới để bạn chép đè.
    const DATAJS_BEGIN_MARK = '// ===== DANH SÁCH QUÁN: BẮT ĐẦU';
    const DATAJS_END_MARK = '// ===== DANH SÁCH QUÁN: KẾT THÚC';

    function jsQuote(str) {
      return "'" + String(str === undefined || str === null ? '' : str).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' ') + "'";
    }

    function collectStoresForDataJs() {
      const rows = [];
      getAllBaseStores().forEach(s => {
        const id = s.id;
        const nameOv = state.nameOverrides && state.nameOverrides[id];
        const areaOv = state.areaOverrides && state.areaOverrides[id];
        const brandOv = state.brandOverrides && state.brandOverrides[id];
        const sockOv = state.socketOverrides && state.socketOverrides[id];
        const sizeOv = state.sizeOverrides && state.sizeOverrides[id];
        const row = {
          id,
          name: (typeof nameOv === 'string' && nameOv.trim()) ? nameOv.trim() : s.name,
          brand: (typeof brandOv === 'string' && brandOv.trim()) ? brandOv.trim() : s.brand,
          area: (typeof areaOv === 'string' && areaOv.trim()) ? areaOv.trim() : s.area,
          district: s.district,
          address: s.address,
          lat: s.lat,
          lng: s.lng,
          openHour: s.openHour,
          closeHour: s.closeHour,
          hoursText: s.hoursText,
          storeType: s.storeType,
          sizeCategory: (sizeOv && sizeOv.sizeCategory) ? sizeOv.sizeCategory : s.sizeCategory,
          capacityEstimate: (sizeOv && sizeOv.capacityEstimate) ? sizeOv.capacityEstimate : s.capacityEstimate,
          socketLevel: sockOv ? sockOv.socketLevel : s.socketLevel,
          socketNote: sockOv ? sockOv.socketNote : s.socketNote,
          crowdWeekday: s.crowdWeekday,
          crowdWeekend: s.crowdWeekend
        };
        if (s.isCustom) row.isCustom = true;
        if (typeof s.baselineLat === 'number' && typeof s.baselineLng === 'number'
          && (Math.abs(s.baselineLat - s.lat) > 1e-9 || Math.abs(s.baselineLng - s.lng) > 1e-9)) {
          row.baselineLat = s.baselineLat;
          row.baselineLng = s.baselineLng;
        }
        if (s.geoSource && s.geoSource !== 'default') row.geoSource = s.geoSource;
        if (s.geoPrecision) row.geoPrecision = s.geoPrecision;
        if (s.geoAddr !== undefined) row.geoAddr = row.address;
        if (s.geoV !== undefined) row.geoV = s.geoV;
        rows.push(row);
      });

      // Giữ nguyên thứ tự cũ trong data.js; quán mới (chưa có trong data.js) nối vào cuối theo thời điểm thêm
      const order = new Map(DEFAULT_STORES.map((d, i) => [d.id, i]));
      const known = rows.filter(r => order.has(r.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
      const fresh = rows.filter(r => !order.has(r.id)).map((r, i) => ({ r, i, ts: Number(String(r.id).split('_')[1]) || 0 }))
        .sort((a, b) => (a.ts - b.ts) || (a.i - b.i)).map(x => x.r);
      return [...known, ...fresh];
    }

    function serializeStoresForDataJs(rows) {
      const numArr = a => '[' + (Array.isArray(a) ? a : []).map(n => String(Number(n))).join(', ') + ']';
      const out = ['const DEFAULT_STORES = ['];
      rows.forEach((r, idx) => {
        const props = [
          ['id', jsQuote(r.id)], ['name', jsQuote(r.name)], ['brand', jsQuote(r.brand)], ['area', jsQuote(r.area)],
          ['district', jsQuote(r.district)], ['address', jsQuote(r.address)],
          ['lat', String(r.lat)], ['lng', String(r.lng)],
          ['openHour', String(r.openHour)], ['closeHour', String(r.closeHour)], ['hoursText', jsQuote(r.hoursText)],
          ['storeType', jsQuote(r.storeType)], ['sizeCategory', jsQuote(r.sizeCategory)], ['capacityEstimate', jsQuote(r.capacityEstimate)],
          ['socketLevel', jsQuote(r.socketLevel)], ['socketNote', jsQuote(r.socketNote)],
          ['crowdWeekday', numArr(r.crowdWeekday)], ['crowdWeekend', numArr(r.crowdWeekend)]
        ];
        if (r.isCustom) props.push(['isCustom', 'true']);
        if (r.baselineLat !== undefined) { props.push(['baselineLat', String(r.baselineLat)]); props.push(['baselineLng', String(r.baselineLng)]); }
        if (r.geoSource) props.push(['geoSource', jsQuote(r.geoSource)]);
        if (r.geoPrecision) props.push(['geoPrecision', jsQuote(r.geoPrecision)]);
        if (r.geoAddr !== undefined) props.push(['geoAddr', jsQuote(r.geoAddr)]);
        if (r.geoV !== undefined) props.push(['geoV', String(r.geoV)]);
        out.push('      {');
        out.push(props.filter(([k]) => !(k === 'brand' && !r.brand)).map(([k, v]) => `        ${k}: ${v}`).join(',\n'));
        out.push('      }' + (idx < rows.length - 1 ? ',' : ''));
      });
      out.push('    ];');
      return out.join('\n');
    }

    function updateDataJsStatusUi() {
      const el = document.getElementById('dataJsStatusText');
      if (!el) return;
      const all = getAllBaseStores();
      const inFile = new Set(DEFAULT_STORES.map(d => d.id));
      const fresh = all.filter(s => !inFile.has(s.id)).length;
      el.textContent = fresh > 0
        ? `Hiện có ${all.length} quán: ${all.length - fresh} đã nằm trong data.js, ${fresh} quán mới CHƯA có trong data.js. Bấm nút trên rồi chép đè file data.js lên GitHub để lưu vĩnh viễn (tên / địa chỉ / tọa độ đã sửa cũng được gộp vào).`
        : `Hiện có ${all.length} quán, tất cả đã nằm trong data.js. Tên / địa chỉ / tọa độ bạn đã sửa trên máy cũng được gộp vào khi xuất.`;
    }

    async function exportDataJs() {
      try {
        const rows = collectStoresForDataJs();
        const block = serializeStoresForDataJs(rows);
        let source = '';
        try {
          const res = await fetch('data.js?ts=' + Date.now(), { cache: 'no-store' });
          if (res.ok) source = await res.text();
        } catch (e) { /* mở từ file:// hoặc mất mạng: dùng chế độ xuất riêng khối danh sách quán */ }

        const bIdx = source.indexOf(DATAJS_BEGIN_MARK);
        const eIdx = source.indexOf(DATAJS_END_MARK);
        let fullText;
        let filename;
        if (bIdx >= 0 && eIdx > bIdx) {
          const beginLineEnd = source.indexOf('\n', bIdx);
          fullText = source.slice(0, beginLineEnd + 1) + block + '\n' + source.slice(eIdx);
          filename = 'data.js';
        } else {
          fullText = `${DATAJS_BEGIN_MARK} (dán đè toàn bộ phần giữa 2 dòng đánh dấu trong data.js) =====\n${block}\n${DATAJS_END_MARK} =====\n`;
          filename = 'data-danh-sach-quan.js';
        }
        triggerFileDownload(new Blob([fullText], { type: 'text/javascript;charset=utf-8' }), filename);
        opsLog('info', 'DATAJS', 'Xuất data.js', `quan=${rows.length} file=${filename} dung_data_js_hien_tai=${filename === 'data.js'}`);
        showToast(filename === 'data.js'
          ? `Đã xuất data.js (${rows.length} quán) — chép đè lên file data.js trong GitHub!`
          : `Không đọc được data.js hiện tại nên đã xuất riêng danh sách ${rows.length} quán (data-danh-sach-quan.js) — dán vào giữa 2 dòng đánh dấu trong data.js.`);
      } catch (err) {
        opsLog('error', 'DATAJS', 'Lỗi xuất data.js', String(err && err.message || err));
        showBanner('error', 'Không thể xuất data.js', 'Trình duyệt chặn tải file tự động hoặc có lỗi khi gom danh sách quán.');
      }
    }
// =========================================================================
    // [MỚI] DỮ LIỆU & ĐIỀU KHIỂN TRANG MINI "GHI CHÚ" (5 CỤM ĐỊA ĐIỂM)
    // - Muốn thêm hoặc sửa chữ giải thích sau này, bạn chỉ cần sửa trong mảng CLUSTER_NOTE_ITEMS bên dưới,
    //   trang mini sẽ tự động co giãn chiều cao vừa khít với nội dung mới.
    // =========================================================================
    const CLUSTER_NOTE_ITEMS = [
      {
        badge: '🛣️ Mặt tiền',
        badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
        title: 'Mặt tiền đường lớn / Khách vãng lai',
        desc: 'Quán nằm trên các trục đường chính đông xe qua lại. Thường đông vào giờ đi làm sáng (07h–09h) và tối (19h–21h), buổi trưa (12h–14h) thường thoáng.'
      },
      {
        badge: '🏘️ Khu dân cư',
        badgeClass: 'bg-emerald-100 text-emerald-950 border-emerald-300',
        title: 'Khu dân cư / Nội khu / Đường nhánh',
        desc: 'Quán nằm trong khu dân cư, chung cư hoặc đường nội khu yên tĩnh. Phù hợp ngồi thư giãn, ít ồn ào xe cộ; đông hơn vào sáng cuối tuần.'
      },
      {
        badge: '💻 Study/Work',
        badgeClass: 'bg-indigo-100 text-indigo-950 border-indigo-300',
        title: 'Không gian 2 tầng / Học tập & Làm việc',
        desc: 'Quán không gian rộng, nhiều bàn dài và nhiều ổ cắm điện. Khách thường ngồi lâu từ 2–4 tiếng để chạy deadline hoặc học bài (cao điểm 09h–17h và 19h–21h).'
      },
      {
        badge: '🏢 Văn phòng',
        badgeClass: 'bg-sky-100 text-sky-950 border-sky-300',
        title: 'Cụm Văn phòng / Tòa nhà hành chính',
        desc: 'Quán nằm gần cao ốc văn phòng, khu công nghiệp hoặc trung tâm hành chính. Rất đông giờ cà phê sáng (07h30–09h) và nghỉ trưa (11h30–13h30), nhưng rất vắng vào Thứ 7 & Chủ nhật.'
      },
      {
        badge: '🏬 TTTM',
        badgeClass: 'bg-rose-100 text-rose-950 border-rose-300',
        title: 'Trung tâm thương mại / Khu mua sắm',
        desc: 'Quán nằm bên trong Aeon Mall, Vincom, Plaza, siêu thị... Thường vắng vào sáng sớm nhưng tăng mạnh từ trưa đến tối và cực kỳ đông vào dịp cuối tuần, Lễ/Tết.'
      }
    ];

    // Hàm vẽ nội dung vào trang mini (tự chạy khi mở)
    function renderClusterNoteMiniContent() {
      const box = document.getElementById('clusterNoteMiniContent');
      if (!box) return;
      box.innerHTML = CLUSTER_NOTE_ITEMS.map(item => `
        <div class="bg-hl-cream/85 rounded-xl p-2.5 border border-hl-brown/10 space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="inline-block text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${item.badgeClass}">${item.badge}</span>
            <span class="text-[11px] font-bold text-hl-brown">${item.title}</span>
          </div>
          <p class="text-[11px] text-hl-brown/85 leading-snug">${item.desc}</p>
        </div>
      `).join('');
    }

    // Hàm Bật / Tắt trang mini khi nhấn nút "📝 Ghi chú"
    function toggleClusterNoteMiniPage() {
      const miniPage = document.getElementById('clusterNoteMiniPage');
      if (!miniPage) return;
      const isHidden = miniPage.classList.contains('hidden');
      if (isHidden) {
        renderClusterNoteMiniContent(); // Đổ dữ liệu mới nhất trước khi mở
        miniPage.classList.remove('hidden');
      } else {
        miniPage.classList.add('hidden');
      }
    }

    // Hàm Tắt trang mini khi nhấn nút "✕ Đóng"
    function closeClusterNoteMiniPage() {
      const miniPage = document.getElementById('clusterNoteMiniPage');
      if (miniPage) miniPage.classList.add('hidden');
    }
    // ==================== BỘ MÁY CHẨN ĐOÁN ĐỘ ĐÔNG KHÁCH ĐA NHÂN TỐ (v67) ====================
    const CROWD_CLUSTERS = {
      MALL_RETAIL: {
        key: 'MALL_RETAIL',
        label: 'TTTM / Khu mua sắm',
        shortLabel: '🏬 TTTM',
        appConversionMultiplier: 1.12,
        weekendShift: 19,
        holidayShift: 26,
        rainDineInShift: 8,
        rainAppShift: 14,
        hotDineInShift: 16,
        baselineCurveWeekday: [0, 0, 22, 34, 46, 58, 74, 68, 52, 46, 52, 68, 82, 88, 84, 62, 22],
        baselineCurveWeekend: [0, 0, 34, 52, 74, 84, 92, 92, 86, 86, 92, 95, 95, 95, 90, 72, 26]
      },
      OFFICE_CORE: {
        key: 'OFFICE_CORE',
        label: 'Cụm Văn phòng / Hành chính',
        shortLabel: '🏢 Văn phòng',
        appConversionMultiplier: 1.38,
        weekendShift: -21,
        holidayShift: -28,
        rainDineInShift: -16,
        rainAppShift: 28,
        hotDineInShift: 12,
        baselineCurveWeekday: [24, 58, 82, 68, 44, 42, 76, 66, 38, 34, 42, 52, 60, 68, 64, 42, 18],
        baselineCurveWeekend: [12, 24, 38, 44, 42, 38, 42, 40, 36, 38, 44, 48, 52, 54, 48, 34, 15]
      },
      STUDY_WORK_HUB: {
        key: 'STUDY_WORK_HUB',
        label: 'Không gian 2 tầng / Học tập & Laptop',
        shortLabel: '💻 Study/Work',
        appConversionMultiplier: 1.18,
        weekendShift: 8,
        holidayShift: 12,
        rainDineInShift: -8,
        rainAppShift: 22,
        hotDineInShift: 14,
        baselineCurveWeekday: [22, 48, 72, 66, 52, 46, 62, 58, 44, 42, 50, 58, 68, 78, 78, 58, 28],
        baselineCurveWeekend: [25, 50, 76, 82, 72, 64, 60, 60, 62, 66, 74, 80, 84, 86, 82, 62, 32]
      },
      RESIDENTIAL_LOCAL: {
        key: 'RESIDENTIAL_LOCAL',
        label: 'Khu dân cư / Nội khu',
        shortLabel: '🏘️ Khu dân cư',
        appConversionMultiplier: 1.24,
        weekendShift: 11,
        holidayShift: 15,
        rainDineInShift: -14,
        rainAppShift: 26,
        hotDineInShift: 9,
        baselineCurveWeekday: [16, 42, 62, 56, 40, 36, 50, 46, 32, 32, 40, 50, 60, 70, 66, 46, 20],
        baselineCurveWeekend: [22, 48, 72, 76, 62, 52, 48, 48, 48, 52, 62, 72, 76, 76, 70, 52, 25]
      },
      STREET_PASSBY: {
        key: 'STREET_PASSBY',
        label: 'Mặt tiền đường lớn / Vãng lai',
        shortLabel: '🛣️ Mặt tiền',
        appConversionMultiplier: 1.28,
        weekendShift: 5,
        holidayShift: 10,
        rainDineInShift: -12,
        rainAppShift: 24,
        hotDineInShift: 11,
        baselineCurveWeekday: [24, 54, 78, 68, 48, 42, 64, 58, 38, 36, 46, 56, 66, 78, 78, 56, 28],
        baselineCurveWeekend: [26, 54, 80, 84, 70, 60, 56, 56, 56, 60, 70, 76, 82, 86, 82, 62, 32]
      }
    };
function classifyStoreCluster(store) {
      const text = normalizeVietnamese(`${store.name || ''} ${store.storeType || ''} ${store.area || ''} ${store.address || ''}`);
      if (/aeon|mall|trung tam thuong mai|plaza|vincom|gigamall|crescent|takashimaya|estella|lotte|emart|van hanh|parcel/.test(text)) {
        return CROWD_CLUSTERS.MALL_RETAIL;
      }
      if (/van phong|office|toa nha|tower|etwon|etow|cong hoa|nguyen hue|le loi|dong khoi|ham nghi|ton duc thang|khu che xuat|khu cong nghiep|kcn|quan 1|q 1|quan 3|q 3|quan 5|q 5|su van hanh/.test(text)) {
        return CROWD_CLUSTERS.OFFICE_CORE;
      }
      if (/2 tang|3 tang|rong rai|san vuon|garden|flagship|signature|celadon/.test(text) || (store.sizeCategory === 'large' && store.socketLevel === 'high')) {
        return CROWD_CLUSTERS.STUDY_WORK_HUB;
      }
      // Nhận diện nhóm Khu dân cư ngoại thành / Trục đường lớn (Trung Mỹ Tây, Q.12, Hóc Môn, Bình Tân, Vĩnh Lộc, Tân Phú...)
      if (/trung my tay|quan 12|q 12|hoc mon|vinh loc|binh tan|binh hung hoa|tan phu|khu dan cu|kdc|noi khu|duong so|chung cu|cu xa|ten lua|binh tri dong/.test(text) || store.sizeCategory === 'small') {
        return CROWD_CLUSTERS.RESIDENTIAL_LOCAL;
      }
      return CROWD_CLUSTERS.STREET_PASSBY;
    }

    function parseCapacityNumber(store) {
      const raw = String(store.capacityEstimate || '');
      const nums = raw.match(/\d+/g);
      if (nums && nums.length >= 2) {
        return Math.round((Number(nums[0]) + Number(nums[1])) / 2);
      }
      if (nums && nums.length === 1) return Number(nums[0]);
      if (store.sizeCategory === 'large') return 85;
      if (store.sizeCategory === 'medium') return 52;
      return 32;
    }

    function getPersonalCalibrationOffset(storeId, hourInt) {
      const scoreMap = { 'Vắng khách': 26, 'Vừa phải': 56, 'Rất đông': 86 };
      const allLogs = [
        ...(Array.isArray(state.journal) ? state.journal : []),
        ...(Array.isArray(state.archive30d) ? state.archive30d : []),
        // Quan sát bên ngoài được dùng để hiệu chỉnh biểu đồ nhưng không phải check-in.
        ...(Array.isArray(state.crowdObservations) ? state.crowdObservations : [])
      ];
      const obsSummaryRec = (state.crowdObsSummary && state.crowdObsSummary[storeId] && state.crowdObsSummary[storeId].hours) || null;
      if (!allLogs.length && !obsSummaryRec) return { offset: 0, sampleCount: 0 };

      let weightedSum = 0;
      let totalWeight = 0;
      let sampleCount = 0;

      // Quan sát cũ đã được tổng hợp (không còn bản ghi thô): cộng lại đúng công thức trọng số như bản ghi thô.
      if (obsSummaryRec) {
        for (const hKey of Object.keys(obsSummaryRec)) {
          const cell = obsSummaryRec[hKey];
          const diffH = Math.abs(Number(hKey) - hourInt);
          if (!cell || !(cell.n > 0) || !Number.isFinite(diffH) || diffH > 1) continue;
          const w = diffH === 0 ? 1.0 : 0.45;
          weightedSum += (cell.sum - 55 * cell.n) * 0.38 * w;
          totalWeight += w * cell.n;
          sampleCount += cell.n;
        }
      }

      for (const log of allLogs) {
        if (!log || log.storeId !== storeId) continue;
        const actual = scoreMap[log.crowdActual];
        if (typeof actual !== 'number') continue;
        const d = new Date(log.checkinAtMs || Date.now());
        const diffH = Math.abs(d.getHours() - hourInt);
        if (diffH <= 1) {
          const w = diffH === 0 ? 1.0 : 0.45;
          weightedSum += (actual - 55) * 0.38 * w;
          totalWeight += w;
          sampleCount += 1;
        }
      }
      if (totalWeight === 0) return { offset: 0, sampleCount: 0 };
      const offset = Math.max(-22, Math.min(22, Math.round(weightedSum / totalWeight)));
      return { offset, sampleCount };
    }

    function getBranchFingerprintSeed(store) {
      const uniqueStr = `${store.id || ''}|${store.name || ''}|${store.address || ''}`;
      let hash = 2166136261;
      for (let i = 0; i < uniqueStr.length; i++) {
        hash ^= uniqueStr.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return Math.abs(hash);
    }

    // Dựng đường cong 17 mốc giờ (06h -> 22h) sát thực tế Google Maps Live từng khu vực
    function buildSmartArchetypeCurve(store, isWeekend) {
      const fullText = normalizeVietnamese(
        `${store.name || ''} ${store.brand || ''} ${store.storeType || ''} ${store.area || ''} ${store.address || ''} ${store.socketNote || ''}`
      );

      const seed = getBranchFingerprintSeed(store);
      const branchBias = (seed % 7) - 3; // Lệch tự nhiên từng chi nhánh (-3% đến +3%)
      const microJitter = (hourIdx) => (((Math.abs(seed + hourIdx * 37) % 7) - 3));

      // Mốc giờ: 6h  7h  8h  9h 10h 11h 12h 13h 14h 15h 16h 17h 18h 19h 20h 21h 22h
      // Mặc định mặt tiền/khu dân cư: Đông sáng (7h-9h) & tối (19h-21h), VẮNG buổi trưa (12h-14h)
      let curve = isWeekend
        ? [24, 58, 82, 78, 56, 40, 32, 30, 36, 48, 60, 72, 82, 86, 80, 56, 26]
        : [22, 60, 80, 68, 46, 36, 28, 26, 32, 44, 54, 64, 74, 80, 76, 52, 24];

      if (/aeon|mall|trung tam thuong mai|plaza|vincom|gigamall|crescent|takashimaya|lotte|emart|van hanh/.test(fullText)) {
        // Nhóm TTTM: Trưa & Tối rất đông
        curve = isWeekend
          ? [10, 20, 38, 56, 76, 88, 92, 92, 86, 84, 88, 92, 95, 95, 88, 68, 25]
          : [10, 15, 28, 40, 54, 72, 82, 78, 64, 56, 62, 74, 84, 88, 82, 60, 22];
      } else if (/quan 1|q 1|quan 3|q 3|quan 5|q 5|cong hoa|nguyen hue|le loi|dong khoi|su van hanh|van phong|tower|etow/.test(fullText)) {
        // Nhóm Văn phòng / Trung tâm: Đông giờ đi làm sáng & nghỉ trưa
        curve = isWeekend
          ? [16, 36, 58, 68, 66, 60, 58, 56, 58, 62, 68, 72, 76, 76, 68, 48, 22]
          : [24, 62, 84, 72, 54, 74, 86, 78, 52, 46, 52, 60, 66, 70, 64, 44, 20];
      } else if (/lab|roastery|specialty|xuong|artisan|brew|pour/.test(fullText)) {
        curve = isWeekend
          ? [12, 28, 56, 78, 84, 72, 56, 58, 72, 80, 76, 62, 48, 42, 34, 22, 14]
          : [12, 26, 50, 72, 76, 62, 46, 50, 66, 72, 68, 54, 42, 36, 28, 18, 12];
      } else if (/24h|24\/7|thuc|three oclock|study|work|coworking/.test(fullText) || (store.socketLevel === 'high' && store.sizeCategory === 'large')) {
        // Nhóm ngồi học/làm việc 2 tầng rộng rãi: trưa vừa phải, chiều tối đông
        curve = isWeekend
          ? [22, 46, 72, 80, 76, 64, 56, 54, 62, 72, 78, 78, 76, 82, 84, 72, 52]
          : [20, 44, 68, 74, 68, 56, 48, 46, 56, 66, 70, 68, 68, 78, 80, 68, 48];
      } else if (/take away|takeaway|kiosk|ki-ot|nho gon/.test(fullText) || store.sizeCategory === 'small') {
        curve = isWeekend
          ? [24, 54, 72, 62, 46, 38, 42, 38, 34, 38, 44, 50, 56, 60, 50, 32, 16]
          : [28, 66, 80, 58, 38, 44, 54, 44, 32, 32, 38, 46, 50, 54, 44, 26, 14];
      }

      return curve.map((val, idx) => Math.max(10, Math.min(95, val + branchBias + microJitter(idx))));
    }

    function hasGenericDefaultCurve(arr) {
      if (!Array.isArray(arr) || arr.length < 17) return true;
      const minVal = Math.min(...arr);
      const maxVal = Math.max(...arr);
      return (maxVal - minVal) <= 5;
    }

    // ==================== (v67) HỒ SƠ 7 NGÀY (T2 -> CN) - mô phỏng giống Google "Popular times" ====================
    // Mỗi ngày có hệ số theo 4 mốc: sáng (8h), trưa (12h30), chiều (16h), tối (19h30). Nội suy mượt giữa các mốc.
    const CROWD_DAY_PROFILES = [
      { short: 'T2', name: 'Thứ 2', m: 1.04, n: 0.96, a: 0.93, e: 0.92 },
      { short: 'T3', name: 'Thứ 3', m: 1.02, n: 0.95, a: 0.93, e: 0.91 },
      { short: 'T4', name: 'Thứ 4', m: 1.01, n: 0.97, a: 0.95, e: 0.94 },
      { short: 'T5', name: 'Thứ 5', m: 1.00, n: 0.99, a: 0.98, e: 0.99 },
      { short: 'T6', name: 'Thứ 6', m: 0.98, n: 1.00, a: 1.03, e: 1.08 },
      { short: 'T7', name: 'Thứ 7', m: 0.90, n: 1.03, a: 1.08, e: 1.10 },
      { short: 'CN', name: 'Chủ nhật', m: 0.88, n: 1.04, a: 1.07, e: 0.98 }
    ];

    function getTodayDayIdx() {
      return (new Date().getDay() + 6) % 7;
    }

    function getDayFactorAtHour(dayIdx, hourInt) {
      const p = CROWD_DAY_PROFILES[dayIdx] || CROWD_DAY_PROFILES[0];
      const anchors = [[8, p.m], [12.5, p.n], [16, p.a], [19.5, p.e]];
      if (hourInt <= anchors[0][0]) return anchors[0][1];
      if (hourInt >= anchors[3][0]) return anchors[3][1];
      for (let i = 0; i < 3; i++) {
        const [h1, f1] = anchors[i];
        const [h2, f2] = anchors[i + 1];
        if (hourInt >= h1 && hourInt <= h2) return f1 + (f2 - f1) * ((hourInt - h1) / (h2 - h1));
      }
      return 1;
    }

    function applyDayProfileToCurve(baseCurve, dayIdx) {
      return baseCurve.map((v, idx) => {
        const val = (typeof v === 'number' ? v : 40) * getDayFactorAtHour(dayIdx, idx + 6);
        return Math.max(5, Math.min(98, Math.round(val)));
      });
    }

    function diagnoseCrowdAtHour(store, hourFloat, isWeekend, options = {}) {
      if (hourFloat < store.openHour || hourFloat >= store.closeHour) {
        return null;
      }

      const cluster = classifyStoreCluster(store);
      const rawHourly = isWeekend ? store.crowdWeekend : store.crowdWeekday;

      const baseCurve = (store.isCustom || hasGenericDefaultCurve(rawHourly))
        ? buildSmartArchetypeCurve(store, isWeekend)
        : rawHourly;
      // (v67) Khi biểu đồ 7 ngày truyền dayIdx -> điều chỉnh đường cong theo đúng thứ trong tuần
      const historicalCurve = (options && Number.isInteger(options.dayIdx))
        ? applyDayProfileToCurve(baseCurve, options.dayIdx)
        : baseCurve;

      const currIdx = Math.max(0, Math.min(16, Math.floor(hourFloat) - 6));
      const nextIdx = Math.min(16, currIdx + 1);
      const currHourInt = currIdx + 6;
      const frac = Math.max(0, Math.min(1, hourFloat - Math.floor(hourFloat)));

      const histCurr = historicalCurve[currIdx] ?? 40;
      const histNext = historicalCurve[nextIdx] ?? histCurr;
      const smoothFrac = histNext >= histCurr ? Math.pow(frac, 1.2) : frac;
      const expectedBaseline = Math.max(10, Math.min(95, Math.round(histCurr + (histNext - histCurr) * smoothFrac)));

      let dineInPct = expectedBaseline;

      // Đơn App đi trước cao điểm 20 phút (giảm sóng cộng ảo ở khu dân cư/mặt tiền ngoại thành)
      const leadHourFloat = Math.min(store.closeHour - 0.1, hourFloat + 0.35);
      const leadIdx = Math.max(0, Math.min(16, Math.floor(leadHourFloat) - 6));
      const leadNextIdx = Math.min(16, leadIdx + 1);
      const leadFrac = Math.max(0, Math.min(1, leadHourFloat - Math.floor(leadHourFloat)));
      const leadRaw = (historicalCurve[leadIdx] ?? histCurr) + ((historicalCurve[leadNextIdx] ?? histNext) - (historicalCurve[leadIdx] ?? histCurr)) * leadFrac;

      const isOfficeOrMall = (cluster.key === 'OFFICE_CORE' || cluster.key === 'MALL_RETAIL');
      const isMorningAppWave = hourFloat >= 7.15 && hourFloat <= 8.65;
      const isLunchAppWave = hourFloat >= 11.2 && hourFloat <= 13.25;
      const isEveningAppWave = hourFloat >= 18.2 && hourFloat <= 20.2;
      const appWaveBoost = isMorningAppWave ? 12 : (isLunchAppWave ? (isOfficeOrMall ? 20 : 6) : (isEveningAppWave ? 12 : 0));
      let appLoadPct = (leadRaw * 0.72 + appWaveBoost) * (isOfficeOrMall ? cluster.appConversionMultiplier : 1.05);

      const weather = options.weather || state.crowdWeather || 'normal';
      const flashSale = options.flashSale !== undefined ? options.flashSale : Boolean(state.crowdFlashSale);
      const newTrend = options.newTrend !== undefined ? options.newTrend : Boolean(state.crowdNewTrend);

      let dayPartLabel = 'Chiều tối (ngồi lâu)';
      let turnoverRate = 0.65;
      if (hourFloat < 10.5) {
        dayPartLabel = 'Sáng sớm (mang đi / quay vòng nhanh)';
        turnoverRate = 1.35;
      } else if (hourFloat < 14.5) {
        dayPartLabel = 'Giờ trưa (nghỉ trưa / nắng nóng)';
        turnoverRate = 1.05;
      }

      if (weather === 'rain') {
        dineInPct += cluster.rainDineInShift;
        appLoadPct += cluster.rainAppShift;
      } else if (weather === 'hot') {
        dineInPct += isOfficeOrMall ? cluster.hotDineInShift : -4;
        appLoadPct += 8;
      } else if (weather === 'holiday') {
        dineInPct += cluster.holidayShift;
        appLoadPct += 14;
      }

      const isMajorChain = ['highlands', 'katinat', 'thecoffeehouse', 'phuclong', 'starbucks', 'cheesecoffee', 'congcaphe', 'phoenixcafe', 'phoenixcoffee', 'vivastar'].includes(store.brandKey);
      if (flashSale) {
        appLoadPct += isMajorChain ? 28 : 18;
        dineInPct += 5;
      }
      if (newTrend) {
        dineInPct += isMajorChain ? 12 : 8;
        appLoadPct += isMajorChain ? 12 : 8;
      }

// =========================================================================
      // [NÂNG CẤP v67] HIỆU CHỈNH ĐỘ ĐÔNG SÁT GOOGLE LIVE THEO QUY MÔ + Ổ CẮM + SỨC CHỨA
      // =========================================================================
      const capacitySeats = parseCapacityNumber(store);

      // 1. Hệ số hấp thụ khách theo Quy mô & Sức chứa thực tế:
      // - Quán lớn (>70 ghế) sức chứa rộng -> cùng lượng khách nhưng % lấp đầy bàn thấp hơn (-7% đến -10%)
      // - Quán nhỏ (<35 ghế) ít bàn -> chỉ cần thêm 5-7 khách là kín chỗ (+7% đến +10%)
      if (store.sizeCategory === 'large') {
        dineInPct -= capacitySeats >= 90 ? 10 : 7;
      } else if (store.sizeCategory === 'small') {
        dineInPct += capacitySeats <= 28 ? 10 : 7;
      }

      // 2. Hệ số thời gian giữ chỗ theo Mật độ ổ cắm (Socket Retention Factor):
      // - Vào khung giờ làm việc/học bài (09h - 17h30), quán nhiều ổ cắm khách ngồi lâu (2-4 tiếng)
      //   nên bàn xoay vòng chậm -> thực tế đông bàn hơn biểu đồ gốc (+6%).
      // - Quán ít ổ cắm khách uống xong đi nhanh -> bàn trống nhanh hơn (-5%).
      const isWorkStudyWindow = hourFloat >= 9.0 && hourFloat <= 17.5;
      if (isWorkStudyWindow) {
        if (store.socketLevel === 'high') dineInPct += 6;
        else if (store.socketLevel === 'low') dineInPct -= 5;
      }

      // 3. Cộng/trừ sai số từ lịch sử Check-in thực tế của chính bạn
      const calib = getPersonalCalibrationOffset(store.id, currHourInt);
      dineInPct += calib.offset;

      // 4. Ngưỡng nghẽn quầy pha chế theo sức chứa thực tế
      const barThreshold = store.sizeCategory === 'large' ? 86 : (store.sizeCategory === 'medium' ? 76 : 65);
      const ceilingTriggered = appLoadPct >= barThreshold;
      if (ceilingTriggered) {
        dineInPct += 5;
      }

      dineInPct = Math.max(5, Math.min(100, Math.round(dineInPct)));
      appLoadPct = Math.max(5, Math.min(100, Math.round(appLoadPct)));

      // Tỷ trọng khách ngồi tại quán 88% + đơn mang đi/App 12% để phản ánh đúng ghế trống thực tế
      const combinedPercent = Math.max(5, Math.min(100, Math.round(dineInPct * 0.88 + appLoadPct * 0.12)));
      // XÓA ĐẾN DÒNG NÀY

      let confidencePct = 85;
      if (calib.sampleCount > 0) confidencePct += Math.min(8, calib.sampleCount * 3);
      if (isMajorChain || !store.isCustom) confidencePct += 2;
      if (state.simulatedHour === null) confidencePct += 1;
      confidencePct = Math.min(95, confidencePct);

      return {
        percent: combinedPercent,
        dineInPct,
        appLoadPct,
        expectedBaseline,
        cluster,
        capacitySeats,
        turnoverRate,
        dayPartLabel,
        ceilingTriggered,
        calibSamples: calib.sampleCount,
        confidencePct
      };
    }

    function getCrowdAtHour(store, hourFloat, isWeekend) {
      const diag = diagnoseCrowdAtHour(store, hourFloat, isWeekend);
      return diag ? diag.percent : null;
    }

    function evaluateStoreCrowd(store) {
      const now = new Date();
      const isWeekend = (now.getDay() === 0 || now.getDay() === 6);
      const checkHourFloat = state.simulatedHour !== null ? state.simulatedHour : (now.getHours() + now.getMinutes() / 60);
      const cluster = classifyStoreCluster(store);

      if (checkHourFloat < store.openHour || checkHourFloat >= store.closeHour) {
        return {
          status: 'closed', label: 'Đã đóng cửa', percent: 0, dineInPct: 0, appLoadPct: 0,
          expectedBaseline: 0, deltaFromBaseline: 0, hourlyVelocity: 0,
          anomalyType: 'NONE', anomalyLabel: '', gmapsLiveStatus: 'CLOSED',
          gmapsLiveTitle: 'Đã đóng cửa', confidencePct: 88,
          cluster, ceilingTriggered: false,
          next1h: null, next2h: null, avgNext2h: 100, seatScore: -999,
          forecastText: 'Quán đã đóng cửa', forecastTone: 'closed',
          badgeClass: 'bg-gray-200 text-gray-700', dotClass: 'bg-gray-500'
        };
      }

      const nowDiag = diagnoseCrowdAtHour(store, checkHourFloat, isWeekend);
      const prevDiag = diagnoseCrowdAtHour(store, Math.max(store.openHour, checkHourFloat - 1), isWeekend);
      const next1Diag = diagnoseCrowdAtHour(store, checkHourFloat + 1, isWeekend);
      const next2Diag = diagnoseCrowdAtHour(store, checkHourFloat + 2, isWeekend);

      const percent = nowDiag.percent;
      const dineInPct = nowDiag.dineInPct;
      const appLoadPct = nowDiag.appLoadPct;
      const expectedBaseline = nowDiag.expectedBaseline;
      const next1h = next1Diag ? next1Diag.percent : null;
      const next2h = next2Diag ? next2Diag.percent : null;

      const deltaFromBaseline = dineInPct - expectedBaseline;
      const hourlyVelocity = prevDiag ? (dineInPct - prevDiag.dineInPct) : 0;

      let gmapsLiveStatus = 'AS_BUSY_AS_IT_GETS';
      let gmapsLiveTitle = 'Đông đúc như bình thường';
      let anomalyType = 'NONE';
      let anomalyLabel = '';
      let anomalyBoxClass = 'bg-slate-50 text-slate-800 border-slate-200';

      if (deltaFromBaseline >= 10 || hourlyVelocity >= 16) {
        gmapsLiveStatus = 'BUSIER_THAN_USUAL';
        gmapsLiveTitle = 'Đông hơn bình thường';
        anomalyType = 'SURGE';
        const diffShow = deltaFromBaseline >= 10 ? `+${deltaFromBaseline}%` : `+${hourlyVelocity}%/1h`;
        let reason = 'Tăng đột biến so với mọi khi';
        if (nowDiag.ceilingTriggered) reason = 'Đơn app dồn quầy pha chế';
        else if (state.crowdFlashSale) reason = 'Bùng nổ đơn Flash Sale App';
        else if (state.crowdNewTrend) reason = 'Hiệu ứng món mới / Hot Trend';
        else if (state.crowdWeather === 'hot') reason = 'Nắng gắt khách tránh nóng';
        else if (state.crowdWeather === 'holiday') reason = 'Cao điểm dịp Lễ / Tết';
        anomalyLabel = `🔥 Đông hơn bình thường (${diffShow} so với TB ${expectedBaseline}%) • ${reason}`;
        anomalyBoxClass = 'bg-orange-50 text-orange-950 border-orange-300';
      } else if (dineInPct <= 36 || deltaFromBaseline <= -20) {
        gmapsLiveStatus = 'NOT_BUSY';
        gmapsLiveTitle = 'Không đông đúc';
        anomalyType = 'DROP';
        anomalyLabel = `🍃 Không đông đúc (${dineInPct}% ghế • thấp hơn hẳn mức cao điểm, dễ chọn bàn đẹp)`;
        anomalyBoxClass = 'bg-emerald-50 text-emerald-950 border-emerald-300';
      } else if (deltaFromBaseline <= -10 || hourlyVelocity <= -16) {
        gmapsLiveStatus = 'LESS_BUSY_THAN_USUAL';
        gmapsLiveTitle = 'Ít đông đúc hơn bình thường';
        anomalyType = 'DROP';
        const diffShow = deltaFromBaseline <= -10 ? `${deltaFromBaseline}%` : `${hourlyVelocity}%/1h`;
        let reason = 'Thoáng hơn các tuần trước';
        if (state.crowdWeather === 'rain') reason = 'Mưa lớn vãn khách ngồi tại bàn';
        else if (cluster.key === 'OFFICE_CORE' && isWeekend) reason = 'Cuối tuần văn phòng nghỉ';
        anomalyLabel = `📉 Ít đông đúc hơn bình thường (${diffShow} so với TB ${expectedBaseline}%) • ${reason}`;
        anomalyBoxClass = 'bg-teal-50 text-teal-950 border-teal-300';
      } else if (expectedBaseline <= 44) {
        gmapsLiveStatus = 'USUALLY_NOT_TOO_BUSY';
        gmapsLiveTitle = 'Thường không quá đông';
        anomalyType = 'QUIET_USUAL';
        anomalyLabel = `☕ Thường không quá đông (Khung giờ này mọi khi đều thoáng ~${expectedBaseline}%)`;
        anomalyBoxClass = 'bg-sky-50 text-sky-950 border-sky-200';
      } else {
        gmapsLiveStatus = 'AS_BUSY_AS_IT_GETS';
        gmapsLiveTitle = 'Đông đúc như bình thường';
        anomalyType = 'NORMAL';
        anomalyLabel = `📊 Đông đúc như bình thường (Đúng nhịp mọi khi ~${expectedBaseline}% của khung giờ này)`;
        anomalyBoxClass = 'bg-amber-50/70 text-amber-950 border-amber-200';
      }

      const validFuture = [next1h, next2h].filter(v => typeof v === 'number');
      const avgNext2h = validFuture.length ? Math.round(validFuture.reduce((a, b) => a + b, 0) / validFuture.length) : percent;
      const peakNext2h = validFuture.length ? Math.max(...validFuture) : percent;

      let forecastText = '';
      let forecastTone = 'stable';
      if (next1h === null) {
        forecastText = `Sắp đóng cửa (${store.hoursText.split('-')[1]?.trim() || '22h'})`;
        forecastTone = 'closing';
      } else if (dineInPct <= 48 && peakNext2h > 65) {
        forecastText = `⚠️ Sắp đông: +1h (${next1h}%)${next2h !== null ? ` • +2h (${next2h}%)` : ''}`;
        forecastTone = 'warn_busy';
      } else if (dineInPct > 55 && avgNext2h <= 48) {
        forecastText = `📉 Đang vãn khách: +1h (${next1h}%)${next2h !== null ? ` • +2h (${next2h}%)` : ''}`;
        forecastTone = 'good_clearing';
      } else if (avgNext2h <= 46) {
        forecastText = `✅ Vắng ổn định 2h tới: +1h (${next1h}%)${next2h !== null ? ` • +2h (${next2h}%)` : ''}`;
        forecastTone = 'good';
      } else if (peakNext2h > 70) {
        forecastText = `🔥 Cao điểm 2h tới: +1h (${next1h}%)${next2h !== null ? ` • +2h (${next2h}%)` : ''}`;
        forecastTone = 'warn_busy';
      } else {
        forecastText = `1–2h tới: +1h (${next1h}%)${next2h !== null ? ` • +2h (${next2h}%)` : ''}`;
        forecastTone = 'stable';
      }

      const isHighlands = store.brandKey === 'highlands' || normalizeVietnamese(store.name).includes('highlands');
      const quietBonus = Math.max(0, 100 - avgNext2h);
      const seatAvailBonus = Math.max(0, 100 - dineInPct) * 0.4;
      const brandBonus = isHighlands ? 22 : 0;
      const socketBonus = store.socketLevel === 'high' ? 14 : (store.socketLevel === 'medium' ? 6 : -8);
      const sizeBonus = store.sizeCategory === 'large' ? 10 : (store.sizeCategory === 'medium' ? 4 : -4);
      const ceilingPenalty = nowDiag.ceilingTriggered ? -10 : 0;
      const closingPenalty = next1h === null ? -35 : (next2h === null ? -12 : 0);
      const distPenalty = (typeof store.distanceKm === 'number' && isFinite(store.distanceKm)) ? Math.min(18, store.distanceKm * 2.2) : 0;
      const seatScore = Math.round(quietBonus + seatAvailBonus + brandBonus + socketBonus + sizeBonus + ceilingPenalty + closingPenalty - distPenalty);

      const commonFields = {
        percent, dineInPct, appLoadPct, expectedBaseline, deltaFromBaseline, hourlyVelocity,
        anomalyType, anomalyLabel, anomalyBoxClass,
        gmapsLiveStatus, gmapsLiveTitle,
        confidencePct: nowDiag.confidencePct,
        cluster: nowDiag.cluster, capacitySeats: nowDiag.capacitySeats,
        dayPartLabel: nowDiag.dayPartLabel, ceilingTriggered: nowDiag.ceilingTriggered,
        calibSamples: nowDiag.calibSamples,
        next1h, next2h, avgNext2h, peakNext2h, seatScore, isHighlands,
        forecastText, forecastTone
      };

      const effectiveSeatLoad = Math.round(dineInPct * 0.85 + percent * 0.15);
      if (effectiveSeatLoad <= 45) {
        return {
          ...commonFields,
          status: 'quiet',
          label: `Vắng khách (${dineInPct}% bàn)`,
          badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
          dotClass: 'bg-emerald-500'
        };
      }
      if (effectiveSeatLoad <= 68) {
        return {
          ...commonFields,
          status: 'moderate',
          label: `Khách vừa (${dineInPct}% bàn)`,
          badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200',
          dotClass: 'bg-amber-500'
        };
      }
      return {
        ...commonFields,
        status: 'busy',
        label: `Đông khách (${dineInPct}% bàn)`,
        badgeClass: 'bg-red-100 text-hl-red border border-red-200',
        dotClass: 'bg-hl-red'
      };
    }
    function setCrowdWeatherContext(weatherKey) {
      state.crowdWeather = weatherKey || 'normal';
      document.querySelectorAll('.weather-chip').forEach(btn => {
        const active = btn.getAttribute('data-weather') === state.crowdWeather;
        btn.className = `weather-chip px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${active ? 'bg-hl-brown text-white' : 'bg-hl-sand text-hl-brown hover:bg-hl-brown/15'}`;
      });
      renderStoreList();
      if (state.activeModalStoreId && !document.getElementById('detailModal').classList.contains('hidden')) {
        renderModalCrowdChart();
      }
    }

    function toggleCrowdPromoFlag(flagKey) {
      if (flagKey === 'flashSale') {
        state.crowdFlashSale = !state.crowdFlashSale;
        const btn = document.getElementById('btnToggleFlashSale');
        if (btn) {
          btn.className = `px-2 py-0.5 rounded-md text-[10px] font-bold border ${state.crowdFlashSale ? 'bg-sky-600 text-white border-sky-700' : 'bg-hl-sand text-hl-brown border-hl-brown/15 hover:bg-hl-brown/15'}`;
        }
      } else if (flagKey === 'newTrend') {
        state.crowdNewTrend = !state.crowdNewTrend;
        const btn = document.getElementById('btnToggleNewTrend');
        if (btn) {
          btn.className = `px-2 py-0.5 rounded-md text-[10px] font-bold border ${state.crowdNewTrend ? 'bg-purple-600 text-white border-purple-700' : 'bg-hl-sand text-hl-brown border-hl-brown/15 hover:bg-hl-brown/15'}`;
        }
      }
      renderStoreList();
      if (state.activeModalStoreId && !document.getElementById('detailModal').classList.contains('hidden')) {
        renderModalCrowdChart();
      }
    }

    function getSocketBadgeInfo(level) {
      if (level === 'high') return { label: '⚡ Nhiều ổ cắm', className: 'bg-blue-50 text-blue-700 border border-blue-200' };
      if (level === 'medium') return { label: '🔌 Khá nhiều ổ cắm', className: 'bg-slate-100 text-slate-700 border border-slate-200' };
      return { label: '🪫 Ít ổ cắm', className: 'bg-orange-50 text-orange-700 border border-orange-200' };
    }

    function buildGoogleMapsSearchUrl(keyword, coords = null) {
      const cleanQuery = String(keyword || '').trim();
      if (!cleanQuery) return 'https://www.google.com/maps';
      const encoded = encodeURIComponent(cleanQuery);
      return (coords && typeof coords.lat === 'number') ? `https://www.google.com/maps/search/${encoded}/@${coords.lat},${coords.lng},14z` : `https://www.google.com/maps/search/?api=1&query=${encoded}`;
    }

    function isDesktopBrowser() {
      return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    }

    function getBestGpsFix(opts) {
      const desktop = isDesktopBrowser();
      const targetAcc = (opts && opts.targetAcc) || (desktop ? 250 : 30);
      const maxWaitMs = (opts && opts.maxWaitMs) || (desktop ? 3500 : 9000);
      const onProgress = opts && opts.onProgress;
      return new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject({ code: 0, message: 'no geolocation' }); return; }
        let best = null, done = false, watchId = null, lastErr = null;
        const finish = () => {
          if (done) return;
          done = true;
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          clearTimeout(timer);
          if (best) resolve(best);
          else reject(lastErr || { code: 3, message: 'timeout' });
        };
        const timer = setTimeout(finish, maxWaitMs);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 150 };
            if (!best || fix.acc < best.acc) best = fix;
            if (onProgress) { try { onProgress(best); } catch (e) {} }
            if (best.acc <= targetAcc) finish();
          },
          (err) => { lastErr = err; },
          { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 15000 }
        );
        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy || 150 };
            if (!best || fix.acc < best.acc) best = fix;
            if (onProgress) { try { onProgress(best); } catch (e) {} }
            if (best.acc <= targetAcc) finish();
          },
          (err) => { lastErr = err; if (err && err.code === 1) finish(); },
          { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 0 }
        );
      });
    }

    let pendingUnstableGpsFix = null;

    function isGpsFixStable(fix) {
      if (!fix || typeof fix.lat !== 'number' || typeof fix.lng !== 'number') return false;
      const maxStableAcc = isDesktopBrowser() ? 1500 : 150; // Android <= 150m là ổn định; PC cho phép Wi-Fi/IP <= 1500m
      return (fix.acc || 9999) <= maxStableAcc;
    }
// =========================================================================
    // KHU VỰC 1: THUẬT TOÁN GPS & ĐO ĐƯỜNG BỘ OSRM (CHỈ CHẠY Ở NÚT "TÌM")
    // =========================================================================
    function applyFoundGpsLocation(fix, allow3KmTolerance = false) {
      const next = {
        lat: fix.lat,
        lng: fix.lng,
        acc: fix.acc || 100,
        toleranceKm: allow3KmTolerance ? 3 : 0,
        updatedAtMs: Date.now()
      };
      // Lưu tọa độ GPS mới vào bộ nhớ trạng thái ứng dụng
      state.userLocation = next;
      state.sortByDistance = true; // Bật chế độ sắp xếp từ quán gần nhất đến xa nhất
      state.mixMode = false;       // Tắt chế độ xáo trộn ngẫu nhiên (Mix) nếu đang bật
      state.mixedOrderMap = {};    // Xóa thứ tự ngẫu nhiên cũ

      updateMixButtonUi();         // Đưa giao diện nút Mix về mặc định
      updateHeaderGpsBadge();      // Cập nhật tọa độ mới lên thanh tiêu đề trên cùng

      // Xóa bộ nhớ đệm quãng đường OSRM cũ để ép hệ thống đo lại số km thực tế từ vị trí mới
      resetRoadCache();

      resetStorePage();            // Đưa danh sách về trang 1 để thấy ngay quán gần nhất
      renderStoreList();           // Vẽ lại danh sách thẻ quán với số km mới
      saveSessionSnapshot();

      const scopeLabel = state.selectedGroupId
        ? `nhóm "${(getGroupById(state.selectedGroupId) || {}).name || 'tự tạo'}"`
        : (state.selectedBrand !== 'all' ? `nhóm ${state.selectedBrand}` : 'tất cả quán');
      opsLog('info', 'TIM', 'Áp dụng GPS tìm quán <= 10km', `vitri=${next.lat.toFixed(5)},${next.lng.toFixed(5)} acc=${Math.round(next.acc)}m tol=${next.toleranceKm}km`);
      showToast(`📍 Đã dò GPS & xếp quán gần <= 10 km cho ${scopeLabel}${allow3KmTolerance ? ' (sai số <= 3 km)' : ''}!`);
    }

    function acceptUnstableGpsFind() {
      document.getElementById('gpsUnstableModal').classList.add('hidden');
      if (pendingUnstableGpsFix) {
        applyFoundGpsLocation(pendingUnstableGpsFix, true);
        pendingUnstableGpsFix = null;
      } else if (state.userLocation) {
        applyFoundGpsLocation(state.userLocation, true);
      }
    }

    function cancelUnstableGpsFind() {
      document.getElementById('gpsUnstableModal').classList.add('hidden');
      pendingUnstableGpsFix = null;
      showToast('Đã hủy dò vị trí GPS.');
    }

    // Hàm gắn vào nút "Tìm": Chỉ xử lý GPS & đo đường bộ OSRM, không can thiệp biểu đồ giờ
    async function requestUserLocation() {
      const searchInputEl = document.getElementById('searchInput');
      const currentKeyword = (searchInputEl ? searchInputEl.value : state.searchQuery || '').trim();
      if (currentKeyword) {
        window.open(buildGoogleMapsSearchUrl(currentKeyword, state.userLocation), '_blank', 'noopener,noreferrer');
      }
      state.mixMode = false;
      updateMixButtonUi();
      opsLog('info', 'TIM', 'Bấm Tìm GPS', currentKeyword ? 'co tu khoa (mo Maps)' : 'khong tu khoa');
      const btnText = document.getElementById('gpsBtnText');
      if (!navigator.geolocation) {
        if (state.homePin) {
          useHomePinAsUserLocation();
          return;
        }
        showToast('Trình duyệt không hỗ trợ GPS.');
        return;
      }

      let bestFix = null;
      // Thử bắt tín hiệu GPS tối đa 3 lần để lấy tọa độ chính xác nhất
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (btnText) btnText.textContent = attempt === 1 ? 'Đang tìm...' : `Thử lại (${attempt - 1}/2)...`;
        try {
          const fix = await getBestGpsFix({
            targetAcc: isDesktopBrowser() ? 300 : 40,
            maxWaitMs: attempt === 1 ? 5500 : 4500,
            onProgress: (fx) => {
              if (!bestFix || fx.acc < bestFix.acc) bestFix = fx;
            }
          });
          if (fix && (!bestFix || fix.acc < bestFix.acc)) bestFix = fix;
          if (isGpsFixStable(bestFix)) {
            if (btnText) btnText.textContent = 'Tìm ✓';
            applyFoundGpsLocation(bestFix, false);
            return;
          }
        } catch (e) {
          // Bỏ qua lỗi tạm thời để thử lần tiếp theo
        }
      }

      if (btnText) btnText.textContent = (state.userLocation && typeof state.userLocation.lat === 'number') ? 'Tìm ✓' : 'Tìm';
      const fallbackFix = bestFix || (state.userLocation ? { lat: state.userLocation.lat, lng: state.userLocation.lng, acc: 2500 } : null);
      if (fallbackFix) {
        pendingUnstableGpsFix = fallbackFix;
        const descEl = document.getElementById('gpsUnstableDesc');
        if (descEl) {
          descEl.textContent = `Đã thử bắt lại tín hiệu GPS 2 lần nhưng tín hiệu chưa ổn định (sai số hiện tại ~${(fallbackFix.acc / 1000).toFixed(1)} km). Hệ thống sẽ dò các quán <= 10 km với sai số <= 3 km so với thực tế. Bạn có muốn chấp nhận không?`;
        }
        opsLog('warn', 'TIM', 'GPS chưa ổn định sau 2 lần thử lại', `acc=${Math.round(fallbackFix.acc)}m`);
        document.getElementById('gpsUnstableModal').classList.remove('hidden');
      } else {
        opsLog('warn', 'TIM', 'Không bắt được GPS sau 2 lần thử lại');
        showToast('Không thể bắt tín hiệu GPS sau 2 lần thử lại. Hãy kiểm tra quyền vị trí trên thiết bị.');
      }
    }

    // Kiểm tra tọa độ thực: so sánh chéo 4 nguồn (Tìm • Biểu đồ giờ • Map Live • Mở Maps)
    async function runRealCoordinateComparison(forceReopen = true) {
      const origin = getReferenceLocationForAudit();
      const originBar = document.getElementById('realCoordOriginBar');
      if (originBar) {
        originBar.innerHTML = `📡 <b>Tọa độ gốc khi bấm "Tìm":</b> <code>${origin.lat.toFixed(6)}, ${origin.lng.toFixed(6)}</code> (${origin.label}${state.userLocation && state.userLocation.acc ? ` • sai số ±${Math.round(state.userLocation.acc)}m` : ''})`;
      }

      const allStores = getEnrichedStores();
      const coordCounts = getCoordCounts();
      const deviated = [];
      let verifiedCount = 0;

      for (const st of allStores) {
        if (isStoreCoordVerified(st.id)) verifiedCount++;
        const sc = streetCheckCache[`${Number(st.lat).toFixed(5)},${Number(st.lng).toFixed(5)}`];
        const streetMismatch = Boolean(sc && sc.ok === false);
        const res = evaluateStoreCoordDeviation(st, coordCounts, origin);
        const corridor = detectStreetCorridorForStore(st);
        const offCorridorKm = (corridor && hasRealCoords(st)) ? calculateDistanceKm(corridor.lat, corridor.lng, st.lat, st.lng) : 0;
        const isOffCorridor = Boolean(corridor && offCorridorKm > corridor.maxKm);

        if (res.isDeviated || streetMismatch || isOffCorridor || isStoreManuallyFlagged(st.id)) {
          const reasons = [...res.reasons];
          if (streetMismatch) reasons.unshift(`[Biểu đồ giờ ≠ Mở Maps] Tọa độ lưu nằm trên "${sc.road}", lệch địa chỉ "${st.address}"`);
          if (isOffCorridor && !reasons.some(r => r.includes('Lệch tuyến đường'))) {
            reasons.unshift(`[Biểu đồ giờ ≠ Map Live] Lệch khỏi ${corridor.label} ~${offCorridorKm.toFixed(1)} km`);
          }
          const chartKm = hasRealCoords(st)
            ? (roadCacheValid(st) ? roadCache.map[st.id] : calculateDistanceKm(origin.lat, origin.lng, st.lat, st.lng) * ROAD_FACTOR)
            : null;
          deviated.push({
            store: st,
            distFromHomeKm: res.distFromHomeKm,
            chartKm,
            reasons,
            errorScore: res.errorScore + (streetMismatch ? 95 : 0) + (isOffCorridor ? 80 : 0),
            isManualFlagged: res.isManualFlagged || streetMismatch || isOffCorridor,
            severity: 0
          });
        }
      }

      deviated.sort((a, b) => (b.errorScore - a.errorScore) || ((a.distFromHomeKm ?? 9999) - (b.distFromHomeKm ?? 9999)));
      state.deviatedStoresAudit = deviated;

      const panel = document.getElementById('auditDeviationPanel');
      const titleEl = document.getElementById('auditDeviationTitle');
      const sumEl = document.getElementById('auditDeviationSummary');
      const badge = document.getElementById('auditDeviationBadge');

      if (badge) badge.textContent = deviated.length ? ` (${deviated.length} lệch)` : ' (0 lệch)';
      if (panel && (forceReopen || deviated.length > 0)) panel.classList.remove('hidden');
      if (titleEl) {
        titleEl.textContent = deviated.length
          ? `🧭 Kiểm tra tọa độ thực: phát hiện ${deviated.length} quán lệch giữa Biểu đồ giờ & Maps`
          : `✅ Kiểm tra tọa độ thực: ${allStores.length} quán khớp tọa độ!`;
      }
      if (sumEl) {
        sumEl.innerHTML = `So sánh <b>Tìm</b> (${origin.lat.toFixed(5)}, ${origin.lng.toFixed(5)}) ↔ <b>Biểu đồ giờ</b> ↔ <b>Map Live</b> ↔ <b>Mở Maps</b> (đã quét cả ${verifiedCount} quán từng xác thực). Mỗi thẻ bên dưới hiển thị tọa độ đang lưu &amp; 4 nút đối chiếu tức thì.`;
      }

      const listEl = document.getElementById('auditDeviatedList');
      if (listEl) {
        if (!deviated.length) {
          listEl.innerHTML = `<div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 font-semibold">✅ Toàn bộ ${allStores.length} quán đều khớp giữa Tìm, Biểu đồ giờ, Map Live và Mở Maps!</div>`;
        } else {
          listEl.innerHTML = deviated.map((item, idx) => {
            const st = item.store;
            const liveUrl = buildSmartMapsLiveUrl(st);
            const openMapsUrl = buildOpenMapsPlaceSearchUrl(st);
            const chartKmTxt = item.chartKm !== null ? `${item.chartKm.toFixed(1)} km` : 'chưa có';
            return `
              <div class="bg-amber-50/80 rounded-xl p-2.5 border border-amber-300 space-y-1.5">
                <div class="flex items-center justify-between gap-1 flex-wrap">
                  <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-hl-brown text-white">#${idx + 1} ${escapeHTML(st.brand)}</span>
                  <span class="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-950">Biểu đồ giờ: ${chartKmTxt} (${st.lat.toFixed(5)}, ${st.lng.toFixed(5)})</span>
                </div>
                <p class="text-xs font-extrabold text-hl-brown">${escapeHTML(st.name)}</p>
                <p class="text-[11px] text-hl-brown/75">${escapeHTML(st.address)}</p>
                <div class="text-[11px] font-semibold text-hl-red bg-white px-2 py-1 rounded-lg border border-red-200">
                  ${item.reasons.map(r => `<p>• ${escapeHTML(r)}</p>`).join('')}
                </div>
                <div class="grid grid-cols-4 gap-1 pt-0.5">
                  <a href="${liveUrl}" target="_blank" rel="noopener noreferrer" class="bg-sky-600 text-white text-[10px] font-bold py-1.5 px-1 rounded-lg text-center">🧭 Map Live</a>
                  <a href="${openMapsUrl}" target="_blank" rel="noopener noreferrer" class="bg-white border border-sky-300 text-sky-900 text-[10px] font-bold py-1.5 px-1 rounded-lg text-center">🗺️ Mở Maps</a>
                  <button type="button" onclick="openStoreDetailModal('${st.id}')" class="bg-hl-sand text-hl-brown text-[10px] font-bold py-1.5 px-1 rounded-lg text-center">📊 Biểu đồ</button>
                  <button type="button" onclick="openOverwriteCoordsModal('${st.id}')" class="bg-hl-red text-white text-[10px] font-bold py-1.5 px-1 rounded-lg text-center">✏️ Sửa tọa độ</button>
                </div>
              </div>
            `;
          }).join('');
        }
      }
      opsLog('info', 'REAL-COORD', 'Kiểm tra tọa độ thực 4 nguồn', `tong=${allStores.length} xacthuc=${verifiedCount} lech=${deviated.length}`);
      if (forceReopen) {
        showToast(deviated.length
          ? `Đã đối chiếu 4 nguồn: phát hiện ${deviated.length} quán lệch tọa độ!`
          : 'Tất cả quán đều khớp giữa Tìm, Biểu đồ giờ, Map Live và Mở Maps!');
      }
    }

    function renderTimeSimulatorChips() {
      const container = document.getElementById('timeSimulatorChips');
      const nowHour = new Date().getHours();
      const presets = [
        { label: `Bây giờ (${nowHour}h)`, val: null },
        { label: '08:00', val: 8 },
        { label: '10:30', val: 10.5 },
        { label: '14:30', val: 14.5 },
        { label: '19:30', val: 19.5 }
      ];
      container.innerHTML = presets.map(p => `<button onclick="setSimulatedHour(${p.val})" class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors shrink-0 ${state.simulatedHour === p.val ? 'bg-hl-red text-white' : 'bg-hl-sand text-hl-brown hover:bg-hl-brown/15'}">${p.label}</button>`).join('');
    }

    // ==================== PHÂN TRANG DANH SÁCH QUÁN (20 QUÁN/TRANG) ====================
    const STORES_PER_PAGE = 20;

    function buildStorePaginationHTML(totalItems, position) {
      const pageCount = Math.max(1, Math.ceil(totalItems / STORES_PER_PAGE));
      const current = Math.min(Math.max(1, state.currentStorePage || 1), pageCount);
      if (pageCount <= 1) return '';
      const buttons = [];
      for (let page = 1; page <= pageCount; page++) {
        buttons.push(`<button type="button" onclick="setStorePage(${page})" aria-current="${page === current ? 'page' : 'false'}" class="shrink-0 min-w-8 h-8 px-2 rounded-lg text-xs font-extrabold border transition-colors ${page === current ? 'bg-hl-red text-white border-hl-red' : 'bg-white text-hl-brown border-hl-brown/15 hover:bg-hl-sand'}">${page}</button>`);
      }
      // Hai nút nhảy đầu/cuối đặt chung một dải, giống nhau ở cả thanh trên (trên quán #1) và thanh dưới (dưới quán #20)
      const jumpToLast = `<button type="button" onclick="setStorePage(${pageCount})" title="Đến trang cuối" aria-label="Đến trang cuối" class="shrink-0 h-8 px-2 rounded-lg text-xs font-extrabold border border-hl-brown/15 bg-hl-sand text-hl-brown hover:bg-hl-brown/15 transition-colors">⏭</button>`;
      const jumpToFirst = `<button type="button" onclick="setStorePage(1)" title="Về trang đầu" aria-label="Về trang đầu" class="shrink-0 h-8 px-2 rounded-lg text-xs font-extrabold border border-hl-brown/15 bg-hl-sand text-hl-brown hover:bg-hl-brown/15 transition-colors">⏮</button>`;
      const arrowClass = 'w-7 h-8 rounded-lg bg-hl-sand hover:bg-hl-brown/15 text-hl-brown font-extrabold text-xs flex items-center justify-center shrink-0 transition-colors';
      const stripId = `storePageStrip-${position}`;
      // Dải trượt ngang giống khu "Thương hiệu": nút ‹ › hai bên + thanh cuộn ngang bên dưới
      return `<nav aria-label="Phân trang danh sách quán" data-page-nav="${position}" class="w-full ${position === 'top' ? 'pt-1' : 'py-3'}">
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="scrollStorePageStrip('${position}', -200)" class="${arrowClass}" title="Trượt sang trái" aria-label="Trượt sang trái">‹</button>
          <div id="${stripId}" class="brand-hscroll page-hscroll flex-1 min-w-0 pb-1.5">
            <div class="flex items-center gap-1.5 w-max mx-auto">
              <span class="shrink-0 text-[10px] font-semibold text-hl-brown/65 whitespace-nowrap mr-1">Trang ${current}/${pageCount}</span>${jumpToLast}${buttons.join('')}${jumpToFirst}
            </div>
          </div>
          <button type="button" onclick="scrollStorePageStrip('${position}', 200)" class="${arrowClass}" title="Trượt sang phải" aria-label="Trượt sang phải">›</button>
        </div>
      </nav>`;
    }

    function scrollStorePageStrip(position, deltaX) {
      const strip = document.getElementById(`storePageStrip-${position}`);
      if (strip) strip.scrollBy({ left: deltaX, behavior: 'smooth' });
    }

    // Nếu nút trang đang chọn bị che khỏi dải trượt thì đưa nó vào giữa (không cuộn trang dọc)
    function centerStorePageStrips() {
      document.querySelectorAll('[id^="storePageStrip-"]').forEach(strip => {
        const active = strip.querySelector('[aria-current="page"]');
        if (!active) return;
        const stripRect = strip.getBoundingClientRect();
        const activeRect = active.getBoundingClientRect();
        if (!stripRect.width) return;
        if (activeRect.left >= stripRect.left && activeRect.right <= stripRect.right) return;
        const delta = (activeRect.left + activeRect.width / 2) - (stripRect.left + stripRect.width / 2);
        strip.style.scrollBehavior = 'auto';
        strip.scrollLeft += delta;
        strip.style.scrollBehavior = '';
      });
    }

    function previewStorePageSlider(value, labelId) {
      const label = document.getElementById(labelId);
      const sliderId = labelId.replace('Label-', '');
      const slider = document.getElementById(sliderId);
      if (label && slider) label.textContent = `${value}/${slider.max}`;
    }

    function setStorePage(page) {
      const safePage = Math.max(1, Number(page) || 1);
      state.currentStorePage = safePage;
      renderStoreList();
      const target = document.getElementById('storeListContainer');
      if (target) {
        const top = target.getBoundingClientRect().top + window.pageYOffset - 110;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
    }

    function resetStorePage() { state.currentStorePage = 1; }

    function renderStoreList() {
      const container = document.getElementById('storeListContainer');
      const normalizedQuery = normalizeVietnamese(state.searchQuery);
      const allEnriched = getEnrichedStores();
      const totalAllCount = allEnriched.length;

      let stores = allEnriched.map(store => ({ ...store, crowdInfo: evaluateStoreCrowd(store) }));
      if (state.selectedGroupId) {
        const activeGroup = getGroupById(state.selectedGroupId);
        stores = stores.filter(s => isStoreInGroup(activeGroup, s) && (!state.selectedSubBrandKey || s.brandKey === state.selectedSubBrandKey));
      } else if (state.selectedBrand !== 'all') {
        const selectedKey = getBrandCanonicalKey(state.selectedBrand);
        const movedSetForFilter = getMovedStoreIdSet();
        stores = stores.filter(s => s.brandKey === selectedKey && !movedSetForFilter.has(s.id));
      }
      if (state.socketFilter === 'high') stores = stores.filter(s => s.socketLevel === 'high');
      else if (state.socketFilter === 'medium') stores = stores.filter(s => s.socketLevel === 'high' || s.socketLevel === 'medium');
      if (state.sizeFilter !== 'all') stores = stores.filter(s => s.sizeCategory === state.sizeFilter);
      if (normalizedQuery) {
        const compactQuery = normalizedQuery.replace(/[^a-z0-9]/g, '');
        const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);
        stores = stores.filter(s => {
          const hayNorm = normalizeVietnamese(`${s.name} ${s.originalName || ''} ${s.brand} ${s.address} ${s.area} ${s.district}`);
          if (hayNorm.includes(normalizedQuery)) return true;
          const hayCompact = hayNorm.replace(/[^a-z0-9]/g, '');
          if (compactQuery.length >= 2 && hayCompact.includes(compactQuery)) return true;
          return queryTokens.length > 1 && queryTokens.every(tok => hayNorm.includes(tok));
        });
      }

      const crowdCounts = { quiet: 0, moderate: 0, busy: 0, pinned: 0, visited: 0, observed: 0 };
      stores.forEach(s => { if (crowdCounts[s.crowdInfo.status] !== undefined) crowdCounts[s.crowdInfo.status]++; if (isPinned(s.id)) crowdCounts.pinned++; if (getStoreVisitCount(s.id) > 0) crowdCounts.visited++; if (getStoreObservedCount(s.id) > 0) crowdCounts.observed++; });
      renderCrowdStatusChips(crowdCounts);

      if (state.crowdFilter === 'pinned') stores = stores.filter(s => isPinned(s.id));
      else if (state.crowdFilter !== 'all') stores = stores.filter(s => s.crowdInfo.status === state.crowdFilter);
      // Lọc "Đã đi": giao với nhóm/thương hiệu/ổ cắm/quy mô/tìm kiếm đang chọn, quán check-in gần nhất lên trước
      if (state.visitedFilter) stores = stores.filter(s => getStoreVisitCount(s.id) > 0);
      // Lọc "Đã quan sát": quán đã học từ quan sát ngoại quan thực tế, quán quan sát gần nhất lên trước
      if (state.observedFilter) stores = stores.filter(s => getStoreObservedCount(s.id) > 0);
      // Luôn giữ quán đã ghim lên đầu trang
      stores.sort((a, b) => (isPinned(b.id) ? 1 : 0) - (isPinned(a.id) ? 1 : 0) || (state.visitedFilter ? getStoreLastSeenMs(b.id) - getStoreLastSeenMs(a.id) : 0) || (state.observedFilter && !state.visitedFilter ? getStoreLastObservedMs(b.id) - getStoreLastObservedMs(a.id) : 0));

      if (state.mixMode && state.mixedOrderMap && Object.keys(state.mixedOrderMap).length > 0) {
        stores.sort((a, b) => {
          const pinDiff = (isPinned(b.id) ? 1 : 0) - (isPinned(a.id) ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
          const idxA = state.mixedOrderMap[a.id] !== undefined ? state.mixedOrderMap[a.id] : 999999;
          const idxB = state.mixedOrderMap[b.id] !== undefined ? state.mixedOrderMap[b.id] : 999999;
          return idxA - idxB;
        });
      } else if (state.sortByDistance && state.userLocation) {
        const toleranceKm = state.userLocation.toleranceKm || 0;
        const maxRadiusKm = 10 + toleranceKm; // <= 10km (cộng tối đa 3km sai số nếu người dùng bấm Chấp nhận)

        stores.sort((a, b) => {
          const pinDiff = (isPinned(b.id) ? 1 : 0) - (isPinned(a.id) ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;

          const aHasDist = a.distanceKm !== null && !a.distanceUnknown && isFinite(a.distanceKm);
          const bHasDist = b.distanceKm !== null && !b.distanceUnknown && isFinite(b.distanceKm);
          if (aHasDist !== bHasDist) return aHasDist ? -1 : 1;

          const aNear = aHasDist && a.distanceKm <= maxRadiusKm;
          const bNear = bHasDist && b.distanceKm <= maxRadiusKm;

          // Đưa các quán/khu vực gần tôi (<= 10km) lên đầu danh sách ngay sau quán Ghim
          if (aNear !== bNear) return aNear ? -1 : 1;

          // Sắp xếp chính xác từ gần đến xa theo khoảng cách tới vị trí hiện tại
          if (aHasDist && bHasDist) {
            return a.distanceKm - b.distanceKm;
          }
          return 0;
        });
        fetchRoadDistancesFor(stores.slice(0, 80));
      } else if (state.smartQuietSort) {
        stores.sort((a, b) => (isPinned(b.id) ? 1 : 0) - (isPinned(a.id) ? 1 : 0) || ((b.crowdInfo.seatScore ?? -999) - (a.crowdInfo.seatScore ?? -999)));
        if (state.userLocation) fetchRoadDistancesFor(stores.slice(0, 80));
      }

      const filteredStoreCount = stores.length;
      const pageCount = Math.max(1, Math.ceil(filteredStoreCount / STORES_PER_PAGE));
      state.currentStorePage = Math.min(Math.max(1, state.currentStorePage || 1), pageCount);
      const pageStart = (state.currentStorePage - 1) * STORES_PER_PAGE;
      const pageStores = stores.slice(pageStart, pageStart + STORES_PER_PAGE);
      const crowdNav = document.getElementById('crowdStatusChips');
      if (crowdNav) {
        const pagination = buildStorePaginationHTML(filteredStoreCount, 'top');
        const existingNav = crowdNav.querySelector('[aria-label="Phân trang danh sách quán"]');
        if (existingNav) existingNav.remove();
        if (pagination) crowdNav.insertAdjacentHTML('beforeend', pagination);
      }

      document.getElementById('resultCount').textContent = filteredStoreCount === totalAllCount ? `Tổng ${totalAllCount} quán` : `${filteredStoreCount} / ${totalAllCount} quán`;

      if (stores.length === 0) {
        container.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center border border-hl-brown/10 space-y-2.5"><p class="text-sm font-bold text-hl-brown">${state.crowdFilter === 'pinned' ? 'Chưa có quán nào được ghim ⭐ trong bộ lọc này' : (state.visitedFilter ? 'Chưa có quán nào đã check-in trong bộ lọc này' : (state.observedFilter ? 'Chưa có quán nào đã quan sát ngoại quan trong bộ lọc này' : 'Không tìm thấy quán phù hợp bộ lọc'))}</p><button onclick="resetAllFilters()" class="bg-hl-red text-white text-xs font-bold px-4 py-2 rounded-xl">Đặt lại bộ lọc</button></div>`;
        return;
      }

      container.innerHTML = pageStores.map(store => {
        const socketBadge = getSocketBadgeInfo(store.socketLevel);
        const visitCount = getStoreVisitCount(store.id);
        const gmapsUrl = buildSmartMapsLiveUrl(store);
        const fcToneClass = store.crowdInfo.forecastTone === 'warn_busy'
          ? 'bg-red-50 text-hl-red border-red-200'
          : (store.crowdInfo.forecastTone === 'good' || store.crowdInfo.forecastTone === 'good_clearing'
            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
            : 'bg-hl-cream text-hl-brown/80 border-hl-brown/15');
        return `
          <article data-store-id="${escapeHTML(store.id)}" class="bg-white rounded-2xl p-4 border overflow-hidden min-w-0 ${isPinned(store.id) ? 'border-yellow-400 ring-1 ring-yellow-300' : (store.crowdInfo.isHighlands && store.crowdInfo.avgNext2h <= 50 && store.crowdInfo.status !== 'closed' ? 'border-emerald-300' : 'border-hl-brown/10')} shadow-sm space-y-3 transition-all">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ${store.crowdInfo.isHighlands ? 'bg-hl-red text-white' : 'bg-hl-brown/10 text-hl-brown'}">${escapeHTML(store.brand)}</span>
                <button type="button" onclick="openEditStoreAreaModal(event, '${store.id}')" title="Bấm để sửa khu vực hiển thị" class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-hl-sand text-hl-brown hover:bg-hl-brown/15 border border-dashed border-hl-brown/25">${escapeHTML(store.area)} ✏️</button>${renderStoreGroupChips(store.brandKey)}
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ${store.sizeBadgeClass}">${store.sizeLabel}</span>
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">${store.crowdInfo.cluster.shortLabel}</span>
                ${visitCount > 0 ? `<span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-800">✓ Đã đi ${visitCount}x${formatLastSeenLabel(store.id) ? ' - ' + formatLastSeenLabel(store.id) : ''}</span>` : ''}
              </div>
              <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1.5 ${store.crowdInfo.badgeClass}">
                <i class="w-2 h-2 rounded-full ${store.crowdInfo.dotClass}"></i>
                ${store.crowdInfo.label}
              </span>
            </div>
            ${store.crowdInfo.status !== 'closed' ? `<div class="space-y-1.5">
              <div class="flex items-center justify-between gap-1.5 flex-wrap text-[10px] font-bold bg-hl-cream/90 px-2.5 py-1.5 rounded-lg border border-hl-brown/10">
                <span class="text-hl-brown">🪑 Tại bàn: <b class="text-hl-brown">${store.crowdInfo.dineInPct}%</b></span>
                <span class="text-sky-800">🛵 Đơn App: <b>${store.crowdInfo.appLoadPct}%</b>${store.crowdInfo.ceilingTriggered ? ' <span class="text-red-600">(⚠️ Kẹt quầy)</span>' : ''}</span>
                <span class="text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">🎯 Tin cậy ${store.crowdInfo.confidencePct}%</span>
              </div>
              ${store.crowdInfo.anomalyType !== 'NONE' ? `<div class="text-[11px] font-extrabold px-2.5 py-1 rounded-lg border ${store.crowdInfo.anomalyBoxClass || 'bg-teal-50 text-teal-900 border-teal-300'}">${escapeHTML(store.crowdInfo.anomalyLabel)}</div>` : ''}
              <div class="text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center justify-between gap-2 ${fcToneClass}">
                <span class="min-w-0 break-words">${escapeHTML(store.crowdInfo.forecastText)}</span>
                ${state.crowdWeather === 'rain' && store.crowdInfo.dineInPct <= 45
                  ? '<span class="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-300">🌧️ Gợi ý tránh mưa vắng</span>'
                  : (state.crowdWeather === 'hot' && store.sizeCategory === 'large' && store.crowdInfo.dineInPct <= 50
                    ? '<span class="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300">❄️ Không gian lớn mát</span>'
                    : '')}
              </div>
            </div>` : ''}

            <div class="space-y-1.5 min-w-0">
              <h3 onclick="openStoreDetailModal('${store.id}')" class="text-[15px] font-extrabold text-hl-brown hover:text-hl-red leading-snug cursor-pointer break-words">${escapeHTML(store.name)}</h3>
              <div class="card-actions-hscroll" aria-label="Thao tác nhanh quán">
                <button type="button" onclick="togglePinStore(event, '${store.id}')" class="text-[11px] font-bold px-2 py-1 rounded-lg border transition-colors ${isPinned(store.id) ? 'bg-yellow-300 text-yellow-950 border-yellow-500' : 'bg-hl-sand text-hl-brown border-hl-brown/15'}">${isPinned(store.id) ? '⭐ Đã ghim' : '☆ Ghim'}</button>
                <button type="button" onclick="openEditStoreSizeModal(event, '${store.id}')" class="text-[11px] font-bold px-2 py-1 rounded-lg bg-hl-sand text-hl-brown border border-hl-brown/15">📐 Quy mô</button>
                <button type="button" onclick="openEditStoreNameModal(event, '${store.id}')" class="text-[11px] font-bold px-2 py-1 rounded-lg bg-hl-sand text-hl-brown border border-hl-brown/15">✏️ Edit</button>
                <button type="button" onclick="openEditStoreAddressModal(event, '${store.id}')" class="text-[11px] font-bold px-2 py-1 rounded-lg bg-sky-100 text-sky-950 border border-sky-300" title="Sửa địa chỉ / ghim lại vị trí">📍 Địa chỉ</button>
                <button type="button" onclick="event.stopPropagation(); toggleClusterNoteMiniPage()" class="text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300" title="Xem ghi chú giải thích 5 cụm địa điểm">📝 Ghi chú</button>
                <button type="button" onclick="deleteStore(event, '${store.id}')" class="text-[11px] font-bold px-2 py-1 rounded-lg bg-red-50 text-hl-red border border-red-200">🗑️</button>
              </div>
              <p onclick="openStoreDetailModal('${store.id}')" class="text-xs text-hl-brown/75 leading-relaxed cursor-pointer break-words">${escapeHTML(store.address)}</p>
              <p class="text-[11px] font-medium text-hl-brown/70">👥 Sức chứa: ${escapeHTML(store.capacityEstimate)} • ${escapeHTML(store.storeType)}</p>
            </div>

            <div class="bg-hl-cream rounded-xl p-2.5 border border-hl-brown/10 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ${socketBadge.className}">${socketBadge.label}</span>
                <span class="text-[11px] font-semibold text-hl-brown/70">🕒 ${store.hoursText}</span>
              </div>
              <p class="text-xs text-hl-brown/85 leading-snug break-words">${store.socketNote}</p>
            </div>

            <div class="grid grid-cols-3 gap-1.5 pt-0.5">
              <button onclick="openStoreDetailModal('${store.id}')" class="bg-hl-sand hover:bg-hl-brown/15 text-hl-brown font-bold text-[11px] sm:text-xs py-2.5 px-1.5 rounded-xl flex items-center justify-center gap-1 min-w-0 truncate">📊 Biểu đồ giờ</button>
              <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" class="bg-hl-sand hover:bg-hl-brown/15 text-hl-brown font-bold text-[11px] sm:text-xs py-2.5 px-1.5 rounded-xl flex items-center justify-center gap-1 min-w-0 truncate">🗺️ Maps Live</a>
              <button onclick="openCheckinForStore('${store.id}')" class="bg-hl-red hover:bg-hl-redDark text-white font-bold text-[11px] sm:text-xs py-2.5 px-1.5 rounded-xl flex items-center justify-center gap-1 shadow-xs min-w-0 truncate">✓ Đã tới</button>
            </div>
          ${state.selectedGroupId ? `<button type="button" onclick="removeStoreFromSelectedGroup(event, '${store.id}')" class="w-full text-[11px] font-bold px-2 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100">➖ Gỡ nhóm con này khỏi nhóm</button>` : ''}
          </article>
        `;
      }).join('') + buildStorePaginationHTML(filteredStoreCount, 'bottom');
      centerStorePageStrips();
    }

    function openStoreDetailModal(storeId) {
      // ============================================================
// HỖ TRỢ TẠO LINK SHOPEEFOOD CHO TỪNG QUÁN (CÓ LINK RIÊNG + TÌM KIẾM KÈM ĐỊA CHỈ)
// ============================================================

// 1. Bảng lưu link ShopeeFood riêng theo từng mã quán (store.id) nếu bạn muốn mở thẳng trang quán.
//    Ví dụ:
//    'hl-huonglo3-457': 'https://shopeefood.vn/ho-chi-minh/highlands-coffee-...',
//    Nếu để trống {} thì app sẽ tự tạo link tìm kiếm theo Tên quán + Địa chỉ/Khu vực.
const CUSTOM_SHOPEEFOOD_URLS = {
  // 'hl-huonglo3-457': 'https://shopeefood.vn/...'
};

// 2. Hàm tạo đường dẫn ShopeeFood chuẩn cho một quán cụ thể
function buildShopeeFoodUrl(store) {
  // Nếu không có dữ liệu quán thì trả về trang chủ ShopeeFood
  if (!store) {
    return 'https://shopeefood.vn/';
  }

  // Nếu quán này đã được khai báo link ShopeeFood riêng ở CUSTOM_SHOPEEFOOD_URLS
  // và link bắt đầu bằng http:// hoặc https:// thì ưu tiên dùng link riêng đó
  const customUrl = store.id ? CUSTOM_SHOPEEFOOD_URLS[store.id] : '';
  if (typeof customUrl === 'string' && /^https?:\/\//i.test(customUrl.trim())) {
    return customUrl.trim();
  }

  // LẤY TÊN QUÁN ĐỂ TÌM TRÊN SHOPEEFOOD (không lấy địa chỉ quán nữa)
  // 1. Ưu tiên tên quán đã được người dùng đổi tên (nếu có trong state.nameOverrides)
  // 2. Nếu không có tên đổi riêng thì lấy tên gốc store.name
  // 3. String(... || ''): đảm bảo luôn là chuỗi chữ, nếu thiếu/rỗng thì thành ''
  // 4. .replace(/\s+/g, ' '): gộp nhiều dấu cách liên tiếp thành 1 dấu cách cho gọn
  // 5. .trim(): cắt bỏ khoảng trắng thừa ở đầu và cuối tên quán
  const customStoreName = (typeof state !== 'undefined' && state.nameOverrides && store.id)
    ? state.nameOverrides[store.id]
    : '';
  const storeNameOnly = String(customStoreName || store.name || '')
    .replace(/\s+/g, ' ')
    .trim();

  // Nếu quán có tên thì dùng đúng tên quán;
  // nếu lỡ thiếu cả tên quán thì mới dự phòng sang khu vực (store.area), cuối cùng là 'Coffee'
  const finalKeyword = storeNameOnly || String(store.area || '').trim() || 'Coffee';

  // encodeURIComponent chuyển tên quán (có dấu tiếng Việt, dấu cách) sang dạng an toàn trên URL
  // rồi truyền vào tham số ?q= của trang tìm kiếm ShopeeFood
  return `https://shopeefood.vn/ho-chi-minh/danh-sach-dia-diem-giao-tan-noi?q=${encodeURIComponent(finalKeyword)}`;
}
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      state.activeModalStoreId = storeId;
      const dayOfWeek = new Date().getDay();
      state.modalChartDayType = (dayOfWeek === 0 || dayOfWeek === 6) ? 'weekend' : 'weekday';
      state.modalChartDayIdx = getTodayDayIdx();
      const socketBadge = getSocketBadgeInfo(store.socketLevel);
      const modalAreaEl = document.getElementById('modalStoreArea');
      modalAreaEl.textContent = `${store.area} • ${store.district} ✏️`;
      modalAreaEl.title = 'Bấm để sửa khu vực hiển thị';
      modalAreaEl.classList.add('cursor-pointer');
      modalAreaEl.onclick = (e) => { closeModal('detailModal'); openEditStoreAreaModal(e, store.id); };
      document.getElementById('modalStoreBrand').textContent = `Ô thương hiệu: ${store.brand}`;
      renderModalVisitBadge(store.id);
      // [MỚI] Nút Lịch trong Biểu đồ giờ: chép đúng chữ ngày/tháng/năm từ nút Lịch ở header (tự cập nhật mỗi giây ở updateRealtimeClock)
      try {
        const hdrCalTxt = document.getElementById('headerCalendarText');
        const mdlCalTxt = document.getElementById('modalCalendarText');
        if (hdrCalTxt && mdlCalTxt && hdrCalTxt.textContent) mdlCalTxt.textContent = hdrCalTxt.textContent;
      } catch (e) {}
      document.getElementById('modalStoreName').textContent = store.name;
      document.getElementById('modalStoreAddress').textContent = store.address;
      document.getElementById('modalStoreHours').textContent = store.hoursText;
      document.getElementById('modalStoreType').textContent = store.storeType;
      document.getElementById('modalStoreSize').textContent = store.sizeLabel;
      document.getElementById('modalStoreCapacity').textContent = store.capacityEstimate;
      document.getElementById('modalStoreSocketLevel').textContent = socketBadge.label;
      document.getElementById('modalStoreSocketNote').textContent = store.socketNote;
      updateModalPinButton(store.id);
      document.getElementById('btnPinStoreModal').onclick = (e) => togglePinStore(e, store.id);
      document.getElementById('btnEditNameModal').onclick = (e) => openEditStoreNameModal(e, store.id);
      document.getElementById('btnEditAddressModal').onclick = (e) => openEditStoreAddressModal(e, store.id);
      document.getElementById('btnDeleteStoreModal').onclick = (e) => deleteStore(e, store.id);
      document.getElementById('btnAddToGroupModal').onclick = () => { closeModal('detailModal'); openGroupTransferModal({ brandKeys: [], storeIds: [store.id], scopeChoice: { storeId: store.id, storeName: store.name, brandKey: store.brandKey, brandLabel: store.brand }, label: `Quán "${store.name}"`, sourceType: 'store', sourceGroupId: null, mode: 'copy' }); };
      document.getElementById('btnEditSizeModal').onclick = (e) => openEditStoreSizeModal(e, store.id);

      // Nút Google Maps nhảy thẳng sang Google Maps App với địa chỉ quán để bấm Chỉ đường ngay
     const placeQuery = `${store.name}, ${store.address}`.trim();
    const gmapsLinkEl = document.getElementById('modalGmapsLink');
    if (gmapsLinkEl) {
      gmapsLinkEl.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery)}`;
    }

    // Gắn đường dẫn ShopeeFood cho nút #modalShopeeLink và tự copy tên quán để paste nhanh trên Android
    const shopeeLinkEl = document.getElementById('modalShopeeLink');
    if (shopeeLinkEl) {
      // 1. Gán đường dẫn ShopeeFood (link riêng nếu có, hoặc link tìm kiếm theo tên quán)
      shopeeLinkEl.href = buildShopeeFoodUrl(store);

      // 2. Lấy tên quán chuẩn (ưu tiên tên đã sửa nếu có, gộp nhiều dấu cách thành 1 dấu cách)
      const customStoreName = (typeof state !== 'undefined' && state.nameOverrides && store.id)
        ? state.nameOverrides[store.id]
        : '';
      const storeNameToCopy = String(customStoreName || store.name || '')
        .replace(/\s+/g, ' ')
        .trim();

      // 3. Khi người dùng nhấn vào nút ShopeeFood
      shopeeLinkEl.onclick = function () {
        // Nếu không có tên quán thì không cần copy, cứ mở link bình thường
        if (!storeNameToCopy) return true;

        // Hàm phụ sao chép văn bản tương thích cả trình duyệt mới lẫn cũ (fallbackCopyText đã có sẵn trong file)
        const copyTextSafely = async (text) => {
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(text);
              return true;
            }
          } catch (err) {
            // Nếu clipboard hiện đại bị chặn (ví dụ mở file hoặc quyền hạn chế), chuyển sang cách dự phòng
          }
          if (typeof fallbackCopyText === 'function') {
            return fallbackCopyText(text);
          }
          return false;
        };

        // Gọi copy bất đồng bộ (không chặn việc mở link ShopeeFood)
        copyTextSafely(storeNameToCopy).then((copied) => {
          if (copied && typeof showToast === 'function') {
            showToast(`📋 Đã copy "${storeNameToCopy}" — sang ShopeeFood chỉ cần Dán!`);
          } else if (typeof showToast === 'function') {
            showToast(`Tên quán: "${storeNameToCopy}" — hãy nhấn giữ ô tìm kiếm để dán.`);
          }
        });

        // Trả về true để trình duyệt/Android vẫn thực hiện mở href của thẻ <a> như bình thường
        return true;
      };
    }

      document.getElementById('modalBtnCheckin').onclick = () => { closeModal('detailModal'); openCheckinForStore(store.id); };
      document.getElementById('btnEditSocketModal').onclick = () => { closeModal('detailModal'); openSocketEditModal(store.id); };
      renderModalCrowdChart();
      document.getElementById('detailModal').classList.remove('hidden');
    }

    // [MỚI] Nút mũi tên lùi (←) ở cuối Biểu đồ giờ: đóng cửa sổ và lùi về đúng thẻ quán vừa mở biểu đồ giờ
    function backFromDetailModal() {
      const storeId = state.activeModalStoreId;
      closeModal('detailModal');
      if (!storeId) return;
      setTimeout(() => {
        try {
          const cards = document.querySelectorAll('[data-store-id]');
          let card = null;
          for (let i = 0; i < cards.length; i++) { if (cards[i].getAttribute('data-store-id') === String(storeId)) { card = cards[i]; break; } }
          if (!card) return; // quán không nằm trong danh sách đang hiển thị -> chỉ đóng cửa sổ
          const r = card.getBoundingClientRect();
          if (r.top < 0 || r.bottom > window.innerHeight) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          // Nháy viền nhẹ để nhìn thấy quán vừa xem
          const oldShadow = card.style.boxShadow;
          card.style.transition = 'box-shadow 0.3s';
          card.style.boxShadow = '0 0 0 3px rgba(56,189,248,0.85)';
          setTimeout(() => { card.style.boxShadow = oldShadow; }, 1600);
        } catch (e) {}
      }, 50);
    }

    // ==================== v52: KM + CÁC TUYẾN TRONG MODAL BIỂU ĐỒ GIỜ ====================
    const modalRouteCache = {}; // storeId -> { key, routes:[{km, min}], atMs }
    let modalRouteToken = 0;

    function modalRouteKey(store) {
      const u = state.userLocation;
      if (!u || !store) return '';
      return `${u.lat.toFixed(4)},${u.lng.toFixed(4)}>${store.lat.toFixed(5)},${store.lng.toFixed(5)}`;
    }

    function refreshModalDistance() {
      const modal = document.getElementById('detailModal');
      if (!state.activeModalStoreId || !modal || modal.classList.contains('hidden')) return;
      renderModalDistance();
    }

    function renderModalDistance() {
      const mainEl = document.getElementById('modalDistanceMain');
      const routesEl = document.getElementById('modalDistanceRoutes');
      const noteEl = document.getElementById('modalDistanceNote');
      if (!mainEl || !routesEl || !noteEl) return;
      const store = getEnrichedStores().find(s => s.id === state.activeModalStoreId);
      if (!store) return;
      if (!state.userLocation) {
        mainEl.textContent = '📍 Chưa có vị trí của bạn';
        routesEl.textContent = 'Bấm nút "Tìm" ở góc trên để lấy GPS, số km sẽ hiện ở đây.';
        noteEl.textContent = '';
        return;
      }
      if (store.distanceKm === null || store.distanceUnknown) {
        mainEl.textContent = '📍 Quán chưa có tọa độ chuẩn nên chưa tính được km';
        routesEl.textContent = 'Bấm "📍 Tọa độ" để dán link Google Maps của quán.';
        noteEl.textContent = '';
        return;
      }
      const info = getStoreKmInfo(store);
      const cached = modalRouteCache[store.id];
      const hasRoutes = cached && cached.key === modalRouteKey(store) && cached.routes.length;
      if (hasRoutes) {
        const r = cached.routes;
        mainEl.textContent = `📍 ${r[0].km.toFixed(1)} km • ~${r[0].min} phút (tuyến nhanh nhất)`;
        routesEl.textContent = r.length > 1
          ? 'Các tuyến: ' + r.map((x, i) => `${i === 0 ? '①' : (i === 1 ? '②' : '③')} ${x.km.toFixed(1)} km (${x.min}p)`).join('  •  ')
          : 'Chỉ tìm thấy 1 tuyến đường.';
      } else {
        mainEl.textContent = `📍 ${fmtKm(store, false)}${info.isRoad ? ' (đường đi thực tế)' : ' (ước lượng)'}`;
        routesEl.textContent = '⏳ Đang lấy các tuyến đường thực tế...';
      }
      // Cùng một số với thẻ quán ngoài danh sách (thẻ lấy từ tuyến nhanh nhất này)
      const lines = [];
      lines.push(`Từ ${originLabel()} (${state.userLocation.lat.toFixed(5)}, ${state.userLocation.lng.toFixed(5)}) → quán (${store.lat.toFixed(5)}, ${store.lng.toFixed(5)}) • chim bay ${info.straightKm < 1 ? Math.round(info.straightKm * 1000) + ' m' : info.straightKm.toFixed(2) + ' km'}.`);
      const best = hasRoutes ? cached.routes[0].km : info.km;
      if (info.straightKm > 0.3 && best / info.straightKm >= 1.8) lines.push('Đường bộ dài hơn chim bay nhiều (sông/kênh/cầu/đường một chiều) — bình thường.');
      if (info.streetBad) lines.push(`⚠️ Tọa độ đang nằm trên đường "${info.roadName}", KHÁC tên đường trong địa chỉ. Số km có thể sai hàng km so với Google → bấm "Đồng bộ theo Mở Maps".`);
      else if (info.auto || !info.trusted) lines.push('⚠️ Tọa độ chưa đối chiếu Mở Maps. Nếu Google Maps hiện km khác hẳn, hãy bấm "Đồng bộ theo Mở Maps".');
      else lines.push('✓ Tọa độ đã đối chiếu Mở Maps. OSRM có thể lệch Google ~5–15% do khác dữ liệu đường.');
      noteEl.textContent = lines.join(' ');
    }

    async function refreshModalRouteDistance(force) {
      const store = getEnrichedStores().find(s => s.id === state.activeModalStoreId);
      const loc = state.userLocation;
      if (!store || !loc || store.distanceUnknown || !hasRealCoords(store) || typeof fetch !== 'function') return;
      const key = modalRouteKey(store);
      const cached = modalRouteCache[store.id];
      if (!force && cached && cached.key === key && cached.routes.length) { renderModalDistance(); return; }
      const token = ++modalRouteToken;
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 10000);
      const t0 = Date.now();
      let routes = [], err = '';
      try {
        const url = `${OSRM_ROUTE_URL}${loc.lng},${loc.lat};${store.lng},${store.lat}?alternatives=3&overview=false&steps=false`;
        const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
        const data = await res.json();
        if (data && data.code === 'Ok' && Array.isArray(data.routes)) {
          routes = data.routes
            .filter(r => typeof r.distance === 'number' && r.distance > 0)
            .map(r => ({ km: r.distance / 1000, min: Math.max(1, Math.round(r.duration / 60)) }));
        }
      } catch (e) { err = (e && e.name === 'AbortError') ? 'qua han 10s' : String(e && e.message || e); }
      clearTimeout(timer);
      opsLog(routes.length ? 'info' : 'warn', 'OSRM', routes.length ? 'Lấy các tuyến cho modal OK' : 'Không lấy được tuyến cho modal', `quan=${store.name} tuyen=${routes.map(r => r.km.toFixed(1)).join('/')} ${Date.now() - t0}ms ${err}`);
      if (token !== modalRouteToken || state.activeModalStoreId !== store.id) return;
      if (!routes.length) {
        const routesEl = document.getElementById('modalDistanceRoutes');
        if (routesEl) routesEl.textContent = 'Chưa lấy được tuyến đường (mạng/OSRM bận). Bấm 🔄 Cập nhật để thử lại.';
        return;
      }
      modalRouteCache[store.id] = { key, routes, atMs: Date.now() };
      // Đồng bộ danh sách ngoài: dùng đúng số km tuyến nhanh nhất
      setRoadCache(store, routes[0].km);
      renderStoreList();
      renderModalDistance();
    }

    // (v67) Giữ lại hàm cũ để tương thích: 'weekday' -> hôm nay nếu là T2-T6 (nếu không thì T2), 'weekend' -> T7
    function switchChartDayType(type) {
      const today = getTodayDayIdx();
      if (type === 'weekend') switchChartDayIdx(today >= 5 ? today : 5);
      else switchChartDayIdx(today <= 4 ? today : 0);
    }

    function switchChartDayIdx(idx) {
      const n = Math.max(0, Math.min(6, parseInt(idx, 10) || 0));
      state.modalChartDayIdx = n;
      state.modalChartDayType = n >= 5 ? 'weekend' : 'weekday';
      opsLogAction('switchChartDayIdx', { idx: n, day: CROWD_DAY_PROFILES[n].short });
      renderModalCrowdChart();
    }

    function renderModalCrowdChart() {
      try {
        renderModalCrowdChartInner();
      } catch (err) {
        opsLog('error', 'UI-BIEU-DO', 'renderModalCrowdChart lỗi: ' + (err && err.message || err), { dayIdx: state.modalChartDayIdx }, { stack: err && err.stack || '' });
        opsLogFlush();
      }
    }

    function renderModalCrowdChartInner() {
      const store = getEnrichedStores().find(s => s.id === state.activeModalStoreId);
      if (!store) return;
      const dayIdx = Number.isInteger(state.modalChartDayIdx) ? state.modalChartDayIdx : getTodayDayIdx();
      const todayIdx = getTodayDayIdx();
      const isViewingToday = dayIdx === todayIdx;
      const isWeekend = dayIdx >= 5;
      const dayInfo = CROWD_DAY_PROFILES[dayIdx];
      const currentHour = state.simulatedHour !== null ? Math.floor(state.simulatedHour) : new Date().getHours();
      const checkHourFloat = state.simulatedHour !== null ? state.simulatedHour : (new Date().getHours() + new Date().getMinutes() / 60);
      const liveEval = evaluateStoreCrowd(store);
      // Trạng thái đúng bằng thẻ ngoài danh sách (cùng nguồn evaluateStoreCrowd)
      const outerInfo = store.crowdInfo || liveEval;

      const clusterBadgeEl = document.getElementById('modalCrowdClusterBadge');
      if (clusterBadgeEl) clusterBadgeEl.textContent = liveEval.cluster.label;

      document.getElementById('modalChartDayType').textContent =
        `${dayInfo.name}${isViewingToday ? ' (hôm nay)' : ''} • Sức chứa ~${liveEval.capacitySeats || parseCapacityNumber(store)} ghế`;

      // Thanh chọn 7 ngày T2 -> CN
      for (let i = 0; i < 7; i++) {
        const btn = document.getElementById('btnChartDay' + i);
        if (!btn) continue;
        const sel = i === dayIdx;
        btn.className = `py-1 rounded text-[11px] font-bold relative ${sel ? 'bg-hl-brown text-white' : 'text-hl-brown'}`;
        btn.innerHTML = `${CROWD_DAY_PROFILES[i].short}${i === todayIdx ? '<i class="absolute -top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-hl-red"></i>' : ''}`;
      }

      // Trạng thái hiện tại của quán (đồng bộ với thẻ ngoài): Đông khách / Khách vừa / Vắng khách / Đã đóng cửa
      const statusEl = document.getElementById('modalCrowdStatusBadge');
      if (statusEl) {
        statusEl.className = `inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full ${outerInfo.badgeClass}`;
        statusEl.innerHTML = `<i class="w-2 h-2 rounded-full ${outerInfo.dotClass}"></i><span>Hiện tại: ${escapeHTML(outerInfo.label)}</span>`;
      }

      const diagBoxEl = document.getElementById('modalCrowdDiagnosticBox');
      if (diagBoxEl) {
        if (liveEval.status === 'closed') {
          diagBoxEl.innerHTML = `<div class="font-bold text-gray-600">Quán hiện đang đóng cửa (${escapeHTML(store.hoursText)}).</div>`;
        } else {
          const deltaSign = liveEval.deltaFromBaseline >= 0 ? `+${liveEval.deltaFromBaseline}%` : `${liveEval.deltaFromBaseline}%`;
          diagBoxEl.innerHTML = `
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-extrabold text-hl-brown">🪑 Tại bàn: <b class="text-hl-red">${liveEval.dineInPct}%</b> • 🛵 Đơn App: <b class="text-sky-700">${liveEval.appLoadPct}%</b></span>
              <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900">Độ tin cậy: ${liveEval.confidencePct}%</span>
            </div>
            <div class="text-hl-brown/80 flex items-center justify-between gap-2 flex-wrap">
              <span>So với TB cụm (${liveEval.expectedBaseline}%): <b>${deltaSign}</b> • Nhịp: <b>${liveEval.dayPartLabel}</b></span>
              ${liveEval.calibSamples > 0 ? `<span class="text-purple-700 font-bold">✓ Đã học ${liveEval.calibSamples} mẫu thực tế${formatLastSeenLabel(store.id) ? ' - ' + escapeHTML(formatLastSeenLabel(store.id)) : ''}</span>` : ''}
            </div>
            ${liveEval.ceilingTriggered ? `<div class="text-red-700 font-bold">⚠️ Trần vận hành quầy pha chế: Đơn App cao làm tốc độ ra món chậm, ghế luân chuyển lâu hơn.</div>` : ''}
            ${liveEval.anomalyType !== 'NONE' ? `<div class="font-extrabold ${liveEval.anomalyType === 'SURGE' ? 'text-orange-700' : 'text-teal-700'}">${escapeHTML(liveEval.anomalyLabel)}</div>` : ''}
          `;
        }
      }

      const hoursArr = Array.from({ length: 17 }, (_, idx) => idx + 6);
      let peakHour = null;
      let peakVal = -1;
      document.getElementById('crowdChartBars').innerHTML = hoursArr.map((hour) => {
        const isCurrent = isViewingToday && hour === currentHour;
        const evalH = (isCurrent && checkHourFloat >= store.openHour && checkHourFloat < store.closeHour)
          ? checkHourFloat
          : (hour + 0.35);
        const hDiag = diagnoseCrowdAtHour(store, evalH, isWeekend, { dayIdx });
        if (!hDiag) {
          return `<div class="flex-1 flex flex-col items-center justify-end h-full group relative"><div style="height: 6%" class="w-full rounded-t-sm bg-gray-200"></div></div>`;
        }
        const dineVal = hDiag.dineInPct;
        const appVal = hDiag.appLoadPct;
        const baseVal = hDiag.expectedBaseline;
        if (dineVal > peakVal) { peakVal = dineVal; peakHour = hour; }
        const barColor = dineVal > 70 ? 'bg-hl-red' : (dineVal > 45 ? 'bg-amber-500' : 'bg-emerald-500');
        const lvl = dineVal > 70 ? 'Đông khách' : (dineVal > 45 ? 'Khách vừa' : 'Vắng khách');
        return `
          <div title="${dayInfo.short} ${hour}h: ${lvl} | Tại bàn ${dineVal}% | Đơn App ${appVal}% | TB cụm ${baseVal}%" class="flex-1 flex flex-col items-center justify-end h-full group relative">
            ${isCurrent ? `<span class="absolute -top-4 text-[9px] font-extrabold text-hl-red">${hour}h</span>` : ''}
            <div style="bottom: ${Math.max(8, Math.min(98, baseVal))}%" class="absolute left-0 right-0 border-t-2 border-dashed border-hl-brown/65 pointer-events-none z-10"></div>
            <div class="w-full h-full flex items-end gap-[1px] ${isCurrent ? 'ring-2 ring-hl-brown ring-offset-1 rounded-t-sm' : ''}">
              <div style="height: ${Math.max(10, dineVal)}%" class="flex-1 rounded-t-xs ${barColor} transition-all"></div>
              <div style="height: ${Math.max(10, appVal)}%" class="w-[38%] rounded-t-xs bg-sky-500/80 transition-all"></div>
            </div>
          </div>
        `;
      }).join('');

      const peakEl = document.getElementById('modalChartPeakText');
      if (peakEl) {
        peakEl.textContent = peakHour === null
          ? ''
          : `${dayInfo.name}: cao điểm khoảng ${peakHour}h (tại bàn ~${peakVal}%)`;
      }
    }

    function populateStoreSelect() {
      document.getElementById('checkinStoreSelect').innerHTML = getEnrichedStores().map(s => `<option value="${s.id}">${escapeHTML(s.name)} (${escapeHTML(s.area)})</option>`).join('');
    }

    function getLocalDateTimeInputString() {
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      return now.toISOString().slice(0, 16);
    }

    function openCheckinForStore(storeId) {
      populateStoreSelect();
      document.getElementById('checkinStoreSelect').value = storeId;
      document.getElementById('checkinDateTime').value = getLocalDateTimeInputString();
      document.getElementById('checkoutDateTime').value = '';
      document.getElementById('checkinNote').value = '';
      document.getElementById('checkinModal').classList.remove('hidden');
    }

    function openQuickCheckinModal() {
      populateStoreSelect();
      document.getElementById('checkinDateTime').value = getLocalDateTimeInputString();
      document.getElementById('checkoutDateTime').value = '';
      document.getElementById('checkinNote').value = '';
      document.getElementById('checkinModal').classList.remove('hidden');
    }

    // ==================== QUAN SÁT ĐỘ ĐÔNG THỰC TẾ (KHÔNG CHECK-IN) ====================
    function openCrowdObservationModal(storeId) {
      const id = storeId || state.activeModalStoreId;
      const store = getEnrichedStores().find(s => s.id === id);
      if (!store) { showToast('Không tìm thấy quán để ghi nhận độ đông.'); return; }
      state.activeModalStoreId = id;
      const nameEl = document.getElementById('crowdObservationStoreName');
      const timeEl = document.getElementById('crowdObservationDateTime');
      const crowdEl = document.getElementById('crowdObservationActual');
      const noteEl = document.getElementById('crowdObservationNote');
      if (nameEl) nameEl.textContent = store.name + (store.area ? ' • ' + store.area : '');
      if (timeEl) timeEl.value = getLocalDateTimeInputString();
      if (crowdEl) crowdEl.value = 'Vừa phải';
      if (noteEl) noteEl.value = '';
      closeModal('detailModal');
      document.getElementById('crowdObservationModal').classList.remove('hidden');
      opsLogAction('openCrowdObservationModal', { storeId: id });
    }

    // ---- Giải phóng bộ nhớ quan sát: giữ OBS_KEEP_RECENT bản ghi gần nhất, gộp phần cũ vào dữ liệu học gọn nhẹ ----
    const OBS_KEEP_RECENT = 100;
    const OBS_SCORE_MAP = { 'Vắng khách': 26, 'Vừa phải': 56, 'Rất đông': 86 };

    function getCrowdObsStorageBytes() {
      try {
        const a = window.localStorage.getItem(STORAGE_KEYS.CROWD_OBSERVATIONS) || '';
        const b = window.localStorage.getItem(STORAGE_KEYS.CROWD_OBS_SUMMARY) || '';
        return (a.length + b.length) * 2; // localStorage tính theo UTF-16
      } catch (e) { return 0; }
    }

    // Trả về { moved, freedBytes, ok }. Chỉ xóa bản ghi thô SAU KHI dữ liệu tổng hợp đã lưu và đọc lại thành công.
    function compactCrowdObservations(keepRecent) {
      const keep = Number.isFinite(keepRecent) ? Math.max(0, keepRecent) : OBS_KEEP_RECENT;
      const raw = Array.isArray(state.crowdObservations) ? state.crowdObservations : [];
      if (raw.length <= keep) return { moved: 0, freedBytes: 0, ok: true };
      const beforeBytes = getCrowdObsStorageBytes();
      const sorted = raw.slice().sort((a, b) => Number(b.observedAtMs || b.checkinAtMs) - Number(a.observedAtMs || a.checkinAtMs));
      const keepList = sorted.slice(0, keep);
      const oldList = sorted.slice(keep);
      const summary = JSON.parse(JSON.stringify(state.crowdObsSummary || {}));
      for (const o of oldList) {
        const score = OBS_SCORE_MAP[o.crowdActual];
        const ms = Number(o.observedAtMs || o.checkinAtMs);
        if (typeof score !== 'number' || !Number.isFinite(ms) || !o.storeId) continue;
        const hour = new Date(ms).getHours();
        const rec = summary[o.storeId] || (summary[o.storeId] = { name: o.storeName || '', area: o.storeArea || '', total: 0, last: 0, hours: {} });
        const cell = rec.hours[hour] || (rec.hours[hour] = { n: 0, sum: 0 });
        cell.n += 1; cell.sum += score; rec.total += 1;
        if (ms > rec.last) rec.last = ms;
        if (o.storeName) { rec.name = o.storeName; rec.area = o.storeArea || rec.area; }
      }
      const prevSummaryJson = window.localStorage.getItem(STORAGE_KEYS.CROWD_OBS_SUMMARY);
      if (!safeSaveJSON(STORAGE_KEYS.CROWD_OBS_SUMMARY, summary)) return { moved: 0, freedBytes: 0, ok: false };
      let verified = false;
      try { verified = window.localStorage.getItem(STORAGE_KEYS.CROWD_OBS_SUMMARY) === JSON.stringify(summary); } catch (e) {}
      if (!verified) {
        try { if (prevSummaryJson === null) window.localStorage.removeItem(STORAGE_KEYS.CROWD_OBS_SUMMARY); else window.localStorage.setItem(STORAGE_KEYS.CROWD_OBS_SUMMARY, prevSummaryJson); } catch (e) {}
        return { moved: 0, freedBytes: 0, ok: false };
      }
      if (!safeSaveJSON(STORAGE_KEYS.CROWD_OBSERVATIONS, keepList)) return { moved: 0, freedBytes: 0, ok: false };
      state.crowdObsSummary = summary;
      state.crowdObservations = keepList;
      const freed = Math.max(0, beforeBytes - getCrowdObsStorageBytes());
      opsLogAction('compactCrowdObservations', { moved: oldList.length, kept: keepList.length, stores: Object.keys(summary).length, freedBytes: freed });
      return { moved: oldList.length, freedBytes: freed, ok: true };
    }

    function updateCrowdObsMemoryStatus() {
      const el = document.getElementById('crowdObsMemoryStatus');
      if (!el) return;
      const rawN = (state.crowdObservations || []).length;
      const sumStores = Object.keys(state.crowdObsSummary || {}).length;
      const kb = (getCrowdObsStorageBytes() / 1024).toFixed(1);
      el.textContent = `Quan sát ngoại quan: ${rawN} bản ghi gần nhất • ${sumStores} quán đã học tổng hợp • chiếm khoảng ${kb} KB`;
    }

    function runCrowdObsCompactManual() {
      const rawN = (state.crowdObservations || []).length;
      if (rawN <= OBS_KEEP_RECENT) {
        showToast(`Chỉ có ${rawN} quan sát (≤ ${OBS_KEEP_RECENT}) — chưa cần giải phóng.`);
        updateCrowdObsMemoryStatus();
        return;
      }
      if (!window.confirm(`Giữ ${OBS_KEEP_RECENT} quan sát gần nhất và gộp ${rawN - OBS_KEEP_RECENT} quan sát cũ thành dữ liệu học gọn nhẹ?\n\nDự báo độ đông vẫn dùng dữ liệu đã học. Không tạo check-in, không ảnh hưởng nhật ký.`)) return;
      const r = compactCrowdObservations(OBS_KEEP_RECENT);
      if (r.ok) {
        renderStoreList();
        showToast(`Đã gộp ${r.moved} quan sát cũ, giải phóng khoảng ${(r.freedBytes / 1024).toFixed(1)} KB.`);
      } else {
        showToast('Chưa giải phóng được: lưu dữ liệu tổng hợp thất bại, bản ghi cũ vẫn được giữ nguyên.');
      }
      updateCrowdObsMemoryStatus();
    }

    function saveCrowdObservation(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      const storeId = state.activeModalStoreId;
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) { showToast('Không tìm thấy quán; chưa lưu quan sát.'); return; }
      const rawDate = document.getElementById('crowdObservationDateTime')?.value || '';
      const observedAtMs = rawDate && !Number.isNaN(Date.parse(rawDate)) ? Date.parse(rawDate) : Date.now();
      const crowdActual = document.getElementById('crowdObservationActual')?.value || '';
      if (!['Vắng khách', 'Vừa phải', 'Rất đông'].includes(crowdActual)) {
        showToast('Vui lòng chọn mức độ đông thực tế.'); return;
      }
      const note = (document.getElementById('crowdObservationNote')?.value || '').trim();
      const entry = {
        id: 'obs_' + observedAtMs + '_' + Math.random().toString(36).slice(2, 7),
        storeId: store.id, storeName: store.name, storeArea: store.area,
        observedAtMs, checkinAtMs: observedAtMs, crowdActual, note,
        source: 'outside_observation'
      };
      if (!Array.isArray(state.crowdObservations)) state.crowdObservations = [];
      state.crowdObservations.unshift(entry);
      if (state.crowdObservations.length > 2000) state.crowdObservations.length = 2000;
      safeSaveJSON(STORAGE_KEYS.CROWD_OBSERVATIONS, state.crowdObservations);
      // Tự giải phóng bộ nhớ: vượt 100 bản ghi thì gộp phần cũ vào dữ liệu học gọn nhẹ (lỗi sẽ không làm mất bản ghi).
      if (state.crowdObservations.length > OBS_KEEP_RECENT) {
        try { compactCrowdObservations(OBS_KEEP_RECENT); } catch (e) { opsLog('error', 'QUAN-SAT', 'Lỗi gộp quan sát cũ', String(e && e.message)); }
      }
      updateCrowdObsMemoryStatus();
      opsLogAction('saveCrowdObservation', { storeId: store.id, crowdActual, observedAtMs, count: state.crowdObservations.length });
      closeModal('crowdObservationModal');
      renderStoreList();
      showToast('Đã học độ đông từ quan sát bên ngoài — không tạo check-in.');
      openStoreDetailModal(store.id);
    }

    function saveCheckinEntry(event) {
      const _stId = document.getElementById('checkinStoreSelect')?.value || '';
      const _dt = document.getElementById('checkinDateTime')?.value || '';
      const _co = document.getElementById('checkoutDateTime')?.value || '';
      opsLogAction('saveCheckinEntry', { storeId: _stId, hasCheckinDt: Boolean(_dt), hasCheckoutDt: Boolean(_co), crowd: document.getElementById('checkinCrowdActual')?.value, socket: document.getElementById('checkinSocketActual')?.value });
      event.preventDefault();
      const storeId = document.getElementById('checkinStoreSelect').value;
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;

      const dateTime = document.getElementById('checkinDateTime').value;
      const checkoutTime = document.getElementById('checkoutDateTime').value;
      const crowdActual = document.getElementById('checkinCrowdActual').value;
      const socketActual = document.getElementById('checkinSocketActual').value;
      const note = document.getElementById('checkinNote').value.trim();

      const nowMs = Date.now();
      const parsedVisitedMs = Date.parse(dateTime);
      const checkinAtMs = Number.isNaN(parsedVisitedMs) ? nowMs : parsedVisitedMs;
      const checkoutAtMs = checkoutTime && !Number.isNaN(Date.parse(checkoutTime)) ? Date.parse(checkoutTime) : null;
      const expiresAtMs = checkinAtMs + RETENTION_MS;

      const newEntry = {
        id: 'log_' + checkinAtMs + '_' + Math.random().toString(36).slice(2, 6),
        storeId: store.id,
        storeName: store.name,
        storeArea: store.area,
        checkinAtMs,
        checkoutAtMs,
        expiresAtMs,
        updatedAtMs: nowMs,
        tz: DEFAULT_TZ,
        crowdActual,
        socketActual,
        note
      };

      // Cập nhật bộ đếm trọn đời theo quán
      const prevStat = state.visitStats[store.id] || { count: 0, lastVisitMs: 0 };
      state.visitStats[store.id] = {
        count: (prevStat.count || 0) + 1,
        lastVisitMs: Math.max(prevStat.lastVisitMs || 0, checkinAtMs)
      };
      safeSaveJSON(STORAGE_KEYS.VISIT_STATS, state.visitStats);

      if (nowMs >= expiresAtMs) {
        state.archive30d.unshift(newEntry);
        safeSaveJSON(STORAGE_KEYS.ARCHIVE_30D, state.archive30d);
      } else {
        state.journal.unshift(newEntry);
        safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
      }

      closeModal('checkinModal');
      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      renderRetentionUI();
      showToast(`Đã lưu check-in tại ${store.name}!`);
    }

    function deleteJournalEntry(entryId) {
      const _target = Array.isArray(state.journal) ? state.journal.find(x => x.id === entryId) : null;
      opsLogAction('deleteJournalEntry', { entryId, storeId: _target?.storeId || null, foundInJournal: Boolean(_target) });
      const nowMs = Date.now();
      state.journal = state.journal.filter(item => item.id !== entryId);
      state.deletedIds[entryId] = nowMs;
      safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
      safeSaveJSON(STORAGE_KEYS.DELETED_IDS, state.deletedIds);
      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      showToast('Đã xóa mục nhật ký');
    }

    function checkoutJournalEntry(entryId) {
      const _target = Array.isArray(state.journal) ? state.journal.find(x => x.id === entryId) : null;
      opsLogAction('checkoutJournalEntry', { entryId, storeId: _target?.storeId || null, hadCheckout: Boolean(_target?.checkoutAtMs) });
      const idx = state.journal.findIndex(item => item.id === entryId);
      if (idx === -1) return;
      const nowMs = Date.now();
      state.journal[idx].checkoutAtMs = nowMs;
      state.journal[idx].updatedAtMs = nowMs;
      safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
      renderJournalList();
      showToast('Đã ghi nhận giờ Check-out!');
    }

// =========================================================================
    // [MỚI] BỘ LỌC TÊN QUÁN & NHẬT KÝ DẠNG ACCORDION (GOM NHÓM THEO TỪNG QUÁN)
    // =========================================================================

    // 1. Hàm chạy mỗi khi bạn gõ chữ vào ô lọc tên quán trong tab Nhật ký
    function handleJournalNameFilter(val) {
      state.journalFilterQuery = String(val || '');
      const clearBtn = document.getElementById('btnClearJournalFilter');
      if (clearBtn) {
        clearBtn.classList.toggle('hidden', !state.journalFilterQuery.trim());
      }
      renderJournalList();
    }

    // 2. Hàm xóa nhanh chữ trong ô lọc tên quán
    function clearJournalNameFilter() {
      state.journalFilterQuery = '';
      const inp = document.getElementById('journalNameFilterInput');
      if (inp) inp.value = '';
      const clearBtn = document.getElementById('btnClearJournalFilter');
      if (clearBtn) clearBtn.classList.add('hidden');
      renderJournalList();
    }

    // 3. Hàm Bật / Tắt (sổ xuống hoặc thu gọn) danh sách lịch sử của 1 quán khi nhấn vào tên quán
    function toggleJournalAccordion(storeKey) {
      if (!state.expandedJournalStores) state.expandedJournalStores = {};
      state.expandedJournalStores[storeKey] = !state.expandedJournalStores[storeKey];
      renderJournalList();
    }

    // 4. Hàm xóa TOÀN BỘ lịch sử check-in/out của một quán (khi nhấn nút Delete trên thanh quán)
    function deleteAllJournalEntriesForStore(event, storeKey, displayStoreName) {
      if (event) event.stopPropagation(); // Ngăn không cho sự kiện click làm đóng/mở Accordion

      // Tìm tất cả các lần check-in thuộc quán này
      const targetEntries = state.journal.filter(item => (item.storeId || item.storeName) === storeKey);
      if (!targetEntries.length) return;

      // Hỏi xác nhận trước khi xóa toàn bộ
      if (!window.confirm(`Bạn có chắc muốn xóa TOÀN BỘ ${targetEntries.length} lần check-in/out của quán "${displayStoreName}" không?`)) {
        return;
      }

      const nowMs = Date.now();
      const idsToDelete = new Set();
      targetEntries.forEach(item => {
        idsToDelete.add(item.id);
        state.deletedIds[item.id] = nowMs; // Ghi dấu đã xóa để chống hồi sinh khi nạp backup cũ
      });

      // Lọc bỏ toàn bộ mục của quán này khỏi nhật ký
      state.journal = state.journal.filter(item => !idsToDelete.has(item.id));
      if (state.expandedJournalStores) delete state.expandedJournalStores[storeKey];

      // Lưu xuống bộ nhớ trình duyệt & cập nhật giao diện
      safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
      safeSaveJSON(STORAGE_KEYS.DELETED_IDS, state.deletedIds);
      opsLogAction('deleteAllJournalEntriesForStore', { storeKey, deletedCount: idsToDelete.size }, 'warn');

      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      showToast(`🗑️ Đã xóa toàn bộ ${idsToDelete.size} nhật ký của "${displayStoreName}"!`);
    }

    // 5. Hàm chính vẽ giao diện Nhật ký theo từng nhóm quán (Accordion)
    function renderJournalList() {
      const container = document.getElementById('journalListContainer');
      if (!container) return;

      const total = state.journal.length;
      const uniqueStores = new Set(state.journal.map(j => j.storeId)).size;

      // Tính quán đi nhiều nhất (giữ nguyên thống kê phía trên)
      let favStoreName = 'Chưa có';
      if (total > 0) {
        const counts = {};
        let maxCount = 0;
        state.journal.forEach(j => {
          counts[j.storeName] = (counts[j.storeName] || 0) + 1;
          if (counts[j.storeName] > maxCount) {
            maxCount = counts[j.storeName];
            favStoreName = `${j.storeName.replace(/^Highlands Coffee\s*/i, '')} (${maxCount}x)`;
          }
        });
      }

      document.getElementById('statTotalVisits').textContent = total;
      document.getElementById('statUniqueStores').textContent = uniqueStores;
      document.getElementById('statFavStore').textContent = favStoreName;

      // Nếu chưa có nhật ký nào
      if (total === 0) {
        container.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center border border-hl-brown/10 space-y-2"><p class="text-sm font-bold text-hl-brown">Chưa có nhật ký còn hạn (&lt; 30 ngày)</p><p class="text-xs text-hl-brown/70 leading-relaxed">Bấm <strong>"+ Check-in"</strong> hoặc <strong>"✓ Đã tới"</strong> trên quán để ghi nhật ký mới.</p></div>`;
        return;
      }

      // BƯỚC A: Lọc danh sách theo từ khóa tên quán (nếu người dùng đang gõ vào ô tìm kiếm)
      const normQuery = normalizeVietnamese(state.journalFilterQuery || '');
      const filteredEntries = normQuery
        ? state.journal.filter(entry => {
            const hay = normalizeVietnamese(`${entry.storeName || ''} ${entry.storeArea || ''} ${entry.note || ''}`);
            return hay.includes(normQuery);
          })
        : state.journal;

      if (filteredEntries.length === 0) {
        container.innerHTML = `
          <div class="bg-white rounded-2xl p-5 text-center border border-hl-brown/10 space-y-2">
            <p class="text-xs font-bold text-hl-brown">Không tìm thấy quán nào khớp với "${escapeHTML(state.journalFilterQuery)}"</p>
            <button type="button" onclick="clearJournalNameFilter()" class="bg-hl-red text-white text-xs font-bold px-3 py-1.5 rounded-xl">Xóa bộ lọc tên</button>
          </div>`;
        return;
      }

      // BƯỚC B: Gom nhóm các lần check-in theo từng quán (Map giữ nguyên thứ tự quán mới check-in gần nhất lên đầu)
      const groupedMap = new Map();
      filteredEntries.forEach(entry => {
        const key = entry.storeId || entry.storeName;
        if (!groupedMap.has(key)) {
          groupedMap.set(key, {
            storeKey: key,
            storeName: entry.storeName,
            storeArea: entry.storeArea,
            entries: []
          });
        }
        groupedMap.get(key).entries.push(entry);
      });

      const nowMs = Date.now();
      const groups = Array.from(groupedMap.values());

      // BƯỚC C: Vẽ từng khối Accordion cho mỗi quán
      container.innerHTML = groups.map(group => {
        // Sắp xếp các lần ghé trong cùng 1 quán: mới nhất nằm trên cùng
        group.entries.sort((a, b) => (b.checkinAtMs || 0) - (a.checkinAtMs || 0));

        const isExpanded = Boolean(state.expandedJournalStores && state.expandedJournalStores[group.storeKey]);
        const latestCheckinStr = formatTimestampInTz(group.entries[0].checkinAtMs, group.entries[0].tz);
        const safeStoreKeyAttr = escapeHTML(group.storeKey).replace(/'/g, "\\'");
        const safeStoreNameAttr = escapeHTML(group.storeName).replace(/'/g, "\\'");

        // Tạo danh sách chi tiết từng ngày giờ check-in/out bên trong quán (chỉ hiện khi bấm mở Accordion)
        const historyItemsHtml = group.entries.map((entry, idx) => {
          const formattedCheckin = formatTimestampInTz(entry.checkinAtMs, entry.tz);
          const formattedCheckout = entry.checkoutAtMs ? formatTimestampInTz(entry.checkoutAtMs, entry.tz) : null;
          const daysLeft = getDaysRemaining(entry, nowMs);
          const expiryDateStr = formatDateShortInTz(entry.expiresAtMs, entry.tz);

          return `
            <div class="bg-hl-cream/75 rounded-xl p-3 border border-hl-brown/10 space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <div class="space-y-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-hl-brown text-white">Lần #${group.entries.length - idx}</span>
                    <span class="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">Còn ${daysLeft} ngày (Đáo hạn: ${expiryDateStr})</span>
                  </div>
                  <p class="text-[11px] font-semibold text-hl-brown/80">
                    🟢 Check-in: <b>${formattedCheckin}</b>
                    ${formattedCheckout ? `<br>🔴 Check-out: <b>${formattedCheckout}</b>` : '<br><span class="text-amber-700">⏳ Chưa check-out</span>'}
                  </p>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${!entry.checkoutAtMs ? `<button type="button" onclick="checkoutJournalEntry('${entry.id}')" class="text-[11px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 px-2 py-1 rounded-lg transition-colors">Check-out</button>` : ''}
                  <button type="button" onclick="deleteJournalEntry('${entry.id}')" class="text-xs text-hl-brown/50 hover:text-hl-red p-1" title="Xóa riêng lần check-in này">🗑️</button>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <span class="text-[10px] font-semibold bg-white text-hl-brown px-2 py-0.5 rounded-md border border-hl-brown/10">${escapeHTML(entry.crowdActual)}</span>
                <span class="text-[10px] font-semibold bg-white text-hl-brown px-2 py-0.5 rounded-md border border-hl-brown/10">${escapeHTML(entry.socketActual)}</span>
              </div>
              ${entry.note ? `<p class="text-[11px] text-hl-brown/90 bg-white/90 p-2 rounded-lg border border-hl-brown/10 leading-relaxed">“${escapeHTML(entry.note)}”</p>` : ''}
            </div>
          `;
        }).join('');

        return `
          <div class="bg-white rounded-2xl border ${isExpanded ? 'border-hl-red/40 ring-1 ring-hl-red/15' : 'border-hl-brown/10'} shadow-sm overflow-hidden transition-all">
            <!-- Thanh tiêu đề quán (Nhấn vào để sổ xuống / thu gọn) -->
            <div
              onclick="toggleJournalAccordion('${safeStoreKeyAttr}')"
              class="p-3.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-hl-cream/50 transition-colors select-none"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-[10px] font-bold text-hl-red bg-hl-red/10 px-2 py-0.5 rounded-md">${escapeHTML(group.storeArea)}</span>
                  <span class="text-[10px] font-extrabold text-hl-brown bg-hl-sand px-2 py-0.5 rounded-md">🕒 ${group.entries.length} lần check-in</span>
                </div>
                <h4 class="text-sm font-extrabold text-hl-brown leading-snug break-words flex items-center gap-1.5">
                  <span>${escapeHTML(group.storeName)}</span>
                  <span class="text-xs text-hl-red shrink-0">${isExpanded ? '▲' : '▼'}</span>
                </h4>
                <p class="text-[11px] text-hl-brown/65">Gần nhất: ${latestCheckinStr}</p>
              </div>

              <!-- Nút Delete xóa toàn bộ lịch sử của quán này -->
              <button
                type="button"
                onclick="deleteAllJournalEntriesForStore(event, '${safeStoreKeyAttr}', '${safeStoreNameAttr}')"
                class="shrink-0 bg-red-50 hover:bg-hl-red text-hl-red hover:text-white border border-red-200 text-[11px] font-bold px-2.5 py-1.5 rounded-xl transition-colors"
                title="Xóa toàn bộ lịch sử của quán này"
              >
                Delete (${group.entries.length})
              </button>
            </div>

            <!-- Nội dung sổ xuống (Accordion Panel) chứa toàn bộ ngày giờ check-in/out -->
            <div class="${isExpanded ? 'block' : 'hidden'} px-3.5 pb-3.5 pt-2 border-t border-hl-brown/10 max-h-80 overflow-y-auto pr-2 space-y-2 bg-white">
              ${historyItemsHtml}
            </div>
          </div>
        `;
      }).join('');
    }
    function openSocketEditModal(storeId) {
      const store = getEnrichedStores().find(s => s.id === storeId);
      if (!store) return;
      document.getElementById('socketEditStoreId').value = store.id;
      document.getElementById('socketModalStoreName').textContent = store.name;
      document.getElementById('socketLevelSelect').value = store.socketLevel;
      document.getElementById('socketNoteInput').value = store.socketNote;
      document.getElementById('socketModal').classList.remove('hidden');
    }

    function saveSocketOverride(event) {
      event.preventDefault();
      const storeId = document.getElementById('socketEditStoreId').value;
      state.socketOverrides[storeId] = {
        socketLevel: document.getElementById('socketLevelSelect').value,
        socketNote: document.getElementById('socketNoteInput').value.trim()
      };
      safeSaveJSON(STORAGE_KEYS.SOCKET_OVERRIDES, state.socketOverrides);
      closeModal('socketModal');
      renderStoreList();
      showToast('Đã cập nhật thông tin ổ cắm!');
    }

    function triggerFileDownload(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function escapeCSVCell(val) {
      const str = String(val == null ? '' : val).replace(/\r?\n/g, ' ');
      return (str.includes(',') || str.includes('"') || str.includes(';')) ? '"' + str.replace(/"/g, '""') + '"' : str;
    }

    function exportExcelCSV() {
      const sourceData = [...state.journal, ...state.archive30d];
      if (!sourceData.length) { showToast('Chưa có dữ liệu nhật ký để xuất Excel!'); return; }
      const headers = ['STT', 'Thời gian check-in', 'Thời gian check-out', 'Ngày đáo hạn (+30d)', 'Tên quán cà phê', 'Khu vực', 'Độ đông thực tế', 'Tình trạng ổ cắm', 'Ghi chú'];
      const rows = sourceData.map((item, idx) => [
        idx + 1,
        formatTimestampInTz(item.checkinAtMs, item.tz),
        item.checkoutAtMs ? formatTimestampInTz(item.checkoutAtMs, item.tz) : 'Chưa check-out',
        formatDateShortInTz(item.expiresAtMs, item.tz),
        item.storeName, item.storeArea, item.crowdActual, item.socketActual, item.note || ''
      ]);
      const csvContent = '\uFEFF' + [headers.map(escapeCSVCell).join(','), ...rows.map(r => r.map(escapeCSVCell).join(','))].join('\r\n');
      triggerFileDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), `Coffee-Tracking-${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('Đã xuất file Excel (.csv)!');
    }

    function exportTextReport() {
      const sourceData = [...state.journal, ...state.archive30d];
      if (!sourceData.length) { showToast('Chưa có dữ liệu nhật ký để xuất Text!'); return; }
      const lines = ['==================================================', 'NHẬT KÝ CHECK-IN COFFEE TRACKING', `Ngày xuất: ${formatTimestampInTz(Date.now(), DEFAULT_TZ)}`, '==================================================', ''];
      sourceData.forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.storeName} (${item.storeArea})`);
        lines.push(`   - Check-in: ${formatTimestampInTz(item.checkinAtMs, item.tz)} | Đáo hạn: ${formatDateShortInTz(item.expiresAtMs, item.tz)}`);
        lines.push(`   - Độ đông: ${item.crowdActual} | Ổ cắm: ${item.socketActual}`);
        if (item.note) lines.push(`   - Ghi chú: ${item.note}`);
        lines.push('--------------------------------------------------');
      });
      triggerFileDownload(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8;' }), `Coffee-Tracking-${new Date().toISOString().slice(0, 10)}.txt`);
      showToast('Đã xuất file Text (.txt)!');
    }

    // ==================== 4. FILE BACKUP CHUẨN (SCHEMA V2) ====================
    function createBackupPayload() {
      const nowMs = Date.now();
      return {
        app: 'Coffee Tracking',
        schemaVersion: 2,
        coordSyncVersion: 56,
        exportedAtMs: nowMs,
        exportedAtIso: new Date(nowMs).toISOString(),
        deviceId: state.deviceId,
        journal: state.journal.map(e => normalizeJournalEntry(e, nowMs)),
        archive30d: state.archive30d.map(e => normalizeJournalEntry(e, nowMs)),
        deletedIds: state.deletedIds,
        visitStats: state.visitStats,
        customStores: state.customStores,
        hiddenDefaultStoreIds: state.hiddenDefaultStoreIds,
        socketOverrides: state.socketOverrides,
        nameOverrides: state.nameOverrides,
        brandOverrides: state.brandOverrides,
        sizeOverrides: state.sizeOverrides,
        pinnedStoreIds: state.pinnedStoreIds,
        areaOverrides: state.areaOverrides,
        addressOverrides: state.addressOverrides,
        coordOverrides: state.coordOverrides,
        verifiedCoords: state.verifiedCoords,
        manualFlaggedCoords: state.manualFlaggedCoords,
        customGroups: state.customGroups,
        homePin: getActiveHomePin(),
        calibratedUserLocation: (state.userLocation && typeof state.userLocation.lat === 'number')
          ? { lat: state.userLocation.lat, lng: state.userLocation.lng, acc: state.userLocation.acc || 5 }
          : null
      };
    }

    // (v67) Xuất backup riêng của Coffee dạng file .js (cùng nội dung Backup v2, nạp lại bằng nút Restore bên dưới)
    function exportBackupDataJs() {
      opsLog('info', 'BACKUP', 'Xuất backup .js');
      try {
        const d = new Date();
        const pad = n => String(n).padStart(2, '0');
        const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
        const text = '// Góc Quen - Sao lưu riêng app Coffee Tracking (' + d.toLocaleString('vi-VN') + ')\n' +
          '// Khôi phục bằng nút "Chọn file Backup để Restore / Đồng bộ" trong tab Cài đặt & App của Coffee. KHÔNG sửa nội dung bên dưới.\n' +
          'window.GOC_QUEN_APP_BACKUP = ' + JSON.stringify(createBackupPayload()) + ';\n';
        triggerFileDownload(new Blob([text], { type: 'text/javascript;charset=utf-8' }), `backup-goc-quen-coffee-${stamp}.js`);
        showToast('Đã tải file Backup riêng Coffee (.js)!');
      } catch (err) {
        showBanner('error', 'Không thể xuất file Backup', 'Trình duyệt chặn tải file tự động.');
      }
    }

    // (v67) Đọc file backup dạng .json thuần HOẶC .js (có dòng gán biến window.GOC_QUEN_APP_BACKUP = {...};)
    function parseBackupFileText(text) {
      const t = String(text || '').replace(/^\uFEFF/, '');
      try { return JSON.parse(t); } catch (e) { /* thử tách JSON từ file .js */ }
      const a = t.indexOf('{'), b = t.lastIndexOf('}');
      if (a < 0 || b <= a) throw new Error('File backup không đọc được');
      return JSON.parse(t.slice(a, b + 1));
    }

    function exportBackupData(notifySyncHint = false) {
      opsLog('info', 'BACKUP', 'Xuất backup');
      try {
        const filename = `coffee-tracking-backup-v2-${new Date().toISOString().slice(0, 10)}.json`;
        triggerFileDownload(new Blob([JSON.stringify(createBackupPayload(), null, 2)], { type: 'application/json' }), filename);
        showToast(notifySyncHint ? 'Đã xuất Backup v2! Gửi sang thiết bị kia rồi bấm "Nạp / Restore".' : 'Đã tải file Backup v2 (.json)!');
      } catch (err) {
        showBanner('error', 'Không thể xuất file Backup', 'Trình duyệt chặn tải file tự động.');
      }
    }

    async function shareOrExportBackup() {
      opsLog('info', 'BACKUP', 'Chia sẻ/xuất backup');
      const filename = `coffee-tracking-backup-v2-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([JSON.stringify(createBackupPayload(), null, 2)], { type: 'application/json' });
      try {
        if (navigator.share && typeof File !== 'undefined') {
          const fileObj = new File([blob], filename, { type: 'application/json' });
          if (!navigator.canShare || navigator.canShare({ files: [fileObj] })) {
            await navigator.share({ title: 'Coffee Tracking Backup v2', files: [fileObj] });
            showToast('Đã chia sẻ file Backup thành công!');
            return;
          }
        }
      } catch (err) { if (err && err.name === 'AbortError') return; }
      triggerFileDownload(blob, filename);
    }

    // Quy tắc gộp chuẩn: cùng id giữ bản có updatedAtMs mới hơn; checkinAtMs & expiresAtMs bất biến;
    // dùng exportedAtMs làm mốc dự phòng nếu bản ghi cũ thiếu mốc thời gian; tôn trọng deletedIds.
    function mergeJournalListsImmutable(existingList, incomingList, fallbackExportMs, mergedDeletedIds) {
      const map = new Map();
      for (const raw of (existingList || [])) {
        const item = normalizeJournalEntry(raw, fallbackExportMs);
        if (!mergedDeletedIds[item.id]) map.set(item.id, item);
      }
      for (const raw of (incomingList || [])) {
        const item = normalizeJournalEntry(raw, fallbackExportMs);
        if (mergedDeletedIds[item.id]) continue;
        const prev = map.get(item.id);
        if (!prev) {
          map.set(item.id, item);
        } else {
          const newer = (item.updatedAtMs > prev.updatedAtMs) ? item : prev;
          map.set(item.id, {
            ...newer,
            // checkinAtMs & expiresAtMs bất biến từ bản gốc
            checkinAtMs: prev.checkinAtMs,
            expiresAtMs: prev.expiresAtMs,
            checkoutAtMs: newer.checkoutAtMs || prev.checkoutAtMs || item.checkoutAtMs || null
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => b.checkinAtMs - a.checkinAtMs);
    }

    function importBackupData(event) {
      const file = event.target.files[0];
      if (!file) return;
      const modeEl = document.querySelector('input[name="restoreMode"]:checked');
      const mode = modeEl ? modeEl.value : 'merge';
      opsLogAction('importBackupData:start', { fileName: file.name, sizeKB: Math.round(file.size / 1024), mode });
      opsLog('info', 'BACKUP', 'Nạp backup', `file=${file.name} ${Math.round(file.size / 1024)}KB che do=${mode}`);

      const reader = new FileReader();
      reader.onload = function(e) {
        try {
          const parsed = parseBackupFileText(e.target.result);
          if (!parsed || (!Array.isArray(parsed.journal) && !Array.isArray(parsed.archive30d))) {
            throw new Error('Cấu trúc file không hợp lệ');
          }

          const nowMs = Date.now();
          // Mốc dự phòng cho các mục thiếu thời gian từ file v1 cũ: dùng exportedAtMs của file, KHÔNG dùng Date.now()
          const fileExportMs = (typeof parsed.exportedAtMs === 'number' && Number.isFinite(parsed.exportedAtMs))
            ? parsed.exportedAtMs
            : (parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? Date.parse(parsed.exportedAt) : nowMs);

          // Cảnh báo nếu giờ máy hiện tại nhỏ hơn giờ xuất file (đồng hồ máy đích bị lùi)
          if (nowMs < fileExportMs - 60 * 1000) {
            showBanner(
              'warning',
              '⚠️ Giờ trên máy này đang chậm hơn thời điểm xuất file Backup',
              'File được xuất ở tương lai so với đồng hồ hiện tại của máy bạn. Hãy kiểm tra lại ngày giờ hệ thống.'
            );
          }

          opsLogAction('importBackupData:parsed', { mode, schemaVersion: parsed.schemaVersion || 1, deviceId: parsed.deviceId || 'unknown', exportedAtMs: parsed.exportedAtMs || null, journalIn: Array.isArray(parsed.journal) ? parsed.journal.length : 0, archiveIn: Array.isArray(parsed.archive30d) ? parsed.archive30d.length : 0, deletedIn: parsed.deletedIds ? Object.keys(parsed.deletedIds).length : 0 });
          const incomingJournal = Array.isArray(parsed.journal) ? parsed.journal : [];
          const incomingArchive = Array.isArray(parsed.archive30d) ? parsed.archive30d : [];
          const incomingDeleted = (parsed.deletedIds && typeof parsed.deletedIds === 'object') ? parsed.deletedIds : {};
          const incomingStats = (parsed.visitStats && typeof parsed.visitStats === 'object') ? parsed.visitStats : {};
          const incomingStores = Array.isArray(parsed.customStores) ? parsed.customStores : [];
          const incomingHidden = Array.isArray(parsed.hiddenDefaultStoreIds) ? parsed.hiddenDefaultStoreIds : [];

          if (mode === 'replace') {
            state.deletedIds = Object.assign({}, incomingDeleted);
            state.journal = incomingJournal.map(i => normalizeJournalEntry(i, fileExportMs)).filter(i => !state.deletedIds[i.id]);
            state.archive30d = incomingArchive.map(i => normalizeJournalEntry(i, fileExportMs)).filter(i => !state.deletedIds[i.id]);
            state.visitStats = Object.assign({}, incomingStats);
            state.customStores = incomingStores;
            state.hiddenDefaultStoreIds = incomingHidden;
            state.socketOverrides = parsed.socketOverrides || {};
            state.nameOverrides = parsed.nameOverrides || {};
            state.brandOverrides = parsed.brandOverrides || {};
            state.sizeOverrides = parsed.sizeOverrides || {};
            state.pinnedStoreIds = Array.isArray(parsed.pinnedStoreIds) ? parsed.pinnedStoreIds : [];
            state.areaOverrides = (parsed.areaOverrides && typeof parsed.areaOverrides === 'object') ? parsed.areaOverrides : {};
            state.addressOverrides = (parsed.addressOverrides && typeof parsed.addressOverrides === 'object' && !Array.isArray(parsed.addressOverrides)) ? parsed.addressOverrides : {};
            safeSaveJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, state.addressOverrides);
            state.coordOverrides = (parsed.coordOverrides && typeof parsed.coordOverrides === 'object') ? parsed.coordOverrides : {};
            state.verifiedCoords = (parsed.verifiedCoords && typeof parsed.verifiedCoords === 'object') ? parsed.verifiedCoords : {};
            state.manualFlaggedCoords = (parsed.manualFlaggedCoords && typeof parsed.manualFlaggedCoords === 'object') ? parsed.manualFlaggedCoords : {};
            state.customGroups = normalizeGroupList(parsed.customGroups).filter(g => !state.deletedIds[g.id]);
            migrateLegacyGroups();
            safeSaveJSON(STORAGE_KEYS.AREA_OVERRIDES, state.areaOverrides);
            safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
            safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
            safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
            saveCustomGroups();
          } else {
            // Gộp danh sách deletedIds
            const mergedDeleted = Object.assign({}, state.deletedIds);
            for (const [delId, delMs] of Object.entries(incomingDeleted)) {
              mergedDeleted[delId] = Math.max(mergedDeleted[delId] || 0, Number(delMs) || fileExportMs);
            }
            state.deletedIds = mergedDeleted;

            state.journal = mergeJournalListsImmutable(state.journal, incomingJournal, fileExportMs, mergedDeleted);
            state.archive30d = mergeJournalListsImmutable(state.archive30d, incomingArchive, fileExportMs, mergedDeleted);

            // Gộp visitStats
            const mergedStats = Object.assign({}, state.visitStats);
            for (const [sId, st] of Object.entries(incomingStats)) {
              const prev = mergedStats[sId] || { count: 0, lastVisitMs: 0 };
              mergedStats[sId] = {
                count: Math.max(prev.count || 0, st?.count || 0),
                lastVisitMs: Math.max(prev.lastVisitMs || 0, st?.lastVisitMs || 0)
              };
            }
            state.visitStats = mergedStats;

            state.customStores = mergeCustomStores(state.customStores, incomingStores);
            state.hiddenDefaultStoreIds = Array.from(new Set([...state.hiddenDefaultStoreIds, ...incomingHidden]));
            state.socketOverrides = Object.assign({}, state.socketOverrides, parsed.socketOverrides || {});
            state.nameOverrides = Object.assign({}, state.nameOverrides, parsed.nameOverrides || {});
            state.brandOverrides = Object.assign({}, state.brandOverrides, parsed.brandOverrides || {});
            state.sizeOverrides = Object.assign({}, state.sizeOverrides, parsed.sizeOverrides || {});
            state.pinnedStoreIds = Array.from(new Set([...state.pinnedStoreIds, ...(Array.isArray(parsed.pinnedStoreIds) ? parsed.pinnedStoreIds : [])]));
            state.areaOverrides = Object.assign({}, state.areaOverrides, (parsed.areaOverrides && typeof parsed.areaOverrides === 'object') ? parsed.areaOverrides : {});
            state.addressOverrides = Object.assign({}, state.addressOverrides, (parsed.addressOverrides && typeof parsed.addressOverrides === 'object' && !Array.isArray(parsed.addressOverrides)) ? parsed.addressOverrides : {});
            safeSaveJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, state.addressOverrides);
            state.coordOverrides = mergeCoordOverrideMaps(state.coordOverrides, (parsed.coordOverrides && typeof parsed.coordOverrides === 'object') ? parsed.coordOverrides : {});
            state.verifiedCoords = mergeStampedMaps(state.verifiedCoords, (parsed.verifiedCoords && typeof parsed.verifiedCoords === 'object') ? parsed.verifiedCoords : {}, 'verifiedAtMs');
            state.manualFlaggedCoords = mergeStampedMaps(state.manualFlaggedCoords, (parsed.manualFlaggedCoords && typeof parsed.manualFlaggedCoords === 'object') ? parsed.manualFlaggedCoords : {}, 'flaggedAtMs');
            state.customGroups = mergeCustomGroupLists(state.customGroups, parsed.customGroups, state.deletedIds);
            migrateLegacyGroups();
            safeSaveJSON(STORAGE_KEYS.AREA_OVERRIDES, state.areaOverrides);
            safeSaveJSON(STORAGE_KEYS.COORD_OVERRIDES, state.coordOverrides);
            safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
            safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
            saveCustomGroups();
          }

          // Đồng bộ mốc tọa độ chuẩn (homePin) & vị trí hiệu chuẩn từ PC/Laptop sang Android
          if (parsed.homePin && typeof parsed.homePin.lat === 'number' && typeof parsed.homePin.lng === 'number' && !window.localStorage.getItem(STORAGE_KEYS.HOME_PIN)) {
            state.homePin = parsed.homePin;
            safeSaveJSON(STORAGE_KEYS.HOME_PIN, state.homePin);
          }

          // Với những quán đã được xác thực từ file backup, tự động gỡ cờ báo sai cũ (nếu có) trên máy nhận
          if (state.verifiedCoords && state.manualFlaggedCoords) {
            for (const vId of Object.keys(state.verifiedCoords)) {
              const fl = state.manualFlaggedCoords[vId];
              if (fl) {
                // Cái nào mới hơn thì thắng: xác thực mới hơn -> gỡ cờ; cờ mới hơn -> bỏ xác thực
                if (Number(fl.flaggedAtMs || 0) > Number(state.verifiedCoords[vId].verifiedAtMs || 0)) delete state.verifiedCoords[vId];
                else delete state.manualFlaggedCoords[vId];
              }
            }
            safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);
            safeSaveJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, state.manualFlaggedCoords);
          }

          // Nếu Android đang không bật GPS trực tiếp ngoài đường, áp dụng mốc tọa độ chuẩn từ file Backup
          const isLiveMobileGps = Boolean(state.userLocation && state.userLocation.acc && state.userLocation.acc <= 35 && liveGeoWatchId !== null);
          if (!isLiveMobileGps && !state.userLocation) { // giữ GPS riêng của từng thiết bị
            const calLoc = (parsed.calibratedUserLocation && typeof parsed.calibratedUserLocation.lat === 'number')
              ? parsed.calibratedUserLocation
              : (state.homePin && typeof state.homePin.lat === 'number' ? state.homePin : null);
            if (calLoc) {
              state.userLocation = { lat: calLoc.lat, lng: calLoc.lng, acc: calLoc.acc || 5, isHomePin: false, calibratedAtMs: nowMs };
              state.sortByDistance = true;
            }
          }

          migrateAutoSyncedCoordsV56();

          // Xóa cache OSRM & session cũ để Android tính lại đúng số km của tọa độ mới từ Laptop ngay lập tức
          resetRoadCache();
          try { window.localStorage.removeItem('ct_session_v1'); } catch (e) {}

          rebuildVisitStatsFromEntries();

          // Tự động quét & chuyển các mục đã đáo hạn >= 30 ngày vào ô lưu trữ và lưu xuống ổ ngay lập tức
          sweepExpiredEntriesSafely(nowMs, true);

          safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
          safeSaveJSON(STORAGE_KEYS.ARCHIVE_30D, state.archive30d);
          safeSaveJSON(STORAGE_KEYS.DELETED_IDS, state.deletedIds);
          safeSaveJSON(STORAGE_KEYS.VISIT_STATS, state.visitStats);
          safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
          safeSaveJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, state.hiddenDefaultStoreIds);
          safeSaveJSON(STORAGE_KEYS.SOCKET_OVERRIDES, state.socketOverrides);
          safeSaveJSON(STORAGE_KEYS.NAME_OVERRIDES, state.nameOverrides);
          safeSaveJSON(STORAGE_KEYS.BRAND_OVERRIDES, state.brandOverrides);
          safeSaveJSON(STORAGE_KEYS.SIZE_OVERRIDES, state.sizeOverrides);
          safeSaveJSON(STORAGE_KEYS.PINNED_STORES, state.pinnedStoreIds);

          updateHomePinUi();
          auditStoresAgainstHomePin(false);
          updateGeoUi();
          saveSessionSnapshot();

          updateJournalBadge();
          renderBrandChips();
          renderStoreList();
          renderJournalList();
          renderRetentionUI();
          renderHiddenStoresCard();

          opsLog('info', 'BACKUP', 'Hoàn tất đồng bộ tọa độ & dữ liệu', `mode=${mode} customStores=${state.customStores.length} coordOverrides=${Object.keys(state.coordOverrides || {}).length} verified=${Object.keys(state.verifiedCoords || {}).length} homePin=${state.homePin ? state.homePin.lat.toFixed(5)+','+state.homePin.lng.toFixed(5) : 'none'}`);

          showToast(mode === 'replace'
            ? `Đã ghi đè & đồng bộ tọa độ (${state.customStores.length} quán tự thêm, ${Object.keys(state.verifiedCoords || {}).length} quán xác thực)!`
            : `Đã đồng bộ tọa độ & dữ liệu thành công (${Object.keys(state.verifiedCoords || {}).length} quán đã xác thực)!`
          );
        } catch (err) {
          opsLog('error', 'BACKUP', 'Nạp backup thất bại', String(err && err.message || err));
          showBanner('error', 'File Backup không hợp lệ', 'Vui lòng chọn đúng file .json từ Coffee Tracking.');
        } finally {
          event.target.value = '';
        }
      };
      reader.readAsText(file);
    }

    function switchTab(tabName) {
      if (tabName === 'settings') setTimeout(updateGeoUi, 0);
      opsLog('info', 'TAB', 'Chuyển tab', tabName);
      state.activeTab = tabName;
      document.getElementById('tabExplore').classList.toggle('hidden', tabName !== 'explore');
      document.getElementById('tabJournal').classList.toggle('hidden', tabName !== 'journal');
      document.getElementById('tabSettings').classList.toggle('hidden', tabName !== 'settings');
      document.getElementById('searchBarContainer').classList.toggle('hidden', tabName !== 'explore');
      const navMap = { explore: 'navExplore', journal: 'navJournal', settings: 'navSettings' };
      Object.entries(navMap).forEach(([key, elId]) => {
        const el = document.getElementById(elId);
        el.classList.toggle('text-hl-red', key === tabName);
        el.classList.toggle('font-bold', key === tabName);
        el.classList.toggle('text-hl-brown/55', key !== tabName);
        el.classList.toggle('font-medium', key !== tabName);
      });
      if (tabName === 'journal') { renderJournalList(); renderRetentionUI(); }
      else if (tabName === 'settings') { renderHiddenStoresCard(); updateDataJsStatusUi(); updateCrowdObsMemoryStatus(); }
      else if (tabName === 'explore') centerStorePageStrips();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function toggleFilter(type, value) {
      resetStorePage();
      if (type === 'socket') {
        state.socketFilter = value;
        document.querySelectorAll('.socket-chip').forEach(btn => {
          const isMatch = btn.getAttribute('data-socket') === value;
          btn.className = `socket-chip px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${isMatch ? 'bg-hl-brown text-white' : 'bg-hl-sand text-hl-brown hover:bg-hl-brown/15'}`;
        });
      }
      renderStoreList();
    }

    function toggleSizeFilter(sizeVal) {
      resetStorePage();
      state.sizeFilter = sizeVal;
      document.querySelectorAll('.size-chip').forEach(btn => {
        const isMatch = btn.getAttribute('data-size') === sizeVal;
        btn.className = `size-chip px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${isMatch ? 'bg-hl-brown text-white' : 'bg-hl-sand text-hl-brown hover:bg-hl-brown/15'}`;
      });
      renderStoreList();
    }

    const CROWD_STATUS_CHIPS = [
      { key: 'quiet', label: 'Đang vắng', dot: 'bg-emerald-500', idle: 'bg-emerald-100 text-emerald-800 border-emerald-200', active: 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300' },
      { key: 'moderate', label: 'Khách vừa', dot: 'bg-amber-500', idle: 'bg-amber-100 text-amber-800 border-amber-200', active: 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-300' },
      { key: 'busy', label: 'Đông khách', dot: 'bg-hl-red', idle: 'bg-red-100 text-hl-red border-red-200', active: 'bg-hl-red text-white border-hl-redDark ring-2 ring-red-300' }
    ];

    function renderCrowdStatusChips(counts) {
      const container = document.getElementById('crowdStatusChips');
      if (!container) return;
      const safeCounts = counts || { quiet: 0, moderate: 0, busy: 0, pinned: 0 };
      const pinActive = state.crowdFilter === 'pinned';
      const pinChip = `<button type="button" onclick="setCrowdFilter('pinned')" class="text-[11px] font-bold px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all ${pinActive ? 'bg-yellow-400 text-yellow-950 border-yellow-600 ring-2 ring-yellow-300' : 'bg-yellow-50 text-yellow-900 border-yellow-300'}"><span>Ghim ⭐</span><span class="min-w-[18px] text-center px-1 rounded-full text-[10px] font-extrabold ${pinActive ? 'bg-white/60' : 'bg-white/80'}">${safeCounts.pinned || 0}</span></button>`;
      const visitedActive = !!state.visitedFilter;
      const visitedChip = `<button type="button" onclick="toggleVisitedFilter()" title="Chỉ hiện quán đã check-in (kèm last seen) trong nhóm đang chọn" class="text-[11px] font-bold px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all ${visitedActive ? 'bg-purple-600 text-white border-purple-800 ring-2 ring-purple-300' : 'bg-purple-50 text-purple-900 border-purple-300'}"><span>✓ Đã đi</span><span class="min-w-[18px] text-center px-1 rounded-full text-[10px] font-extrabold ${visitedActive ? 'bg-white/25 text-white' : 'bg-white/80'}">${safeCounts.visited || 0}</span></button>`;
      const observedActive = !!state.observedFilter;
      const observedChip = `<button type="button" onclick="toggleObservedFilter()" title="Chỉ hiện quán đã học từ quan sát ngoại quan thực tế (không phải check-in) trong nhóm đang chọn" class="text-[11px] font-bold px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all ${observedActive ? 'bg-teal-600 text-white border-teal-800 ring-2 ring-teal-300' : 'bg-teal-50 text-teal-900 border-teal-300'}"><span>👀 Đã quan sát</span><span class="min-w-[18px] text-center px-1 rounded-full text-[10px] font-extrabold ${observedActive ? 'bg-white/25 text-white' : 'bg-white/80'}">${safeCounts.observed || 0}</span></button>`;
      container.innerHTML = CROWD_STATUS_CHIPS.map(ch => {
        const isActive = state.crowdFilter === ch.key;
        return `<button type="button" onclick="setCrowdFilter('${ch.key}')" class="text-[11px] font-bold px-2.5 py-1.5 rounded-full border flex items-center gap-1.5 transition-all ${isActive ? ch.active : ch.idle}"><i class="w-2 h-2 rounded-full ${isActive ? 'bg-white' : ch.dot}"></i><span>${ch.label}</span><span class="min-w-[18px] text-center px-1 rounded-full text-[10px] font-extrabold ${isActive ? 'bg-white/25 text-white' : 'bg-white/80'}">${safeCounts[ch.key] || 0}</span></button>`;
      }).join('') + pinChip + visitedChip + observedChip;
    }

    // ==================== GHIM ⭐ ====================
    function isPinned(storeId) { return state.pinnedStoreIds.includes(storeId); }

    function updateModalPinButton(storeId) {
      const btnPin = document.getElementById('btnPinStoreModal');
      if (!btnPin) return;
      const pinned = isPinned(storeId);
      btnPin.textContent = pinned ? '⭐ Đã ghim' : '☆ Ghim';
      btnPin.className = `text-[11px] font-bold px-2 py-0.5 rounded-lg border transition-colors ${pinned ? 'bg-yellow-300 text-yellow-950 border-yellow-500' : 'bg-hl-sand text-hl-brown border-hl-brown/15 hover:bg-hl-brown/15'}`;
    }

    function togglePinStore(event, storeId) {
      if (event) event.stopPropagation();
      resetStorePage();
      const idx = state.pinnedStoreIds.indexOf(storeId);
      if (idx === -1) state.pinnedStoreIds.push(storeId);
      else state.pinnedStoreIds.splice(idx, 1);
      safeSaveJSON(STORAGE_KEYS.PINNED_STORES, state.pinnedStoreIds);
      if (state.crowdFilter === 'pinned' && state.pinnedStoreIds.length === 0) state.crowdFilter = 'all';
      if (state.activeModalStoreId === storeId) updateModalPinButton(storeId);
      renderStoreList();
      showToast(idx === -1 ? '⭐ Đã ghim quán để chuẩn bị đi!' : 'Đã bỏ ghim quán');
    }

    function setCrowdFilter(key) { resetStorePage(); state.crowdFilter = state.crowdFilter === key ? 'all' : key; renderStoreList(); }
    function setSimulatedHour(hourVal) { resetStorePage(); state.simulatedHour = hourVal; renderTimeSimulatorChips(); renderStoreList(); }
    function handleSearchInput(val) { resetStorePage(); state.searchQuery = val; document.getElementById('btnClearSearch').classList.toggle('hidden', !val); renderStoreList(); }
    function clearSearch() { resetStorePage(); state.searchQuery = ''; document.getElementById('searchInput').value = ''; document.getElementById('btnClearSearch').classList.add('hidden'); renderStoreList(); }
    function resetAllFilters() { resetStorePage(); state.selectedBrand = 'all'; state.selectedGroupId = null; state.selectedSubBrandKey = null; state.deleteGroupDismissedForBrand = null; state.socketFilter = 'all'; state.sizeFilter = 'all'; state.crowdFilter = 'all'; state.visitedFilter = false; state.observedFilter = false; state.simulatedHour = null; state.crowdWeather = 'normal'; state.crowdFlashSale = false; state.crowdNewTrend = false; state.mixMode = false; state.mixedOrderMap = {}; updateMixButtonUi(); clearSearch(); renderBrandChips(); toggleFilter('socket', 'all'); toggleSizeFilter('all'); renderTimeSimulatorChips(); renderStoreList(); }
    function closeModal(modalId) { document.getElementById(modalId).classList.add('hidden'); if (modalId === 'overwriteCoordsModal') { try { owAwaitingMapsStoreId = null; } catch (e) {} } }
    function updateJournalBadge() { const badge = document.getElementById('journalBadge'); badge.textContent = state.journal.length; badge.classList.toggle('hidden', state.journal.length === 0); }
    function escapeHTML(str) { return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function showBanner(type, title, desc, actionsHtml = '') {
      const banner = document.getElementById('alertBanner');
      const box = document.getElementById('alertBannerBox');
      const icon = document.getElementById('alertBannerIcon');
      const actionsEl = document.getElementById('alertBannerActions');
      document.getElementById('alertBannerTitle').textContent = title;
      document.getElementById('alertBannerDesc').textContent = desc;
      if (actionsHtml) {
        actionsEl.innerHTML = actionsHtml;
        actionsEl.classList.remove('hidden');
      } else {
        actionsEl.innerHTML = '';
        actionsEl.classList.add('hidden');
      }
      box.className = type === 'error'
        ? 'rounded-xl p-3 text-xs flex items-start gap-2.5 border shadow-sm bg-red-50 border-red-200 text-red-900'
        : 'rounded-xl p-3 text-xs flex items-start gap-2.5 border shadow-sm bg-amber-50 border-amber-200 text-amber-900';
      icon.textContent = type === 'error' ? '⚠️' : '💡';
      banner.classList.remove('hidden');
    }

    function dismissBanner() { document.getElementById('alertBanner').classList.add('hidden'); }

    let toastTimer = null;
    function showToast(msg) {
      const toast = document.getElementById('toastNotification');
      document.getElementById('toastText').textContent = msg;
      toast.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('hidden'), 2800);
    }

    function mergeCustomStores(existingList, incomingList) {
      const map = new Map();
      for (const s of (existingList || [])) {
        if (s && s.id) map.set(s.id, s);
      }
      for (const s of (incomingList || [])) {
        if (!s || !s.id) continue;
        const prev = map.get(s.id);
        if (!prev) {
          map.set(s.id, s);
        } else {
          const prevTs = Number(prev.updatedAtMs || prev.createdAtMs || 0);
          const incTs = Number(s.updatedAtMs || s.createdAtMs || 0);
          // Ưu tiên bản có updatedAtMs mới hơn hoặc bản đã xác thực tọa độ (manual/verified) từ PC/Laptop
          if (incTs > prevTs || (incTs === prevTs && geoSrcRank(s.geoSource) >= geoSrcRank(prev.geoSource))) {
            map.set(s.id, { ...prev, ...s });
          } else {
            map.set(s.id, { ...s, ...prev });
          }
        }
      }
      return Array.from(map.values());
    }

    function generateEstimatedCrowdProfile(storeType) {
      if (storeType === 'Trung tâm thương mại') return { weekday: [0,0,25,35,45,60,75,70,55,50,55,70,85,90,85,65,20], weekend: [0,0,35,50,75,85,95,95,90,90,95,95,95,95,90,75,25] };
      if (storeType === 'Khu dân cư') return { weekday: [15,40,60,55,40,35,50,45,30,30,40,50,60,70,65,45,20], weekend: [20,45,70,75,60,50,45,45,45,50,60,70,75,75,70,50,25] };
      return { weekday: [22,50,78,70,50,45,65,60,40,35,45,55,65,80,82,60,30], weekend: [25,52,80,85,72,62,58,58,58,62,72,78,82,88,85,65,35] };
    }

    function autoDetectAreaDistrictFromAddress(addr) {
      const norm = normalizeVietnamese(addr);
      if (!norm) return;
      const areaEl = document.getElementById('newStoreArea');
      const distEl = document.getElementById('newStoreDistrict');
      const rules = [
        { re: /ten lua|binh tri dong/, area: 'Khu Tên Lửa', dist: 'Bình Tân' },
        { re: /binh hung hoa|huong lo 3|tan ky tan quy/, area: 'Bình Hưng Hòa', dist: 'Bình Tân' },
        { re: /vinh loc|nu dan cong|su doan 9/, area: 'Vĩnh Lộc', dist: 'Bình Chánh' },
        { re: /binh tan/, area: 'Bình Tân', dist: 'Bình Tân' },
        { re: /tan phu|aeon.*tan phu|bo bao tan thang|doc lap|au co|luy ban bich|tay thanh/, area: 'Tân Phú', dist: 'Tân Phú' },
        { re: /quan 5|q\.?\s*5|tran hung dao|hung vuong|nguyen trai/, area: 'Quận 5', dist: 'Quận 5' },
        { re: /quan 6|q\.?\s*6|nguyen van luong|hau giang/, area: 'Quận 6', dist: 'Quận 6' },
        { re: /quan 10|q\.?\s*10|su van hanh|3 thang 2|ba thang hai/, area: 'Quận 10', dist: 'Quận 10' },
        { re: /quan 11|q\.?\s*11|le dai hanh|lac long quan/, area: 'Quận 11', dist: 'Quận 11' },
        { re: /quan 1|q\.?\s*1|ben thanh|nguyen hue|le loi/, area: 'Quận 1', dist: 'Quận 1' },
        { re: /tan binh|cong hoa|hoang van thu/, area: 'Tân Bình', dist: 'Tân Bình' }
      ];
      for (const r of rules) {
        if (r.re.test(norm)) {
          if (areaEl) areaEl.value = r.area;
          if (distEl) distEl.value = r.dist;
          return;
        }
      }
    }

    function openAddStoreModal() {
      state.manualSizeOverrideInAddModal = false;
      const smartInp = document.getElementById('gmapsSmartInput');
      if (smartInp) smartInp.value = '';
      const statusEl = document.getElementById('gmapsParseStatus');
      if (statusEl) {
        statusEl.textContent = 'Nếu chưa có link Maps, cứ nhập Tên & Địa chỉ bên dưới — app sẽ tự định vị sau khi lưu.';
        statusEl.className = 'text-[11px] font-semibold text-sky-900/80';
      }
      document.getElementById('newStoreName').value = '';
      document.getElementById('newStoreAddress').value = '';
      document.getElementById('newStoreLat').value = PLACEHOLDER_LAT;
      document.getElementById('newStoreLng').value = PLACEHOLDER_LNG;
      const alertBox = document.getElementById('newStoreDuplicateAlert');
      if (alertBox) { alertBox.classList.add('hidden'); alertBox.textContent = ''; }
      updateNewStoreBrandPreview(); runSmartSizeInference(true);
      document.getElementById('addStoreModal').classList.remove('hidden');
    }

    function handleSmartGoogleInput(val) {
      const statusEl = document.getElementById('gmapsParseStatus');
      const raw = String(val || '').trim();
      if (!raw) {
        if (statusEl) {
          statusEl.textContent = 'Nếu chưa có link Maps, cứ nhập Tên & Địa chỉ bên dưới — app sẽ tự định vị sau khi lưu.';
          statusEl.className = 'text-[11px] font-semibold text-sky-900/80';
        }
        return;
      }

      // Tự tách tên quán từ link /place/ hoặc /dir/ nếu ô Tên quán đang trống
      const extractedName = extractPlaceNameFromAnyMapsUrl(raw);
      const nameEl = document.getElementById('newStoreName');
      const addrEl = document.getElementById('newStoreAddress');
      if (extractedName) {
        const parts = extractedName.split(',').map(x => x.trim()).filter(Boolean);
        if (nameEl && !nameEl.value.trim() && parts[0]) {
          nameEl.value = parts[0];
          updateNewStoreBrandPreview();
          checkAddStoreDuplicateLive();
        }
        if (addrEl && !addrEl.value.trim() && parts.length > 1) {
          addrEl.value = parts.slice(1).join(', ');
          autoDetectAreaDistrictFromAddress(addrEl.value);
        }
        runSmartSizeInference();
      }

      const c = parseLatLngFromText(raw);
      if (c) {
        document.getElementById('newStoreLat').value = c.lat;
        document.getElementById('newStoreLng').value = c.lng;
        if (statusEl) {
          statusEl.textContent = `✓ Đã bắt tọa độ chuẩn (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)})${extractedName ? ' & tên quán' : ''}!`;
          statusEl.className = 'text-[11px] font-extrabold text-emerald-800';
        }
      } else {
        const diag = diagnoseMapsInput(raw);
        if (statusEl) {
          statusEl.textContent = `⚠️ ${diag.message}`;
          statusEl.className = 'text-[11px] font-bold text-amber-900';
        }
      }
    }

    async function pasteFromClipboardAndParse() {
      try {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          document.getElementById('gmapsSmartInput').value = text.trim();
          handleSmartGoogleInput(text.trim());
          showToast('Đã dán & phân tích link Maps!');
        } else {
          showToast('Clipboard đang trống — hãy copy link trên Maps trước.');
        }
      } catch (e) {
        showToast('Trình duyệt chặn đọc Clipboard — hãy nhấn giữ vào ô nhập và chọn Dán.');
      }
    }

    function saveCustomStore(event) {
      event.preventDefault();
      const name = document.getElementById('newStoreName').value.trim();
      const address = document.getElementById('newStoreAddress').value.trim();
      if (!name || !address) return;
      const dup = findDuplicateStoreByName(name, null);
      if (dup) {
        checkAddStoreDuplicateLive();
        showToast(`⚠️ Đã có coffee tên này rồi: "${dup.store.name}"!`);
        return;
      }
      const storeType = document.getElementById('newStoreType').value;
      const sizeCategory = document.getElementById('newStoreSizeCategory').value || 'medium';
      const hoursParts = document.getElementById('newStoreHoursPreset').value.split('|');
      const profile = generateEstimatedCrowdProfile(storeType);
      const latVal = parseFloat(document.getElementById('newStoreLat').value) || PLACEHOLDER_LAT;
      const lngVal = parseFloat(document.getElementById('newStoreLng').value) || PLACEHOLDER_LNG;
      const hasExplicitCoords = !(Math.abs(latVal - PLACEHOLDER_LAT) < 1e-6 && Math.abs(lngVal - PLACEHOLDER_LNG) < 1e-6);

      const newStoreObj = {
        id: 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name, brand: formatBrandDisplayTitle(classifyCoffeeBrand(name)),
        area: document.getElementById('newStoreArea').value.trim() || 'Bình Tân',
        district: document.getElementById('newStoreDistrict').value.trim() || 'Bình Tân',
        address,
        lat: latVal,
        lng: lngVal,
        geoSource: hasExplicitCoords ? 'manual' : undefined,
        geoAddr: hasExplicitCoords ? address : undefined,
        openHour: parseFloat(hoursParts[1]) || 6.5, closeHour: parseFloat(hoursParts[2]) || 23.0, hoursText: hoursParts[0] || '06:30 - 23:00',
        storeType, sizeCategory, capacityEstimate: document.getElementById('newStoreCapacityEst').value.trim(),
        socketLevel: document.getElementById('newStoreSocketLevel').value, socketNote: document.getElementById('newStoreSocketNote').value.trim(),
        crowdWeekday: profile.weekday, crowdWeekend: profile.weekend, isCustom: true
      };
      state.customStores.unshift(newStoreObj);
      safeSaveJSON(STORAGE_KEYS.CUSTOM_STORES, state.customStores);
      closeModal('addStoreModal'); renderBrandChips(); renderStoreList(); populateStoreSelect(); updateDataJsStatusUi();
      if (!hasExplicitCoords) {
        showToast(`Đã thêm "${name}" — đang tự dò tọa độ theo địa chỉ... (Cài đặt → Xuất data.js để đưa vào data.js)`);
        geocodePendingStores(false);
      } else {
        showToast(`Đã thêm "${name}" với tọa độ chuẩn! (Cài đặt → Xuất data.js để đưa vào data.js)`);
      }
    }
// =========================================================================
    // ĐỒNG HỒ THỰC TẾ CỐ ĐỊNH TRÊN HEADER & BỘ VẼ LỊCH 12 THÁNG TRONG NĂM
    // =========================================================================
    let calendarViewingYear = new Date().getFullYear();

    // 1. Mở cửa sổ xem lịch 12 tháng trong năm
    function openYearCalendarModal() {
      calendarViewingYear = new Date().getFullYear();
      renderYearCalendarGrid(calendarViewingYear);
      const modal = document.getElementById('yearCalendarModal');
      if (modal) modal.classList.remove('hidden');
      // [MỚI] Mở lịch lên là tự cuộn tới tháng/ngày hiện tại (làm sau khi hiện modal để đo đúng chiều cao)
      scrollCalendarToToday();
      requestAnimationFrame(scrollCalendarToToday);
    }

    // [MỚI] Cuộn khung lịch để tháng hiện tại nằm giữa màn hình (chỉ khi đang xem đúng năm hiện tại)
    function scrollCalendarToToday() {
      try {
        const grid = document.getElementById('yearCalendarGrid');
        const monthEl = document.getElementById('calMonth_' + new Date().getMonth());
        if (!grid || !monthEl || calendarViewingYear !== new Date().getFullYear()) return;
        const gr = grid.getBoundingClientRect();
        const mr = monthEl.getBoundingClientRect();
        grid.scrollTop += (mr.top - gr.top) - Math.max(0, (grid.clientHeight - mr.height) / 2);
      } catch (e) {}
    }

    // 2. Chuyển năm trước / năm sau trong cửa sổ tra cứu lịch
    function changeCalendarViewYear(delta) {
      calendarViewingYear += delta;
      renderYearCalendarGrid(calendarViewingYear);
    }

    // 3. Quay về đúng năm hiện tại
    function resetCalendarToTodayYear() {
      calendarViewingYear = new Date().getFullYear();
      renderYearCalendarGrid(calendarViewingYear);
      scrollCalendarToToday(); // [MỚI] bấm "Hôm nay" cũng cuộn tới tháng hiện tại
    }

    // 4. Vẽ lưới 12 tháng (Tháng 1 -> Tháng 12) giống lịch hệ thống
    function renderYearCalendarGrid(year) {
      const titleEl = document.getElementById('yearCalendarTitle');
      const gridEl = document.getElementById('yearCalendarGrid');
      if (!gridEl) return;
      if (titleEl) titleEl.textContent = `Năm ${year}`;

      const today = new Date();
      const todayY = today.getFullYear();
      const todayM = today.getMonth();
      const todayD = today.getDate();

      const monthNames = [
        'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4',
        'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8',
        'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'
      ];
      // Thứ tự cột từ Thứ 2 đến Chủ Nhật (T2, T3, T4, T5, T6, T7, CN)
      const weekHeaders = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

      let html = '';
      for (let m = 0; m < 12; m++) {
        // Tính ngày đầu tháng rơi vào thứ mấy (quy đổi Chủ nhật = 6, Thứ 2 = 0)
        const firstDayRaw = new Date(year, m, 1).getDay();
        const startOffset = (firstDayRaw === 0) ? 6 : (firstDayRaw - 1);
        const daysInMonth = new Date(year, m + 1, 0).getDate();

        let cellsHtml = '';
        // Các ô trống đầu tháng
        for (let empty = 0; empty < startOffset; empty++) {
          cellsHtml += `<div class="h-6"></div>`;
        }
        // Các ngày trong tháng
        for (let d = 1; d <= daysInMonth; d++) {
          const isToday = (year === todayY && m === todayM && d === todayD);
          const dayOfWeek = new Date(year, m, d).getDay();
          const isWeekend = (dayOfWeek === 0 || dayOfWeek === 6);

          let cellCls = 'h-6 w-6 mx-auto flex items-center justify-center rounded-full text-[11px] tabular-nums ';
          if (isToday) {
            cellCls += 'bg-sky-500 text-white font-extrabold ring-2 ring-sky-300 shadow-sm';
          } else if (isWeekend) {
            cellCls += 'text-gray-400 font-medium';
          } else {
            cellCls += 'text-gray-100 font-semibold';
          }
          cellsHtml += `<div class="${cellCls}">${d}</div>`;
        }

        const isCurrentMonth = (year === todayY && m === todayM);
        html += `
          <div id="calMonth_${m}" class="bg-[#222222] rounded-xl p-2.5 border ${isCurrentMonth ? 'border-sky-500/60' : 'border-white/10'}">
            <div class="text-xs font-extrabold ${isCurrentMonth ? 'text-sky-400' : 'text-gray-200'} mb-2 px-1">
              ${monthNames[m]}
            </div>
            <div class="grid grid-cols-7 gap-0.5 text-center mb-1">
              ${weekHeaders.map(w => `<div class="text-[10px] font-bold text-gray-400">${w}</div>`).join('')}
            </div>
            <div class="grid grid-cols-7 gap-y-0.5 text-center">
              ${cellsHtml}
            </div>
          </div>
        `;
      }
      gridEl.innerHTML = html;
    }

   // Biến lưu mốc phút tự động làm mới (khai báo ở ngoài để không bao giờ bị lỗi ReferenceError)
let lastAutoRefreshMinuteKey = '';
let realtimeClockIntervalId = null;

// Hàm cập nhật đồng hồ thời gian thực & lịch ngày tháng mỗi giây
function updateRealtimeClock() {
  try {
    const now = new Date(); // Lấy thời gian thực tế hiện tại của thiết bị
    const pad = (n) => String(n).padStart(2, '0'); // Hàm thêm số 0 phía trước (ví dụ: 9 -> "09")

    // 1. Định dạng giờ:phút:giây (ví dụ: 14:05:09)
    const hours = pad(now.getHours());
    const minutes = pad(now.getMinutes());
    const seconds = pad(now.getSeconds());
    const timeString = `${hours}:${minutes}:${seconds}`;

    // Cập nhật chữ lên ô đồng hồ trên Header
    const clockTextEl = document.getElementById('liveClockText');
    if (clockTextEl) {
      clockTextEl.textContent = timeString;
    }

    // 2. Định dạng Thứ, Ngày/Tháng/Năm (ví dụ: Chủ Nhật, 06/12/2026)
    const daysOfWeek = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    const dayName = daysOfWeek[now.getDay()];
    const dateString = `${dayName}, ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;

    // Cập nhật chữ lên nút Lịch trên Header
    const calTextEl = document.getElementById('headerCalendarText');
    if (calTextEl) {
      calTextEl.textContent = dateString;
    }
    // [MỚI] Nút Lịch trong cửa sổ Biểu đồ giờ hiện cùng chữ ngày/tháng/năm như header
    const modalCalTextEl = document.getElementById('modalCalendarText');
    if (modalCalTextEl) {
      modalCalTextEl.textContent = dateString;
    }

    // 3. Tự động làm mới độ đông quán khi bước sang phút mới (nếu người dùng không khóa giờ giả lập)
    const currentMinuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}_${hours}:${minutes}`;
    if (lastAutoRefreshMinuteKey && lastAutoRefreshMinuteKey !== currentMinuteKey) {
      lastAutoRefreshMinuteKey = currentMinuteKey;
      // Chỉ tự cập nhật khi đang xem giờ thực tế (simulatedHour === null)
      if (typeof state !== 'undefined' && state.simulatedHour === null) {
        if (typeof renderStoreList === 'function') renderStoreList();
        // Nếu đang mở cửa sổ Biểu đồ giờ thì vẽ lại biểu đồ luôn
        const detailModal = document.getElementById('detailModal');
        if (state.activeModalStoreId && detailModal && !detailModal.classList.contains('hidden')) {
          if (typeof openStoreDetailModal === 'function') openStoreDetailModal(state.activeModalStoreId);
        }
      }
    } else if (!lastAutoRefreshMinuteKey) {
      lastAutoRefreshMinuteKey = currentMinuteKey;
    }
  } catch (err) {
    // Bắt lỗi an toàn để đồng hồ KHÔNG BAO GIỜ bị đứng hình dù có sự cố nhỏ
    console.warn('Lỗi nhẹ ở đồng hồ:', err);
  }
}

// Khởi động bộ đếm chạy đều đặn mỗi 1000ms (1 giây)
function startRealtimeClock() {
  updateRealtimeClock(); // Chạy ngay lập tức 1 lần khi mở trang
  if (realtimeClockIntervalId) clearInterval(realtimeClockIntervalId);
  realtimeClockIntervalId = setInterval(updateRealtimeClock, 1000);
}
startRealtimeClock();
// XÓA ĐẾN DÒNG NÀY
    window.addEventListener('beforeunload', (event) => {
      if (!state.exitBackupReminder || !hasAnyUserData()) return;
      event.preventDefault();
      event.returnValue = 'Bạn đã backup dữ liệu chưa?';
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') maybePromptExitBackup('hidden');
      else if (document.visibilityState === 'visible') {
        const nowMs = Date.now();
        if (checkSystemClockHealth(nowMs, false)) sweepExpiredEntriesSafely(nowMs, true);
      }
    });

    function initDynamicAppLogoAndManifest() {
      return; // [GÓC QUEN] Icon + manifest nay là file tĩnh (icon-192.png, manifest.webmanifest) dùng chung cả bộ -> không vẽ icon ly cà phê nữa
      try {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Nền đỏ Coffee Tracking bo góc
        const r = 112;
        ctx.fillStyle = '#B22830';
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(size - r, 0);
        ctx.quadraticCurveTo(size, 0, size, r);
        ctx.lineTo(size, size - r);
        ctx.quadraticCurveTo(size, size, size - r, size);
        ctx.lineTo(r, size);
        ctx.quadraticCurveTo(0, size, 0, size - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
        ctx.fill();

        // Viền mảnh sang trọng
        ctx.strokeStyle = 'rgba(250, 246, 242, 0.25)';
        ctx.lineWidth = 10;
        ctx.strokeRect(24, 24, size - 48, size - 48);

        // Hơi khói cà phê vàng gold
        ctx.strokeStyle = '#D4A359';
        ctx.lineWidth = 24;
        ctx.lineCap = 'round';
        [[192, 128, 168], [236, 110, 168], [280, 128, 168]].forEach(([x, y1, y2]) => {
          ctx.beginPath();
          ctx.moveTo(x, y1);
          ctx.lineTo(x, y2);
          ctx.stroke();
        });

        // Ly cà phê trắng kem
        ctx.strokeStyle = '#FAF6F2';
        ctx.fillStyle = 'rgba(250, 246, 242, 0.16)';
        ctx.lineWidth = 26;
        ctx.beginPath();
        ctx.moveTo(144, 212);
        ctx.lineTo(328, 212);
        ctx.lineTo(328, 324);
        ctx.quadraticCurveTo(328, 388, 264, 388);
        ctx.lineTo(208, 388);
        ctx.quadraticCurveTo(144, 388, 144, 324);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Quai ly & đĩa lót
        ctx.beginPath();
        ctx.arc(334, 276, 44, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(124, 418);
        ctx.lineTo(368, 418);
        ctx.stroke();

        const pngDataUrl = canvas.toDataURL('image/png');
        const fav = document.getElementById('appFavicon');
        const apple = document.getElementById('appAppleTouchIcon');
        if (fav) fav.href = pngDataUrl;
        if (apple) apple.href = pngDataUrl;

        const manifestObj = {
          name: 'Coffee Tracking - Tìm Quán & Ổ Cắm',
          short_name: 'Coffee Tracking',
          start_url: location.href.split('#')[0],
          display: 'standalone',
          background_color: '#FAF6F2',
          theme_color: '#B22830',
          icons: [
            { src: pngDataUrl, sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
            { src: pngDataUrl, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
          ]
        };
        const manifestBlob = new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' });
        const manifestEl = document.getElementById('appManifestLink');
        if (manifestEl) manifestEl.href = URL.createObjectURL(manifestBlob);
      } catch (e) {}
    }


    // ==================== QUẢN LÝ SOURCE CODE & CẬP NHẬT VERSION (GITHUB) ====================
    const sourceImportState = {
      files: {}, // { 'coffee.html': { name, content, size }, 'data.js': ..., 'coffee.js': ... }
      active: false
    };

    function computeNextVersionString(currentVer) {
      const raw = String(currentVer || APP_VERSION || 'v61').trim();
      // Khớp dạng v59 -> v61, v61 -> v61, hoặc v1.2 -> v1.3
      const mPrefix = raw.match(/^(v?)(\d+)$/i);
      if (mPrefix) {
        const prefix = mPrefix[1] || 'v';
        const nextNum = parseInt(mPrefix[2], 10) + 1;
        return `${prefix}${nextNum}`;
      }
      const mSemver = raw.match(/^(v?\d+(?:\.\d+)*)\.(\d+)$/i);
      if (mSemver) {
        return `${mSemver[1]}.${parseInt(mSemver[2], 10) + 1}`;
      }
      const mTrailingNum = raw.match(/^(.*?)(\d+)$/);
      if (mTrailingNum) {
        return `${mTrailingNum[1]}${parseInt(mTrailingNum[2], 10) + 1}`;
      }
      return raw + '-v2';
    }

    function detectVersionInCode(content, fallbackVer) {
      const text = String(content || '');
      const mConst = text.match(/const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
      if (mConst) return mConst[1];
      const mComment = text.match(/Coffee Tracking \((v\d+(?:\.\d+)*)\)/i);
      if (mComment) return mComment[1];
      return fallbackVer || APP_VERSION || 'v61';
    }

    function injectVersionIntoSourceContent(fileName, content, oldVer, newVer) {
      let out = String(content || '');
      const safeOld = String(oldVer || APP_VERSION || 'v61').trim();
      const safeNew = String(newVer || '').trim();
      if (!safeNew) return out;

      if (fileName === 'coffee.js') {
        out = out.replace(/const\s+APP_VERSION\s*=\s*['"][^'"]+['"]\s*;/, `const APP_VERSION = '${safeNew}';`);
        out = out.replace(/const\s+DIAG_VERSION_TAG\s*=\s*['"][^'"]+['"]\s*;/, `const DIAG_VERSION_TAG = 'coffee-tracking-github [${safeNew}]';`);
        out = out.replace(/\/\/\s*Coffee Tracking\s*\([^)]+\)/, `// Coffee Tracking (${safeNew})`);
      } else if (fileName === 'data.js') {
        out = out.replace(/\/\/\s*Coffee Tracking\s*\([^)]+\)/, `// Coffee Tracking (${safeNew})`);
      } else if (fileName === 'coffee.html') {
        out = out.replace(/(id="appVersionBadge"[^>]*>)[^<]*(<\/span>)/, `$1${safeNew}$2`);
        out = out.replace(/(id="srcMgrCurrentVerBadge"[^>]*>)[^<]*(<\/span>)/, `$1${safeNew}$2`);
        out = out.replace(/(id="srcMgrOldVerText"[^>]*>)[^<]*(<\/strong>)/, `$1${safeNew}$2`);
        out = out.replace(/(id="srcMgrSuggestedVerText"[^>]*>)[^<]*(<\/strong>)/, `$1${computeNextVersionString(safeNew)}$2`);
      }

      if (safeOld && safeOld !== safeNew) {
        const escapedOld = safeOld.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(`\\b${escapedOld}\\b`, 'g'), safeNew);
      }
      return out;
    }

    function renderSourceImportUi() {
      const badge = document.getElementById('srcMgrCurrentVerBadge');
      if (badge) badge.textContent = APP_VERSION;
      const appBadge = document.getElementById('appVersionBadge');
      if (appBadge) appBadge.textContent = APP_VERSION;

      const listEl = document.getElementById('sourceImportStatusList');
      const promptBox = document.getElementById('sourceVersionPromptBox');
      const oldVerEl = document.getElementById('srcMgrOldVerText');
      const sugVerEl = document.getElementById('srcMgrSuggestedVerText');
      const inputEl = document.getElementById('srcMgrNewVersionInput');

      const keys = Object.keys(sourceImportState.files);
      if (!keys.length) {
        sourceImportState.active = false;
        if (listEl) {
          listEl.innerHTML = '<div>Chưa chọn file mới nào. Bạn có thể chọn 1, 2 hoặc cả 3 file (<code>coffee.html</code>, <code>data.js</code>, <code>coffee.js</code>).</div>';
        }
        if (promptBox) promptBox.classList.add('hidden');
        return;
      }

      sourceImportState.active = true;
      let detectedOld = APP_VERSION;
      if (sourceImportState.files['coffee.js']) {
        detectedOld = detectVersionInCode(sourceImportState.files['coffee.js'].content, APP_VERSION);
      } else if (sourceImportState.files['data.js']) {
        detectedOld = detectVersionInCode(sourceImportState.files['data.js'].content, APP_VERSION);
      }
      const suggestedNext = computeNextVersionString(detectedOld);

      if (listEl) {
        listEl.innerHTML = keys.map(fn => {
          const item = sourceImportState.files[fn];
          const kb = Math.max(1, Math.round(item.size / 1024));
          return `<div class="flex items-center justify-between bg-white px-2.5 py-1 rounded-lg border border-hl-brown/15">
            <span class="font-mono font-bold text-emerald-800">✓ ${escapeHTML(fn)}</span>
            <span class="text-[10px] text-hl-brown/70">${kb} KB</span>
          </div>`;
        }).join('');
      }

      if (oldVerEl) oldVerEl.textContent = detectedOld;
      if (sugVerEl) sugVerEl.textContent = suggestedNext;
      if (inputEl && !inputEl.dataset.userEdited) {
        inputEl.value = suggestedNext;
      }
      if (promptBox) promptBox.classList.remove('hidden');
    }

    async function fetchLiveSourceTexts() {
      const targetFiles = ['coffee.html', 'data.js', 'coffee.js'];
      const results = {};
      for (const fn of targetFiles) {
        if (sourceImportState.files[fn]) {
          results[fn] = sourceImportState.files[fn].content;
          continue;
        }
        try {
          const res = await fetch(`./${fn}?t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) {
            results[fn] = await res.text();
            continue;
          }
        } catch (e) {}
        if (fn === 'coffee.html' && document && document.documentElement) {
          results[fn] = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
        }
      }
      return results;
    }

    async function exportCurrentSourceFiles() {
      opsLog('info', 'SRC-MGR', 'Export 3 file source gốc', `ver=${APP_VERSION}`);
      showToast('⏳ Đang đóng gói 3 file source hiện tại...');
      const filesMap = await fetchLiveSourceTexts();
      const names = Object.keys(filesMap);
      if (!names.length) {
        showToast('⚠️ Không đọc được file source khi mở cục bộ (file://). Hãy mở qua link GitHub Pages hoặc VS Code Live Server.');
        return;
      }
      names.forEach((fn, idx) => {
        setTimeout(() => {
          const mime = fn.endsWith('.html') ? 'text/html;charset=utf-8' : 'application/javascript;charset=utf-8';
          triggerFileDownload(new Blob([filesMap[fn]], { type: mime }), fn);
        }, idx * 280);
      });
      showToast(`✅ Đã xuất ${names.length} file source (${APP_VERSION})!`);
    }

    function handleSourceCodeImport(event) {
      const fileList = Array.from((event && event.target && event.target.files) || []);
      if (!fileList.length) return;

      const allowed = new Set(['coffee.html', 'data.js', 'coffee.js']);
      let loadedCount = 0;
      const skipped = [];

      fileList.forEach(file => {
        const lower = file.name.toLowerCase();
        let canonical = null;
        if (allowed.has(lower)) canonical = lower;
        else if (lower.includes('coffee') && lower.endsWith('.html')) canonical = 'coffee.html';
        else if (lower.includes('data') && lower.endsWith('.js')) canonical = 'data.js';
        else if (lower.includes('coffee') && lower.endsWith('.js')) canonical = 'coffee.js';

        if (!canonical) {
          skipped.push(file.name);
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          sourceImportState.files[canonical] = {
            name: canonical,
            content: String(reader.result || ''),
            size: file.size
          };
          loadedCount++;
          const inputEl = document.getElementById('srcMgrNewVersionInput');
          if (inputEl) delete inputEl.dataset.userEdited;
          renderSourceImportUi();
          opsLog('info', 'SRC-MGR', 'Import source file', `file=${canonical} size=${file.size}`);
        };
        reader.readAsText(file, 'utf-8');
      });

      if (skipped.length) {
        showToast(`⚠️ Bỏ qua file không hợp lệ: ${skipped.join(', ')} (chỉ nhận coffee.html, data.js, coffee.js)`);
      }
      if (event && event.target) event.target.value = '';
    }

    function cancelSourceCodeImport() {
      sourceImportState.files = {};
      sourceImportState.active = false;
      const inputEl = document.getElementById('srcMgrNewVersionInput');
      if (inputEl) {
        inputEl.value = '';
        delete inputEl.dataset.userEdited;
      }
      const fileInp = document.getElementById('sourceCodeImportInput');
      if (fileInp) fileInp.value = '';
      renderSourceImportUi();
      opsLog('info', 'SRC-MGR', 'Hủy bỏ trạng thái Import source');
      showToast('Đã hủy bỏ trạng thái Import, giữ nguyên bản hiện tại.');
    }

    async function applySourceCodeUpdate() {
      const inputEl = document.getElementById('srcMgrNewVersionInput');
      let targetVer = inputEl ? inputEl.value.trim() : '';

      // Nếu người dùng bấm Update trực tiếp mà chưa Import (muốn bump version nhanh cho bản hiện tại)
      if (!sourceImportState.active) {
        const suggested = computeNextVersionString(APP_VERSION);
        const promptVer = window.prompt(
          `Bạn đang cập nhật nhanh từ phiên bản ${APP_VERSION}.\nNhập tên Version mới (gợi ý: ${suggested}):`,
          suggested
        );
        if (promptVer === null) return;
        targetVer = promptVer.trim() || suggested;
      } else {
        if (!targetVer) {
          showToast('⚠️ Vui lòng nhập tên Version mới (ví dụ: v61) trước khi Update!');
          if (inputEl) inputEl.focus();
          return;
        }
      }

      if (!/^v?[a-zA-Z0-9._-]+$/.test(targetVer)) {
        showToast('⚠️ Tên Version chỉ nên gồm chữ, số, dấu chấm hoặc gạch ngang (ví dụ: v61, v61.1).');
        return;
      }

      showToast(`⏳ Đang cập nhật Version → ${targetVer} và đóng gói file...`);
      const liveFiles = await fetchLiveSourceTexts();
      const mergedFiles = Object.assign({}, liveFiles);
      Object.keys(sourceImportState.files).forEach(fn => {
        mergedFiles[fn] = sourceImportState.files[fn].content;
      });

      const oldVer = sourceImportState.files['coffee.js']
        ? detectVersionInCode(sourceImportState.files['coffee.js'].content, APP_VERSION)
        : APP_VERSION;

      const outputFiles = {};
      Object.keys(mergedFiles).forEach(fn => {
        outputFiles[fn] = injectVersionIntoSourceContent(fn, mergedFiles[fn], oldVer, targetVer);
      });

      const outNames = Object.keys(outputFiles);
      if (!outNames.length) {
        showToast('⚠️ Không tìm thấy nội dung file để xuất. Hãy Import ít nhất 1 file hoặc mở trên GitHub Pages.');
        return;
      }

      outNames.forEach((fn, idx) => {
        setTimeout(() => {
          const mime = fn.endsWith('.html') ? 'text/html;charset=utf-8' : 'application/javascript;charset=utf-8';
          triggerFileDownload(new Blob([outputFiles[fn]], { type: mime }), fn);
        }, idx * 300);
      });

      opsLog('info', 'SRC-MGR', 'Update & xuất bản version mới', `old=${oldVer} new=${targetVer} files=${outNames.join(',')}`);
      cancelSourceCodeImport();
      showToast(`🚀 Đã xuất ${outNames.length} file bản ${targetVer}! Hãy kéo thả vào GitHub để hoàn tất.`);
    }

    window.addEventListener('DOMContentLoaded', () => {
      initDynamicAppLogoAndManifest();
      const nowMs = Date.now();
      setTimeout(() => { try { opsLog('info', 'APP', 'Mở app', `${APP_VERSION} giaothuc=${location.protocol} quan=${getAllBaseStores().length} man=${window.innerWidth}x${window.innerHeight} luutru=${isStorageAvailable()} mang=${navigator.onLine} UA=${navigator.userAgent.slice(0, 80)}`); } catch (e) {} }, 0);
      state.deviceId = getOrCreateDeviceId();
      const devDisplay = document.getElementById('settingsDeviceIdDisplay');
      if (devDisplay) devDisplay.textContent = state.deviceId;

      if (!isStorageAvailable()) {
        showBanner('warning', 'Đang ở chế độ hạn chế lưu trữ', 'Trình duyệt đang tắt LocalStorage. Hãy dùng Xuất Backup JSON.');
      }

      const rawJournal = safeLoadJSON(STORAGE_KEYS.JOURNAL, []);
      const rawArchive = safeLoadJSON(STORAGE_KEYS.ARCHIVE_30D, []);
      const rawCrowdObservations = safeLoadJSON(STORAGE_KEYS.CROWD_OBSERVATIONS, []);
      state.crowdObservations = Array.isArray(rawCrowdObservations)
        ? rawCrowdObservations.filter(x => x && typeof x.storeId === 'string' && ['Vắng khách', 'Vừa phải', 'Rất đông'].includes(x.crowdActual) && Number.isFinite(Number(x.observedAtMs || x.checkinAtMs)))
        : [];
      const rawObsSummary = safeLoadJSON(STORAGE_KEYS.CROWD_OBS_SUMMARY, {});
      state.crowdObsSummary = (rawObsSummary && typeof rawObsSummary === 'object' && !Array.isArray(rawObsSummary)) ? rawObsSummary : {};
      // Dữ liệu cũ (tối đa 2.000 bản ghi) được gộp một lần khi mở app để giải phóng bộ nhớ.
      if (state.crowdObservations.length > OBS_KEEP_RECENT) {
        try { compactCrowdObservations(OBS_KEEP_RECENT); } catch (e) { opsLog('error', 'QUAN-SAT', 'Lỗi gộp quan sát khi mở app', String(e && e.message)); }
      }
      state.deletedIds = safeLoadJSON(STORAGE_KEYS.DELETED_IDS, {});
      state.visitStats = safeLoadJSON(STORAGE_KEYS.VISIT_STATS, {});
      const rawVisitMode = (window.localStorage.getItem(STORAGE_KEYS.VISIT_BADGE_MODE) || '').replace(/^"+|"+$/g, '');
      state.visitBadgeMode = rawVisitMode === '30days' ? '30days' : 'persistent';
      const modeRadio = document.querySelector(`input[name="visitBadgeMode"][value="${CSS.escape(state.visitBadgeMode)}"]`);
      if (modeRadio) modeRadio.checked = true;

      state.customStores = Array.isArray(safeLoadJSON(STORAGE_KEYS.CUSTOM_STORES, [])) ? safeLoadJSON(STORAGE_KEYS.CUSTOM_STORES, []) : [];
      state.hiddenDefaultStoreIds = Array.isArray(safeLoadJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, [])) ? safeLoadJSON(STORAGE_KEYS.HIDDEN_DEFAULT_STORES, []) : [];
      state.socketOverrides = safeLoadJSON(STORAGE_KEYS.SOCKET_OVERRIDES, {});
      state.nameOverrides = safeLoadJSON(STORAGE_KEYS.NAME_OVERRIDES, {});
      state.brandOverrides = safeLoadJSON(STORAGE_KEYS.BRAND_OVERRIDES, {});
      state.sizeOverrides = safeLoadJSON(STORAGE_KEYS.SIZE_OVERRIDES, {});
      const rawPins = safeLoadJSON(STORAGE_KEYS.PINNED_STORES, []);
      state.pinnedStoreIds = Array.isArray(rawPins) ? rawPins.filter(x => typeof x === 'string') : [];

      // [MỚI] Khôi phục danh sách thương hiệu đã ghim từ lần dùng trước
      const rawPinnedBrands = safeLoadJSON(STORAGE_KEYS.PINNED_BRANDS, []);
      state.pinnedBrands = Array.isArray(rawPinnedBrands) ? rawPinnedBrands : [];

      state.areaOverrides = safeLoadJSON(STORAGE_KEYS.AREA_OVERRIDES, {});
      const rawAddrOv = safeLoadJSON(STORAGE_KEYS.ADDRESS_OVERRIDES, {});
      state.addressOverrides = (rawAddrOv && typeof rawAddrOv === 'object' && !Array.isArray(rawAddrOv)) ? rawAddrOv : {};
      state.coordOverrides = safeLoadJSON(STORAGE_KEYS.COORD_OVERRIDES, {});
      state.verifiedCoords = safeLoadJSON(STORAGE_KEYS.VERIFIED_COORDS, {});
      state.manualFlaggedCoords = safeLoadJSON(STORAGE_KEYS.MANUAL_FLAGGED_COORDS, {});
      const savedHomePin = safeLoadJSON(STORAGE_KEYS.HOME_PIN, null);
      if (savedHomePin && typeof savedHomePin.lat === 'number' && typeof savedHomePin.lng === 'number') {
        state.homePin = savedHomePin;
      } else {
        state.homePin = { ...DEFAULT_HOME_PIN };
      }
      // Chờ người dùng bấm nút Tìm để lấy GPS thực tế trên thiết bị
      state.customGroups = normalizeGroupList(safeLoadJSON(STORAGE_KEYS.CUSTOM_GROUPS, [])).filter(g => !state.deletedIds[g.id]);
      migrateLegacyGroups();

      const savedReminder = safeLoadJSON(STORAGE_KEYS.EXIT_BACKUP_REMINDER, true);
      state.exitBackupReminder = typeof savedReminder === 'boolean' ? savedReminder : true;
      const reminderCheckbox = document.getElementById('toggleExitBackupReminder');
      if (reminderCheckbox) reminderCheckbox.checked = state.exitBackupReminder;

      // Chuẩn hóa toàn bộ bản ghi cũ/mới theo chuẩn UTC bất biến
      state.journal = (Array.isArray(rawJournal) ? rawJournal : [])
        .map(item => normalizeJournalEntry(item, nowMs))
        .filter(item => !state.deletedIds[item.id]);

      state.archive30d = (Array.isArray(rawArchive) ? rawArchive : [])
        .map(item => normalizeJournalEntry(item, nowMs))
        .filter(item => !state.deletedIds[item.id]);

      rebuildVisitStatsFromEntries();

      // 1. Kiểm tra an toàn đồng hồ thiết bị
      const clockOk = checkSystemClockHealth(nowMs, false);

      // 2. Nếu đồng hồ bình thường -> chuyển mục đã đáo hạn (>= 30 ngày) vào ô lưu trữ riêng & lưu ngay xuống ổ
      if (clockOk) {
        const newlyMoved = sweepExpiredEntriesSafely(nowMs, false);
        safeSaveJSON(STORAGE_KEYS.JOURNAL, state.journal);
        safeSaveJSON(STORAGE_KEYS.ARCHIVE_30D, state.archive30d);

        // Nếu có mục quá hạn (mới chuyển hoặc đang nằm trong ô lưu trữ), hiện hộp thoại hỏi dọn dẹp
        if (newlyMoved > 0 || state.archive30d.length > 0) {
          openRetentionPromptModal();
        }
      }

      migrateAutoSyncedCoordsV56();
      restoreSessionSnapshot();
      updateHeaderGpsBadge();
      renderBrandChips();
      renderTimeSimulatorChips();
      updateJournalBadge();
      renderStoreList();
      renderJournalList();
      renderRetentionUI();
      renderHiddenStoresCard();
      updateDataJsStatusUi();
      updateCrowdObsMemoryStatus();
      applyRestoredView();
      // Tự động nhận diện các quán đã được bạn dán/sửa tọa độ thủ công trước đó (geoSource === 'manual') để đánh dấu xác thực, không báo sai lặp lại
      let autoVerifiedCount = 0;
      getAllBaseStores().forEach(st => {
        if ((st.geoSource === 'manual' || st.geoSource === 'open_maps' || (st.isCoordCustomized && !isAutoGeoSource(st.geoSource))) && hasRealCoords(st) && !isStoreCoordVerified(st.id) && !isStoreManuallyFlagged(st.id)) {
          state.verifiedCoords[st.id] = { lat: st.lat, lng: st.lng, verifiedAtMs: nowMs, name: st.name };
          autoVerifiedCount++;
        }
      });
      if (autoVerifiedCount > 0) safeSaveJSON(STORAGE_KEYS.VERIFIED_COORDS, state.verifiedCoords);

      updateHomePinUi();
      auditStoresAgainstHomePin(false);
      updateGeoUi();
      if (/^(content|file):$/.test(location.protocol)) {
        opsLog('warn', 'APP', 'Đang mở từ file cục bộ', location.protocol);
        showBanner('warning', 'Bạn đang mở app từ file (Zalo / Tải xuống)', 'Khi quay lại từ Google Maps, Chrome có thể không mở lại được file này (lỗi ERR_FILE_NOT_FOUND) và dữ liệu có thể khác bản trên github.io. Hãy mở app bằng đường dẫn github.io của bạn.');
      }
      const verInputEl = document.getElementById('srcMgrNewVersionInput');
      if (verInputEl) {
        verInputEl.addEventListener('input', () => { verInputEl.dataset.userEdited = '1'; });
      }
      renderSourceImportUi();
      updateRealtimeClock();
      liveClockTimer = setInterval(updateRealtimeClock, 1000);
    });
 