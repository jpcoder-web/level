/* LEVEL UP — ابزارهای رابط کاربری: آیکون، پنجره‌ها، پیام‌ها و نمودارها */
(function (root) {
  'use strict';
  var L = root.Logic, esc = L.esc, fa = L.fa;

  function I(p) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  var ICON = {
    home: I('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
    day: I('<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 9l2 2 3.5-3.5"/><path d="M8 15h8"/>'),
    history: I('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    stats: I('<path d="M5 20V11M12 20V4M19 20v-6"/>'),
    more: I('<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>'),
    sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: I('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
    chevR: I('<path d="M9 6l6 6-6 6"/>'),
    chevL: I('<path d="M15 6l-6 6 6 6"/>'),
    chevD: I('<path d="M6 9l6 6 6-6"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    edit: I('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
    trash: I('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    note: I('<path d="M5 4h14v12l-4 4H5z"/><path d="M8 9h8M8 13h5"/>'),
    download: I('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
    upload: I('<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>'),
    bell: I('<path d="M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>'),
    up: I('<path d="M6 15l6-6 6 6"/>'),
    down: I('<path d="M6 9l6 6 6-6"/>'),
    share: I('<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>'),
    copy: I('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    spark: I('<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>'),
    x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
    install: I('<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M12 8v6M9.5 12l2.5 2.5 2.5-2.5"/>')
  };

  /* ---------- لایه‌ها (دکمهٔ برگشت گوشی لایه را می‌بندد) ---------- */
  var layers = [];
  var ignorePop = 0;

  function layerRoot() { return document.getElementById('layer'); }
  function push(wrapper, onClose) {
    layerRoot().appendChild(wrapper);
    layers.push({ node: wrapper, onClose: onClose });
    try { history.pushState({ layer: layers.length }, ''); } catch (e) { /* ignore */ }
    requestAnimationFrame(function () {
      wrapper.querySelectorAll('.overlay,.sheet,.dialog').forEach(function (n) { n.classList.add('in'); });
    });
    var f = wrapper.querySelector('[autofocus]');
    if (f) setTimeout(function () { try { f.focus(); } catch (e) { /* ignore */ } }, 260);
  }
  function closeTop(count, fromPop) {
    count = count || 1;
    var closed = 0;
    while (count-- > 0 && layers.length) {
      var l = layers.pop(); closed++;
      l.node.querySelectorAll('.overlay,.sheet,.dialog').forEach(function (n) { n.classList.remove('in'); });
      (function (node) { setTimeout(function () { node.remove(); }, 230); })(l.node);
      if (l.onClose) l.onClose();
    }
    if (closed && !fromPop) { ignorePop++; try { history.go(-closed); } catch (e) { ignorePop--; } }
  }
  function handlePop() {
    if (ignorePop > 0) { ignorePop--; return true; }
    if (layers.length) { closeTop(1, true); return true; }
    return false;
  }
  function layerCount() { return layers.length; }

  function openSheet(html, onMount) {
    var w = document.createElement('div');
    w.innerHTML = '<div class="overlay" data-act="layer-close"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
    push(w);
    if (onMount) onMount(w.querySelector('.sheet'));
    return w;
  }

  function confirmDialog(o) {
    return new Promise(function (resolve) {
      var done = false;
      var w = document.createElement('div');
      w.innerHTML = '<div class="overlay" data-act="layer-close"></div><div class="dialog" role="alertdialog" aria-modal="true">' +
        '<h3 class="h2">' + esc(o.title) + '</h3>' +
        (o.text ? '<p class="muted mt-s" style="line-height:1.9">' + o.text + '</p>' : '') +
        (o.extra || '') +
        '<div class="btns"><button class="btn" data-dlg="no">' + esc(o.cancel || 'انصراف') + '</button>' +
        '<button class="btn ' + (o.danger ? 'danger solid' : 'primary') + '" data-dlg="yes"' + (o.needText ? ' disabled' : '') + '>' + esc(o.ok || 'تأیید') + '</button></div></div>';
      var finish = function (v) { if (done) return; done = true; resolve(v); };
      w.addEventListener('click', function (e) {
        var b = e.target.closest('[data-dlg]');
        if (!b) return;
        var yes = b.getAttribute('data-dlg') === 'yes';
        var val = o.needText ? (w.querySelector('input') || {}).value : null;
        finish(yes ? (o.collect ? o.collect(w) : (o.needText ? val : true)) : false);
        closeTop(1);
      });
      if (o.needText) {
        w.addEventListener('input', function (e) {
          if (e.target.tagName === 'INPUT') w.querySelector('[data-dlg="yes"]').disabled = e.target.value.trim() !== o.needText;
        });
      }
      push(w, function () { finish(false); });
    });
  }

  /* ---------- پیام کوتاه ---------- */
  function toast(msg, opt) {
    opt = opt || {};
    var box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    var t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (opt.action ? '<button>' + esc(opt.action) + '</button>' : '');
    box.appendChild(t);
    var kill = function () { t.remove(); };
    if (opt.action) t.querySelector('button').addEventListener('click', function () { kill(); if (opt.onAction) opt.onAction(); });
    setTimeout(kill, opt.ms || 2600);
    return kill;
  }

  /* ---------- نمودارها (SVG خالص؛ جهت زمان از راست به چپ) ---------- */
  function barChart(items, o) {
    o = o || {};
    var W = 340, H = o.h || 150, padL = 4, padR = 26, padT = 8, padB = 22;
    var n = items.length, pw = W - padL - padR, ph = H - padT - padB;
    var step = pw / n, bw = Math.max(2, Math.min(22, step * 0.66));
    var y = function (p) { return padT + ph - (ph * p / 100); };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label || 'نمودار') + '">';
    [0, 50, 100].forEach(function (g) {
      s += '<line class="grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(g) + '" y2="' + y(g) + '"/>';
      s += '<text x="' + (W - padR + 5) + '" y="' + (y(g) + 3) + '">' + fa(g) + '</text>';
    });
    if (o.goal) s += '<line class="goal" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(o.goal) + '" y2="' + y(o.goal) + '"/>';
    var every = o.labelEvery || Math.ceil(n / 7);
    items.forEach(function (it, i) {
      var cx = (W - padR) - (i + 0.5) * step;
      var h = it.pct == null ? 2 : Math.max(2, ph * it.pct / 100);
      var cls = 'bar-r' + (it.pct != null ? (it.pct >= (o.goal || 70) ? ' ok' : ' mid') : '') + (o.sel && o.sel === it.key ? ' sel' : '');
      s += '<rect class="' + cls + '" x="' + (cx - bw / 2).toFixed(1) + '" y="' + (padT + ph - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + Math.min(4, bw / 2) + '"/>';
      if (o.selectable) s += '<rect class="hit" data-act="chart-sel" data-key="' + esc(it.key) + '" x="' + (cx - step / 2).toFixed(1) + '" y="0" width="' + step.toFixed(1) + '" height="' + (H - padB) + '"/>';
      if ((n - 1 - i) % every === 0 || i === 0 && false) s += '<text text-anchor="middle" x="' + cx.toFixed(1) + '" y="' + (H - 6) + '">' + esc(it.label) + '</text>';
    });
    return s + '</svg>';
  }

  function lineChart(items, o) {
    o = o || {};
    var W = 340, H = o.h || 130, padL = 4, padR = 26, padT = 8, padB = 22;
    var n = items.length, pw = W - padL - padR, ph = H - padT - padB;
    var step = n > 1 ? pw / (n - 1) : 0;
    var y = function (p) { return padT + ph - (ph * p / 100); };
    var xs = function (i) { return (W - padR) - i * step; };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label || 'نمودار روند') + '">';
    [0, 50, 100].forEach(function (g) {
      s += '<line class="grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(g) + '" y2="' + y(g) + '"/>';
      s += '<text x="' + (W - padR + 5) + '" y="' + (y(g) + 3) + '">' + fa(g) + '</text>';
    });
    if (o.goal) s += '<line class="goal" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(o.goal) + '" y2="' + y(o.goal) + '"/>';
    var d = '', pen = false, last = null;
    items.forEach(function (it, i) {
      if (it.pct == null) { pen = false; return; }
      var x = xs(i), yy = y(it.pct);
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + yy.toFixed(1) + ' ';
      pen = true; last = { x: x, y: yy };
    });
    if (d) s += '<path class="ln" d="' + d + '"/>';
    if (last) s += '<circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="3.6" fill="var(--accent)"/>';
    var every = Math.ceil(n / 6);
    items.forEach(function (it, i) { if ((n - 1 - i) % every === 0) s += '<text text-anchor="middle" x="' + xs(i).toFixed(1) + '" y="' + (H - 6) + '">' + esc(it.label) + '</text>'; });
    return s + '</svg>';
  }

  // نمودار خطی با مقیاس خودکار (برای وزنه، وزن بدن، آب و ...)
  function valueChart(items, o) {
    o = o || {};
    var W = 340, H = o.h || 140, padL = 4, padR = 34, padT = 10, padB = 22;
    var n = items.length, pw = W - padL - padR, ph = H - padT - padB;
    var vals = items.filter(function (x) { return x.v != null; }).map(function (x) { return x.v; });
    if (!vals.length) return '';
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (o.goal != null) { lo = Math.min(lo, o.goal); hi = Math.max(hi, o.goal); }
    if (o.zero) lo = Math.min(lo, 0);
    if (hi === lo) { hi += 1; lo -= 1; if (o.zero) lo = Math.min(lo, 0); }
    var padV = (hi - lo) * 0.12; hi += padV; if (!o.zero || lo < 0) lo -= padV; if (o.zero && lo > 0) lo = 0;
    var step = n > 1 ? pw / (n - 1) : 0;
    var xs = function (i) { return n > 1 ? (W - padR) - i * step : (W - padR) / 2; };
    var y = function (v) { return padT + ph - ph * (v - lo) / (hi - lo); };
    var fmt = function (v) { return fa(Math.round(v * 10) / 10); };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label || 'نمودار') + '">';
    [lo, (lo + hi) / 2, hi].forEach(function (g) {
      s += '<line class="grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/>';
      s += '<text x="' + (W - padR + 5) + '" y="' + (y(g) + 3).toFixed(1) + '">' + fmt(g) + '</text>';
    });
    if (o.goal != null) s += '<line class="goal" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(o.goal).toFixed(1) + '" y2="' + y(o.goal).toFixed(1) + '"/>';
    var d = '', pen = false, dots = '';
    items.forEach(function (it, i) {
      if (it.v == null) { pen = false; return; }
      var x = xs(i), yy = y(it.v);
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + yy.toFixed(1) + ' '; pen = true;
      dots += '<circle cx="' + x.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="3" fill="var(--accent)"/>';
    });
    s += '<path class="ln" d="' + d + '"/>' + dots;
    var every = Math.max(1, Math.ceil(n / 6));
    items.forEach(function (it, i) { if (it.label && (n - 1 - i) % every === 0) s += '<text text-anchor="middle" x="' + xs(i).toFixed(1) + '" y="' + (H - 6) + '">' + esc(it.label) + '</text>'; });
    return s + '</svg>';
  }

  function valueChart(items, o) {
    o = o || {};
    var vals = items.filter(function (x) { return x.v != null; }).map(function (x) { return x.v; });
    if (!vals.length) return '';
    var W = 340, H = o.h || 130, padL = 4, padR = 38, padT = 10, padB = 22, n = items.length, pw = W - padL - padR, ph = H - padT - padB;
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    if (o.goal != null) { mn = Math.min(mn, o.goal); mx = Math.max(mx, o.goal); }
    if (o.zero) mn = Math.min(mn, 0);
    if (mn === mx) { mn -= 1; mx += 1; }
    var pad = (mx - mn) * 0.08; mn -= o.zero ? 0 : pad; mx += pad;
    var step = n > 1 ? pw / (n - 1) : 0;
    var y = function (v) { return padT + ph - ph * (v - mn) / (mx - mn); };
    var xs = function (i) { return (W - padR) - i * step; };
    var fmt = function (v) { return fa(Math.round(v * 10) / 10); };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label || 'نمودار') + '">';
    [mn, (mn + mx) / 2, mx].forEach(function (g) {
      s += '<line class="grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/><text x="' + (W - padR + 5) + '" y="' + (y(g) + 3).toFixed(1) + '">' + fmt(g) + '</text>';
    });
    if (o.goal != null) s += '<line class="goal" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y(o.goal).toFixed(1) + '" y2="' + y(o.goal).toFixed(1) + '"/>';
    var d = '', pen = false, dots = '';
    items.forEach(function (it, i) {
      if (it.v == null) { pen = false; return; }
      var x = xs(i), yy = y(it.v);
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + yy.toFixed(1) + ' '; pen = true;
      dots += '<circle cx="' + x.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="' + (n > 40 ? 1.8 : 3) + '" fill="var(--accent)"/>';
    });
    s += '<path class="ln" d="' + d + '"/>' + dots;
    var every = Math.max(1, Math.ceil(n / 6));
    items.forEach(function (it, i) { if ((n - 1 - i) % every === 0) s += '<text text-anchor="middle" x="' + xs(i).toFixed(1) + '" y="' + (H - 6) + '">' + esc(it.label) + '</text>'; });
    return s + '</svg>';
  }

  root.UI = {
    valueChart: valueChart,
    ICON: ICON, openSheet: openSheet, confirm: confirmDialog, toast: toast, closeTop: closeTop,
    handlePop: handlePop, layerCount: layerCount, barChart: barChart, lineChart: lineChart, valueChart: valueChart
  };
})(window);
