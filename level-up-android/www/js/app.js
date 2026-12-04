/* LEVEL UP — برنامهٔ اصلی */
(function () {
  'use strict';
  var L = Logic, J = Jalali, S = Store, UI = window.UI, IC = UI.ICON, esc = L.esc, fa = L.fa;
  var VERSION = '1.3.0';
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var screenEl, navEl;
  var settings, plan, today;
  var virtual = new Map();   // روزهای ذخیره‌نشده (فقط نمایشی تا اولین تغییر)
  var deferredInstall = null;
  var swReg = null;
  var state = {
    tab: 'home', viewKey: null, calY: 0, calM: 0, range: 30, open: {}, closed: {}, planWd: 0,
    search: '', chartSel: null, scrollTo: null, just: null,
    jKey: null, jDraft: '', jSearch: '', rvKey: null, exName: '', exMetric: 'maxReps'
  };
  var sheet = null;          // زمینهٔ پنجرهٔ افزودن/ویرایش فعالیت
  var jsheet = null;         // زمینهٔ پنجرهٔ ویرایش ژورنال
  var jumpTarget = 'day';
  var tsheet = null;         // زمینهٔ پنجرهٔ کار
  var tksheet = null, trnum = null, trackers = [];
  var ssheet = null;         // زمینهٔ پنجرهٔ بخش
  var saveTimer = null;

  /* ====================== کمکی‌ها ====================== */
  function pct(p) { return p == null ? '—' : fa(p) + '٪'; }
  function mapOf() { return L.dayMapOf(S.allDays()); }
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function effKey() { return state.viewKey || today; }
  var isNative = !!(window.Capacitor && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform());
  var tasks = [];
  function secOf(key) { return L.SECTIONS.filter(function (x) { return x.key === key; })[0] || { key: key, name: key, builtin: true }; }
  function colV(key) { var x = secOf(key); return x.builtin ? 'var(--c-' + key + ')' : 'var(--p' + ((x.pal | 0) % 8) + ')'; }
  function softV(key) { var x = secOf(key); return x.builtin ? 'var(--c-' + key + '-soft)' : 'var(--p' + ((x.pal | 0) % 8) + '-soft)'; }
  function secStyle(k) { return '--c:' + colV(k) + ';--c-soft:' + softV(k); }
  function remItem(key) { var it = settings.reminders.items; if (!it[key]) it[key] = { on: true, t: '20:00' }; return it[key]; }
  function loadSections() { L.setSections(S.getMeta('sections', [])); }
  function saveSections() { S.setMeta('sections', L.SECTIONS.filter(function (x) { return !x.builtin; }).map(function (x) { return { key: x.key, name: x.name, pal: x.pal | 0, archived: !!x.archived }; })); }
  function ensurePlan() { plan.days.forEach(function (d) { L.SECTIONS.forEach(function (x) { if (!d.sections[x.key]) d.sections[x.key] = []; }); }); }
  function realDay() { return L.keyFromDate(new Date()); }
  function wdName(key) { return J.WEEKDAYS[L.weekdayIdx(key)]; }
  function plannedTime(sec) { return remItem(sec).t; }

  function getDay(key) {
    var d = S.getDay(key);
    if (d) return d;
    d = virtual.get(key);
    if (!d) { d = L.makeDay(key, plan); virtual.set(key, d); }
    return d;
  }
  function mutate(day, fn) {
    fn(day);
    if (day.date < today && L.hasActivity(day)) day.report = L.buildReport(day, mapOf(), { threshold: settings.threshold });
    S.saveDay(day);
    virtual.delete(day.date);
    queueNative();
  }
  function saveSettings() {
    S.setMeta('settings', settings);
    queueNative();
    try { localStorage.setItem('lu:theme', settings.theme); } catch (e) { /* ignore */ }
  }
  function savePlan() {
    S.setMeta('plan', plan);
    virtual.clear();
    var t = S.getDay(today);
    if (t) { L.resyncDay(t, plan); S.saveDay(t); }
  }
  function migrateJournals() {
    S.allDays().forEach(function (d) {
      if ((d.journal || '').trim() && !(d.j && d.j.length)) { d.j = [{ id: L.uid(), t: '', text: d.journal.trim() }]; d.journal = ''; S.saveDay(d); }
    });
  }
  function finalizeReports() {
    var map = mapOf();
    map.forEach(function (d) {
      if (d.date < today && L.hasActivity(d) && !d.report) {
        d.report = L.buildReport(d, map, { threshold: settings.threshold });
        S.saveDay(d);
      }
    });
  }

  /* ====================== تم ====================== */
  function effectiveTheme() {
    if (settings.theme === 'light' || settings.theme === 'dark') return settings.theme;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme() {
    var r = document.documentElement;
    if (settings.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', settings.theme);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', effectiveTheme() === 'dark' ? '#0f1413' : '#f2f3f1');
    applyStyle();
  }

  /* ====================== ناوبری ====================== */
  var TABS = [
    { id: 'home', label: 'خانه', icon: 'home' },
    { id: 'day', label: 'برنامه', icon: 'day' },
    { id: 'journal', label: 'ژورنال', icon: 'note' },
    { id: 'history', label: 'تاریخچه', icon: 'history' },
    { id: 'stats', label: 'آمار', icon: 'stats' }
  ];
  function go(tab, o) {
    o = o || {};
    state.tab = tab;
    if (o.key !== undefined) state.viewKey = o.key;
    else if (tab === 'day' && !o.keep) state.viewKey = null;
    if (o.scrollTo) state.scrollTo = o.scrollTo;
    var st = { tab: tab, key: state.viewKey };
    try { if (o.push) history.pushState(st, ''); else history.replaceState(st, ''); } catch (e) { /* ignore */ }
    render({ top: !o.scrollTo });
  }

  function render(opts) {
    opts = opts || {};
    var y = opts.top ? 0 : window.scrollY;
    var views = { review: reviewView, tasks: tasksView, home: homeView, day: dayView, journal: journalView, history: historyView, stats: statsView, more: moreView, plan: planView };
    screenEl.innerHTML = (views[state.tab] || homeView)();
    renderChrome();
    if (state.scrollTo) {
      var el = document.getElementById(state.scrollTo);
      state.scrollTo = null;
      if (el) { el.scrollIntoView({ block: 'start' }); return; }
    }
    window.scrollTo(0, y);
    state.just = null;
  }
  function renderChrome() {
    var cur = state.tab === 'plan' ? 'more' : ((state.tab === 'tasks' || state.tab === 'review') ? 'home' : state.tab);
    navEl.innerHTML = TABS.map(function (t) {
      return '<button data-act="nav" data-tab="' + t.id + '"' + (cur === t.id ? ' aria-current="page"' : '') + '>' + IC[t.icon] + '<span>' + t.label + '</span></button>';
    }).join('');
    $('#themeBtn').innerHTML = effectiveTheme() === 'dark' ? IC.sun : IC.moon;
    var sb = $('#settingsBtn'); sb.innerHTML = IC.more; sb.style.color = cur === 'more' ? 'var(--accent)' : '';
  }

  /* ====================== خانه ====================== */
  function ringSVG(c) {
    var list = L.activeSections().filter(function (x) { return c.sections[x.key].total > 0; });
    if (!list.length) list = L.activeSections();
    var n = list.length, r = 48, C = 2 * Math.PI * r, span = 360 / n, gap = n > 1 ? 6 : 0, arc = C * (span - gap) / 360;
    var s = '<svg viewBox="0 0 120 120" aria-hidden="true">';
    list.forEach(function (sec, i) {
      var rot = i * span + gap / 2, p = c.sections[sec.key].pct || 0;
      s += '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="var(--line)" stroke-width="11" stroke-dasharray="' + arc.toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(' + rot.toFixed(2) + ' 60 60)"/>';
      if (p > 0) s += '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + colV(sec.key) + '" stroke-width="11" stroke-dasharray="' + (arc * p / 100).toFixed(2) + ' ' + C.toFixed(2) + '" transform="rotate(' + rot.toFixed(2) + ' 60 60)"/>';
    });
    return s + '</svg>';
  }

  function overdueSections(day, c) {
    var now = L.nowHM(), out = [];
    L.SECTIONS.forEach(function (s) {
      var r = c.sections[s.key];
      if (r.total && r.done < r.total && plannedTime(s.key) <= now) out.push(s);
    });
    return out;
  }
  function daySummary(day, c) {
    if (!c.total) return 'برای امروز فعالیتی تعریف نشده است. از بخش تنظیمات برنامه را ویرایش کن.';
    if (c.pct === 100) return 'همهٔ ' + fa(c.total) + ' فعالیت امروز انجام شد. می‌توانی ارزیابی روز را ببینی.';
    var parts = [];
    if (c.done === 0) parts.push('هنوز فعالیتی تیک نخورده است؛ ' + fa(c.total) + ' فعالیت در برنامهٔ امروز است.');
    else parts.push(fa(c.done) + ' از ' + fa(c.total) + ' فعالیت انجام شد و ' + fa(c.remaining) + ' مورد باقی است.');
    var od = overdueSections(day, c);
    if (od.length) parts.push('از ساعت برنامه گذشته: ' + od.map(function (s) { return '«' + s.name + '»'; }).join('، ') + '.');
    var now = L.nowHM();
    var next = L.SECTIONS.filter(function (s) { var r = c.sections[s.key]; return r.total && r.done < r.total && plannedTime(s.key) > now; })
      .sort(function (a, b) { return plannedTime(a.key) < plannedTime(b.key) ? -1 : 1; })[0];
    if (next) parts.push('بعدی: «' + next.name + '» ساعت ' + fa(plannedTime(next.key)) + '.');
    return parts.join(' ');
  }

  function homeView() {
    var day = getDay(today), c = L.calcDay(day), map = mapOf();
    var wd = L.weekdayIdx(today), g = today.split('-');
    var st = L.streaks(map, today, settings.threshold), xp = L.levelInfo(L.totalXp(map));
    var wk = L.weekInfo(map, today, settings.threshold, settings.weeklyGoal);
    var od = overdueSections(day, c).reduce(function (a, s) { a[s.key] = 1; return a; }, {});

    var banners = '';
    var nagUntil = S.getMeta('nagUntil', 0), lastExp = S.getMeta('lastExport', 0);
    var recorded = S.allDays().filter(L.hasActivity).length;
    if (recorded >= 3 && Date.now() > nagUntil && (!lastExp || Date.now() - lastExp > 7 * 86400000)) {
      var ago = lastExp ? fa(Math.floor((Date.now() - lastExp) / 86400000)) + ' روز از آخرین پشتیبان‌گیری گذشته است.' : 'هنوز از اطلاعاتت پشتیبان نگرفته‌ای.';
      banners += '<div class="banner warn"><div class="grow">' + ago + ' یک نسخهٔ پشتیبان بگیر تا اطلاعات هیچ‌وقت از دست نرود.</div><div class="row gap-s"><button class="btn sm primary" data-act="goto-backup">پشتیبان‌گیری</button><button class="icon-btn" data-act="nag-later" aria-label="بعداً">' + IC.x + '</button></div></div>';
    }
    if (deferredInstall && !isStandalone() && !S.getMeta('installDismiss', false)) {
      banners += '<div class="banner"><div class="grow">LEVEL UP را روی صفحهٔ اصلی گوشی نصب کن تا مثل یک اپلیکیشن مستقل و آفلاین اجرا شود.</div><div class="row gap-s"><button class="btn sm primary" data-act="install">نصب</button><button class="icon-btn" data-act="install-dismiss" aria-label="بستن">' + IC.x + '</button></div></div>';
    }

    var secRows = L.activeSections().filter(function (s) { return c.sections[s.key].total > 0; }).map(function (s) {
      var r = c.sections[s.key];
      return '<button class="sec-row" style="--c:' + colV(s.key) + '" data-act="goto-section" data-sec="' + s.key + '"><span class="dot"></span>' +
        '<span class="nm">' + s.name + (od[s.key] ? '<br><span class="late">عقب‌افتاده</span>' : '') + '</span>' +
        '<span class="bar"><i style="width:' + (r.pct || 0) + '%"></i></span>' +
        '<span class="pc">' + (r.total ? pct(r.pct) : '—') + '</span></button>';
    }).join('');

    var dots = wk.days.map(function (d, i) {
      var cls = d.off ? 'off' : (d.ok ? 'ok' : (d.pct ? 'part' : ''));
      return '<i class="' + cls + (d.today ? ' today' : '') + (d.future ? ' future' : '') + '" title="' + J.WEEKDAYS[i] + '">' + J.WEEKDAYS_SHORT[i] + '</i>';
    }).join('');

    return '' +
      '<section class="date-hero"><div class="day">' + J.WEEKDAYS[wd] + '</div>' +
      '<h1 class="jal">' + L.fmtJalali(today) + '</h1>' +
      '<div class="greg ltr">' + J.G_WEEKDAYS[wd] + ', ' + (+g[2]) + ' ' + J.G_MONTHS[+g[1] - 1] + ' ' + g[0] + '</div></section>' +
      banners +
      '<section class="card"><div class="hero"><div class="ring">' + ringSVG(c) + '<div class="center"><div class="pct">' + fa(c.pct) + '<small>٪</small></div><div class="lab">پیشرفت امروز</div></div></div>' +
      '<div class="hero-side"><div class="stat-pair"><div class="stat"><b>' + fa(c.done) + '</b><span>انجام‌شده</span></div><div class="stat"><b>' + fa(c.remaining) + '</b><span>باقی‌مانده</span></div></div></div></div>' +
      '<p class="summary">' + esc(daySummary(day, c)) + '</p></section>' +
      '<section class="card" style="padding-top:6px;padding-bottom:6px">' + secRows + '</section>' +
      '<div class="meters">' +
      '<div class="meter"><div class="cap">سطح فعلی</div><div class="big">' + fa(xp.level) + '</div><div class="bar mt-s"><i style="width:' + Math.round(xp.progress * 100) + '%"></i></div><div class="cap mt-s">' + fa(xp.xp - xp.base) + ' از ' + fa(xp.next - xp.base) + ' امتیاز تا سطح بعد</div></div>' +
      '<div class="meter"><div class="cap">زنجیرهٔ پایبندی</div><div class="big">' + fa(st.current) + ' <span class="small muted">روز</span></div><div class="cap mt-s">حداقل ' + fa(settings.threshold) + '٪ در هر روز</div><div class="cap">بهترین زنجیره: ' + fa(st.longest) + ' روز</div></div></div>' +
      '<section class="card"><div class="row between"><div class="bold">هدف این هفته</div><span class="chip' + (wk.reached ? ' accent' : '') + '">' + fa(wk.ok) + ' از ' + fa(wk.goal) + ' روز</span></div><div class="weekdots">' + dots + '</div></section>' +
      homeTasksCard() +
      trackersCard(today, false) +
      '<div class="tiles"><button class="tile" data-act="nav" data-tab="day">' + IC.day + 'برنامه روزانه</button><button class="tile" data-act="nav" data-tab="history">' + IC.history + 'تاریخچه</button><button class="tile" data-act="nav" data-tab="stats">' + IC.stats + 'آمار</button></div>' +
      '<button class="btn block mt" data-act="goto-eval">' + IC.spark + 'ارزیابی پایان روز</button>' +
      '<button class="btn block mt" data-act="review-open">' + IC.stats + 'مرور هفته' + ([5, 6, 0].indexOf(L.weekdayIdx(today)) >= 0 ? ' <span class="chip accent">زمان مرور</span>' : '') + '</button>';
  }

  /* ====================== برنامهٔ روزانه ====================== */
  function itemHTML(day, sec, it, ro) {
    var e = day.e[it.id] || {};
    var done = !!e.d, open = !!state.open[it.id];
    var meta = '';
    if (e.s || e.t) meta += '<span>' + IC.clock + ' <span class="ltr">' + (e.s ? fa(e.s) : '…') + ' – ' + (e.t ? fa(e.t) : '…') + '</span></span>';
    if ((e.n || '').trim()) meta += '<span>' + IC.note + ' توضیح</span>';
    if (sec === 'workout' && e.sets && L.setsText(e)) meta += '<span>' + L.setsText(e) + '</span>';
    var panel = '';
    if (open) {
      var dis = ro ? ' disabled' : '';
      panel = '<div class="panel"><div class="times">' +
        '<div class="tfield"><span>ساعت شروع</span><div class="tline"><input type="time" value="' + esc(e.s || '') + '" data-ch="time" data-f="s" data-id="' + it.id + '"' + dis + '><button class="btn sm" data-act="now" data-f="s" data-id="' + it.id + '"' + dis + '>الان</button></div></div>' +
        '<div class="tfield"><span>ساعت پایان</span><div class="tline"><input type="time" value="' + esc(e.t || '') + '" data-ch="time" data-f="t" data-id="' + it.id + '"' + dis + '><button class="btn sm" data-act="now" data-f="t" data-id="' + it.id + '"' + dis + '>الان</button></div></div></div>' +
        '<label class="field" style="margin-top:10px"><span>توضیحات این فعالیت</span><textarea data-in="note" data-id="' + it.id + '" placeholder="مثلاً وزنه، احساس بدن، نکته‌ای که یاد گرفتی…"' + dis + '>' + esc(e.n || '') + '</textarea></label>' +
        setsBlock(day, sec, it, e, ro) +
        (ro ? '' : '<div class="actions"><button class="btn sm" data-act="item-edit" data-sec="' + sec + '" data-id="' + it.id + '">' + IC.edit + 'ویرایش</button><button class="btn sm danger" data-act="item-del-quick" data-sec="' + sec + '" data-id="' + it.id + '">' + IC.trash + 'حذف</button>' +
          ((e.s || e.t) ? '<button class="btn sm ghost" data-act="clear-times" data-id="' + it.id + '">پاک‌کردن ساعت</button>' : '') + '</div>') +
        '</div>';
    }
    return '<div class="item' + (done ? ' done' : '') + (open ? ' open' : '') + (state.just === it.id ? ' just' : '') + '">' +
      '<div class="item-top"><button class="item-tap" data-act="toggle" data-id="' + it.id + '" aria-pressed="' + done + '"><span class="check">' + IC.check + '</span>' +
      '<span class="grow"><span class="t"><span class="tx">' + esc(it.t) + '</span>' + (it.o ? '<span class="tag-opt">اختیاری</span>' : '') + '</span>' +
      (it.d ? '<span class="d" style="display:block">' + esc(it.d) + '</span>' : '') +
      (meta ? '<span class="meta">' + meta + '</span>' : '') + '</span></button>' +
      '<button class="chev" data-act="expand" data-id="' + it.id + '" aria-expanded="' + open + '" aria-label="جزئیات و ساعت">' + IC.chevD + '</button></div>' + panel + '</div>';
  }

  function evalCard(day, key) {
    var isToday = key === today, map = mapOf();
    var rep = (!isToday && day.report) ? day.report : L.buildReport(day, map, { threshold: settings.threshold });
    var secs = rep.sections.filter(function (s) { return s.pct != null; }).map(function (s) {
      return '<div class="rep-sec" style="--c:' + colV(s.key) + '"><span>' + s.name + '</span><div class="bar"><i style="width:' + s.pct + '%"></i></div><b>' + fa(s.pct) + '٪</b></div>';
    }).join('');
    var missedBy = {};
    rep.missed.forEach(function (m) { (missedBy[m.secName] = missedBy[m.secName] || []).push(m.text); });
    var missedHtml = Object.keys(missedBy).length ? '<h3 class="h3 mt">فعالیت‌های انجام‌نشده (' + fa(rep.missed.length) + ')</h3>' + Object.keys(missedBy).map(function (k) {
      return '<p class="small" style="margin-top:4px"><b>' + esc(k) + ':</b> <span class="muted">' + esc(missedBy[k].join('، ')) + '</span></p>';
    }).join('') : '';
    var mood = '<div class="mood" role="group" aria-label="حال روز">' + [1, 2, 3, 4, 5].map(function (n) { return '<button data-act="mood" data-v="' + n + '" aria-pressed="' + (day.mood === n) + '">' + fa(n) + '</button>'; }).join('') + '</div>';
    var chip = isToday ? (day.report ? 'آخرین ثبت: ' + fa(L.nowHM(day.report.savedAt || day.report.generatedAt)) : 'پیش‌نمایش تا این لحظه') : 'ارزیابی روز';
    return '<section class="card" id="eval"><div class="row between"><h2 class="h2">ارزیابی روز</h2><span class="chip accent">' + chip + '</span></div>' +
      '<div class="row between mt"><div><div style="font-size:30px;font-weight:800;line-height:1.3">' + fa(rep.pct) + '٪</div><div class="small muted">' + fa(rep.done) + ' از ' + fa(rep.total) + ' فعالیت · ' + fa(rep.remaining) + ' باقی‌مانده</div></div></div>' +
      '<div class="mt">' + secs + '</div>' + missedHtml +
      '<h3 class="h3 mt-l">نقاط قوت</h3><ul class="rep-list">' + rep.strengths.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<h3 class="h3 mt">نقاط ضعف</h3><ul class="rep-list weak">' + rep.weaknesses.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<div class="rep-summary"><b>جمع‌بندی:</b> ' + esc(rep.summary) + '</div>' +
      '<label class="field"><span>حال و انرژی امروز (۱ ضعیف تا ۵ عالی)</span>' + mood + '</label>' +
      '<div class="row mt wrap"><button class="btn grow" data-act="goto-journal" data-key="' + key + '">' + IC.note + 'ژورنال این روز</button><button class="btn grow" data-act="analyze-day" data-key="' + key + '">' + IC.spark + 'تحلیل این روز</button></div>' +
      '<div class="row mt wrap">' + (isToday ? '<button class="btn primary grow" data-act="save-report">' + IC.check + 'ثبت ارزیابی روز</button>' : '') + '<button class="btn grow" data-act="share-report">' + IC.share + 'اشتراک گزارش</button></div></section>';
  }

  function dayView() {
    var key = effKey(), day = getDay(key), c = L.calcDay(day);
    var ro = key > today, past = key < today;
    var g = key.split('-'), wd = L.weekdayIdx(key);
    var canPrev = key > L.addDays(today, -400), canNext = key < L.addDays(today, 7);
    var head = '<div class="daynav"><button class="nbtn" data-act="day-prev" aria-label="روز قبل"' + (canPrev ? '' : ' disabled') + '>' + IC.chevR + '</button>' +
      '<div class="mid"><div class="j">' + J.WEEKDAYS[wd] + '، ' + L.fmtJalali(key) + '</div><div class="g ltr">' + (+g[2]) + ' ' + J.G_MONTHS[+g[1] - 1] + ' ' + g[0] + '</div></div>' +
      '<button class="nbtn" data-act="day-next" aria-label="روز بعد"' + (canNext ? '' : ' disabled') + '>' + IC.chevL + '</button></div>' +
      '<div class="row" style="justify-content:center;margin-top:4px"><button class="chip" data-act="jump-open" data-target="day">پرش به تاریخ</button><button class="chip' + (day.off ? ' accent' : '') + '" data-act="off-open">' + (day.off ? L.OFF_TYPES[day.off] : 'مرخصی / بیماری') + '</button>' + (key !== today ? '<button class="chip accent" data-act="day-today">برگشت به امروز</button>' : '') + '</div>';
    var note = ro ? '<div class="readonly-note">این روز هنوز نرسیده است؛ فقط پیش‌نمایش برنامه را می‌بینی.</div>'
      : (past ? '<div class="readonly-note" style="background:var(--accent-soft);color:var(--accent)">روز گذشته: هر تغییری که بدهی در تاریخچه ثبت می‌شود.</div>' : '');
    if (day.off) note = '<div class="readonly-note" style="background:var(--accent-soft);color:var(--accent)">این روز «' + L.OFF_TYPES[day.off] + '» است؛ از میانگین، آمار و زنجیره کنار گذاشته می‌شود. فعالیت‌هایی که انجام بدهی همچنان ثبت می‌شود.</div>' + note;
    var segs = L.SECTIONS.filter(function (s) { return !s.archived || c.sections[s.key].total > 0; }).map(function (s) { var r = c.sections[s.key]; return '<i style="--c:' + colV(s.key) + '"><b style="width:' + (r.pct || 0) + '%"></b></i>'; }).join('');
    var sum = '<div class="daysum"><div class="box"><div class="row between"><div><b style="font-size:20px">' + fa(c.pct) + '٪</b> <span class="small muted">' + fa(c.done) + ' از ' + fa(c.total) + ' فعالیت</span></div>' +
      '<span class="small muted">' + fa(c.remaining) + ' باقی‌مانده</span></div><div class="segs">' + segs + '</div></div></div>';

    var cards = L.SECTIONS.filter(function (s) { return !s.archived || c.sections[s.key].total > 0; }).map(function (s) {
      var items = day.plan.sections[s.key] || [], r = c.sections[s.key];
      var closed = !!state.closed[key + s.key];
      var sub = s.key === 'workout' ? day.plan.title : 'ساعت پیشنهادی ' + fa(plannedTime(s.key));
      var allDone = items.length && items.filter(function (i) { return !i.o; }).every(function (i) { return day.e[i.id] && day.e[i.id].d; });
      return '<section class="secard' + (closed ? ' closed' : '') + '" id="sec-' + s.key + '" style="' + secStyle(s.key) + '">' +
        '<button class="sechead" data-act="sec-toggle" data-sec="' + s.key + '" aria-expanded="' + !closed + '"><span class="dot"></span><span class="grow"><span class="ttl" style="display:block">' + s.name + '</span><span class="sub" style="display:block">' + esc(sub) + (s.key === 'workout' ? ' · ساعت پیشنهادی ' + fa(plannedTime('workout')) : '') + '</span></span>' +
        '<span class="cnt">' + fa(r.done) + '/' + fa(r.total) + '</span><span class="cv" style="display:inline-grid">' + IC.chevD.replace('<svg', '<svg class="cv"') + '</span></button>' +
        '<div class="secprog"><i style="width:' + (r.pct || 0) + '%"></i></div>' +
        '<div class="secbody">' + (items.length ? items.map(function (it) { return itemHTML(day, s.key, it, ro); }).join('') : '<p class="muted small" style="padding:14px 4px">فعالیتی برای این بخش تعریف نشده است.</p>') +
        (ro ? '' : '<div class="sec-foot"><button class="btn sm" data-act="item-add" data-sec="' + s.key + '">' + IC.plus + 'فعالیت جدید</button>' +
          (items.length ? '<button class="btn sm" data-act="sec-all" data-sec="' + s.key + '">' + IC.check + (allDone ? 'لغو همه' : 'تکمیل همه') + '</button>' : '') + '</div>') + '</div></section>';
    }).join('');
    return head + note + sum + dayTasksCard(key) + trackersCard(key, ro) + cards + evalCard(day, key);
  }

  /* ====================== تاریخچه ====================== */
  function historyView() {
    var map = mapOf(), tj = L.jalaliOf(today);
    if (!state.calY) { state.calY = tj.y; state.calM = tj.m; }
    var y = state.calY, m = state.calM, len = J.monthLength(y, m);
    var first = L.keyFromJalali(y, m, 1), off = L.weekdayIdx(first);
    var cells = '';
    for (var i = 0; i < off; i++) cells += '<div class="cell empty"></div>';
    var recN = 0, sum = 0, ok = 0, list = [];
    for (var d = 1; d <= len; d++) {
      var key = L.keyFromJalali(y, m, d), p = L.pctOfKey(map, key);
      var dd0 = map.get(key), offT = dd0 && dd0.off ? L.OFF_TYPES[dd0.off].charAt(0) : '';
      var cls = 'cell' + (p != null ? ' rec' : '') + (offT ? ' off' : '') + (key === today ? ' today' : '') + (key > today ? ' future' : '');
      if (p != null) { recN++; sum += p; if (p >= settings.threshold) ok++; list.push(key); }
      cells += '<button class="' + cls + '" data-act="open-day" data-key="' + key + '" style="--lv:' + (p == null ? 0 : (p / 100).toFixed(2)) + '" aria-label="' + L.fmtJalali(key) + (p != null ? '، ' + p + ' درصد' : '') + '"><span class="n">' + fa(d) + '</span>' + (p != null ? '<span class="p">' + fa(p) + '</span>' : (offT ? '<span class="p">' + offT + '</span>' : '')) + '</button>';
    }
    var wds = J.WEEKDAYS_SHORT.map(function (w) { return '<div class="wd">' + w + '</div>'; }).join('');
    var q = state.search.trim();
    var listHTML;
    function item(key) {
      var dd = map.get(key), c = L.calcDay(dd);
      var snip = L.journalText(dd).trim().replace(/\s+/g, ' ');
      if (!snip) { var nn = Object.keys(dd.e).map(function (k) { return (dd.e[k].n || '').trim(); }).filter(Boolean)[0]; snip = nn || ''; }
      return '<button class="hitem" data-act="open-day" data-key="' + key + '"><span class="badge' + (c.pct < settings.threshold ? ' low' : '') + '">' + fa(c.pct) + '٪</span><span class="grow"><span class="ln" style="display:block">' + wdName(key) + '، ' + L.fmtJalali(key) + '</span><span class="snip" style="display:block">' + fa(c.done) + ' از ' + fa(c.total) + ' فعالیت' + (snip ? ' · ' + esc(snip) : '') + '</span></span>' + IC.chevL.replace('<svg', '<svg width="18" height="18"') + '</button>';
    }
    if (q) {
      var qq = q.toLowerCase();
      var hits = Array.from(map.values()).filter(function (dd) {
        if (!L.hasActivity(dd)) return false;
        var txt = L.journalText(dd) + ' ' + Object.keys(dd.e).map(function (k) { return dd.e[k].n || ''; }).join(' ');
        return txt.toLowerCase().indexOf(qq) >= 0;
      }).map(function (dd) { return dd.date; }).sort().reverse();
      listHTML = '<h3 class="h3 mt-l">نتایج جستجو (' + fa(hits.length) + ')</h3><div class="hlist">' + (hits.length ? hits.map(item).join('') : '<div class="empty-state">یادداشتی با این عبارت پیدا نشد.</div>') + '</div>';
    } else {
      listHTML = '<h3 class="h3 mt-l">روزهای ثبت‌شدهٔ ' + J.MONTHS[m - 1] + '</h3><div class="hlist">' + (list.length ? list.slice().reverse().map(item).join('') : '<div class="empty-state">' + IC.history + '<br>در این ماه هنوز روزی ثبت نشده است.<br>روی هر روز بزن تا اطلاعاتش را ببینی یا ثبت کنی.</div>') + '</div>';
    }
    var legend = '<div class="legend"><span>کم</span><i style="background:var(--accent);opacity:.2"></i><i style="background:var(--accent);opacity:.45"></i><i style="background:var(--accent);opacity:.7"></i><i style="background:var(--accent)"></i><span>زیاد</span></div>';
    return '<h1 class="h1" style="margin-top:8px">تاریخچه</h1>' +
      '<div class="monthnav"><button class="icon-btn" data-act="month-prev" aria-label="ماه قبل">' + IC.chevR + '</button><div class="ttl">' + J.MONTHS[m - 1] + ' ' + fa(y) + '</div><button class="icon-btn" data-act="month-next" aria-label="ماه بعد">' + IC.chevL + '</button></div>' +
      '<div class="row" style="justify-content:center"><button class="chip accent" data-act="month-today">این ماه</button><button class="chip" data-act="jump-open" data-target="day">پرش به تاریخ</button></div>' +
      '<section class="card"><div class="cal">' + wds + cells + '</div>' + legend + '</section>' +
      '<div class="kpis"><div class="kpi"><b>' + fa(recN) + '</b><span>روز ثبت‌شده</span></div><div class="kpi"><b>' + (recN ? fa(Math.round(sum / recN)) + '٪' : '—') + '</b><span>میانگین ماه</span></div><div class="kpi"><b>' + fa(ok) + '</b><span>روز پایبند</span></div></div>' +
      '<label class="field"><span>جستجو در یادداشت‌ها</span><input type="search" data-in="search" value="' + esc(state.search) + '" placeholder="مثلاً: سرماخوردگی، مسافرت…"></label>' + listHTML;
  }

  /* ====================== آمار ====================== */
  function shortDate(key) { var j = L.jalaliOf(key); return fa(j.d) + '/' + fa(j.m); }
  function statsView() {
    var map = mapOf(), st = L.computeStats(map, today, { threshold: settings.threshold });
    if (!st.totalDays) {
      return '<h1 class="h1" style="margin-top:8px">آمار و نمودارها</h1><div class="card"><div class="empty-state">' + IC.stats + '<br>هنوز داده‌ای برای تحلیل ثبت نشده است.<br>از امروز فعالیت‌هایت را تیک بزن؛ آمار از روی همین ثبت‌ها ساخته می‌شود.</div><button class="btn primary block" data-act="nav" data-tab="day">رفتن به برنامه امروز</button></div>';
    }
    var range = state.range;
    var ser = st.series(range).map(function (s) { var j = L.jalaliOf(s.key); return { key: s.key, pct: s.pct, label: range > 30 ? fa(j.d) + '/' + fa(j.m) : fa(j.d) }; });
    var daily = UI.barChart(ser, { goal: settings.threshold, selectable: true, sel: state.chartSel, labelEvery: range <= 14 ? 2 : (range <= 30 ? 5 : 15), label: 'نمودار پیشرفت روزانه' });
    var cap = '';
    if (state.chartSel) {
      var sp = L.pctOfKey(map, state.chartSel);
      cap = '<div class="row between mt-s"><span class="small">' + wdName(state.chartSel) + '، ' + L.fmtJalali(state.chartSel) + ' — <b>' + (sp == null ? 'ثبت نشده' : fa(sp) + '٪') + '</b></span><button class="btn sm" data-act="open-day" data-key="' + state.chartSel + '">مشاهده روز</button></div>';
    }
    var mv = st.moving(60).map(function (s) { var j = L.jalaliOf(s.key); return { key: s.key, pct: s.pct, label: fa(j.d) + '/' + fa(j.m) }; });
    var line = UI.lineChart(mv, { goal: settings.threshold, label: 'روند میانگین متحرک ۷ روزه' });
    var weeks = st.weeks(8);
    var wbars = UI.barChart(weeks.map(function (w) { return { key: w.start, pct: w.avg, label: shortDate(w.start) }; }), { goal: settings.threshold, labelEvery: 2, label: 'نمودار هفتگی' });
    var cmp = weeks.slice().reverse().slice(0, 6).map(function (w, i, arr) {
      var prev = arr[i + 1], delta = (w.avg != null && prev && prev.avg != null) ? w.avg - prev.avg : null;
      return '<div class="cmp-row"><span style="width:92px;flex:none" class="small">' + (i === 0 ? 'این هفته' : 'از ' + L.fmtJalali(w.start, false)) + '</span><span class="bar"><i style="width:' + (w.avg || 0) + '%"></i></span><b style="width:44px;text-align:end">' + pct(w.avg) + '</b>' +
        '<span class="small ' + (delta == null ? 'muted' : (delta >= 0 ? 'up' : 'down')) + '" style="width:44px;text-align:end">' + (delta == null ? '' : (delta >= 0 ? '+' : '−') + fa(Math.abs(delta))) + '</span></div>';
    }).join('');
    var secs = st.sectionAvg.filter(function (s) { return s.n > 0 || !secOf(s.key).archived; }).map(function (s) {
      return '<div class="rep-sec" style="--c:' + colV(s.key) + '"><span>' + s.name + '</span><div class="bar"><i style="width:' + (s.avg || 0) + '%"></i></div><b>' + pct(s.avg) + '</b></div>';
    }).join('');
    var trend;
    if (st.trend == null) trend = 'برای تحلیل روند حداقل ۵ روز ثبت‌شده در ۳۰ روز اخیر لازم است.';
    else if (st.trend > 2) trend = 'روند ۳۰ روز اخیر صعودی است: حدود ' + fa(Math.abs(st.trend)) + ' درصد بهتر در هر هفته.';
    else if (st.trend < -2) trend = 'روند ۳۰ روز اخیر نزولی است: حدود ' + fa(Math.abs(st.trend)) + ' درصد افت در هر هفته.';
    else trend = 'روند ۳۰ روز اخیر تقریباً پایدار است.';
    if (st.last7 != null && st.prev7 != null) {
      var dd = st.last7 - st.prev7;
      trend += ' میانگین ۷ روز اخیر ' + fa(st.last7) + '٪ است' + (Math.abs(dd) < 2 ? ' (مثل ۷ روز قبل از آن).' : ' و نسبت به ۷ روز قبل ' + fa(Math.abs(dd)) + ' درصد ' + (dd > 0 ? 'بالاتر' : 'پایین‌تر') + ' است.');
    }
    function dayRow(label, r) {
      return '<button class="hitem" data-act="open-day" data-key="' + r.date + '"><span class="badge' + (r.c.pct < settings.threshold ? ' low' : '') + '">' + fa(r.c.pct) + '٪</span><span class="grow"><span class="ln" style="display:block">' + label + '</span><span class="snip" style="display:block">' + wdName(r.date) + '، ' + L.fmtJalali(r.date) + '</span></span></button>';
    }
    var chips = [14, 30, 90].map(function (n) { return '<button data-act="range" data-v="' + n + '" aria-pressed="' + (range === n) + '">' + fa(n) + ' روز</button>'; }).join('');
    return '<h1 class="h1" style="margin-top:8px">آمار و نمودارها</h1>' +
      '<div class="kpis"><div class="kpi"><b>' + fa(st.totalDays) + '</b><span>روز ثبت‌شده</span></div><div class="kpi"><b>' + pct(st.avg) + '</b><span>میانگین عملکرد</span></div><div class="kpi"><b>' + fa(st.totalDone) + '</b><span>فعالیت انجام‌شده</span></div>' +
      '<div class="kpi"><b>' + fa(st.adherentDays) + '</b><span>روز پایبند (≥' + fa(settings.threshold) + '٪)</span></div><div class="kpi"><b>' + fa(st.streaks.current) + '</b><span>زنجیره · بهترین ' + fa(st.streaks.longest) + '</span></div><div class="kpi"><b>' + fa(st.level.level) + '</b><span>سطح · ' + fa(st.xp) + ' امتیاز</span></div></div>' +
      '<section class="card"><div class="row between"><h2 class="h2">پیشرفت روزانه</h2></div><div class="seg mt-s">' + chips + '</div>' + daily + cap + '<p class="xs muted mt-s">خط خط‌چین: آستانهٔ روز پایبند. جدیدترین روز در سمت چپ است.</p></section>' +
      '<section class="card"><h2 class="h2">روند عملکرد</h2>' + line + '<p class="small muted mt-s">' + esc(trend) + '</p></section>' +
      '<section class="card"><h2 class="h2">نمودار هفتگی</h2>' + wbars + '<h3 class="h3 mt">مقایسهٔ هفته‌ها</h3><div class="mt-s">' + cmp + '</div></section>' +
      '<section class="card"><h2 class="h2">میانگین هر بخش</h2><div class="mt-s">' + secs + '</div></section>' +
      exerciseCard(map) + trackerStatsCards(map) +
      '<section class="card"><h2 class="h2">بهترین و ضعیف‌ترین روز</h2>' + dayRow('بهترین روز', st.best) + dayRow('ضعیف‌ترین روز', st.worst) + (st.moodAvg ? '<p class="small muted mt">میانگین حال ثبت‌شده: ' + fa(st.moodAvg) + ' از ۵</p>' : '') + '</section>';
  }



  /* ====================== کارهای آینده (فقط یادآور؛ روی درصد اثر ندارد) ====================== */
  function saveTasks() { S.setMeta('tasks', tasks); queueNative(); }
  function nextTaskSeq() { var n = S.getMeta('taskSeq', 1000) + 1; S.setMeta('taskSeq', n); return n; }
  function whenText(t) {
    var late = !t.done && t.date < today, d;
    if (t.date === today) d = 'امروز'; else if (t.date === L.addDays(today, 1)) d = 'فردا'; else d = wdName(t.date) + ' ' + L.fmtJalali(t.date, false);
    return (late ? 'گذشته: ' : '') + d + (t.time ? ' · ساعت ' + fa(t.time) : '') + (t.rep ? ' · ' + { daily: 'هر روز', weekly: 'هر هفته', monthly: 'هر ماه' }[t.rep] : '');
  }
  function taskRow(t) {
    var late = !t.done && t.date < today;
    return '<div class="task' + (t.done ? ' done' : '') + (late ? ' late' : '') + '"><button class="item-tap" data-act="task-toggle" data-id="' + t.id + '" aria-pressed="' + !!t.done + '"><span class="check">' + IC.check + '</span>' +
      '<span class="grow"><span class="t" style="display:block;font-weight:600">' + esc(t.title) + '</span><span class="when">' + esc(whenText(t)) + '</span></span></button>' +
      '<button class="chev" data-act="task-edit" data-id="' + t.id + '" aria-label="ویرایش">' + IC.edit + '</button></div>';
  }
  function sortTasks(a, b) { var x = a.date + (a.time || '99:99'), y = b.date + (b.time || '99:99'); return x < y ? -1 : (x > y ? 1 : 0); }
  function dayTasksCard(key) {
    var list = tasks.filter(function (t) { return t.date === key; }).sort(sortTasks);
    if (!list.length) return '';
    return '<section class="card" style="padding-top:6px;padding-bottom:6px"><div class="row between" style="padding:8px 4px 0"><span class="bold">کارهای این روز</span><button class="chip accent" data-act="tasks-open">همه</button></div>' + list.map(taskRow).join('') + '</section>';
  }
  function homeTasksCard() {
    var list = tasks.filter(function (t) { return t.date === today; }).sort(sortTasks);
    var late = tasks.filter(function (t) { return !t.done && t.date < today; }).length;
    return '<section class="card" style="padding-top:12px;padding-bottom:6px"><div class="row between"><span class="bold">کارهای امروز</span><div class="row gap-s">' +
      (late ? '<span class="chip warn">' + fa(late) + ' عقب‌افتاده</span>' : '') + '<button class="btn sm" data-act="task-add">' + IC.plus + 'کار جدید</button></div></div>' +
      (list.length ? '<div>' + list.map(taskRow).join('') + '</div>' : '<p class="small muted" style="padding:10px 2px 8px">برای امروز کاری ثبت نشده است.</p>') +
      '<div style="padding:4px 0 8px"><button class="btn sm ghost block" data-act="tasks-open">همهٔ کارهای آینده</button></div></section>';
  }
  function notifBanner() {
    if (isNative) return '<div class="banner"><div class="grow small">یادآورها با زمان‌بندی دقیق ارسال می‌شوند، حتی وقتی برنامه بسته است.</div></div>';
    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    if (perm === 'granted') return '<div class="banner warn"><div class="grow small">اعلان فعال است. در نسخهٔ وب، اعلان فقط وقتی می‌آید که برنامه باز یا در پس‌زمینه باشد.</div></div>';
    if (perm === 'denied') return '<div class="banner warn"><div class="grow small">اجازهٔ اعلان در مرورگر بسته است؛ یادآور فقط داخل برنامه نشان داده می‌شود. از تنظیمات مرورگر می‌توانی باز کنی.</div></div>';
    if (perm === 'unsupported') return '<div class="banner warn"><div class="grow small">این مرورگر اعلان ندارد؛ یادآور فقط داخل برنامه نشان داده می‌شود.</div></div>';
    return '<div class="banner"><div class="grow small">برای دریافت اعلان یادآور باید اجازه بدهی.</div><button class="btn sm primary" data-act="notif-ask">فعال‌سازی</button></div>';
  }
  function tasksView() {
    var over = tasks.filter(function (t) { return !t.done && t.date < today; }).sort(sortTasks);
    var tod = tasks.filter(function (t) { return !t.done && t.date === today; }).sort(sortTasks);
    var up = tasks.filter(function (t) { return !t.done && t.date > today; }).sort(sortTasks);
    var done = tasks.filter(function (t) { return t.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); }).slice(0, 15);
    function block(title, list, extra) {
      return list.length ? '<h3 class="h3 mt-l">' + title + ' (' + fa(list.length) + ')</h3><section class="card" style="padding-top:4px;padding-bottom:4px">' + list.map(function (t) {
        return taskRow(t) + (extra ? '<div style="padding:0 4px 8px"><button class="btn sm" data-act="task-today" data-id="' + t.id + '">انتقال به امروز</button></div>' : '');
      }).join('') + '</section>' : '';
    }
    var body = block('عقب‌افتاده', over, true) + block('امروز', tod) + block('پیش رو', up) + block('انجام‌شده', done);
    if (!body) body = '<div class="card"><div class="empty-state">' + IC.bell + '<br>هنوز کاری ثبت نکرده‌ای.<br>برای هر تاریخ و ساعت یک کار بساز تا در همان روز یادآوری شود.</div></div>';
    return '<div class="row" style="margin-top:8px"><button class="icon-btn" data-act="plan-back" aria-label="بازگشت">' + IC.chevR + '</button><h1 class="h1">کارهای آینده</h1></div>' +
      '<p class="small muted">این کارها فقط یادآورند: تیک می‌خورند ولی درصد پیشرفت روز را کم یا زیاد نمی‌کنند.</p>' + notifBanner() +
      '<button class="btn primary block mt" data-act="task-add">' + IC.plus + 'کار جدید</button>' + body;
  }
  function openTaskSheet(id) {
    var t = id ? tasks.filter(function (x) { return x.id === id; })[0] : null;
    if (id && !t) return;
    var k = t ? t.date : today, j = L.jalaliOf(k), tj = L.jalaliOf(today), yo = '', mo = '', dop = '', i;
    var y0 = Math.min(tj.y, j.y);
    for (i = y0; i <= tj.y + 3; i++) yo += '<option value="' + i + '"' + (i === j.y ? ' selected' : '') + '>' + fa(i) + '</option>';
    for (i = 1; i <= 12; i++) mo += '<option value="' + i + '"' + (i === j.m ? ' selected' : '') + '>' + J.MONTHS[i - 1] + '</option>';
    for (i = 1; i <= 31; i++) dop += '<option value="' + i + '"' + (i === j.d ? ' selected' : '') + '>' + fa(i) + '</option>';
    tsheet = { id: id };
    UI.openSheet('<h3 class="h2">' + (t ? 'ویرایش کار' : 'کار جدید') + '</h3>' +
      '<label class="field"><span>عنوان</span><input type="text" id="tk-t" maxlength="100" value="' + esc(t ? t.title : '') + '" placeholder="مثلاً وقت دکتر، تحویل پروژه…" autofocus></label>' +
      '<div class="field"><span>تاریخ</span><div class="row wrap" style="margin-bottom:8px"><button class="chip" data-act="task-quick" data-v="0">امروز</button><button class="chip" data-act="task-quick" data-v="1">فردا</button><button class="chip" data-act="task-quick" data-v="7">یک هفته بعد</button></div>' +
      '<div class="jump"><select id="tk-d" aria-label="روز">' + dop + '</select><select id="tk-m" aria-label="ماه">' + mo + '</select><select id="tk-y" aria-label="سال">' + yo + '</select></div></div>' +
      '<label class="field"><span>ساعت یادآور (اختیاری)</span><input type="time" id="tk-time" value="' + esc(t ? t.time || '' : '') + '"></label>' +
      '<label class="field"><span>تکرار</span><select id="tk-rep">' + opts([['', 'بدون تکرار'], ['daily', 'هر روز'], ['weekly', 'هر هفته'], ['monthly', 'هر ماه (همین روز شمسی)']], t ? t.rep || '' : '') + '</select></label>' +
      '<div class="row mt"><button class="btn primary grow" data-act="task-save">ذخیره</button>' + (t ? '<button class="btn danger" data-act="task-del">' + IC.trash + 'حذف</button>' : '') + '</div>');
  }


  /* ====================== ثبت ست‌ها (ورزش) ====================== */
  function setsBlock(day, sec, it, e, ro) {
    if (sec !== 'workout') return '';
    var sets = (e && e.sets) || [], pr = '';
    var es = L.exerciseStats(mapOf())[it.t.trim()];
    if (es && es.length) {
      var mr = 0, mw = 0;
      es.forEach(function (x) { if (x.maxReps > mr) mr = x.maxReps; if (x.maxWeight > mw) mw = x.maxWeight; });
      pr = '<div class="pr">رکورد شخصی: ' + fa(mr) + ' تکرار' + (mw > 0 ? ' · ' + fa(mw) + ' کیلو' : '') + '</div>';
    }
    if (ro) return pr;
    var rows = sets.map(function (x, i) {
      return '<div class="srow2"><span class="n">' + fa(i + 1) + '</span>' +
        '<input type="number" inputmode="numeric" min="0" value="' + (x.r || '') + '" data-ch="set" data-f="r" data-i="' + i + '" data-id="' + it.id + '" aria-label="تکرار ست ' + (i + 1) + '">' +
        '<input type="number" inputmode="decimal" min="0" step="0.5" value="' + (x.w || '') + '" data-ch="set" data-f="w" data-i="' + i + '" data-id="' + it.id + '" aria-label="وزنه ست ' + (i + 1) + '">' +
        '<button class="icon-btn" data-act="set-del" data-i="' + i + '" data-id="' + it.id + '" aria-label="حذف ست">' + IC.x + '</button></div>';
    }).join('');
    return '<div class="sets"><div class="row between"><span class="small bold">ثبت ست‌ها</span><button class="btn sm" data-act="set-add" data-id="' + it.id + '" data-d="' + esc(it.d || '') + '">' + IC.plus + (sets.length ? 'ست' : 'شروع ثبت') + '</button></div>' +
      (sets.length ? '<div class="hd mt-s"><span></span><span>تکرار</span><span>وزنه (کیلو، اختیاری)</span><span></span></div>' + rows : '<p class="xs muted mt-s">تکرار و وزنهٔ هر ست را بنویس تا پیشرفتت در آمار نمایش داده شود.</p>') + pr + '</div>';
  }
  function faToEn(str) { return String(str).replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); }); }

  /* ====================== شمارنده‌ها (آب، خواب، وزن …) ====================== */
  var TRACKER_TPL = [
    { name: 'آب', unit: 'لیوان', kind: 'sum', goal: 8, step: 1 },
    { name: 'خواب', unit: 'ساعت', kind: 'last', goal: 8, step: 0.5 },
    { name: 'وزن بدن', unit: 'کیلوگرم', kind: 'last', goal: 0, step: 0.1 },
    { name: 'قدم', unit: 'قدم', kind: 'sum', goal: 8000, step: 500 }
  ];
  function activeTrackers() { return trackers.filter(function (t) { return !t.archived; }); }
  function saveTrackers() { S.setMeta('trackers', trackers); }
  function lastKnown(t, key) {
    var map = mapOf();
    for (var i = 1; i <= 60; i++) { var d = map.get(L.addDays(key, -i)); if (d && d.tr && typeof d.tr[t.id] === 'number') return d.tr[t.id]; }
    return null;
  }
  function trackerRow(t, key, ro) {
    var day = getDay(key), v = L.trackerVal(day, t), has = v != null;
    var bar = t.goal > 0 && t.kind === 'sum' ? '<div class="bar"><i style="width:' + Math.min(100, Math.round((v || 0) / t.goal * 100)) + '%"></i></div>' : '';
    return '<div class="tracker"><div class="row between"><div><div class="small muted bold">' + esc(t.name) + (t.goal > 0 ? ' <span class="xs">(هدف ' + L.fmtNum(t.goal) + ')</span>' : '') + '</div>' +
      '<div class="tv">' + (has ? L.fmtNum(v) : '—') + '<small>' + esc(t.unit) + '</small></div></div>' +
      (ro ? '' : '<div class="stepper"><button data-act="tr-dec" data-id="' + t.id + '" data-key="' + key + '" aria-label="کم کن">−</button><button class="num" data-act="tr-set" data-id="' + t.id + '" data-key="' + key + '">ثبت عدد</button><button data-act="tr-inc" data-id="' + t.id + '" data-key="' + key + '" aria-label="زیاد کن">+</button></div>') + '</div>' + bar + '</div>';
  }
  function trackersCard(key, ro) {
    var list = activeTrackers();
    if (!list.length) return '';
    return '<section class="card" style="padding-top:8px;padding-bottom:8px"><div class="row between" style="padding:4px 0"><span class="bold">پیگیری‌ها</span><span class="xs muted">روی درصد روز اثر ندارد</span></div>' + list.map(function (t) { return trackerRow(t, key, ro); }).join('') + '</section>';
  }
  function trackersSettingsCard() {
    var rows = activeTrackers().map(function (t) {
      return '<div class="srow"><span class="grow"><b>' + esc(t.name) + '</b> <span class="xs muted">(' + esc(t.unit) + ' · ' + (t.kind === 'sum' ? 'جمع روزانه' : 'آخرین مقدار') + ')</span></span><button class="btn sm" data-act="trk-edit" data-id="' + t.id + '">' + IC.edit + 'ویرایش</button></div>';
    }).join('');
    var tpl = TRACKER_TPL.map(function (x, i) {
      return activeTrackers().some(function (t) { return t.name === x.name; }) ? '' : '<button class="chip" data-act="trk-tpl" data-i="' + i + '">+ ' + x.name + '</button>';
    }).join('');
    return '<section class="card"><div class="row between"><h2 class="h2">شمارنده‌ها</h2><button class="btn sm primary" data-act="trk-new">' + IC.plus + 'جدید</button></div>' +
      '<p class="small muted mt-s">مقدارهای عددی روزانه مثل آب، خواب یا وزن را ثبت کن و روندشان را در آمار ببین. این‌ها روی درصد پیشرفت اثری ندارند.</p>' +
      (tpl ? '<div class="row wrap mt-s">' + tpl + '</div>' : '') + '<div class="mt-s">' + rows + '</div></section>';
  }
  function openTrackerSheet(id) {
    var t = id ? trackers.filter(function (x) { return x.id === id; })[0] : null;
    tksheet = { id: id };
    UI.openSheet('<h3 class="h2">' + (t ? 'ویرایش شمارنده' : 'شمارندهٔ جدید') + '</h3>' +
      '<label class="field"><span>نام</span><input type="text" id="tk-name" maxlength="24" value="' + esc(t ? t.name : '') + '" placeholder="مثلاً آب" autofocus></label>' +
      '<label class="field"><span>واحد</span><input type="text" id="tk-unit" maxlength="14" value="' + esc(t ? t.unit : '') + '" placeholder="مثلاً لیوان"></label>' +
      '<div class="field"><span>نوع ثبت</span>' + scopeRadiosTracker(t ? t.kind : 'sum') + '</div>' +
      '<div class="row"><label class="field grow"><span>هدف روزانه (اختیاری)</span><input type="number" step="any" inputmode="decimal" id="tk-goal" value="' + (t && t.goal ? t.goal : '') + '" style="direction:ltr;text-align:center"></label>' +
      '<label class="field grow"><span>گام دکمه‌های + و −</span><input type="number" step="any" inputmode="decimal" id="tk-step" value="' + (t ? t.step : 1) + '" style="direction:ltr;text-align:center"></label></div>' +
      '<div class="row mt"><button class="btn primary grow" data-act="trk-save">ذخیره</button>' + (t ? '<button class="btn danger" data-act="trk-archive">حذف</button>' : '') + '</div>' +
      (t ? '<p class="xs muted mt-s">حذف فقط شمارنده را از صفحه برمی‌دارد؛ مقدارهای ثبت‌شدهٔ قبلی در روزها می‌ماند.</p>' : ''));
  }
  function scopeRadiosTracker(kind) {
    return '<label class="radio-row' + (kind === 'sum' ? ' sel' : '') + '"><input type="radio" name="tkkind" value="sum"' + (kind === 'sum' ? ' checked' : '') + '><span><b>جمع روزانه</b><br><span class="xs muted">مثل آب یا قدم: با هر بار ثبت اضافه می‌شود</span></span></label>' +
      '<label class="radio-row' + (kind === 'last' ? ' sel' : '') + '"><input type="radio" name="tkkind" value="last"' + (kind === 'last' ? ' checked' : '') + '><span><b>آخرین مقدار</b><br><span class="xs muted">مثل وزن یا خواب: هر روز یک عدد</span></span></label>';
  }
  function openNumSheet(id, key) {
    var t = trackers.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var v = L.trackerVal(getDay(key), t);
    trnum = { id: id, key: key };
    UI.openSheet('<h3 class="h2">' + esc(t.name) + '</h3><label class="field"><span>مقدار (' + esc(t.unit) + ')</span><input type="number" step="any" inputmode="decimal" id="tr-val" value="' + (v != null ? v : '') + '" style="direction:ltr;text-align:center;font-size:20px" autofocus></label>' +
      '<div class="row mt"><button class="btn primary grow" data-act="tr-save">ذخیره</button><button class="btn" data-act="tr-clear">پاک‌کردن مقدار</button></div>');
  }
  function stepTracker(el, dir) {
    var key = el.getAttribute('data-key'), t = trackers.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
    if (!t) return;
    if (key > today) { UI.toast('این روز هنوز نرسیده است'); return; }
    var day = getDay(key), cur = L.trackerVal(day, t);
    if (cur == null) { cur = lastKnown(t, key); if (cur == null) cur = 0; }
    var nv = Math.max(0, Math.round((cur + dir * (t.step || 1)) * 100) / 100);
    mutate(day, function (d) { d.tr = d.tr || {}; d.tr[t.id] = nv; });
    render();
  }

  /* ====================== مرور هفته ====================== */
  function reviewView() {
    var start = state.rvKey || (L.weekdayIdx(today) === 0 ? L.addDays(today, -7) : L.weekStart(today));
    var map = mapOf(), wr = L.computeWeekReview(map, start, { threshold: settings.threshold, today: today });
    var canNext = L.addDays(start, 7) <= today;
    var head = '<div class="daynav"><button class="nbtn" data-act="rv-prev" aria-label="هفتهٔ قبل">' + IC.chevR + '</button><div class="mid"><div class="j">' + L.fmtJalali(start, false) + ' تا ' + L.fmtJalali(wr.end, false) + '</div><div class="g">هفتهٔ شنبه تا جمعه</div></div>' +
      '<button class="nbtn" data-act="rv-next" aria-label="هفتهٔ بعد"' + (canNext ? '' : ' disabled') + '>' + IC.chevL + '</button></div>';
    var delta = (wr.avg != null && wr.prevAvg != null) ? wr.avg - wr.prevAvg : null;
    var cols = wr.days.map(function (d, i) {
      var h = d.pct == null ? 4 : Math.max(6, Math.round(d.pct * 0.8));
      return '<div class="col"><span>' + (d.off ? 'م' : (d.pct == null ? '' : fa(d.pct))) + '</span><i class="' + (d.pct == null ? '' : (d.pct >= settings.threshold ? 'ok' : 'mid')) + '" style="height:' + h + 'px"></i><span>' + J.WEEKDAYS_SHORT[i] + '</span></div>';
    }).join('');
    var secs = wr.secAvg.map(function (x) { return '<div class="rep-sec" style="--c:' + colV(x.key) + '"><span>' + esc(x.name) + '</span><div class="bar"><i style="width:' + x.avg + '%"></i></div><b>' + fa(x.avg) + '٪</b></div>'; }).join('');
    var tr = activeTrackers().map(function (t) {
      var vals = [];
      for (var i = 0; i < 7; i++) { var d = map.get(L.addDays(start, i)); var v = d && d.tr && typeof d.tr[t.id] === 'number' ? d.tr[t.id] : null; if (v != null) vals.push(v); }
      if (!vals.length) return '';
      var tot = vals.reduce(function (a, b) { return a + b; }, 0);
      return '<p class="small mt-s"><b>' + esc(t.name) + ':</b> ' + (t.kind === 'sum' ? 'مجموع ' + L.fmtNum(tot) + ' ' + esc(t.unit) + ' · میانگین روزانه ' + L.fmtNum(tot / vals.length) : 'میانگین ' + L.fmtNum(tot / vals.length) + ' ' + esc(t.unit)) + '</p>';
    }).join('');
    var tdone = tasks.filter(function (t) { return t.done && t.doneAt && L.keyFromDate(new Date(t.doneAt)) >= start && L.keyFromDate(new Date(t.doneAt)) <= wr.end; }).length;
    return '<div class="row" style="margin-top:8px"><button class="icon-btn" data-act="plan-back" aria-label="بازگشت">' + IC.chevR + '</button><h1 class="h1">مرور هفته</h1></div>' + head +
      '<section class="card"><div class="row between"><div><div style="font-size:34px;font-weight:800;line-height:1.3">' + (wr.avg != null ? fa(wr.avg) + '٪' : '—') + '</div><div class="small muted">میانگین عملکرد هفته</div></div>' +
      (delta != null ? '<span class="chip ' + (delta >= 0 ? 'accent' : 'warn') + '">' + (delta >= 0 ? '+' : '−') + fa(Math.abs(delta)) + ' نسبت به هفتهٔ قبل</span>' : '') + '</div><div class="rv-days">' + cols + '</div></section>' +
      '<div class="kpis"><div class="kpi"><b>' + fa(wr.recorded) + '</b><span>روز ثبت‌شده</span></div><div class="kpi"><b>' + fa(wr.adherent) + '</b><span>روز پایبند</span></div><div class="kpi"><b>' + fa(wr.journalCount) + '</b><span>یادداشت ژورنال</span></div>' +
      '<div class="kpi"><b>' + (wr.moodAvg != null ? fa(wr.moodAvg) : '—') + '</b><span>میانگین حال</span></div><div class="kpi"><b>' + fa(wr.offDays) + '</b><span>روز مرخصی</span></div><div class="kpi"><b>' + fa(tdone) + '</b><span>کار انجام‌شده</span></div></div>' +
      (secs ? '<section class="card"><h2 class="h2">بخش‌ها در این هفته</h2><div class="mt-s">' + secs + '</div></section>' : '') +
      (wr.best ? '<section class="card"><h2 class="h2">بهترین و ضعیف‌ترین روز</h2><p class="small mt-s">بهترین: ' + wdName(wr.best.key) + ' (' + fa(wr.best.pct) + '٪)</p><p class="small">ضعیف‌ترین: ' + wdName(wr.worst.key) + ' (' + fa(wr.worst.pct) + '٪)</p>' + tr + '</section>' : (tr ? '<section class="card">' + tr + '</section>' : '')) +
      '<section class="card"><h2 class="h2">پیشنهادها برای هفتهٔ بعد</h2><ul class="rep-list">' + wr.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>' +
      '<button class="btn primary block mt" data-act="analyze-week" data-key="' + start + '">' + IC.spark + 'تحلیل این هفته با Claude</button>';
  }

  /* ====================== پیشرفت ورزش و نمودار شمارنده‌ها (آمار) ====================== */
  function exerciseCard(map) {
    var es = L.exerciseStats(map), names = Object.keys(es);
    if (!names.length) return '';
    if (!state.exName || !es[state.exName]) state.exName = names[0];
    var arr = es[state.exName].slice(-20), m = state.exMetric || 'maxReps';
    if (m === 'maxWeight' && !arr.some(function (x) { return x.maxWeight > 0; })) m = 'maxReps';
    var items = arr.map(function (x) { return { key: x.date, label: shortDate(x.date), v: x[m] }; });
    var first = items[0].v, last = items[items.length - 1].v, d = Math.round((last - first) * 10) / 10;
    var lab = { maxReps: 'بیشترین تکرار', maxWeight: 'بیشترین وزنه', volume: 'حجم کل' };
    var sel = '<select data-ch="ex-name" aria-label="حرکت">' + names.map(function (n) { return '<option' + (n === state.exName ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
    var seg = ['maxReps', 'maxWeight', 'volume'].map(function (k) { return '<button data-act="ex-metric" data-v="' + k + '" aria-pressed="' + (m === k) + '">' + lab[k] + '</button>'; }).join('');
    return '<section class="card"><h2 class="h2">پیشرفت ورزش</h2><div class="mt-s">' + sel + '</div><div class="seg mt-s">' + seg + '</div>' +
      UI.valueChart(items, { label: 'پیشرفت ' + state.exName, zero: m === 'volume' }) +
      '<p class="small muted mt-s">' + fa(items.length) + ' جلسهٔ ثبت‌شده' + (items.length > 1 ? ' · تغییر از اولین تا آخرین: ' + (d >= 0 ? '+' : '−') + fa(Math.abs(d)) : '') + '</p></section>';
  }
  function trackerStatsCards(map) {
    return activeTrackers().map(function (t) {
      var ser = L.trackerSeries(map, t, today, 30), vals = ser.filter(function (x) { return x.v != null; }).map(function (x) { return x.v; });
      if (!vals.length) return '';
      var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      var items = ser.map(function (x) { return { key: x.key, v: x.v, label: fa(L.jalaliOf(x.key).d) }; });
      return '<section class="card"><div class="row between"><h2 class="h2">' + esc(t.name) + '</h2><span class="chip">میانگین ' + L.fmtNum(avg) + ' ' + esc(t.unit) + '</span></div>' +
        UI.valueChart(items, { goal: t.goal > 0 ? t.goal : null, zero: t.kind === 'sum', label: 'روند ' + t.name }) +
        '<p class="xs muted mt-s">کمترین ' + L.fmtNum(Math.min.apply(null, vals)) + ' · بیشترین ' + L.fmtNum(Math.max.apply(null, vals)) + ' · ' + fa(vals.length) + ' روز ثبت‌شده در ۳۰ روز اخیر</p></section>';
    }).join('');
  }

  /* ====================== استایل و قفل ====================== */
  var ACCENTS = [['teal', '#1e8e78', 'سبزآبی'], ['blue', '#2563c9', 'آبی'], ['violet', '#7c4dd0', 'بنفش'], ['rose', '#c4385f', 'سرخابی'], ['amber', '#b9740f', 'کهربایی'], ['slate', '#4c5f73', 'خاکستری']];
  function applyStyle() {
    var r = document.documentElement, st = settings.style || {};
    var set = function (n, v) { if (v) r.setAttribute(n, v); else r.removeAttribute(n); };
    set('data-accent', st.accent && st.accent !== 'teal' ? st.accent : '');
    set('data-fs', st.fs && st.fs !== 'm' ? st.fs : '');
    set('data-dense', st.dense ? '1' : '');
    set('data-round', st.round === 0 ? '0' : '');
    try { localStorage.setItem('lu:style', JSON.stringify(st)); } catch (e) { /* ignore */ }
  }
  function styleCard() {
    var st = settings.style;
    var dots = ACCENTS.map(function (a) { return '<button style="--ac:' + a[1] + '" data-act="st-accent" data-v="' + a[0] + '" aria-pressed="' + (st.accent === a[0]) + '" aria-label="' + a[2] + '"></button>'; }).join('');
    var fs = [['s', 'کوچک'], ['m', 'متوسط'], ['l', 'بزرگ'], ['xl', 'خیلی بزرگ']].map(function (x) { return '<button data-act="st-fs" data-v="' + x[0] + '" aria-pressed="' + (st.fs === x[0]) + '">' + x[1] + '</button>'; }).join('');
    return '<section class="card"><h2 class="h2">استایل و ظاهر</h2>' +
      '<div class="small muted bold mt-s">حالت</div><div class="seg mt-s"><button data-act="theme" data-v="auto" aria-pressed="' + (settings.theme === 'auto') + '">خودکار</button><button data-act="theme" data-v="light" aria-pressed="' + (settings.theme === 'light') + '">روشن</button><button data-act="theme" data-v="dark" aria-pressed="' + (settings.theme === 'dark') + '">تاریک</button></div>' +
      '<div class="small muted bold mt">رنگ اصلی</div><div class="acc-dots">' + dots + '</div>' +
      '<div class="small muted bold mt">اندازهٔ متن</div><div class="seg mt-s">' + fs + '</div>' +
      '<div class="set-row" style="margin-top:8px"><div class="lbl">نمایش فشرده<div class="xs muted">فاصله‌ها کمتر، جای بیشتر برای فعالیت‌ها</div></div><label class="sw"><input type="checkbox" data-ch="st-dense"' + (st.dense ? ' checked' : '') + ' aria-label="نمایش فشرده"></label></div>' +
      '<div class="set-row"><div class="lbl">گوشه‌های گرد<div class="xs muted">خاموش: گوشه‌های تیزتر</div></div><label class="sw"><input type="checkbox" data-ch="st-round"' + (st.round !== 0 ? ' checked' : '') + ' aria-label="گوشه‌های گرد"></label></div></section>';
  }

  var lockFail = 0, lockUntil = 0, hiddenAt = 0;
  function hexOf(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function cryptoOk() { return !!(window.crypto && crypto.subtle && window.TextEncoder); }
  function pinHash(pin, saltHex) {
    var salt = new Uint8Array(saltHex.match(/../g).map(function (h) { return parseInt(h, 16); }));
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' }, k, 256);
    }).then(hexOf);
  }
  function lockCfg() { return S.getMeta('lock', null); }
  // mode: unlock | verify | set
  function showLock(mode, done) {
    var old = document.getElementById('lock'); if (old) old.remove();
    var w = document.createElement('div'); w.id = 'lock'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    var entry = '', first = null, busy = false;
    var titles = { unlock: 'رمز برنامه را وارد کن', verify: 'رمز فعلی را وارد کن', set: 'یک رمز ۴ رقمی انتخاب کن' };
    var pad = '';
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (n) { pad += '<button data-k="' + n + '">' + n + '</button>'; });
    pad += (mode === 'unlock' ? '<button class="ghost" disabled></button>' : '<button class="ghost" data-k="cancel">انصراف</button>') + '<button data-k="0">0</button><button class="ghost" data-k="del" aria-label="پاک">⌫</button>';
    w.innerHTML = '<div class="lk-brand" dir="ltr">LEVEL UP</div><div class="lk-title"></div><div class="lk-sub"></div><div class="lk-dots" dir="ltr"><i></i><i></i><i></i><i></i></div><div class="lk-pad">' + pad + '</div>';
    document.body.appendChild(w);
    var tt = w.querySelector('.lk-title'), sub = w.querySelector('.lk-sub'), dots = w.querySelector('.lk-dots');
    var paint = function () { dots.querySelectorAll('i').forEach(function (d, i) { d.classList.toggle('on', i < entry.length); }); };
    var setTitle = function () { tt.textContent = mode === 'set' ? (first == null ? titles.set : 'رمز را دوباره وارد کن') : titles[mode]; };
    setTitle();
    var close = function (ok) { document.removeEventListener('keydown', onKey); w.remove(); if (done) done(ok); };
    var err = function (msg) { sub.textContent = msg; dots.classList.add('err'); setTimeout(function () { dots.classList.remove('err'); entry = ''; paint(); busy = false; }, 350); };
    var submit = function () {
      if (mode === 'set') {
        if (first == null) { first = entry; entry = ''; busy = false; paint(); setTitle(); sub.textContent = ''; return; }
        if (entry !== first) { first = null; setTitle(); err('رمزها یکسان نبود؛ دوباره شروع کن'); return; }
        var salt = hexOf(crypto.getRandomValues(new Uint8Array(16)).buffer);
        pinHash(entry, salt).then(function (h) { S.setMeta('lock', { salt: salt, hash: h, timeout: (lockCfg() || {}).timeout || 0 }); close(true); });
        return;
      }
      if (Date.now() < lockUntil) { err('چند ثانیه صبر کن و دوباره امتحان کن'); return; }
      var cfg = lockCfg();
      pinHash(entry, cfg.salt).then(function (h) {
        if (h === cfg.hash) { lockFail = 0; close(true); return; }
        lockFail++;
        if (lockFail >= 5) { lockUntil = Date.now() + 30000; lockFail = 0; err('۵ بار اشتباه؛ ۳۰ ثانیه صبر کن'); } else err('رمز اشتباه است');
      });
    };
    var press = function (k) {
      if (busy) return;
      if (k === 'cancel') { close(false); return; }
      if (k === 'del') { entry = entry.slice(0, -1); paint(); return; }
      if (entry.length >= 4) return;
      entry += k; paint(); sub.textContent = '';
      if (entry.length === 4) { busy = true; setTimeout(submit, 120); }
    };
    var onKey = function (e) { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    document.addEventListener('keydown', onKey);
    w.addEventListener('click', function (e) { var b = e.target.closest('[data-k]'); if (b) press(b.getAttribute('data-k')); });
    if (mode === 'set') sub.textContent = 'اگر رمز را فراموش کنی فقط با پاک‌کردن حافظهٔ برنامه می‌توانی وارد شوی';
  }
  function lockCard() {
    var cfg = lockCfg();
    return '<section class="card"><div class="row between"><h2 class="h2">قفل برنامه</h2><label class="sw"><input type="checkbox" data-ch="lock-toggle"' + (cfg ? ' checked' : '') + ' aria-label="قفل برنامه"></label></div>' +
      '<p class="small muted mt-s">با رمز ۴ رقمی، ژورنال و اطلاعاتت از دید دیگران پنهان می‌ماند. توجه: رمز فراموش‌شده بازیابی نمی‌شود و داده‌ها رمزنگاری نمی‌شوند؛ این قفل فقط جلوی باز کردن برنامه را می‌گیرد. پشتیبان بگیر.</p>' +
      (cfg ? '<div class="set-row"><div class="lbl">قفل‌شدن دوباره</div><select data-ch="lock-timeout">' + opts([[0, 'بلافاصله'], [60, 'بعد از ۱ دقیقه'], [300, 'بعد از ۵ دقیقه'], [1800, 'بعد از ۳۰ دقیقه']], cfg.timeout || 0) + '</select></div><button class="btn block mt" data-act="lock-change">تغییر رمز</button>' : '') + '</section>';
  }
  function openOffSheet(key) {
    var cur = getDay(key).off || '';
    UI.openSheet('<h3 class="h2">وضعیت این روز</h3><p class="small muted mt-s">روزی که مرخصی، بیماری یا سفر علامت بخورد از میانگین، آمار و زنجیره کنار گذاشته می‌شود و زنجیره‌ات نمی‌شکند.</p>' +
      '<div class="opt-grid">' + ['rest', 'sick', 'trip'].map(function (k) { return '<button data-act="off-set" data-v="' + k + '" data-key="' + key + '" aria-pressed="' + (cur === k) + '">' + L.OFF_TYPES[k] + '</button>'; }).join('') + '</div>' +
      (cur ? '<button class="btn block mt" data-act="off-set" data-v="" data-key="' + key + '">برداشتن علامت</button>' : ''));
  }

  /* ====================== مدیریت بخش‌ها ====================== */
  function sectionsCard() {
    var act = L.SECTIONS.filter(function (x) { return !x.archived; }), arch = L.SECTIONS.filter(function (x) { return x.archived; });
    var rows = act.map(function (x) {
      return '<div class="srow"><span class="dot" style="--c:' + colV(x.key) + '"></span><span class="grow bold">' + esc(x.name) + '</span>' +
        (x.builtin ? '<span class="chip">ثابت</span>' : '<button class="btn sm" data-act="sec-edit" data-key="' + x.key + '">' + IC.edit + 'ویرایش</button>') + '</div>';
    }).join('');
    var ar = arch.length ? '<h3 class="h3 mt">بایگانی‌شده</h3>' + arch.map(function (x) {
      return '<div class="srow"><span class="dot" style="--c:' + colV(x.key) + ';opacity:.5"></span><span class="grow muted">' + esc(x.name) + '</span><button class="btn sm" data-act="sec-restore" data-key="' + x.key + '">بازگردانی</button></div>';
    }).join('') : '';
    return '<section class="card"><div class="row between"><h2 class="h2">بخش‌ها</h2><button class="btn sm primary" data-act="sec-new">' + IC.plus + 'بخش جدید</button></div>' +
      '<p class="small muted mt-s">بخش تازه بساز (مثلاً مطالعه یا تغذیه) و برایش فعالیت تعریف کن. هر بخش درصد، رنگ و جای خودش را در داشبورد و آمار دارد.</p><div class="mt-s">' + rows + '</div>' + ar + '</section>';
  }
  function openSectionSheet(key) {
    var x = key ? secOf(key) : null;
    ssheet = { key: key };
    var pal = x ? (x.pal | 0) : (L.SECTIONS.filter(function (y) { return !y.builtin; }).length % 8), sw = '';
    for (var i = 0; i < 8; i++) sw += '<label><input type="radio" name="spal" value="' + i + '"' + (i === pal ? ' checked' : '') + ' aria-label="رنگ ' + fa(i + 1) + '"><span style="--c:var(--p' + i + ')"></span></label>';
    UI.openSheet('<h3 class="h2">' + (x ? 'ویرایش بخش' : 'بخش جدید') + '</h3>' +
      '<label class="field"><span>نام بخش</span><input type="text" id="sc-name" maxlength="24" value="' + esc(x ? x.name : '') + '" placeholder="مثلاً مطالعه" autofocus></label>' +
      '<div class="field"><span>رنگ</span><div class="swatches">' + sw + '</div></div>' +
      '<div class="row mt"><button class="btn primary grow" data-act="sec-save">ذخیره</button>' + (x ? '<button class="btn danger" data-act="sec-archive">بایگانی</button>' : '') + '</div>' +
      (x ? '<p class="xs muted mt-s">بایگانی یعنی بخش از روزهای جدید حذف می‌شود، ولی سوابق و درصد روزهای گذشته دست‌نخورده می‌ماند. هر وقت خواستی بازگردانی می‌کنی.</p>' : ''));
  }

  /* ====================== ژورنال ====================== */
  var JTPL = ['امروز از چه چیزی راضی بودم؟', 'چه چیزی سخت بود؟', 'امروز چه یاد گرفتم؟', 'برای چه چیزی سپاسگزارم؟', 'فردا مهم‌ترین کارم چیست؟'];
  function jEff() { return state.jKey || today; }
  function journalView() {
    var key = jEff(), day = getDay(key), c = L.calcDay(day), g = key.split('-'), wd = L.weekdayIdx(key);
    var canPrev = key > L.addDays(today, -3650), canNext = key < today;
    var head = '<div class="daynav"><button class="nbtn" data-act="j-prev" aria-label="روز قبل"' + (canPrev ? '' : ' disabled') + '>' + IC.chevR + '</button>' +
      '<div class="mid"><div class="j">' + J.WEEKDAYS[wd] + '، ' + L.fmtJalali(key) + '</div><div class="g ltr">' + (+g[2]) + ' ' + J.G_MONTHS[+g[1] - 1] + ' ' + g[0] + '</div></div>' +
      '<button class="nbtn" data-act="j-next" aria-label="روز بعد"' + (canNext ? '' : ' disabled') + '>' + IC.chevL + '</button></div>' +
      '<div class="row" style="justify-content:center;margin-top:4px"><button class="chip" data-act="jump-open" data-target="journal">پرش به تاریخ</button>' + (key !== today ? '<button class="chip accent" data-act="j-today">برگشت به امروز</button>' : '') + '</div>';
    var q = state.jSearch.trim();
    var search = '<label class="field"><span>جستجو در ژورنال همهٔ روزها</span><input type="search" data-in="jsearch" value="' + esc(state.jSearch) + '" placeholder="یک کلمه یا عبارت…"></label>';
    if (q) {
      var qq = q.toLowerCase(), hits = [];
      S.allDays().forEach(function (d) {
        L.journalList(d).forEach(function (e) { if (e.text.toLowerCase().indexOf(qq) >= 0) hits.push({ date: d.date, e: e }); });
      });
      hits.sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
      return '<h1 class="h1" style="margin-top:8px">ژورنال</h1>' + search + '<h3 class="h3 mt-l">نتایج (' + fa(hits.length) + ')</h3><div class="hlist">' +
        (hits.length ? hits.map(function (h) {
          return '<button class="hitem" data-act="j-open" data-key="' + h.date + '"><span class="grow"><span class="ln" style="display:block">' + wdName(h.date) + '، ' + L.fmtJalali(h.date) + (h.e.t ? ' · ' + fa(h.e.t) : '') + '</span><span class="snip" style="display:block">' + esc(h.e.text.replace(/\s+/g, ' ')) + '</span></span></button>';
        }).join('') : '<div class="empty-state">چیزی با این عبارت پیدا نشد.</div>') + '</div>';
    }
    var list = L.journalList(day);
    var entries = list.length ? list.map(function (e) {
      return '<div class="jentry"><div class="row between"><span class="jt">' + (e.t ? fa(e.t) : 'بدون ساعت') + '</span>' +
        (e.id === 'legacy' ? '' : '<button class="btn sm ghost" data-act="j-edit" data-id="' + e.id + '">' + IC.edit + 'ویرایش</button>') + '</div><div class="jx">' + esc(e.text) + '</div></div>';
    }).join('') : '<div class="empty-state">' + IC.note + '<br>برای این روز هنوز چیزی ننوشته‌ای.</div>';
    var ws = L.weekStart(key);
    return '<h1 class="h1" style="margin-top:8px">ژورنال</h1>' + head +
      '<section class="card"><div class="tpl">' + JTPL.map(function (q, i) { return '<button class="chip" data-act="j-tpl" data-i="' + i + '">' + esc(q) + '</button>'; }).join('') + '</div><label class="field" style="margin-top:6px"><span>چه اتفاقی افتاد؟</span><textarea id="j-new" data-in="jdraft" placeholder="اتفاقات، کارهای خارج از برنامه، احساسات، نکته‌ها…" style="min-height:110px">' + esc(state.jDraft) + '</textarea></label>' +
      '<div class="row mt"><input type="time" id="j-time" value="' + (key === today ? L.nowHM() : '') + '" style="width:130px" aria-label="ساعت"><button class="btn primary grow" data-act="j-add">' + IC.plus + 'ثبت در ژورنال</button></div></section>' +
      '<section class="card" style="padding-top:6px;padding-bottom:6px">' + entries + '</section>' +
      '<section class="card"><div class="row between"><span class="bold">عملکرد این روز</span><span class="chip accent">' + fa(c.pct) + '٪ · ' + fa(c.done) + ' از ' + fa(c.total) + '</span></div>' +
      '<button class="btn block mt" data-act="j-open-day" data-key="' + key + '">' + IC.day + 'دیدن برنامهٔ همین روز</button></section>' +
      '<section class="card"><h2 class="h2">تحلیل با Claude</h2><p class="small muted mt-s">متن آماده می‌شود و تو آن را در چت Claude می‌چسبانی. برنامه چیزی را خودش نمی‌فرستد.</p>' +
      '<button class="btn primary block mt" data-act="analyze-day" data-key="' + key + '">' + IC.spark + 'تحلیل همین روز</button>' +
      '<button class="btn block mt" data-act="analyze-week" data-key="' + key + '">' + IC.spark + 'تحلیل هفتهٔ این روز <span class="xs muted">(' + L.fmtJalali(ws, false) + ' تا ' + L.fmtJalali(L.addDays(ws, 6), false) + ')</span></button></section>' +
      search;
  }
  function openTextSheet(title, hint, text) {
    UI.openSheet('<h3 class="h2">' + esc(title) + '</h3><p class="small muted mt-s">' + hint + '</p>' +
      '<textarea id="an-text" readonly style="min-height:240px;margin-top:10px;font-size:14px;line-height:1.8">' + esc(text) + '</textarea>' +
      '<div class="row mt"><button class="btn primary grow" data-act="an-copy">' + IC.copy + 'کپی متن</button><button class="btn grow" data-act="an-share">' + IC.share + 'ارسال…</button></div>');
  }
  function openJump(target) {
    jumpTarget = target;
    var k = target === 'journal' ? jEff() : effKey(), j = L.jalaliOf(k), tj = L.jalaliOf(today), yo = '', mo = '', dop = '', i;
    for (i = tj.y - 6; i <= tj.y; i++) yo += '<option value="' + i + '"' + (i === j.y ? ' selected' : '') + '>' + fa(i) + '</option>';
    for (i = 1; i <= 12; i++) mo += '<option value="' + i + '"' + (i === j.m ? ' selected' : '') + '>' + J.MONTHS[i - 1] + '</option>';
    for (i = 1; i <= 31; i++) dop += '<option value="' + i + '"' + (i === j.d ? ' selected' : '') + '>' + fa(i) + '</option>';
    UI.openSheet('<h3 class="h2">پرش به تاریخ</h3><p class="small muted mt-s">تاریخ شمسی را انتخاب کن تا اطلاعات همان روز باز شود.</p>' +
      '<div class="jump mt"><select id="jp-d" aria-label="روز">' + dop + '</select><select id="jp-m" aria-label="ماه">' + mo + '</select><select id="jp-y" aria-label="سال">' + yo + '</select></div>' +
      '<button class="btn primary block mt" data-act="jump-go">نمایش اطلاعات این روز</button>');
  }
  function openJournalEdit(key, id) {
    var e = (getDay(key).j || []).filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    jsheet = { key: key, id: id };
    UI.openSheet('<h3 class="h2">ویرایش یادداشت</h3><label class="field"><span>ساعت</span><input type="time" id="je-t" value="' + esc(e.t || '') + '"></label>' +
      '<label class="field"><span>متن</span><textarea id="je-x" style="min-height:140px" autofocus>' + esc(e.text) + '</textarea></label>' +
      '<div class="row mt"><button class="btn primary grow" data-act="j-save">ذخیره</button><button class="btn danger" data-act="j-del">' + IC.trash + 'حذف</button></div>');
  }
  function sortJ(d) { d.j.sort(function (a, b) { var x = a.t || '99:99', y = b.t || '99:99'; return x < y ? -1 : (x > y ? 1 : 0); }); }

  /* ====================== تنظیمات ====================== */
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join(''); }
  function moreView() {
    var r = settings.reminders;
    var rem = L.activeSections().map(function (s) {
      return '<div class="set-row"><div class="lbl"><span class="dot" style="--c:' + colV(s.key) + ';display:inline-block;margin-inline-end:8px"></span>' + s.name + '</div>' +
        '<input type="time" value="' + remItem(s.key).t + '" data-ch="rem-time" data-sec="' + s.key + '" aria-label="ساعت ' + s.name + '">' +
        '<label class="sw" title="یادآور"><input type="checkbox" data-ch="rem-on" data-sec="' + s.key + '"' + (remItem(s.key).on ? ' checked' : '') + ' aria-label="یادآور ' + s.name + '"></label></div>';
    }).join('');
    var lastExp = S.getMeta('lastExport', 0);
    var safety = S.getMeta('safety', null);
    var notifOk = ('Notification' in window) ? Notification.permission : 'unsupported';
    return '<h1 class="h1" style="margin-top:8px">تنظیمات</h1>' +
      styleCard() +
      '<section class="card"><h2 class="h2">هدف و پایبندی</h2>' +
      '<div class="set-row"><div class="lbl">روز پایبند از چند درصد<div class="xs muted">برای زنجیره و هدف هفتگی</div></div><select data-ch="threshold">' + opts([[50, '۵۰٪'], [60, '۶۰٪'], [70, '۷۰٪'], [80, '۸۰٪'], [90, '۹۰٪'], [100, '۱۰۰٪']], settings.threshold) + '</select></div>' +
      '<div class="set-row"><div class="lbl">هدف هفتگی<div class="xs muted">تعداد روزهای پایبند در هفته</div></div><select data-ch="goal">' + opts([[1, '۱ روز'], [2, '۲ روز'], [3, '۳ روز'], [4, '۴ روز'], [5, '۵ روز'], [6, '۶ روز'], [7, '۷ روز']], settings.weeklyGoal) + '</select></div>' +
      '<div class="set-row"><div class="lbl">شروع روز جدید<div class="xs muted">اگر شب‌ها دیر می‌خوابی، پوست شب را در همان روز ثبت کن</div></div><select data-ch="daystart">' + opts([[0, 'نیمه‌شب'], [1, '۰۱:۰۰'], [2, '۰۲:۰۰'], [3, '۰۳:۰۰'], [4, '۰۴:۰۰'], [5, '۰۵:۰۰']], settings.dayStart) + '</select></div>' +
      '<div class="set-row"><div class="lbl">ثبت خودکار ساعت پایان<div class="xs muted">با تیک‌زدن فعالیتِ امروز، ساعت همان لحظه ثبت می‌شود</div></div><label class="sw"><input type="checkbox" data-ch="autoend"' + (settings.autoEnd ? ' checked' : '') + ' aria-label="ثبت خودکار ساعت پایان"></label></div></section>' +
      sectionsCard() +
      trackersSettingsCard() +
      lockCard() +
      '<section class="card"><div class="row between"><h2 class="h2">ساعت بخش‌ها و یادآور</h2><label class="sw"><input type="checkbox" data-ch="rem-master"' + (r.on ? ' checked' : '') + ' aria-label="فعال‌سازی یادآور"></label></div>' +
      '<p class="small muted mt-s">ساعت هر بخش در برنامه نمایش داده می‌شود و بخش‌های عقب‌افتاده در خانه مشخص می‌شوند. اعلان یادآور فقط وقتی ارسال می‌شود که برنامه باز یا در پس‌زمینه باشد (محدودیت وب‌اپ‌ها در اندروید).' + (notifOk === 'denied' ? ' <b style="color:var(--warn)">اجازهٔ اعلان در مرورگر بسته است.</b>' : '') + '</p>' + rem + '</section>' +
      '<section class="card"><h2 class="h2">برنامهٔ هفتگی</h2><p class="small muted mt-s">فعالیت‌ها، توضیح‌ها و ترتیب هر روز را تغییر بده. تاریخچهٔ روزهای گذشته دست‌نخورده می‌ماند.</p><div class="row mt wrap"><button class="btn primary grow" data-act="open-plan">' + IC.edit + 'ویرایش برنامه</button><button class="btn danger" data-act="reset-plan">بازنشانی</button></div></section>' +
      '<section class="card" id="backup"><h2 class="h2">پشتیبان‌گیری و بازیابی</h2><p class="small muted mt-s">آخرین پشتیبان: ' + (lastExp ? L.fmtJalali(L.keyFromDate(new Date(lastExp))) + '، ' + fa(L.nowHM(lastExp)) : 'هنوز گرفته نشده') + '</p>' +
      '<div class="row mt wrap"><button class="btn primary grow" data-act="export">' + IC.download + 'دانلود پشتیبان</button><button class="btn grow" data-act="export-share">' + IC.share + 'اشتراک‌گذاری</button></div>' +
      '<div class="row mt"><button class="btn block" data-act="import">' + IC.upload + 'بازیابی از فایل پشتیبان</button></div>' +
      '<input type="file" id="importFile" accept=".json,application/json" class="hidden">' +
      (safety ? '<div class="banner mt"><div class="grow small">نسخهٔ ایمن خودکار (' + L.fmtJalali(L.keyFromDate(new Date(safety.at))) + '، ' + fa(L.nowHM(safety.at)) + ') قبل از آخرین بازیابی یا پاک‌سازی ساخته شده است.</div><button class="btn sm" data-act="restore-safety">بازگردانی</button></div>' : '') + '</section>' +
      '<section class="card"><h2 class="h2">ذخیره‌سازی</h2><div id="storageInfo" class="small muted mt-s">در حال بررسی…</div><div class="row mt wrap"><button class="btn" data-act="persist">درخواست ذخیره‌سازی دائمی</button></div></section>' +
      '<section class="card"><h2 class="h2">درباره</h2><p class="small muted mt-s">LEVEL UP نسخهٔ <span class="ltr">' + VERSION + '</span>. همهٔ اطلاعات فقط روی همین دستگاه ذخیره می‌شود. امتیاز: هر فعالیت ۵ امتیاز و روز ۱۰۰٪ ۲۵ امتیاز جایزه؛ سطح‌ها از روی مجموع امتیاز محاسبه می‌شوند.</p>' +
      '<div class="row mt wrap">' + (deferredInstall && !isStandalone() ? '<button class="btn" data-act="install">' + IC.install + 'نصب روی گوشی</button>' : '') + '<button class="btn" data-act="check-update">بررسی نسخهٔ جدید</button></div></section>' +
      '<section class="card"><h2 class="h2" style="color:var(--danger)">منطقهٔ خطر</h2><p class="small muted mt-s">پاک‌کردن همهٔ اطلاعات برگشت‌ناپذیر نیست: یک نسخهٔ ایمن قبل از آن ساخته می‌شود، اما بهتر است قبلش فایل پشتیبان بگیری.</p><button class="btn danger block mt" data-act="clear-all">' + IC.trash + 'پاک‌کردن همهٔ اطلاعات</button></section>';
  }
  function fillStorageInfo() {
    var el = document.getElementById('storageInfo');
    if (!el) return;
    var parts = ['روش ذخیره: ' + (S.mode() === 'idb' ? 'IndexedDB' : 'localStorage (جایگزین)'), 'تعداد روزهای ذخیره‌شده: ' + fa(S.allDays().length)];
    var done = function () { var e2 = document.getElementById('storageInfo'); if (e2) e2.innerHTML = parts.map(esc).join('<br>'); };
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (p) {
        parts.push('ذخیره‌سازی دائمی: ' + (p ? 'فعال' : 'فعال نیست (با نصب برنامه معمولاً فعال می‌شود)'));
        if (navigator.storage.estimate) return navigator.storage.estimate().then(function (e) { parts.push('حجم استفاده‌شده: ' + fa(Math.max(1, Math.round((e.usage || 0) / 1024))) + ' کیلوبایت'); });
      }).then(done, done);
    } else done();
  }

  /* ====================== ویرایش برنامهٔ هفتگی ====================== */
  function planView() {
    var wd = state.planWd, d = plan.days[wd];
    var chips = J.WEEKDAYS.map(function (n, i) { return '<button data-act="plan-day" data-v="' + i + '" aria-pressed="' + (wd === i) + '">' + n + '</button>'; }).join('');
    var cards = L.activeSections().map(function (s) {
      var items = d.sections[s.key] || (d.sections[s.key] = []);
      return '<section class="card" style="' + secStyle(s.key) + '"><div class="row between"><div class="row"><span class="dot"></span><h2 class="h2">' + s.name + '</h2></div><span class="chip">' + fa(items.length) + ' فعالیت</span></div>' +
        (s.key === 'workout' ? '<label class="field"><span>عنوان تمرین این روز</span><input type="text" data-in="ptitle" value="' + esc(d.title) + '" maxlength="60"></label>' : '') +
        '<div class="mt-s">' + (items.length ? items.map(function (it, i) {
          return '<div class="pitem"><div class="tx"><b>' + esc(it.t) + '</b>' + (it.o ? '<span class="tag-opt">اختیاری</span>' : '') + (it.d ? '<div class="small muted">' + esc(it.d) + '</div>' : '') + '</div>' +
            '<button class="icon-btn" data-act="p-up" data-sec="' + s.key + '" data-id="' + it.id + '" aria-label="بالا"' + (i === 0 ? ' disabled style="opacity:.3"' : '') + '>' + IC.up + '</button>' +
            '<button class="icon-btn" data-act="p-down" data-sec="' + s.key + '" data-id="' + it.id + '" aria-label="پایین"' + (i === items.length - 1 ? ' disabled style="opacity:.3"' : '') + '>' + IC.down + '</button>' +
            '<button class="icon-btn" data-act="p-edit" data-sec="' + s.key + '" data-id="' + it.id + '" aria-label="ویرایش">' + IC.edit + '</button>' +
            '<button class="icon-btn" data-act="p-del" data-sec="' + s.key + '" data-id="' + it.id + '" aria-label="حذف" style="color:var(--danger)">' + IC.trash + '</button></div>';
        }).join('') : '<p class="muted small">فعالیتی وجود ندارد.</p>') + '</div>' +
        '<button class="btn sm mt" data-act="p-add" data-sec="' + s.key + '">' + IC.plus + 'افزودن فعالیت</button></section>';
    }).join('');
    return '<div class="row" style="margin-top:8px"><button class="icon-btn" data-act="plan-back" aria-label="بازگشت">' + IC.chevR + '</button><h1 class="h1">ویرایش برنامهٔ هفتگی</h1></div>' +
      '<p class="small muted">تغییرات از امروز به بعد اعمال می‌شود و ثبت‌های گذشته تغییری نمی‌کنند.</p>' +
      '<div class="daychips">' + chips + '</div>' + cards;
  }

  /* ====================== پنجرهٔ افزودن/ویرایش فعالیت ====================== */
  // کارهای هم‌نام (عنوان و توضیح یکسان) در همهٔ روزهای هفتهٔ برنامه
  function matchAll(sec, orig, fn) {
    var n = 0;
    plan.days.forEach(function (d, wi) {
      (d.sections[sec] || []).forEach(function (x) { if (x.t === orig.t && (x.d || '') === (orig.d || '')) { n++; if (fn) fn(x, wi); } });
    });
    return n;
  }
  function scopeRadios(scopes, wd, countAll, name, adding) {
    var lab = {
      day: ['فقط همین روز', 'برنامهٔ هفتگی و روزهای دیگر تغییر نمی‌کند'],
      plan: ['فقط ' + J.WEEKDAYS[wd] + 'ها', 'از امروز به بعد در همهٔ ' + J.WEEKDAYS[wd] + 'ها اعمال می‌شود'],
      all: ['همهٔ روزهای هفته', adding ? 'روزهایی را که می‌خواهی انتخاب کن' : 'در ' + fa(countAll) + ' روز هفته اعمال می‌شود']
    };
    return scopes.map(function (k, i) {
      return '<label class="radio-row' + (i === 0 ? ' sel' : '') + '"><input type="radio" name="' + name + '" value="' + k + '"' + (i === 0 ? ' checked' : '') + '><span><b>' + lab[k][0] + '</b><br><span class="xs muted">' + lab[k][1] + '</span></span></label>';
    }).join('');
  }
  function openItemSheet(o) {
    var wd = o.ctx === 'plan' ? o.wd : L.weekdayIdx(o.key);
    var item = null, inPlan = false;
    if (o.id) {
      if (o.ctx === 'plan') item = plan.days[wd].sections[o.sec].filter(function (x) { return x.id === o.id; })[0];
      else {
        item = getDay(o.key).plan.sections[o.sec].filter(function (x) { return x.id === o.id; })[0];
        inPlan = !!item && !item.x && plan.days[wd].sections[o.sec].some(function (x) { return x.id === o.id; });
      }
      if (!item) return;
    }
    var scopes;
    if (o.ctx === 'plan') scopes = ['plan', 'all'];
    else if (o.key === today && (o.id ? inPlan : true)) scopes = ['day', 'plan', 'all'];
    else scopes = ['day'];
    var countAll = item ? matchAll(o.sec, item) : 0;
    if (o.id && countAll < 2) scopes = scopes.filter(function (k) { return k !== 'all'; });
    sheet = { o: o, wd: wd, scopes: scopes, item: item ? { t: item.t, d: item.d || '' } : null };
    var radios = '', alld = '';
    if (scopes.length > 1) radios = '<div class="mt"><div class="small muted bold">این تغییر کجا اعمال شود؟</div>' + scopeRadios(scopes, wd, countAll, 'scope', !o.id) + '</div>';
    else if (o.ctx === 'day' && o.key < today) radios = '<p class="xs muted mt-s">این تغییر فقط برای همین روز گذشته ثبت می‌شود.</p>';
    if (!o.id && scopes.indexOf('all') >= 0) alld = '<div id="all-days" class="hidden"><div class="small muted bold mt-s">روزهای هفته</div><div class="alldays mt-s">' +
      J.WEEKDAYS.map(function (n, i) { return '<label><input type="checkbox" class="alld" value="' + i + '" checked><span>' + n + '</span></label>'; }).join('') + '</div></div>';
    UI.openSheet('<h3 class="h2">' + (o.id ? 'ویرایش فعالیت' : 'فعالیت جدید در «' + L.SEC_NAME[o.sec] + '»') + '</h3>' +
      '<label class="field"><span>عنوان</span><input type="text" id="f-t" maxlength="80" value="' + esc(item ? item.t : '') + '" autofocus></label>' +
      '<label class="field"><span>توضیح (اختیاری)</span><input type="text" id="f-d" maxlength="80" value="' + esc(item ? item.d : '') + '" placeholder="مثلاً ۳ ست، ۸ تا ۱۲ تکرار"></label>' +
      '<div class="set-row" style="border-top:0"><div class="lbl">فعالیت اختیاری<div class="xs muted">انجام‌ندادنش درصد پیشرفت را کم نمی‌کند</div></div><label class="sw"><input type="checkbox" id="f-o"' + (item && item.o ? ' checked' : '') + ' aria-label="اختیاری"></label></div>' +
      radios + alld +
      '<div class="row mt"><button class="btn primary grow" data-act="item-save">ذخیره</button>' + (o.id ? '<button class="btn danger" data-act="item-del">' + IC.trash + 'حذف</button>' : '') + '</div>');
  }
  function sheetScope() {
    if (!sheet) return 'day';
    var r = document.querySelector('input[name="scope"]:checked');
    return r ? r.value : sheet.scopes[0];
  }
  function saveItemFromSheet() {
    var t = ($('#f-t').value || '').trim();
    if (!t) { UI.toast('عنوان فعالیت را بنویس'); return; }
    var d = ($('#f-d').value || '').trim(), op = $('#f-o').checked ? 1 : 0;
    var o = sheet.o, scope = sheetScope();
    if (scope === 'all') {
      if (o.id) matchAll(o.sec, sheet.item, function (x) { x.t = t; x.d = d; x.o = op; });
      else {
        var picks = Array.prototype.map.call(document.querySelectorAll('.alld:checked'), function (x) { return +x.value; });
        if (!picks.length) { UI.toast('حداقل یک روز را انتخاب کن'); return; }
        picks.forEach(function (i) { (plan.days[i].sections[o.sec] = plan.days[i].sections[o.sec] || []).push({ id: L.uid(), t: t, d: d, o: op }); });
      }
      savePlan();
    } else if (scope === 'plan') {
      var arr = plan.days[sheet.wd].sections[o.sec];
      if (o.id) { var it = arr.filter(function (x) { return x.id === o.id; })[0]; it.t = t; it.d = d; it.o = op; }
      else arr.push({ id: L.uid(), t: t, d: d, o: op });
      savePlan();
    } else {
      mutate(getDay(o.key), function (day) {
        var a = day.plan.sections[o.sec];
        if (o.id) { var x = a.filter(function (y) { return y.id === o.id; })[0]; x.t = t; x.d = d; x.o = op; }
        else a.push({ id: L.uid(), t: t, d: d, o: op, x: 1 });
      });
    }
    UI.closeTop(1);
    sheet = null;
    render();
    UI.toast('ذخیره شد');
  }
  function deleteItem(o, scope, wd, orig) {
    if (scope === 'all') {
      plan.days.forEach(function (d) { d.sections[o.sec] = (d.sections[o.sec] || []).filter(function (x) { return !(x.t === orig.t && (x.d || '') === (orig.d || '')); }); });
      savePlan();
    } else if (scope === 'plan') {
      var arr = plan.days[wd].sections[o.sec];
      var idx = arr.map(function (x) { return x.id; }).indexOf(o.id);
      if (idx >= 0) arr.splice(idx, 1);
      savePlan();
    } else {
      mutate(getDay(o.key), function (day) {
        day.plan.sections[o.sec] = day.plan.sections[o.sec].filter(function (x) { return x.id !== o.id; });
        delete day.e[o.id];
      });
    }
  }

  /* ====================== اکشن‌ها ====================== */
  function curDay() { return getDay(effKey()); }
  function itemEl(el) { return { id: el.getAttribute('data-id'), sec: el.getAttribute('data-sec') }; }
  var actions = {
    nav: function (el) { go(el.getAttribute('data-tab')); },
    'toggle-theme': function () { settings.theme = effectiveTheme() === 'dark' ? 'light' : 'dark'; saveSettings(); applyTheme(); render(); },
    'layer-close': function () { UI.closeTop(1); },
    'goto-section': function (el) { go('day', { scrollTo: 'sec-' + el.getAttribute('data-sec') }); },
    'goto-eval': function () { go('day', { scrollTo: 'eval' }); },
    'goto-backup': function () { go('more', { scrollTo: 'backup' }); },
    'nag-later': function () { S.setMeta('nagUntil', Date.now() + 2 * 86400000); render(); },
    install: function () {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function () { deferredInstall = null; render(); });
    },
    'install-dismiss': function () { S.setMeta('installDismiss', true); render(); },

    /* روز */
    'day-prev': function () { var k = L.addDays(effKey(), -1); state.viewKey = k === today ? null : k; history.replaceState({ tab: 'day', key: state.viewKey }, ''); render({ top: true }); },
    'day-next': function () { var k = L.addDays(effKey(), 1); state.viewKey = k === today ? null : k; history.replaceState({ tab: 'day', key: state.viewKey }, ''); render({ top: true }); },
    'day-today': function () { state.viewKey = null; history.replaceState({ tab: 'day', key: null }, ''); render({ top: true }); },
    'sec-toggle': function (el) { var k = effKey() + el.getAttribute('data-sec'); state.closed[k] = !state.closed[k]; render(); },
    expand: function (el) { var id = el.getAttribute('data-id'); state.open[id] = !state.open[id]; render(); },
    toggle: function (el) {
      var key = effKey();
      if (key > today) { UI.toast('این روز هنوز نرسیده است'); return; }
      var id = el.getAttribute('data-id'); state.just = id;
      mutate(getDay(key), function (d) {
        var e = L.entry(d, id);
        if (e.d) { e.d = 0; if (e.a) { e.t = ''; delete e.a; } }
        else { e.d = 1; if (settings.autoEnd && !e.t && d.date === today) { e.t = L.nowHM(); e.a = 1; } }
      });
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ignore */ }
      render();
    },
    'sec-all': function (el) {
      var sec = el.getAttribute('data-sec');
      mutate(curDay(), function (d) {
        var items = d.plan.sections[sec];
        var all = items.filter(function (i) { return !i.o; }).every(function (i) { return d.e[i.id] && d.e[i.id].d; });
        items.forEach(function (i) {
          if (all) { var e = L.entry(d, i.id); e.d = 0; if (e.a) { e.t = ''; delete e.a; } }
          else if (!i.o) L.entry(d, i.id).d = 1;
        });
      });
      render();
    },
    now: function (el) {
      var id = el.getAttribute('data-id'), f = el.getAttribute('data-f');
      mutate(curDay(), function (d) { var e = L.entry(d, id); e[f] = L.nowHM(); if (f === 't') delete e.a; });
      render();
    },
    'clear-times': function (el) {
      var id = el.getAttribute('data-id');
      mutate(curDay(), function (d) { var e = L.entry(d, id); e.s = ''; e.t = ''; delete e.a; });
      render();
    },
    mood: function (el) { var v = +el.getAttribute('data-v'); mutate(curDay(), function (d) { d.mood = d.mood === v ? 0 : v; }); render(); },
    'save-report': function () {
      var day = curDay(), rep = L.buildReport(day, mapOf(), { threshold: settings.threshold });
      rep.savedAt = Date.now();
      mutate(day, function (d) { d.report = rep; });
      render();
      UI.toast('ارزیابی روز ثبت شد');
    },
    'share-report': function () {
      var day = curDay(), key = effKey();
      var rep = (key !== today && day.report) ? day.report : L.buildReport(day, mapOf(), { threshold: settings.threshold });
      if (navigator.share) { navigator.share({ title: 'LEVEL UP', text: rep.text }).catch(function () { /* لغو */ }); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(rep.text).then(function () { UI.toast('گزارش کپی شد'); }, function () { UI.toast('کپی انجام نشد'); });
      else UI.toast('مرورگر از اشتراک‌گذاری پشتیبانی نمی‌کند');
    },


    /* ژورنال و تحلیل */
    'goto-journal': function (el) { var k = el.getAttribute('data-key'); state.jKey = k === today ? null : k; go('journal'); },
    'j-open': function (el) { var k = el.getAttribute('data-key'); state.jKey = k === today ? null : k; state.jSearch = ''; go('journal', { push: true }); },
    'j-open-day': function (el) { var k = el.getAttribute('data-key'); state.viewKey = k === today ? null : k; go('day', { key: state.viewKey, push: true }); },
    'j-prev': function () { var k = L.addDays(jEff(), -1); state.jKey = k === today ? null : k; render({ top: true }); },
    'j-next': function () { var k = L.addDays(jEff(), 1); if (k > today) return; state.jKey = k === today ? null : k; render({ top: true }); },
    'j-today': function () { state.jKey = null; render({ top: true }); },
    'j-add': function () {
      var ta = document.getElementById('j-new'), txt = (ta.value || '').trim();
      if (!txt) { UI.toast('اول چیزی بنویس'); return; }
      var t = (document.getElementById('j-time') || {}).value || '';
      mutate(getDay(jEff()), function (d) { d.j = d.j || []; d.j.push({ id: L.uid(), t: t, text: txt }); sortJ(d); });
      state.jDraft = ''; render(); UI.toast('در ژورنال ثبت شد');
    },
    'j-edit': function (el) { openJournalEdit(jEff(), el.getAttribute('data-id')); },
    'j-save': function () {
      if (!jsheet) return;
      var txt = ($('#je-x').value || '').trim(), t = $('#je-t').value || '', js = jsheet;
      if (!txt) { UI.toast('متن نمی‌تواند خالی باشد؛ برای حذف از دکمهٔ حذف استفاده کن'); return; }
      mutate(getDay(js.key), function (d) { var e = d.j.filter(function (x) { return x.id === js.id; })[0]; if (e) { e.text = txt; e.t = t; sortJ(d); } });
      UI.closeTop(1); jsheet = null; render(); UI.toast('ذخیره شد');
    },
    'j-del': function () {
      if (!jsheet) return;
      var js = jsheet;
      UI.confirm({ title: 'حذف این یادداشت؟', text: 'این یادداشت از ژورنال پاک می‌شود.', ok: 'حذف', danger: true }).then(function (ok) {
        if (!ok) return;
        mutate(getDay(js.key), function (d) { d.j = d.j.filter(function (x) { return x.id !== js.id; }); });
        UI.closeTop(1); jsheet = null; render(); UI.toast('حذف شد');
      });
    },
    'jump-open': function (el) { openJump(el.getAttribute('data-target') || 'day'); },
    'jump-go': function () {
      var y = +$('#jp-y').value, m = +$('#jp-m').value, d = +$('#jp-d').value;
      if (d > J.monthLength(y, m)) { UI.toast('این ماه ' + fa(J.monthLength(y, m)) + ' روز دارد'); return; }
      var key = L.keyFromJalali(y, m, d), target = jumpTarget;
      if (key > (target === 'journal' ? today : L.addDays(today, 7))) { UI.toast('این تاریخ هنوز نرسیده است'); return; }
      UI.closeTop(1);
      setTimeout(function () {
        if (target === 'journal') { state.jKey = key === today ? null : key; go('journal', { push: true }); }
        else { state.viewKey = key === today ? null : key; go('day', { key: state.viewKey, push: true }); }
      }, 320);
    },
    'analyze-day': function (el) {
      var key = el.getAttribute('data-key'), day = getDay(key);
      openTextSheet('تحلیل ' + wdName(key) + ' ' + L.fmtJalali(key), 'این متن فقط شامل اطلاعات همین یک روز است. «کپی متن» را بزن و در چت Claude بچسبان، یا با «ارسال» اپ Claude را انتخاب کن.', L.analysisDayText(day, { trackers: activeTrackers() }));
    },
    'analyze-week': function (el) {
      var key = el.getAttribute('data-key'), ws = L.weekStart(key);
      openTextSheet('تحلیل هفتهٔ ' + L.fmtJalali(ws, false) + ' تا ' + L.fmtJalali(L.addDays(ws, 6), false), 'این متن اطلاعات هفتهٔ شنبه تا جمعه را دارد. «کپی متن» را بزن و در چت Claude بچسبان، یا با «ارسال» اپ Claude را انتخاب کن.', L.analysisWeekText(key, mapOf(), { threshold: settings.threshold }));
    },
    'an-copy': function () {
      var ta = document.getElementById('an-text'), txt = ta.value;
      var fallback = function () { ta.focus(); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ } UI.toast(ok ? 'کپی شد؛ حالا در چت Claude بچسبان' : 'متن انتخاب شد؛ به‌صورت دستی کپی کن'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { UI.toast('کپی شد؛ حالا در چت Claude بچسبان'); }, fallback);
      else fallback();
    },
    'an-share': function () {
      var txt = document.getElementById('an-text').value;
      if (navigator.share) navigator.share({ text: txt }).catch(function () { /* لغو */ });
      else UI.toast('این مرورگر اشتراک‌گذاری ندارد؛ از «کپی متن» استفاده کن');
    },
    'open-settings': function () { go('more'); },

    /* ست‌ها، مرخصی، شمارنده‌ها، مرور هفته، استایل، قفل */
    'set-add': function (el) {
      var id = el.getAttribute('data-id'), m = /(\d+)\s*ست/.exec(faToEn(el.getAttribute('data-d') || ''));
      mutate(curDay(), function (d) {
        var e = L.entry(d, id); e.sets = e.sets || [];
        if (!e.sets.length) { var n = Math.min(8, m ? +m[1] : 3); for (var i = 0; i < n; i++) e.sets.push({ r: 0, w: 0 }); }
        else e.sets.push({ r: 0, w: e.sets[e.sets.length - 1].w || 0 });
      });
      render();
    },
    'set-del': function (el) {
      var id = el.getAttribute('data-id'), i = +el.getAttribute('data-i');
      mutate(curDay(), function (d) { var e = L.entry(d, id); if (e.sets) e.sets.splice(i, 1); });
      render();
    },
    'off-open': function () { openOffSheet(effKey()); },
    'off-set': function (el) {
      var key = el.getAttribute('data-key'), v = el.getAttribute('data-v');
      mutate(getDay(key), function (d) { if (v) d.off = v; else delete d.off; });
      UI.closeTop(1); render();
      UI.toast(v ? 'این روز «' + L.OFF_TYPES[v] + '» شد و از آمار کنار رفت' : 'علامت برداشته شد');
    },
    'tr-inc': function (el) { stepTracker(el, 1); },
    'tr-dec': function (el) { stepTracker(el, -1); },
    'tr-set': function (el) { openNumSheet(el.getAttribute('data-id'), el.getAttribute('data-key')); },
    'tr-save': function () {
      if (!trnum) return;
      var raw = $('#tr-val').value, v = parseFloat(raw), nm = trnum;
      if (isNaN(v) || v < 0) { UI.toast('یک عدد معتبر بنویس'); return; }
      mutate(getDay(nm.key), function (d) { d.tr = d.tr || {}; d.tr[nm.id] = v; });
      UI.closeTop(1); trnum = null; render();
    },
    'tr-clear': function () {
      if (!trnum) return;
      var nm = trnum;
      mutate(getDay(nm.key), function (d) { if (d.tr) delete d.tr[nm.id]; });
      UI.closeTop(1); trnum = null; render();
    },
    'trk-new': function () { openTrackerSheet(null); },
    'trk-edit': function (el) { openTrackerSheet(el.getAttribute('data-id')); },
    'trk-tpl': function (el) {
      var x = TRACKER_TPL[+el.getAttribute('data-i')];
      trackers.push({ id: L.uid(), name: x.name, unit: x.unit, kind: x.kind, goal: x.goal, step: x.step });
      saveTrackers(); render(); UI.toast('«' + x.name + '» اضافه شد');
    },
    'trk-save': function () {
      var name = ($('#tk-name').value || '').trim(), unit = ($('#tk-unit').value || '').trim();
      var r = document.querySelector('input[name="tkkind"]:checked'), kind = r ? r.value : 'sum';
      var goal = parseFloat($('#tk-goal').value) || 0, step = parseFloat($('#tk-step').value) || 1;
      if (!name) { UI.toast('نام شمارنده را بنویس'); return; }
      if (step <= 0) { UI.toast('گام باید بزرگ‌تر از صفر باشد'); return; }
      if (tksheet.id) { var t = trackers.filter(function (x) { return x.id === tksheet.id; })[0]; if (t) { t.name = name; t.unit = unit; t.kind = kind; t.goal = goal; t.step = step; } }
      else trackers.push({ id: L.uid(), name: name, unit: unit, kind: kind, goal: goal, step: step });
      saveTrackers(); UI.closeTop(1); tksheet = null; render(); UI.toast('ذخیره شد');
    },
    'trk-archive': function () {
      if (!tksheet || !tksheet.id) return;
      var id = tksheet.id;
      UI.confirm({ title: 'حذف این شمارنده؟', text: 'از صفحه‌ها برداشته می‌شود. مقدارهای ثبت‌شدهٔ قبلی در روزها می‌ماند.', ok: 'حذف', danger: true }).then(function (ok) {
        if (!ok) return;
        trackers.forEach(function (t) { if (t.id === id) t.archived = true; });
        saveTrackers(); UI.closeTop(1); tksheet = null; render(); UI.toast('حذف شد');
      });
    },
    'review-open': function () { state.rvKey = null; go('review', { push: true }); },
    'rv-prev': function () { var cur = state.rvKey || (L.weekdayIdx(today) === 0 ? L.addDays(today, -7) : L.weekStart(today)); state.rvKey = L.addDays(cur, -7); render({ top: true }); },
    'rv-next': function () { var cur = state.rvKey || (L.weekdayIdx(today) === 0 ? L.addDays(today, -7) : L.weekStart(today)); var n = L.addDays(cur, 7); if (n > today) return; state.rvKey = n; render({ top: true }); },
    'ex-metric': function (el) { state.exMetric = el.getAttribute('data-v'); render(); },
    'st-accent': function (el) { settings.style.accent = el.getAttribute('data-v'); saveSettings(); applyStyle(); render(); },
    'st-fs': function (el) { settings.style.fs = el.getAttribute('data-v'); saveSettings(); applyStyle(); render(); },
    'lock-change': function () {
      showLock('verify', function (ok) { if (ok) showLock('set', function () { render(); UI.toast('رمز تغییر کرد'); }); });
    },
    'j-tpl': function (el) {
      var ta = document.getElementById('j-new'), q = JTPL[+el.getAttribute('data-i')];
      ta.value = (ta.value ? ta.value.replace(/\s*$/, '') + '\n\n' : '') + q + '\n'; state.jDraft = ta.value; ta.focus();
    },


    /* کارهای آینده */
    'tasks-open': function () { go('tasks', { push: true }); },
    'task-add': function () { openTaskSheet(null); },
    'task-edit': function (el) { openTaskSheet(el.getAttribute('data-id')); },
    'task-quick': function (el) {
      var k = L.addDays(today, +el.getAttribute('data-v')), j = L.jalaliOf(k);
      var y = $('#tk-y'); if (!Array.prototype.some.call(y.options, function (o) { return +o.value === j.y; })) { var o = document.createElement('option'); o.value = j.y; o.textContent = fa(j.y); y.appendChild(o); }
      y.value = j.y; $('#tk-m').value = j.m; $('#tk-d').value = j.d;
    },
    'task-save': function () {
      var title = ($('#tk-t').value || '').trim(), time = $('#tk-time').value || '';
      if (!title) { UI.toast('عنوان کار را بنویس'); return; }
      var y = +$('#tk-y').value, m = +$('#tk-m').value, d = +$('#tk-d').value;
      if (d > J.monthLength(y, m)) { UI.toast('این ماه ' + fa(J.monthLength(y, m)) + ' روز دارد'); return; }
      var date = L.keyFromJalali(y, m, d), ts = tsheet, rep = $('#tk-rep').value || '', dom = L.jalaliOf(date).d;
      if (!ts.id && date < today) { UI.toast('تاریخ گذشته است؛ تاریخ امروز یا بعد را انتخاب کن'); return; }
      if (ts.id) { var t = tasks.filter(function (x) { return x.id === ts.id; })[0]; if (t) { if (t.date !== date || t.time !== time) { t.done = 0; } t.title = title; t.date = date; t.time = time; t.rep = rep; t.dom = dom; } }
      else tasks.push({ id: L.uid(), n: nextTaskSeq(), title: title, date: date, time: time, rep: rep, dom: dom, done: 0, createdAt: Date.now() });
      saveTasks();
      if (time && !isNative && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(function () { if (state.tab === 'tasks') render(); });
      UI.closeTop(1); tsheet = null; render(); UI.toast('کار ذخیره شد');
    },
    'task-del': function () {
      if (!tsheet || !tsheet.id) return;
      var id = tsheet.id;
      UI.confirm({ title: 'حذف این کار؟', text: 'کار و یادآورش پاک می‌شود.', ok: 'حذف', danger: true }).then(function (ok) {
        if (!ok) return;
        tasks = tasks.filter(function (x) { return x.id !== id; }); saveTasks();
        UI.closeTop(1); tsheet = null; render(); UI.toast('حذف شد');
      });
    },
    'task-toggle': function (el) {
      var t = tasks.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (!t) return;
      if (t.rep && !t.done) {
        var prev = { date: t.date, log: t.log || 0, last: t.last || '' };
        t.log = (t.log || 0) + 1; t.last = t.date; t.date = L.nextOccurrence(t.date, t.rep, t.dom, today);
        saveTasks(); render();
        UI.toast('انجام شد؛ تکرار بعدی: ' + whenText(t), { action: 'بازگشت', ms: 5000, onAction: function () { t.date = prev.date; t.log = prev.log; t.last = prev.last; saveTasks(); render(); } });
        return;
      }
      t.done = t.done ? 0 : 1; t.doneAt = t.done ? Date.now() : 0; saveTasks();
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ignore */ }
      render();
    },
    'task-today': function (el) {
      var t = tasks.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (!t) return;
      t.date = today; saveTasks(); render(); UI.toast('به امروز منتقل شد');
    },
    'notif-ask': function () {
      if (!('Notification' in window)) return;
      Notification.requestPermission().then(function () { render(); });
    },

    /* بخش‌ها */
    'sec-new': function () {
      if (L.SECTIONS.filter(function (x) { return !x.builtin && !x.archived; }).length >= 8) { UI.toast('حداکثر ۸ بخش دلخواه فعال می‌شود'); return; }
      openSectionSheet(null);
    },
    'sec-edit': function (el) { openSectionSheet(el.getAttribute('data-key')); },
    'sec-save': function () {
      var name = ($('#sc-name').value || '').trim(), r = document.querySelector('input[name="spal"]:checked'), pal = r ? +r.value : 0;
      if (!name) { UI.toast('نام بخش را بنویس'); return; }
      if (L.SECTIONS.some(function (x) { return x.name === name && x.key !== ssheet.key; })) { UI.toast('بخشی با این نام وجود دارد'); return; }
      var custom = L.SECTIONS.filter(function (x) { return !x.builtin; }).map(function (x) { return { key: x.key, name: x.name, pal: x.pal, archived: x.archived }; });
      if (ssheet.key) { custom.forEach(function (c) { if (c.key === ssheet.key) { c.name = name; c.pal = pal; } }); }
      else custom.push({ key: 'c' + Date.now().toString(36), name: name, pal: pal, archived: false });
      L.setSections(custom); saveSections(); ensurePlan(); savePlan();
      UI.closeTop(1); ssheet = null; render(); UI.toast('ذخیره شد');
    },
    'sec-archive': function () {
      if (!ssheet || !ssheet.key) return;
      var key = ssheet.key, x = secOf(key);
      UI.confirm({ title: 'بایگانی «' + x.name + '»؟', text: 'این بخش از امروز به بعد در برنامه نمی‌آید. سوابق و درصدهای گذشته حفظ می‌شود و هر زمان می‌توانی بازگردانی کنی.', ok: 'بایگانی', danger: true }).then(function (ok) {
        if (!ok) return;
        secOf(key).archived = true; saveSections(); savePlan();
        UI.closeTop(1); ssheet = null; render(); UI.toast('بایگانی شد');
      });
    },
    'sec-restore': function (el) { secOf(el.getAttribute('data-key')).archived = false; saveSections(); ensurePlan(); savePlan(); render(); UI.toast('بازگردانی شد'); },


    /* افزودن/ویرایش/حذف فعالیت از صفحهٔ روز */
    'item-add': function (el) { openItemSheet({ ctx: 'day', key: effKey(), sec: el.getAttribute('data-sec') }); },
    'item-edit': function (el) { var i = itemEl(el); openItemSheet({ ctx: 'day', key: effKey(), sec: i.sec, id: i.id }); },
    'item-del-quick': function (el) {
      var i = itemEl(el), key = effKey(), wd = L.weekdayIdx(key);
      var it = getDay(key).plan.sections[i.sec].filter(function (x) { return x.id === i.id; })[0];
      if (!it) return;
      var inPlan = !it.x && plan.days[wd].sections[i.sec].some(function (x) { return x.id === i.id; });
      var scopes = ['day'], n = matchAll(i.sec, it);
      if (key === today && inPlan) { scopes.push('plan'); if (n > 1) scopes.push('all'); }
      UI.confirm({
        title: 'حذف «' + it.t + '»؟',
        text: 'ثبت‌های همین فعالیت (تیک، ساعت و توضیح) در این روز هم حذف می‌شود.',
        extra: scopes.length > 1 ? scopeRadios(scopes, wd, n, 'dscope') : '',
        ok: 'حذف', danger: true,
        collect: function (w) { var r = w.querySelector('input[name="dscope"]:checked'); return { scope: r ? r.value : 'day' }; }
      }).then(function (res) {
        if (!res) return;
        deleteItem({ sec: i.sec, id: i.id, key: key }, res.scope, wd, { t: it.t, d: it.d || '' });
        render(); UI.toast('حذف شد');
      });
    },
    'item-save': saveItemFromSheet,
    'item-del': function () {
      if (!sheet) return;
      var o = sheet.o, scope = sheetScope(), wd = sheet.wd, orig = sheet.item;
      var txt = scope === 'all' ? 'از همهٔ روزهای هفتهٔ برنامه حذف می‌شود. ثبت‌های روزهای گذشته حفظ می‌شود.'
        : (scope === 'plan' ? 'از برنامهٔ هفتگی حذف می‌شود. ثبت‌های روزهای گذشته حفظ می‌شود.' : 'فقط از همین روز حذف می‌شود و ثبت‌های همین فعالیت در این روز هم پاک می‌شود.');
      UI.confirm({ title: 'حذف این فعالیت؟', text: txt, ok: 'حذف', danger: true }).then(function (ok) {
        if (!ok) return;
        deleteItem(o, scope, wd, orig);
        UI.closeTop(1); sheet = null;
        render(); UI.toast('حذف شد');
      });
    },

    /* تاریخچه */
    'open-day': function (el) {
      var k = el.getAttribute('data-key');
      state.viewKey = k === today ? null : k;
      go('day', { key: state.viewKey, push: true });
    },
    'month-prev': function () { state.calM--; if (state.calM < 1) { state.calM = 12; state.calY--; } render(); },
    'month-next': function () { state.calM++; if (state.calM > 12) { state.calM = 1; state.calY++; } render(); },
    'month-today': function () { var t = L.jalaliOf(today); state.calY = t.y; state.calM = t.m; render(); },

    /* آمار */
    range: function (el) { state.range = +el.getAttribute('data-v'); state.chartSel = null; render(); },
    'chart-sel': function (el) { var k = el.getAttribute('data-key'); state.chartSel = state.chartSel === k ? null : k; render(); },

    /* تنظیمات */
    theme: function (el) { settings.theme = el.getAttribute('data-v'); saveSettings(); applyTheme(); render(); },
    'open-plan': function () { state.planWd = L.weekdayIdx(today); go('plan', { push: true }); },
    'plan-back': function () { history.back(); },
    'plan-day': function (el) { state.planWd = +el.getAttribute('data-v'); render(); },
    'p-add': function (el) { openItemSheet({ ctx: 'plan', wd: state.planWd, sec: el.getAttribute('data-sec') }); },
    'p-edit': function (el) { var i = itemEl(el); openItemSheet({ ctx: 'plan', wd: state.planWd, sec: i.sec, id: i.id }); },
    'p-del': function (el) {
      var i = itemEl(el), wd = state.planWd;
      var it = plan.days[wd].sections[i.sec].filter(function (x) { return x.id === i.id; })[0];
      if (!it) return;
      var n = matchAll(i.sec, it), scopes = n > 1 ? ['plan', 'all'] : [];
      UI.confirm({
        title: 'حذف «' + it.t + '»؟', text: 'ثبت‌های روزهای گذشته حفظ می‌شود.',
        extra: scopes.length ? scopeRadios(scopes, wd, n, 'dscope') : '', ok: 'حذف', danger: true,
        collect: function (w) { var r = w.querySelector('input[name="dscope"]:checked'); return { scope: r ? r.value : 'plan' }; }
      }).then(function (res) {
        if (!res) return;
        deleteItem({ sec: i.sec, id: i.id }, res.scope, wd, { t: it.t, d: it.d || '' }); render();
      });
    },
    'p-up': function (el) { movePlanItem(itemEl(el), -1); },
    'p-down': function (el) { movePlanItem(itemEl(el), 1); },
    'reset-plan': function () {
      UI.confirm({ title: 'بازنشانی برنامهٔ هفتگی؟', text: 'برنامهٔ هفتگی به حالت اولیه برمی‌گردد. تاریخچه و ثبت‌های گذشته تغییر نمی‌کنند.', ok: 'بازنشانی', danger: true }).then(function (ok) {
        if (!ok) return;
        plan = L.buildDefaultPlan(); savePlan(); render(); UI.toast('برنامه بازنشانی شد');
      });
    },
    export: function () { exportBackup(false); },
    'export-share': function () { exportBackup(true); },
    import: function () { var f = document.getElementById('importFile'); if (f) f.click(); },
    'restore-safety': restoreSafety,
    'clear-all': clearAll,
    persist: function () {
      if (!navigator.storage || !navigator.storage.persist) { UI.toast('مرورگر این قابلیت را ندارد'); return; }
      navigator.storage.persist().then(function (ok) { UI.toast(ok ? 'ذخیره‌سازی دائمی فعال شد' : 'مرورگر درخواست را نپذیرفت؛ پس از نصب برنامه دوباره امتحان کن'); fillStorageInfo(); });
    },
    'check-update': function () {
      if (!swReg) { UI.toast('Service Worker فعال نیست'); return; }
      swReg.update().then(function () {
        if (swReg.waiting) promptUpdate(); else UI.toast('نسخهٔ شما به‌روز است');
      }).catch(function () { UI.toast('بررسی انجام نشد (آفلاین؟)'); });
    }
  };
  function movePlanItem(i, dir) {
    var arr = plan.days[state.planWd].sections[i.sec];
    var idx = arr.map(function (x) { return x.id; }).indexOf(i.id), to = idx + dir;
    if (idx < 0 || to < 0 || to >= arr.length) return;
    var tmp = arr[idx]; arr[idx] = arr[to]; arr[to] = tmp;
    savePlan(); render();
  }

  /* ورودی‌ها */
  var inputs = {
    note: function (el) { var id = el.getAttribute('data-id'); mutate(curDay(), function (d) { L.entry(d, id).n = el.value; }); },
    jdraft: function (el) { state.jDraft = el.value; },
    jsearch: function (el) { state.jSearch = el.value; clearTimeout(saveTimer); saveTimer = setTimeout(function () { var pos = el.selectionStart; render(); var n = document.querySelector('input[data-in="jsearch"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } }, 250); },
    search: function (el) { state.search = el.value; clearTimeout(saveTimer); saveTimer = setTimeout(function () { var pos = el.selectionStart; render(); var n = document.querySelector('input[data-in="search"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } }, 250); },
    ptitle: function (el) { plan.days[state.planWd].title = el.value; S.setMeta('plan', plan); virtual.clear(); }
  };
  var changes = {
    set: function (el) {
      var id = el.getAttribute('data-id'), i = +el.getAttribute('data-i'), f = el.getAttribute('data-f'), v = parseFloat(el.value);
      mutate(curDay(), function (d) { var e = L.entry(d, id); e.sets = e.sets || []; var x = e.sets[i] || (e.sets[i] = { r: 0, w: 0 }); x[f] = isNaN(v) || v < 0 ? 0 : v; });
    },
    'ex-name': function (el) { state.exName = el.value; render(); },
    'st-dense': function (el) { settings.style.dense = el.checked; saveSettings(); applyStyle(); },
    'st-round': function (el) { settings.style.round = el.checked ? 1 : 0; saveSettings(); applyStyle(); },
    'lock-toggle': function (el) {
      if (!cryptoOk()) { el.checked = !el.checked; UI.toast('قفل فقط روی آدرس HTTPS یا داخل اپ اندروید کار می‌کند'); return; }
      if (el.checked) showLock('set', function (ok) { if (!ok) S.setMeta('lock', null); render(); if (ok) UI.toast('قفل فعال شد'); });
      else showLock('verify', function (ok) { if (ok) { S.setMeta('lock', null); UI.toast('قفل برداشته شد'); } render(); });
    },
    'lock-timeout': function (el) { var c = lockCfg(); if (c) { c.timeout = +el.value; S.setMeta('lock', c); } },

    time: function (el) {
      var id = el.getAttribute('data-id'), f = el.getAttribute('data-f');
      mutate(curDay(), function (d) { var e = L.entry(d, id); e[f] = el.value; if (f === 't') delete e.a; });
      render();
    },
    threshold: function (el) { settings.threshold = +el.value; saveSettings(); render(); },
    goal: function (el) { settings.weeklyGoal = +el.value; saveSettings(); },
    daystart: function (el) { settings.dayStart = +el.value; saveSettings(); checkDayChange(); UI.toast('شروع روز جدید تغییر کرد'); },
    autoend: function (el) { settings.autoEnd = el.checked; saveSettings(); },
    'rem-master': function (el) {
      if (!el.checked) { settings.reminders.on = false; saveSettings(); return; }
      if (!('Notification' in window)) { settings.reminders.on = true; saveSettings(); UI.toast('اعلان در این مرورگر نیست؛ یادآور داخل برنامه نمایش داده می‌شود'); return; }
      var done = function (perm) {
        settings.reminders.on = true; saveSettings();
        if (perm !== 'granted') UI.toast('اجازهٔ اعلان داده نشد؛ یادآور فقط داخل برنامه نمایش داده می‌شود');
        else UI.toast('یادآور فعال شد');
        render();
      };
      if (Notification.permission === 'granted') done('granted');
      else Notification.requestPermission().then(done, function () { done('denied'); });
    },
    'rem-time': function (el) { var s = el.getAttribute('data-sec'); if (el.value) { remItem(s).t = el.value; saveSettings(); } },
    'rem-on': function (el) { remItem(el.getAttribute('data-sec')).on = el.checked; saveSettings(); }
  };

  /* ====================== پشتیبان‌گیری ====================== */
  function stamp() {
    var j = L.jalaliOf(today), n = new Date();
    return j.y + '-' + L.pad(j.m) + '-' + L.pad(j.d) + '_' + L.pad(n.getHours()) + L.pad(n.getMinutes());
  }
  function exportBackup(share) {
    S.flush().then(function () {
      var data = S.exportAll();
      var json = JSON.stringify(data, null, 2);
      var name = 'levelup-backup-' + stamp() + '.json';
      var file = new File([json], name, { type: 'application/json' });
      var finish = function () { S.setMeta('lastExport', Date.now()); if (state.tab === 'more') render(); };
      var P = window.Capacitor && Capacitor.Plugins;
      if (isNative && P && P.Filesystem && P.Share) {
        P.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' }).then(function (r) {
          return P.Share.share({ title: 'پشتیبان LEVEL UP', url: r.uri, dialogTitle: 'ذخیره یا ارسال پشتیبان' });
        }).then(function () { finish(); UI.toast('پشتیبان آماده شد'); }).catch(function () { UI.toast('ساخت پشتیبان انجام نشد'); });
        return;
      }
      if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'پشتیبان LEVEL UP' }).then(function () { finish(); UI.toast('پشتیبان ارسال شد'); }).catch(function () { /* لغو */ });
        return;
      }
      var url = URL.createObjectURL(file), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      finish();
      UI.toast('فایل پشتیبان دانلود شد (' + fa(data.days.length) + ' روز)');
    });
  }
  function reloadAfterData() {
    settings = L.mergeSettings(S.getMeta('settings'));
    loadSections();
    plan = S.getMeta('plan');
    if (!plan || !plan.days || plan.days.length !== 7) { plan = L.buildDefaultPlan(); S.setMeta('plan', plan); }
    ensurePlan();
    tasks = S.getMeta('tasks', []);
      trackers = S.getMeta('trackers', []);
    virtual.clear(); applyTheme(); saveSettings(); today = L.todayKey(Date.now(), settings.dayStart); finalizeReports(); render();
  }
  function onImportFile(file) {
    file.text().then(function (text) {
      var data;
      try { data = JSON.parse(text); } catch (e) { UI.toast('این فایل JSON معتبر نیست'); return; }
      var err = S.validate(data);
      if (err) { UI.toast(err, { ms: 4500 }); return; }
      var dates = data.days.map(function (d) { return d.date; }).sort();
      var info = data.days.length ? fa(data.days.length) + ' روز، از ' + L.fmtJalali(dates[0]) + ' تا ' + L.fmtJalali(dates[dates.length - 1]) : 'بدون روز ثبت‌شده';
      UI.confirm({
        title: 'بازیابی اطلاعات', text: 'فایل شامل ' + info + ' است. قبل از بازیابی یک نسخهٔ ایمن از اطلاعات فعلی ساخته می‌شود.',
        extra: '<label class="radio-row sel"><input type="radio" name="imode" value="merge" checked><span><b>ادغام (پیشنهادی)</b><br><span class="xs muted">روزهای موجود حفظ می‌شود؛ برای هر روز، نسخهٔ جدیدتر می‌ماند</span></span></label>' +
          '<label class="radio-row"><input type="radio" name="imode" value="replace"><span><b>جایگزینی کامل</b><br><span class="xs muted">اطلاعات فعلی با محتوای فایل عوض می‌شود</span></span></label>',
        ok: 'بازیابی', collect: function (w) { var r = w.querySelector('input[name="imode"]:checked'); return { mode: r ? r.value : 'merge' }; }
      }).then(function (res) {
        if (!res) return;
        S.setMeta('safety', { at: Date.now(), data: S.exportAll() });
        S.importAll(data, res.mode).then(function (r) {
          reloadAfterData();
          UI.toast('بازیابی شد: ' + fa(r.added) + ' روز جدید، ' + fa(r.updated) + ' به‌روز، ' + fa(r.kept) + ' بدون تغییر', { ms: 4500 });
        }).catch(function (e) { UI.toast('بازیابی ناموفق بود: ' + e.message, { ms: 4500 }); });
      });
    });
  }
  function restoreSafety() {
    var sf = S.getMeta('safety', null);
    if (!sf) return;
    UI.confirm({ title: 'بازگردانی نسخهٔ ایمن؟', text: 'اطلاعات به وضعیت ' + L.fmtJalali(L.keyFromDate(new Date(sf.at))) + ' برمی‌گردد. اطلاعات فعلی هم به‌عنوان نسخهٔ ایمن جدید نگه داشته می‌شود.', ok: 'بازگردانی', danger: true }).then(function (ok) {
      if (!ok) return;
      var cur = S.exportAll();
      S.importAll(sf.data, 'replace').then(function () { S.setMeta('safety', { at: Date.now(), data: cur }); reloadAfterData(); UI.toast('نسخهٔ ایمن بازگردانی شد'); });
    });
  }
  function clearAll() {
    UI.confirm({
      title: 'پاک‌کردن همهٔ اطلاعات؟',
      text: 'همهٔ روزها، یادداشت‌ها و تنظیمات پاک می‌شود. برای تأیید، کلمهٔ «حذف» را بنویس.',
      extra: '<label class="field"><span>تأیید</span><input type="text" id="confirmWord" placeholder="حذف" autocomplete="off"></label>',
      needText: 'حذف', ok: 'پاک‌کردن همه', danger: true
    }).then(function (v) {
      if (!v) return;
      var snap = S.exportAll();
      S.flush().then(function () { return S.clearAll(); }).then(function () {
        S.setMeta('safety', { at: Date.now(), data: snap });
        loadSections(); tasks = []; trackers = [];
        plan = L.buildDefaultPlan(); S.setMeta('plan', plan);
        settings = L.defaultSettings(); saveSettings();
        virtual.clear(); applyTheme(); render();
        UI.toast('همهٔ اطلاعات پاک شد. نسخهٔ ایمن در تنظیمات قابل بازگردانی است.', { ms: 5000 });
      });
    });
  }

  /* ====================== یادآور و تغییر روز ====================== */
  function checkDayChange() {
    var t = L.todayKey(Date.now(), settings.dayStart);
    if (t !== today) {
      today = t;
      virtual.clear();
      finalizeReports();
      var tj = L.jalaliOf(today); state.calY = tj.y; state.calM = tj.m;
      if (UI.layerCount() === 0) render();
    }
  }
  function minsDiff(a, b) { return (+a.slice(0, 2)) * 60 + (+a.slice(3)) - ((+b.slice(0, 2)) * 60 + (+b.slice(3))); }
  function notify(title, body, tag, onOpen) {
    var shown = false;
    if ('Notification' in window && Notification.permission === 'granted' && swReg) {
      swReg.showNotification(title, { body: body, icon: 'icons/icon-192.png', badge: 'icons/favicon-48.png', lang: 'fa', dir: 'rtl', tag: tag, data: { url: './?tab=day' } }).catch(function () { /* ignore */ });
      shown = true;
    }
    if (!shown || document.visibilityState === 'visible') UI.toast(body, { action: 'باز کن', onAction: onOpen, ms: 6000 });
  }
  function checkReminders() {
    if (isNative) return; // در نسخهٔ اندروید، اعلان‌ها از قبل زمان‌بندی می‌شوند
    var now = L.nowHM(), fired = S.getMeta('fired', {}), changed = false;
    Object.keys(fired).forEach(function (k) { if (k.indexOf(today) !== 0) { delete fired[k]; changed = true; } });
    if (settings.reminders.on) {
      var day = S.getDay(today) || getDay(today), c = L.calcDay(day);
      L.activeSections().forEach(function (s) {
        var r = remItem(s.key), st = c.sections[s.key], fk = today + '|' + s.key;
        if (!r.on || fired[fk] || !st.total || st.done >= st.total) return;
        var m = minsDiff(now, r.t);
        if (m < 0 || m > 20) return;
        fired[fk] = 1; changed = true;
        notify('LEVEL UP — ' + s.name, fa(st.total - st.done) + ' فعالیت از «' + s.name + '» باقی مانده است.', fk, function () { go('day', { scrollTo: 'sec-' + s.key }); });
      });
    }
    if (changed) S.setMeta('fired', fired);
    // کارهای آینده با ساعت
    var rd = realDay(), ft = S.getMeta('firedTasks', {}), tchanged = false;
    Object.keys(ft).forEach(function (k) { var d = k.split('|')[1]; if (d && d < L.addDays(rd, -3)) { delete ft[k]; tchanged = true; } });
    tasks.forEach(function (t) {
      if (t.done || t.date !== rd || !t.time) return;
      var fk = t.id + '|' + t.date;
      if (ft[fk]) return;
      var m = minsDiff(now, t.time);
      if (m < 0 || m > 20) return;
      ft[fk] = 1; tchanged = true;
      notify('LEVEL UP — یادآور', t.title + ' (ساعت ' + fa(t.time) + ')', 'task-' + t.id, function () { go('tasks', { push: true }); });
    });
    if (tchanged) S.setMeta('firedTasks', ft);
  }

  /* نسخهٔ اندروید (Capacitor): اعلان‌های محلی با زمان دقیق، حتی وقتی برنامه بسته است */
  var nativeTimer = null;
  function LN() { return window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications; }
  function queueNative() { if (!isNative) return; clearTimeout(nativeTimer); nativeTimer = setTimeout(scheduleNative, 1500); }
  function atOf(dateKey, hm) { var p = dateKey.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], +hm.slice(0, 2), +hm.slice(3), 0).getTime(); }
  function scheduleNative() {
    var ln = LN();
    if (!ln) return;
    var list = [], nowMs = Date.now(), base = realDay();
    tasks.forEach(function (t) {
      if (t.done || !t.time || !t.n) return;
      var k = t.date, idx = 0, horizon = L.addDays(base, 30);
      while (idx < 8 && (idx === 0 || k <= horizon)) {
        var at = atOf(k, t.time);
        if (at > nowMs) list.push({ id: t.n * 20 + idx, title: 'LEVEL UP — یادآور', body: t.title, schedule: { at: new Date(at), allowWhileIdle: true } });
        idx++;
        if (!t.rep) break;
        k = L.stepDate(k, t.rep, t.dom);
      }
    });
    if (settings.reminders.on) {
      var dd = S.getDay(today) || getDay(today), c = L.calcDay(dd);
      for (var i = 0; i < 7; i++) {
        var k = L.addDays(base, i);
        L.activeSections().forEach(function (s, si) {
          var r = remItem(s.key);
          if (!r.on) return;
          var at = atOf(k, r.t);
          if (at <= nowMs) return;
          if (k === today) { var st = c.sections[s.key]; if (!st.total || st.done >= st.total) return; }
          list.push({ id: 10000000 + i * 100 + si, title: 'LEVEL UP — ' + s.name, body: 'زمان انجام «' + s.name + '» است.', schedule: { at: new Date(at), allowWhileIdle: true } });
        });
      }
    }
    ln.requestPermissions().then(function (perm) {
      if (!perm || perm.display !== 'granted') return null;
      return ln.getPending().then(function (pend) {
        var old = (pend && pend.notifications) || [];
        return old.length ? ln.cancel({ notifications: old.map(function (n) { return { id: n.id }; }) }) : null;
      }).then(function () { return list.length ? ln.schedule({ notifications: list }) : null; });
    }).catch(function () { /* ignore */ });
  }

  /* ====================== به‌روزرسانی برنامه و Service Worker ====================== */
  function promptUpdate() {
    UI.toast('نسخهٔ جدید LEVEL UP آماده است', {
      action: 'به‌روزرسانی', ms: 12000,
      onAction: function () { if (swReg && swReg.waiting) swReg.waiting.postMessage('SKIP_WAITING'); }
    });
  }
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) promptUpdate();
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () { if (nw.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(); });
      });
    }).catch(function () { /* بدون HTTPS یا محیط ناسازگار */ });
    var reloading = false;
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!hadController) { hadController = true; return; } if (reloading) return; reloading = true; S.flush().then(function () { location.reload(); }); });
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'OPEN_TAB') { var m = /tab=(\w+)/.exec(e.data.url || ''); if (m) go(m[1]); }
    });
  }

  /* ====================== راه‌اندازی ====================== */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!el) return;
      var fn = actions[el.getAttribute('data-act')];
      if (fn) fn(el, e);
    });
    document.addEventListener('input', function (e) {
      var el = e.target;
      if (el.type === 'radio') { var grp = document.querySelectorAll('input[name="' + el.name + '"]'); grp.forEach(function (r) { var row = r.closest('.radio-row'); if (row) row.classList.toggle('sel', r.checked); }); }
      if (el.name === 'scope') { var ad = document.getElementById('all-days'); if (ad) ad.classList.toggle('hidden', el.value !== 'all'); }
      var k = el.getAttribute && el.getAttribute('data-in');
      if (k && inputs[k]) inputs[k](el, e);
    });
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (el.type === 'radio') { var grp = document.querySelectorAll('input[name="' + el.name + '"]'); grp.forEach(function (r) { var row = r.closest('.radio-row'); if (row) row.classList.toggle('sel', r.checked); }); }
      if (el.name === 'scope') { var ad = document.getElementById('all-days'); if (ad) ad.classList.toggle('hidden', el.value !== 'all'); }
      var k = el.getAttribute && el.getAttribute('data-ch');
      if (k && changes[k]) changes[k](el, e);
      if (el.id === 'importFile' && el.files && el.files[0]) { onImportFile(el.files[0]); el.value = ''; }
    });
    window.addEventListener('popstate', function (e) {
      if (UI.handlePop()) return;
      var st = e.state;
      if (st && st.tab) { state.tab = st.tab; state.viewKey = st.key || null; render({ top: true }); }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      if (document.visibilityState === 'visible') {
        var lc = lockCfg();
        if (lc && cryptoOk() && !document.getElementById('lock') && hiddenAt && Date.now() - hiddenAt >= (lc.timeout || 0) * 1000) showLock('unlock');
        checkDayChange(); checkReminders();
        if (swReg && Date.now() - (window.__lastSwCheck || 0) > 3600000) { window.__lastSwCheck = Date.now(); swReg.update().catch(function () { /* ignore */ }); }
        if (UI.layerCount() === 0 && (state.tab === 'home')) render();
      }
    });
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; if (state.tab === 'home' && UI.layerCount() === 0) render(); });
    window.addEventListener('appinstalled', function () { deferredInstall = null; UI.toast('LEVEL UP نصب شد'); if (state.tab === 'home') render(); });
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      var h = function () { if (settings.theme === 'auto') { applyTheme(); renderChrome(); } };
      if (mq.addEventListener) mq.addEventListener('change', h);
    }
    var ss = document.getElementById('saveState'), hideT;
    S.on('saved', function () {
      ss.textContent = 'ذخیره شد'; ss.classList.add('on');
      clearTimeout(hideT); hideT = setTimeout(function () { ss.classList.remove('on'); }, 1400);
    });
    S.on('error', function () { UI.toast('ذخیره‌سازی ناموفق بود. یک نسخهٔ پشتیبان بگیر.', { ms: 5000 }); });
  }

  function start() {
    screenEl = document.getElementById('screen');
    navEl = document.getElementById('nav');
    S.init().then(function () {
      settings = L.mergeSettings(S.getMeta('settings'));
      loadSections();
      plan = S.getMeta('plan');
      if (!plan || !plan.days || plan.days.length !== 7) { plan = L.buildDefaultPlan(); S.setMeta('plan', plan); }
      ensurePlan();
      tasks = S.getMeta('tasks', []);
      trackers = S.getMeta('trackers', []);
      if (!S.getMeta('settings')) S.setMeta('settings', settings);
      try { localStorage.setItem('lu:theme', settings.theme); } catch (e) { /* ignore */ }
      applyTheme();
      today = L.todayKey(Date.now(), settings.dayStart);
      var tj = L.jalaliOf(today); state.calY = tj.y; state.calM = tj.m;
      migrateJournals();
      finalizeReports();
      var m = /[?&]tab=(\w+)/.exec(location.search);
      if (m && ['home', 'day', 'journal', 'history', 'stats', 'more', 'tasks'].indexOf(m[1]) >= 0) state.tab = m[1];
      try { history.replaceState({ tab: state.tab, key: null }, ''); } catch (e) { /* ignore */ }
      bindEvents();
      if (lockCfg() && cryptoOk()) showLock('unlock');
      render();
      setInterval(function () { checkDayChange(); checkReminders(); }, 20000);
      checkReminders();
      registerSW();
      queueNative();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* ignore */ });
      var obs = new MutationObserver(function () { if (state.tab === 'more') fillStorageInfo(); });
      obs.observe(screenEl, { childList: true });
      if (state.tab === 'more') fillStorageInfo();
      window.__luReady = true;
    }).catch(function (err) {
      screenEl.innerHTML = '<div class="card"><h2 class="h2">خطا در راه‌اندازی</h2><p class="muted mt-s">حافظهٔ مرورگر در دسترس نیست. اگر در حالت ناشناس هستی، به حالت عادی برگرد. (' + esc(err && err.message) + ')</p></div>';
    });
  }
  start();
})();
