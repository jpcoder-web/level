/* LEVEL UP — منطق برنامه: تاریخ، برنامهٔ پیش‌فرض، محاسبات، گزارش و آمار */
(function (root) {
  'use strict';
  var J = root.Jalali || (typeof require !== 'undefined' ? require('./jalali.js') : null);

  var SECTIONS = [
    { key: 'workout', name: 'ورزش' },
    { key: 'learn', name: 'یادگیری' },
    { key: 'am', name: 'پوست صبح' },
    { key: 'pm', name: 'پوست شب' }
  ];
  var BUILTIN = SECTIONS.map(function (s) { return { key: s.key, name: s.name, builtin: true }; });
  var SEC_NAME = {};
  // بخش‌ها قابل‌افزودن‌اند؛ آرایه درجا تغییر می‌کند تا همهٔ توابع نسخهٔ جدید را ببینند
  function setSections(custom) {
    SECTIONS.length = 0;
    BUILTIN.forEach(function (b) { SECTIONS.push({ key: b.key, name: b.name, builtin: true }); });
    (custom || []).forEach(function (c) {
      if (c && c.key && c.name && !SECTIONS.some(function (x) { return x.key === c.key; })) SECTIONS.push({ key: c.key, name: c.name, pal: c.pal | 0, archived: !!c.archived });
    });
    Object.keys(SEC_NAME).forEach(function (k) { delete SEC_NAME[k]; });
    SECTIONS.forEach(function (s) { SEC_NAME[s.key] = s.name; });
  }
  function activeSections() { return SECTIONS.filter(function (s) { return !s.archived; }); }
  setSections([]);

  /* ---------- ابزارهای عمومی ---------- */
  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(n) { return String(n).replace(/\d/g, function (d) { return FA[d]; }); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function uid() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
  function joinFa(arr) {
    if (arr.length <= 1) return arr.join('');
    if (arr.length === 2) return arr[0] + ' و ' + arr[1];
    return arr.slice(0, -1).join('، ') + ' و ' + arr[arr.length - 1];
  }
  function q(name) { return '«' + name + '»'; }

  /* ---------- تاریخ ---------- */
  function keyFromDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateFromKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
  function addDays(k, n) { var d = dateFromKey(k); d.setDate(d.getDate() + n); return keyFromDate(d); }
  function diffDays(a, b) { return Math.round((dateFromKey(b) - dateFromKey(a)) / 86400000); }
  function weekdayIdx(k) { return (dateFromKey(k).getDay() + 1) % 7; } // شنبه=۰
  function weekStart(k) { return addDays(k, -weekdayIdx(k)); }
  function todayKey(now, dayStartHour) {
    var d = new Date((now == null ? Date.now() : now) - (dayStartHour || 0) * 3600000);
    return keyFromDate(d);
  }
  function jalaliOf(k) { var p = k.split('-'); return J.toJalali(+p[0], +p[1], +p[2]); }
  function keyFromJalali(y, m, d) { var g = J.toGregorian(y, m, d); return g.y + '-' + pad(g.m) + '-' + pad(g.d); }
  function fmtJalali(k, withYear) {
    var j = jalaliOf(k);
    return fa(j.d) + ' ' + J.MONTHS[j.m - 1] + (withYear === false ? '' : ' ' + fa(j.y));
  }
  function fmtJalaliNum(k) { var j = jalaliOf(k); return fa(j.y + '/' + pad(j.m) + '/' + pad(j.d)); }
  function fmtGregorian(k, short) {
    var p = k.split('-');
    var name = J.G_MONTHS[+p[1] - 1];
    return (+p[2]) + ' ' + (short ? name.slice(0, 3) : name) + ' ' + p[0];
  }
  function nowHM(now) { var d = new Date(now == null ? Date.now() : now); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /* ---------- برنامهٔ هفتگی پیش‌فرض ---------- */
  var LEARN = ['دوره مرد آلفا', 'کاریزما و اعتمادبه‌نفس', 'فن بیان و مهارت ارتباطی', 'زبان بدن', 'روان‌شناسی شخصیت و هوش هیجانی'];
  var AM = ['شوینده صورت', 'نیاسینامید', 'مرطوب‌کننده', 'ضدآفتاب'];
  var PM_BASIC = ['شوینده صورت', 'مرطوب‌کننده'];
  var PM_SA = ['شوینده صورت', 'مرطوب‌کننده', 'سالیسیلیک اسید'];
  var PM_FRI = ['شوینده صورت', 'سالیسیلیک اسید', 'مرطوب‌کننده'];
  var WARM = ['گرم‌کردن', '۵ تا ۸ دقیقه'];

  function W(t, d, o) { return [t, d, o]; }
  var DEFAULT_DAYS = [
    { title: 'سینه، سرشانه و پشت بازو', workout: [WARM, W('شنا روی سطح بلند', '۳ ست، ۸ تا ۱۲ تکرار'), W('نشر جانب', '۳ ست، ۱۰ تا ۱۵ تکرار'), W('پرس سینه با کوله‌پشتی', '۲ ست، ۱۰ تا ۱۲ تکرار'), W('پشت بازو بالای سر', '۲ ست، ۱۰ تا ۱۲ تکرار')], pm: PM_BASIC },
    { title: 'پا، پشت و جلو بازو', workout: [WARM, W('اسکوات', '۳ ست، ۱۲ تا ۱۵ تکرار'), W('پارویی خم با کوله‌پشتی', '۳ ست، ۱۰ تا ۱۲ تکرار'), W('جلو بازو', '۲ ست، ۱۰ تا ۱۵ تکرار'), W('پل باسن', '۳ ست، ۱۲ تا ۱۵ تکرار'), W('ساق پا', '۲ ست، ۱۵ تکرار')], pm: PM_SA },
    { title: 'استراحت و ریکاوری', workout: [W('استراحت و ریکاوری', ''), W('تغذیه کافی', ''), W('خواب مناسب', '')], pm: PM_BASIC },
    { title: 'سینه، سرشانه و بازو', workout: [WARM, W('شنا', '۳ ست، ۶ تا ۱۲ تکرار'), W('پرس سرشانه', '۲ ست، ۸ تا ۱۲ تکرار'), W('جلو بازو چکشی', '۲ ست، ۱۰ تا ۱۲ تکرار'), W('نشر جانب', '۲ ست، ۱۲ تا ۱۵ تکرار'), W('پشت بازو کیک‌بک', '۲ ست، ۱۰ تا ۱۲ تکرار')], pm: PM_SA },
    { title: 'استراحت و ریکاوری', workout: [W('ریکاوری', ''), W('تغذیه کافی', ''), W('خواب مناسب', '')], pm: PM_BASIC },
    { title: 'استراحت', workout: [W('استراحت', ''), W('پیاده‌روی سبک', 'در صورت تمایل', true), W('تغذیه کافی', '')], pm: PM_BASIC },
    { title: 'پا، پشت و میان‌تنه', workout: [WARM, W('لانج معکوس', '۲ ست، ۸ تا ۱۰ تکرار هر پا'), W('پارویی با کوله‌پشتی', '۳ ست، ۱۰ تا ۱۲ تکرار'), W('پل باسن', '۲ ست، ۱۰ تکرار'), W('برد داگ', '۲ ست، ۸ تکرار هر طرف'), W('ددباگ', '۲ ست، ۸ تکرار هر طرف')], pm: PM_FRI }
  ];

  function buildDefaultPlan() {
    var days = DEFAULT_DAYS.map(function (def, di) {
      function mk(sec, list) {
        return list.map(function (x, i) {
          var t = Array.isArray(x) ? x[0] : x;
          var d = Array.isArray(x) ? (x[1] || '') : '';
          var o = Array.isArray(x) && x[2] ? 1 : 0;
          return { id: 'd' + di + sec + i, t: t, d: d, o: o };
        });
      }
      return {
        title: def.title,
        sections: { workout: mk('w', def.workout), learn: mk('l', LEARN), am: mk('a', AM), pm: mk('p', def.pm) }
      };
    });
    return { v: 1, days: days };
  }

  function defaultSettings() {
    return {
      theme: 'auto', style: { accent: 'teal', fs: 'm', dense: false, round: 1 }, threshold: 70, weeklyGoal: 5, dayStart: 0, autoEnd: true,
      reminders: {
        on: false,
        items: { workout: { on: true, t: '18:00' }, learn: { on: true, t: '20:00' }, am: { on: true, t: '07:30' }, pm: { on: true, t: '22:30' } }
      }
    };
  }
  function mergeSettings(s) {
    var d = defaultSettings();
    if (!s || typeof s !== 'object') return d;
    Object.keys(d).forEach(function (k) { if (s[k] !== undefined && k !== 'reminders' && k !== 'style') d[k] = s[k]; });
    if (s.style && typeof s.style === 'object') d.style = Object.assign({}, d.style, s.style);
    if (s.reminders) {
      d.reminders.on = !!s.reminders.on;
      Object.keys(s.reminders.items || {}).forEach(function (k) {
        var r = s.reminders.items[k], base = d.reminders.items[k] || { on: true, t: '20:00' };
        if (r) d.reminders.items[k] = { on: r.on !== false, t: /^\d\d:\d\d$/.test(r.t) ? r.t : base.t };
      });
    }
    return d;
  }

  /* ---------- مدل روز ---------- */
  function makeDay(key, plan) {
    var wd = weekdayIdx(key);
    var p = clone(plan.days[wd]);
    SECTIONS.forEach(function (s) { if (s.archived || !p.sections[s.key]) p.sections[s.key] = []; });
    return { date: key, v: 1, plan: p, e: {}, journal: '', mood: 0, report: null, createdAt: Date.now(), updatedAt: Date.now() };
  }
  // هم‌گام‌سازی برنامهٔ امروز با برنامهٔ هفتگی (فعالیت‌های «فقط همین روز» حفظ می‌شوند)
  function resyncDay(day, plan) {
    var fresh = clone(plan.days[weekdayIdx(day.date)]);
    SECTIONS.forEach(function (s) {
      var extra = (day.plan.sections[s.key] || []).filter(function (it) { return it.x; });
      fresh.sections[s.key] = s.archived ? [] : (fresh.sections[s.key] || []).concat(extra);
    });
    day.plan = fresh;
    return day;
  }
  function entry(day, id) {
    if (!day.e[id]) day.e[id] = { d: 0, s: '', t: '', n: '' };
    return day.e[id];
  }
  function hasActivity(day) {
    if (!day) return false;
    if (journalList(day).length || day.mood) return true;
    var e = day.e || {};
    for (var k in e) {
      if (e[k] && (e[k].d || e[k].s || e[k].t || (e[k].n || '').trim() || (e[k].sets && e[k].sets.length))) return true;
    }
    return false;
  }

  /* ---------- محاسبهٔ درصد ---------- */
  function calcDay(day) {
    var res = { sections: {}, done: 0, total: 0, pct: 0, remaining: 0 };
    SECTIONS.forEach(function (s) {
      var items = (day.plan.sections[s.key]) || [];
      var done = 0, total = 0;
      items.forEach(function (it) {
        var e = day.e[it.id];
        var dn = !!(e && e.d);
        if (it.o) { if (dn) { done++; total++; } } else { total++; if (dn) done++; }
      });
      res.sections[s.key] = { done: done, total: total, pct: total ? Math.round(done / total * 100) : null };
      res.done += done; res.total += total;
    });
    res.pct = res.total ? Math.round(res.done / res.total * 100) : 0;
    res.remaining = res.total - res.done;
    return res;
  }

  function dayMapOf(list) {
    var m = new Map();
    list.forEach(function (d) { m.set(d.date, d); });
    return m;
  }
  var OFF_TYPES = { rest: 'مرخصی', sick: 'بیماری', trip: 'سفر' };
  function counted(d) { return !!d && !d.off && hasActivity(d); }   // روز مرخصی/بیماری از آمار کنار گذاشته می‌شود
  function pctOfKey(map, k) {
    var d = map.get(k);
    return counted(d) ? calcDay(d).pct : null;
  }

  /* ---------- زنجیره، XP، هفته ---------- */
  function streakAt(map, key, threshold) {
    var n = 0, k = key, guard = 0;
    for (;;) {
      if (++guard > 6000) break;
      var dd = map.get(k);
      if (dd && dd.off) { k = addDays(k, -1); continue; }   // مرخصی زنجیره را نه می‌شکند و نه می‌شمارد
      var p = pctOfKey(map, k);
      if (p == null || p < threshold) break;
      n++; k = addDays(k, -1);
    }
    return n;
  }
  function streaks(map, today, threshold) {
    var cur = streakAt(map, today, threshold);
    if (cur === 0) cur = streakAt(map, addDays(today, -1), threshold); // امروز هنوز تمام نشده
    var keys = Array.from(map.keys()).filter(function (k) { var p = pctOfKey(map, k); return p != null && p >= threshold; }).sort();
    var best = 0, run = 0, prev = null;
    function offBetween(a, b) {
      for (var x = addDays(a, 1); x < b; x = addDays(x, 1)) { var dd = map.get(x); if (!(dd && dd.off)) return false; }
      return true;
    }
    keys.forEach(function (k) { run = prev && offBetween(prev, k) ? run + 1 : 1; if (run > best) best = run; prev = k; });
    return { current: cur, longest: Math.max(best, cur) };
  }
  function totalXp(map) {
    var xp = 0;
    map.forEach(function (d) {
      if (!hasActivity(d)) return;
      var c = calcDay(d);
      xp += c.done * 5 + (c.total > 0 && c.pct === 100 ? 25 : 0);
    });
    return xp;
  }
  function levelInfo(xp) {
    var level = Math.floor(Math.sqrt(xp / 150)) + 1;
    var base = 150 * (level - 1) * (level - 1), next = 150 * level * level;
    return { level: level, xp: xp, base: base, next: next, progress: (xp - base) / (next - base) };
  }
  function weekInfo(map, today, threshold, goal) {
    var start = weekStart(today), days = [], ok = 0, offN = 0;
    for (var i = 0; i < 7; i++) {
      var k = addDays(start, i), p = pctOfKey(map, k), dd = map.get(k);
      var good = p != null && p >= threshold, off = !!(dd && dd.off);
      if (good) ok++;
      if (off) offN++;
      days.push({ key: k, pct: p, ok: good, off: off, today: k === today, future: k > today });
    }
    var goalEff = Math.max(1, Math.min(goal, 7 - offN));   // هدف هفته با روزهای مرخصی تعدیل می‌شود
    return { start: start, days: days, ok: ok, goal: goalEff, offDays: offN, reached: ok >= goalEff };
  }

  /* ---------- گزارش پایان روز ---------- */
  function buildReport(day, map, opts) {
    opts = opts || {};
    var threshold = opts.threshold || 70;
    var c = calcDay(day);
    var secs = SECTIONS.map(function (s) {
      var r = c.sections[s.key];
      return { key: s.key, name: s.name, done: r.done, total: r.total, pct: r.pct };
    });
    var active = secs.filter(function (s) { return s.pct != null; });

    // میانگین ۷ روز ثبت‌شدهٔ قبل
    var prevKeys = Array.from(map.keys()).filter(function (k) { return k < day.date && counted(map.get(k)); }).sort().reverse().slice(0, 7);
    var prevAvg = prevKeys.length >= 2 ? mean(prevKeys.map(function (k) { return calcDay(map.get(k)).pct; })) : null;
    if (prevAvg != null) prevAvg = Math.round(prevAvg);

    // آیتم‌های انجام‌نشده و ثبت‌های ساعت و توضیح
    var missed = [], timedDone = 0, notes = 0, doneCount = 0;
    SECTIONS.forEach(function (s) {
      (day.plan.sections[s.key] || []).forEach(function (it) {
        var e = day.e[it.id];
        var dn = !!(e && e.d);
        if (dn) { doneCount++; if (e.s || e.t) timedDone++; }
        else if (!it.o) missed.push({ sec: s.key, secName: s.name, text: it.t });
        if (e && (e.n || '').trim()) notes++;
      });
    });
    var streak = streakAt(map, day.date, threshold);

    var strengths = [], weaknesses = [];
    var full = active.filter(function (s) { return s.pct === 100; });
    var good = active.filter(function (s) { return s.pct >= 80 && s.pct < 100; });
    if (full.length) strengths.push(full.length === 1 ? 'همهٔ فعالیت‌های ' + q(full[0].name) + ' انجام شد.' : 'بخش‌های ' + joinFa(full.map(function (s) { return q(s.name); })) + ' کامل انجام شدند.');
    good.forEach(function (s) { strengths.push(q(s.name) + ' با ' + fa(s.pct) + '٪ (' + fa(s.done) + ' از ' + fa(s.total) + ') عملکرد خوبی داشت.'); });
    if (prevAvg != null && c.total && c.pct - prevAvg >= 10) strengths.push('عملکرد این روز ' + fa(c.pct - prevAvg) + ' درصد بالاتر از میانگین ' + fa(prevKeys.length) + ' روز قبل (' + fa(prevAvg) + '٪) بود.');
    if (streak >= 3) strengths.push('زنجیرهٔ پایبندی (حداقل ' + fa(threshold) + '٪) به ' + fa(streak) + ' روز پشت‌سرهم رسید.');
    if (doneCount >= 3 && timedDone / doneCount >= 0.7) strengths.push('برای بیشتر فعالیت‌های انجام‌شده ساعت ثبت شده است؛ داده‌های دقیق‌تری برای تحلیل داری.');
    if (journalList(day).length) strengths.push('در ژورنال این روز یادداشت ثبت شده است.');
    if (!strengths.length) strengths.push('هنوز نقطهٔ قوت مشخصی از داده‌های این روز بیرون نیامده است.');

    var low = active.filter(function (s) { return s.pct < 50; });
    low.forEach(function (s) {
      weaknesses.push(s.pct === 0 ? q(s.name) + ' اصلاً شروع نشد (' + fa(s.total) + ' فعالیت).' : q(s.name) + ' فقط ' + fa(s.pct) + '٪ انجام شد (' + fa(s.done) + ' از ' + fa(s.total) + ').');
    });
    if (missed.length && missed.length <= 6 && low.length < active.length) {
      var shown = missed.slice(0, 3).map(function (m) { return m.text; });
      weaknesses.push('انجام‌نشده: ' + joinFa(shown) + (missed.length > 3 ? ' و ' + fa(missed.length - 3) + ' مورد دیگر' : '') + '.');
    }
    if (prevAvg != null && c.total && prevAvg - c.pct >= 10) weaknesses.push('عملکرد این روز ' + fa(prevAvg - c.pct) + ' درصد پایین‌تر از میانگین ' + fa(prevKeys.length) + ' روز قبل (' + fa(prevAvg) + '٪) بود.');
    if (doneCount >= 3 && timedDone / doneCount < 0.5) weaknesses.push('برای ' + fa(doneCount - timedDone) + ' فعالیت انجام‌شده ساعتی ثبت نشده است.');
    if (c.total && doneCount === 0) weaknesses.splice(0, weaknesses.length, 'هیچ فعالیتی در این روز تیک نخورده است.');
    if (!weaknesses.length) weaknesses.push('ضعف مشخصی در داده‌های این روز دیده نمی‌شود.');

    // جمع‌بندی
    var head;
    if (day.off) head = 'این روز به‌عنوان ' + OFF_TYPES[day.off] + ' علامت خورده و از آمار و زنجیره کنار گذاشته شده است.';
    else if (!c.total) head = 'برای این روز فعالیتی تعریف نشده است.';
    else if (c.pct === 100) head = 'برنامهٔ روز به‌طور کامل انجام شد.';
    else if (c.pct >= 80) head = 'روز خوبی بود؛ بیشتر برنامه انجام شد.';
    else if (c.pct >= 60) head = 'عملکرد قابل‌قبول بود، اما چند مورد جا ماند.';
    else if (c.pct >= 40) head = 'حدود نیمی از برنامه انجام شد.';
    else if (c.pct > 0) head = 'فقط بخش کوچکی از برنامه انجام شد.';
    else head = 'در این روز فعالیتی تیک نخورده است.';
    var parts = [head];
    if (c.total) parts.push(fa(c.done) + ' از ' + fa(c.total) + ' فعالیت (' + fa(c.pct) + '٪) انجام شد.');
    var best = null, worst = null;
    active.forEach(function (s) {
      if (!best || s.pct > best.pct) best = s;
      if (!worst || s.pct < worst.pct) worst = s;
    });
    if (best && worst && best.pct !== worst.pct) parts.push('قوی‌ترین بخش ' + q(best.name) + ' (' + fa(best.pct) + '٪) و ضعیف‌ترین بخش ' + q(worst.name) + ' (' + fa(worst.pct) + '٪) بود.');
    if (prevAvg != null && c.total) {
      var diff = c.pct - prevAvg;
      parts.push(Math.abs(diff) < 5 ? 'نزدیک به میانگین روزهای اخیر (' + fa(prevAvg) + '٪) بود.' : 'نسبت به میانگین روزهای اخیر (' + fa(prevAvg) + '٪) ' + fa(Math.abs(diff)) + ' درصد ' + (diff > 0 ? 'بهتر' : 'ضعیف‌تر') + ' بود.');
    }
    if (c.total && worst && worst.pct < 100 && c.pct < 100) parts.push('پیشنهاد روز بعد: شروع را با ' + q(worst.name) + ' انجام بده.');
    else if (c.pct === 100) parts.push('پیشنهاد روز بعد: همین ریتم را حفظ کن.');
    if (day.mood) parts.push('حال ثبت‌شدهٔ روز: ' + fa(day.mood) + ' از ۵.');

    var report = {
      pct: c.pct, done: c.done, total: c.total, remaining: c.remaining, sections: secs,
      missed: missed, strengths: strengths, weaknesses: weaknesses, summary: parts.join(' '),
      streak: streak, prevAvg: prevAvg, generatedAt: Date.now()
    };
    report.text = reportText(day, report);
    return report;
  }
  function reportText(day, r) {
    var lines = ['LEVEL UP — ارزیابی ' + fmtJalali(day.date) + ' (' + J.WEEKDAYS[weekdayIdx(day.date)] + ')', '',
      'پیشرفت کل: ' + fa(r.pct) + '٪ (' + fa(r.done) + ' از ' + fa(r.total) + ')'];
    r.sections.forEach(function (s) { if (s.pct != null) lines.push('- ' + s.name + ': ' + fa(s.pct) + '٪ (' + fa(s.done) + '/' + fa(s.total) + ')'); });
    lines.push('', 'نقاط قوت:'); r.strengths.forEach(function (t) { lines.push('• ' + t); });
    lines.push('', 'نقاط ضعف:'); r.weaknesses.forEach(function (t) { lines.push('• ' + t); });
    lines.push('', r.summary);
    if (journalList(day).length) lines.push('', 'ژورنال: ' + journalText(day));
    return lines.join('\n');
  }

  /* ---------- آمار ---------- */
  function computeStats(map, today, opts) {
    opts = opts || {};
    var threshold = opts.threshold || 70;
    var rows = Array.from(map.values()).filter(counted).sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .map(function (d) { return { date: d.date, day: d, c: calcDay(d) }; });
    var out = { totalDays: rows.length, rows: rows };
    out.avg = rows.length ? Math.round(mean(rows.map(function (r) { return r.c.pct; }))) : null;
    out.totalDone = rows.reduce(function (s, r) { return s + r.c.done; }, 0);
    out.best = null; out.worst = null;
    rows.forEach(function (r) {
      if (!out.best || r.c.pct >= out.best.c.pct) out.best = r;
      if (!out.worst || r.c.pct < out.worst.c.pct) out.worst = r;
    });
    out.sectionAvg = SECTIONS.map(function (s) {
      var v = rows.map(function (r) { return r.c.sections[s.key].pct; }).filter(function (p) { return p != null; });
      return { key: s.key, name: s.name, avg: v.length ? Math.round(mean(v)) : null, n: v.length };
    });
    out.adherentDays = rows.filter(function (r) { return r.c.pct >= threshold; }).length;
    var moods = rows.map(function (r) { return r.day.mood; }).filter(Boolean);
    out.moodAvg = moods.length ? Math.round(mean(moods) * 10) / 10 : null;
    out.streaks = streaks(map, today, threshold);
    out.xp = totalXp(map);
    out.level = levelInfo(out.xp);

    out.series = function (n) {
      var r = [];
      for (var i = n - 1; i >= 0; i--) { var k = addDays(today, -i); r.push({ key: k, pct: pctOfKey(map, k) }); }
      return r;
    };
    out.weeks = function (n) {
      var start = weekStart(today), r = [];
      for (var i = n - 1; i >= 0; i--) {
        var ws = addDays(start, -7 * i), vals = [], ok = 0;
        for (var j = 0; j < 7; j++) {
          var p = pctOfKey(map, addDays(ws, j));
          if (p != null) { vals.push(p); if (p >= threshold) ok++; }
        }
        r.push({ start: ws, avg: vals.length ? Math.round(mean(vals)) : null, count: vals.length, ok: ok });
      }
      return r;
    };
    // میانگین متحرک ۷ روزه
    out.moving = function (n) {
      var r = [];
      for (var i = n - 1; i >= 0; i--) {
        var vals = [];
        for (var j = 0; j < 7; j++) { var p = pctOfKey(map, addDays(today, -i - j)); if (p != null) vals.push(p); }
        r.push({ key: addDays(today, -i), pct: vals.length ? Math.round(mean(vals)) : null });
      }
      return r;
    };
    // روند: شیب خط رگرسیون روی ۳۰ روز اخیر (درصد در هفته)
    var pts = out.series(30).map(function (s, i) { return s.pct == null ? null : { x: i, y: s.pct }; }).filter(Boolean);
    if (pts.length >= 5) {
      var mx = mean(pts.map(function (p) { return p.x; })), my = mean(pts.map(function (p) { return p.y; }));
      var num = 0, den = 0;
      pts.forEach(function (p) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) * (p.x - mx); });
      out.trend = den ? Math.round(num / den * 7 * 10) / 10 : 0;
    } else out.trend = null;
    var last7 = out.series(7).map(function (s) { return s.pct; }).filter(function (p) { return p != null; });
    var prev7 = [];
    for (var i = 7; i < 14; i++) { var pp = pctOfKey(map, addDays(today, -i)); if (pp != null) prev7.push(pp); }
    out.last7 = last7.length ? Math.round(mean(last7)) : null;
    out.prev7 = prev7.length ? Math.round(mean(prev7)) : null;
    return out;
  }

  /* ---------- ژورنال و متن تحلیل ---------- */
  function journalList(day) {
    var out = (day.j || []).filter(function (e) { return e && (e.text || '').trim(); })
      .map(function (e) { return { id: e.id, t: e.t || '', text: e.text.trim() }; });
    if ((day.journal || '').trim()) out.unshift({ id: 'legacy', t: '', text: day.journal.trim() });
    return out;
  }
  function journalText(day) { return journalList(day).map(function (e) { return e.text; }).join('\n'); }
  function itemLine(sec, it, e) {
    var s = '- [' + SEC_NAME[sec] + '] ' + it.t + (it.d ? ' (' + it.d + ')' : '');
    if (e && e.sets && e.sets.length) s += ' | ست‌ها: ' + setsText(e);
    if (e && (e.s || e.t)) s += ' | ساعت: ' + (e.s ? fa(e.s) : '؟') + ' تا ' + (e.t ? fa(e.t) : '؟');
    if (e && (e.n || '').trim()) s += ' | توضیح: ' + e.n.trim();
    return s;
  }
  var ASK_DAY = 'لطفاً داده‌های یک روز از برنامهٔ شخصی من را تحلیل کن. فقط بر اساس همین داده‌ها بنویس: نقاط قوت، نقاط ضعف، ارتباط بین اتفاقاتی که در ژورنال نوشتم و عملکردم در برنامه، و ۳ پیشنهاد عملی برای فردا. اگر داده کافی نیست، صریح بگو.';
  var ASK_WEEK = 'لطفاً داده‌های یک هفته از برنامهٔ شخصی من را تحلیل کن. فقط بر اساس همین داده‌ها بنویس: الگوهای تکرارشونده، روزها و بخش‌های قوت و ضعف، ارتباط بین اتفاقات ژورنال و افت یا اوج عملکرد، و ۳ هدف مشخص برای هفتهٔ بعد. اگر داده کافی نیست، صریح بگو.';

  // فقط داده‌های همان یک روز
  function analysisDayText(day, ctx) {
    var c = calcDay(day), wd = weekdayIdx(day.date), out = [ASK_DAY, ''];
    out.push('روز: ' + J.WEEKDAYS[wd] + ' ' + fmtJalali(day.date) + ' (' + fmtGregorian(day.date) + ')');
    out.push('عنوان تمرین: ' + day.plan.title);
    out.push('پیشرفت کل: ' + fa(c.pct) + '٪ (' + fa(c.done) + ' از ' + fa(c.total) + ' فعالیت)');
    SECTIONS.forEach(function (s) {
      var r = c.sections[s.key];
      if (r.total) out.push('- ' + s.name + ': ' + fa(r.pct) + '٪ (' + fa(r.done) + ' از ' + fa(r.total) + ')');
    });
    if (day.mood) out.push('حال روز: ' + fa(day.mood) + ' از ۵');
    if (day.off) out.push('وضعیت روز: ' + OFF_TYPES[day.off] + ' (از آمار کنار گذاشته شده)');
    if (ctx && ctx.trackers) {
      var tv = ctx.trackers.filter(function (t) { return trackerVal(day, t) != null && (t.kind !== 'sum' || trackerVal(day, t) > 0); }).map(function (t) { return t.name + ': ' + fmtNum(trackerVal(day, t)) + ' ' + t.unit; });
      if (tv.length) out.push('شمارنده‌ها: ' + tv.join('، '));
    }
    var done = [], missed = [];
    SECTIONS.forEach(function (s) {
      (day.plan.sections[s.key] || []).forEach(function (it) {
        var e = day.e[it.id];
        if (e && e.d) done.push(itemLine(s.key, it, e));
        else if (!it.o) missed.push('- [' + s.name + '] ' + it.t + ((e && (e.n || '').trim()) ? ' | توضیح: ' + e.n.trim() : ''));
      });
    });
    out.push('', 'فعالیت‌های انجام‌شده (' + fa(done.length) + '):'); out.push(done.length ? done.join('\n') : '- هیچ‌کدام');
    out.push('', 'فعالیت‌های انجام‌نشده (' + fa(missed.length) + '):'); out.push(missed.length ? missed.join('\n') : '- هیچ‌کدام');
    var jl = journalList(day);
    out.push('', 'ژورنال روز:');
    out.push(jl.length ? jl.map(function (e) { return (e.t ? '[' + fa(e.t) + '] ' : '') + e.text; }).join('\n') : '(چیزی در ژورنال ثبت نشده است)');
    return out.join('\n');
  }

  // هفتهٔ شنبه تا جمعه که روز داده‌شده در آن است
  function analysisWeekText(anyKey, map, o) {
    o = o || {};
    var threshold = o.threshold || 70, start = weekStart(anyKey), end = addDays(start, 6);
    var out = [ASK_WEEK, '', 'هفته: از ' + fmtJalali(start) + ' تا ' + fmtJalali(end) + ' (' + fmtGregorian(start) + ' تا ' + fmtGregorian(end) + ')'];
    var rows = [], secAcc = {};
    SECTIONS.forEach(function (s) { secAcc[s.key] = []; });
    var lines = [];
    for (var i = 0; i < 7; i++) {
      var k = addDays(start, i), d = map.get(k), head = J.WEEKDAYS[i] + ' ' + fmtJalali(k, false);
      if (d && d.off) { lines.push('', head + ': ' + OFF_TYPES[d.off] + ' (کنار گذاشته شد)'); continue; }
      if (!d || !hasActivity(d)) { lines.push('', head + ': ثبت نشده'); continue; }
      var c = calcDay(d); rows.push(c);
      SECTIONS.forEach(function (s) { if (c.sections[s.key].pct != null) secAcc[s.key].push(c.sections[s.key].pct); });
      var secTxt = SECTIONS.filter(function (s) { return c.sections[s.key].total; }).map(function (s) { return s.name + ' ' + fa(c.sections[s.key].pct) + '٪'; }).join('، ');
      lines.push('', head + ' — ' + d.plan.title + ': ' + fa(c.pct) + '٪ (' + fa(c.done) + ' از ' + fa(c.total) + ')' + (d.mood ? ' | حال: ' + fa(d.mood) + ' از ۵' : ''));
      var setl = [];
      (d.plan.sections.workout || []).forEach(function (it) { var e = d.e[it.id]; if (e && e.sets && e.sets.length) setl.push(it.t + ' ' + setsText(e)); });
      if (setl.length) lines.push('ست‌ها: ' + setl.join(' | '));
      lines.push('بخش‌ها: ' + secTxt);
      var missed = [];
      SECTIONS.forEach(function (s) { (d.plan.sections[s.key] || []).forEach(function (it) { var e = d.e[it.id]; if (!(e && e.d) && !it.o) missed.push(it.t + ' (' + s.name + ')'); }); });
      if (missed.length) lines.push('انجام‌نشده: ' + missed.join('، '));
      var notes = [];
      SECTIONS.forEach(function (s) { (d.plan.sections[s.key] || []).forEach(function (it) { var e = d.e[it.id]; if (e && (e.n || '').trim()) notes.push(it.t + ': ' + e.n.trim()); }); });
      if (notes.length) lines.push('توضیح فعالیت‌ها: ' + notes.join(' | '));
      var jl = journalList(d);
      if (jl.length) { lines.push('ژورنال:'); jl.forEach(function (e) { lines.push((e.t ? '[' + fa(e.t) + '] ' : '') + e.text); }); }
    }
    var avg = rows.length ? Math.round(mean(rows.map(function (c) { return c.pct; }))) : null;
    var okDays = rows.filter(function (c) { return c.pct >= threshold; }).length;
    out.push('روزهای ثبت‌شده: ' + fa(rows.length) + ' از ۷' + (avg != null ? ' | میانگین پیشرفت: ' + fa(avg) + '٪ | روزهای پایبند (حداقل ' + fa(threshold) + '٪): ' + fa(okDays) : ''));
    var secAvg = SECTIONS.filter(function (s) { return secAcc[s.key].length; }).map(function (s) { return s.name + ' ' + fa(Math.round(mean(secAcc[s.key]))) + '٪'; });
    if (secAvg.length) out.push('میانگین بخش‌ها: ' + secAvg.join('، '));
    return out.concat(lines).join('\n');
  }

  /* ---------- شمارنده‌ها (آب، خواب، وزن …) ---------- */
  function trackerVal(day, t) {
    var v = day && day.tr ? day.tr[t.id] : undefined;
    if (typeof v !== 'number') return t.kind === 'sum' ? 0 : null;
    return v;
  }
  function fmtNum(n) { return fa(Math.round(n * 100) / 100); }
  function trackerSeries(map, t, today, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var k = addDays(today, -i), d = map.get(k), v = d && d.tr && typeof d.tr[t.id] === 'number' ? d.tr[t.id] : null;
      out.push({ key: k, v: v });
    }
    return out;
  }

  /* ---------- ثبت وزنه و تکرار ---------- */
  function exerciseStats(map) {
    var out = {};
    map.forEach(function (day) {
      var list = (day.plan && day.plan.sections && day.plan.sections.workout) || [];
      list.forEach(function (it) {
        var e = day.e[it.id];
        if (!e || !e.sets || !e.sets.length) return;
        var sets = e.sets.filter(function (x) { return x && x.r > 0; });
        if (!sets.length) return;
        var name = it.t.trim(), maxR = 0, maxW = 0, vol = 0, tot = 0;
        sets.forEach(function (x) { tot += x.r; if (x.r > maxR) maxR = x.r; if ((x.w || 0) > maxW) maxW = x.w; vol += x.r * (x.w > 0 ? x.w : 1); });
        (out[name] = out[name] || []).push({ date: day.date, maxReps: maxR, maxWeight: maxW, volume: Math.round(vol * 10) / 10, totalReps: tot, sets: sets.length });
      });
    });
    Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a.date < b.date ? -1 : 1; }); });
    return out;
  }
  function setsText(e) {
    if (!e || !e.sets) return '';
    var a = e.sets.filter(function (x) { return x && x.r > 0; }).map(function (x) { return fa(x.r) + (x.w > 0 ? '×' + fa(x.w) + 'kg' : ''); });
    return a.join('، ');
  }

  /* ---------- کارهای تکراری ---------- */
  function stepDate(k, rep, dom) {
    if (rep === 'daily') return addDays(k, 1);
    if (rep === 'weekly') return addDays(k, 7);
    if (rep === 'monthly') {
      var j = jalaliOf(k), y = j.y, m = j.m + 1;
      if (m > 12) { m = 1; y++; }
      return keyFromJalali(y, m, Math.min(dom || j.d, J.monthLength(y, m)));
    }
    return k;
  }
  // اولین تکرار بعد از «امروز»
  function nextOccurrence(date, rep, dom, today) {
    var n = stepDate(date, rep, dom), g = 0;
    while (n <= today && g++ < 4000) n = stepDate(n, rep, dom);
    return n;
  }

  /* ---------- مرور هفته ---------- */
  function computeWeekReview(map, startKey, o) {
    o = o || {};
    var threshold = o.threshold || 70, today = o.today || startKey;
    var days = [], vals = [], moods = [], jn = 0, offN = 0, missing = 0;
    var secAcc = {}; SECTIONS.forEach(function (s) { secAcc[s.key] = []; });
    for (var i = 0; i < 7; i++) {
      var k = addDays(startKey, i), d = map.get(k), rec = counted(d), off = !!(d && d.off);
      var c = rec ? calcDay(d) : null;
      if (off) offN++;
      if (!rec && !off && k <= today) missing++;
      if (rec) { vals.push(c.pct); SECTIONS.forEach(function (s) { if (c.sections[s.key].pct != null) secAcc[s.key].push(c.sections[s.key].pct); }); }
      if (d && d.mood) moods.push(d.mood);
      if (d) jn += journalList(d).length;
      days.push({ key: k, pct: rec ? c.pct : null, off: off, future: k > today });
    }
    var prevVals = [];
    for (var j = 7; j < 14; j++) { var pp = pctOfKey(map, addDays(startKey, j - 14)); if (pp != null) prevVals.push(pp); }
    var avg = vals.length ? Math.round(mean(vals)) : null, prevAvg = prevVals.length ? Math.round(mean(prevVals)) : null;
    var adherent = vals.filter(function (v) { return v >= threshold; }).length;
    var secAvg = SECTIONS.filter(function (s) { return secAcc[s.key].length; }).map(function (s) { return { key: s.key, name: s.name, avg: Math.round(mean(secAcc[s.key])) }; });
    var best = null, worst = null;
    days.forEach(function (x) { if (x.pct == null) return; if (!best || x.pct > best.pct) best = x; if (!worst || x.pct < worst.pct) worst = x; });

    // الگوی روز هفته در ۴ هفتهٔ اخیر
    var byWd = [[], [], [], [], [], [], []];
    for (var w = 0; w < 28; w++) { var kk = addDays(startKey, 6 - w); var pv = pctOfKey(map, kk); if (pv != null) byWd[weekdayIdx(kk)].push(pv); }
    var wdAvg = byWd.map(function (a) { return a.length >= 3 ? Math.round(mean(a)) : null; });
    var allW = wdAvg.filter(function (x) { return x != null; });
    var wdWorst = null;
    if (allW.length >= 4) { var mw = mean(allW); wdAvg.forEach(function (v, ix) { if (v != null && mw - v >= 15 && (!wdWorst || v < wdWorst.v)) wdWorst = { idx: ix, v: v }; }); }

    var tips = [];
    if (!vals.length) tips.push('این هفته هنوز ثبتی نداری؛ از روز اول شروع کن و آمار خودش ساخته می‌شود.');
    else {
      if (avg >= threshold) tips.push('هفتهٔ خوبی بود: میانگین ' + fa(avg) + '٪ و ' + fa(adherent) + ' روز پایبند.');
      else tips.push('میانگین هفته ' + fa(avg) + '٪ بود و فقط ' + fa(adherent) + ' روز به آستانهٔ ' + fa(threshold) + '٪ رسید.');
      if (prevAvg != null) { var dl = avg - prevAvg; tips.push(Math.abs(dl) < 3 ? 'نسبت به هفتهٔ قبل (' + fa(prevAvg) + '٪) تقریباً ثابت بودی.' : 'نسبت به هفتهٔ قبل (' + fa(prevAvg) + '٪) ' + fa(Math.abs(dl)) + ' درصد ' + (dl > 0 ? 'بهتر' : 'ضعیف‌تر') + ' بودی.'); }
      var weak = secAvg.slice().sort(function (a, b) { return a.avg - b.avg; })[0];
      if (weak && weak.avg < 70) tips.push('ضعیف‌ترین بخش «' + weak.name + '» با ' + fa(weak.avg) + '٪ بود؛ هفتهٔ بعد فقط یک کار کوچک از همین بخش را هر روز ثابت نگه دار.');
      if (wdWorst) tips.push('در ۴ هفتهٔ اخیر «' + J.WEEKDAYS[wdWorst.idx] + '»‌ها ضعیف‌ترین روز تو بوده‌اند (میانگین ' + fa(wdWorst.v) + '٪). برای آن روز برنامهٔ سبک‌تری بچین.');
    }
    if (missing) tips.push(fa(missing) + ' روز از هفته بدون ثبت ماند.');
    if (offN) tips.push(fa(offN) + ' روز مرخصی/بیماری از آمار کنار گذاشته شد.');
    return { start: startKey, end: addDays(startKey, 6), days: days, recorded: vals.length, avg: avg, prevAvg: prevAvg, adherent: adherent, secAvg: secAvg,
      best: best, worst: worst, moodAvg: moods.length ? Math.round(mean(moods) * 10) / 10 : null, journalCount: jn, offDays: offN, missing: missing, tips: tips };
  }

  var L = {
    SECTIONS: SECTIONS, SEC_NAME: SEC_NAME, fa: fa, esc: esc, uid: uid, clone: clone, mean: mean, pad: pad,
    keyFromDate: keyFromDate, dateFromKey: dateFromKey, addDays: addDays, diffDays: diffDays, weekdayIdx: weekdayIdx,
    weekStart: weekStart, todayKey: todayKey, jalaliOf: jalaliOf, keyFromJalali: keyFromJalali,
    fmtJalali: fmtJalali, fmtJalaliNum: fmtJalaliNum, fmtGregorian: fmtGregorian, nowHM: nowHM,
    buildDefaultPlan: buildDefaultPlan, defaultSettings: defaultSettings, mergeSettings: mergeSettings,
    makeDay: makeDay, resyncDay: resyncDay, entry: entry, hasActivity: hasActivity, calcDay: calcDay,
    dayMapOf: dayMapOf, pctOfKey: pctOfKey, streakAt: streakAt, streaks: streaks, totalXp: totalXp, levelInfo: levelInfo,
    setSections: setSections, counted: counted, OFF_TYPES: OFF_TYPES, trackerVal: trackerVal, fmtNum: fmtNum, trackerSeries: trackerSeries,
    exerciseStats: exerciseStats, setsText: setsText, stepDate: stepDate, nextOccurrence: nextOccurrence, computeWeekReview: computeWeekReview, activeSections: activeSections, weekInfo: weekInfo, buildReport: buildReport, computeStats: computeStats,
    journalList: journalList, journalText: journalText, analysisDayText: analysisDayText, analysisWeekText: analysisWeekText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
  root.Logic = L;
})(typeof window !== 'undefined' ? window : globalThis);
