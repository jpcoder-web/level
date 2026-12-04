/* LEVEL UP — لایه ذخیره‌سازی پایدار (IndexedDB + جایگزین localStorage) */
(function (root) {
  'use strict';
  var DB_NAME = 'levelup-db';
  var DB_VERSION = 1;
  var SCHEMA = 1;
  var LS = 'lu:';

  var days = new Map();      // date -> day
  var meta = {};             // key -> value
  var dirtyDays = new Set();
  var dirtyMeta = new Set();
  var deletedDays = new Set();
  var timer = null;
  var db = null;
  var mode = 'idb';
  var listeners = { saved: [], error: [] };

  function emit(type, arg) { listeners[type].forEach(function (f) { try { f(arg); } catch (e) { /* ignore */ } }); }

  /* ---------- IndexedDB ---------- */
  function openIDB() {
    return new Promise(function (resolve, reject) {
      if (!root.indexedDB) return reject(new Error('no-idb'));
      var req = root.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var d = req.result;
        // مهاجرت نسخه‌ها: فقط ساختارهای ناموجود ساخته می‌شوند و داده‌ها هرگز پاک نمی‌شوند.
        if (!d.objectStoreNames.contains('days')) d.createObjectStore('days', { keyPath: 'date' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-open-failed')); };
      req.onblocked = function () { reject(new Error('idb-blocked')); };
    });
  }
  function idbGetAll(name) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(name, 'readonly');
      var rq = tx.objectStore(name).getAll();
      rq.onsuccess = function () { resolve(rq.result || []); };
      rq.onerror = function () { reject(rq.error); };
    });
  }
  function idbWrite(daysToPut, daysToDelete, metaToPut) {
    return new Promise(function (resolve, reject) {
      var names = ['days', 'meta'];
      var tx = db.transaction(names, 'readwrite');
      var ds = tx.objectStore('days'), ms = tx.objectStore('meta');
      daysToPut.forEach(function (d) { ds.put(d); });
      daysToDelete.forEach(function (k) { ds.delete(k); });
      metaToPut.forEach(function (m) { ms.put(m); });
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('tx-aborted')); };
    });
  }
  function idbClear() {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(['days', 'meta'], 'readwrite');
      tx.objectStore('days').clear();
      tx.objectStore('meta').clear();
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  /* ---------- localStorage fallback ---------- */
  function lsLoad() {
    var out = { days: [], meta: [] };
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k.indexOf(LS + 'day:') === 0) { try { out.days.push(JSON.parse(localStorage.getItem(k))); } catch (e) { /* skip */ } }
      else if (k.indexOf(LS + 'meta:') === 0) { try { out.meta.push({ key: k.slice((LS + 'meta:').length), value: JSON.parse(localStorage.getItem(k)) }); } catch (e) { /* skip */ } }
    }
    return out;
  }
  function lsWrite(daysToPut, daysToDelete, metaToPut) {
    daysToPut.forEach(function (d) { localStorage.setItem(LS + 'day:' + d.date, JSON.stringify(d)); });
    daysToDelete.forEach(function (k) { localStorage.removeItem(LS + 'day:' + k); });
    metaToPut.forEach(function (m) { localStorage.setItem(LS + 'meta:' + m.key, JSON.stringify(m.value)); });
    return Promise.resolve();
  }
  function lsClear() {
    Object.keys(localStorage).filter(function (k) { return k.indexOf(LS) === 0; }).forEach(function (k) { localStorage.removeItem(k); });
    return Promise.resolve();
  }

  /* ---------- API ---------- */
  function init() {
    return openIDB().then(function (d) {
      db = d; mode = 'idb';
      return Promise.all([idbGetAll('days'), idbGetAll('meta')]);
    }).catch(function () {
      mode = 'localstorage';
      var r = lsLoad();
      return [r.days, r.meta];
    }).then(function (res) {
      res[0].forEach(function (d) { if (d && d.date) days.set(d.date, d); });
      res[1].forEach(function (m) { if (m && m.key) meta[m.key] = m.value; });
      return { mode: mode, days: days.size };
    });
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirtyDays.size && !dirtyMeta.size && !deletedDays.size) return Promise.resolve();
    var putDays = Array.from(dirtyDays).filter(function (k) { return days.has(k); }).map(function (k) { return days.get(k); });
    var delDays = Array.from(deletedDays);
    var putMeta = Array.from(dirtyMeta).map(function (k) { return { key: k, value: meta[k] }; });
    dirtyDays.clear(); dirtyMeta.clear(); deletedDays.clear();
    var w = mode === 'idb' ? idbWrite : lsWrite;
    return w(putDays, delDays, putMeta).then(function () {
      emit('saved', Date.now());
    }).catch(function (err) {
      // در صورت خطا، دادهٔ ذخیره‌نشده دوباره در صف قرار می‌گیرد
      putDays.forEach(function (d) { dirtyDays.add(d.date); });
      delDays.forEach(function (k) { deletedDays.add(k); });
      putMeta.forEach(function (m) { dirtyMeta.add(m.key); });
      emit('error', err);
    });
  }
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 250);
  }

  function getDay(key) { return days.get(key) || null; }
  function saveDay(day) {
    day.updatedAt = Date.now();
    days.set(day.date, day);
    dirtyDays.add(day.date);
    schedule();
  }
  function allDays() { return Array.from(days.values()); }
  function getMeta(key, fallback) { return Object.prototype.hasOwnProperty.call(meta, key) ? meta[key] : fallback; }
  function setMeta(key, value) { meta[key] = value; dirtyMeta.add(key); schedule(); }

  function exportAll() {
    return {
      app: 'LEVEL UP',
      schema: SCHEMA,
      exportedAt: new Date().toISOString(),
      settings: meta.settings || null,
      plan: meta.plan || null,
      sections: meta.sections || [],
      trackers: meta.trackers || [],
      tasks: meta.tasks || [],
      trackers: meta.trackers || [],
      days: allDays().sort(function (a, b) { return a.date < b.date ? -1 : 1; })
    };
  }

  function validate(data) {
    if (!data || typeof data !== 'object') return 'ساختار فایل معتبر نیست.';
    if (data.app !== 'LEVEL UP') return 'این فایل پشتیبان LEVEL UP نیست.';
    if (typeof data.schema !== 'number' || data.schema > SCHEMA) return 'این فایل با نسخهٔ جدیدتری از برنامه ساخته شده است.';
    if (!Array.isArray(data.days)) return 'فهرست روزها در فایل وجود ندارد.';
    for (var i = 0; i < data.days.length; i++) {
      var d = data.days[i];
      if (!d || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return 'یکی از روزها تاریخ معتبر ندارد.';
      if (!d.plan || typeof d.plan !== 'object' || !d.plan.sections) return 'ساختار برنامهٔ روز ' + d.date + ' معتبر نیست.';
      if (d.e && typeof d.e !== 'object') return 'ثبت‌های روز ' + d.date + ' معتبر نیست.';
    }
    return null;
  }

  // mode: 'merge' | 'replace'
  function importAll(data, how) {
    var err = validate(data);
    if (err) return Promise.reject(new Error(err));
    var added = 0, updated = 0, kept = 0;
    if (how === 'replace') {
      Array.from(days.keys()).forEach(function (k) { deletedDays.add(k); });
      days.clear();
    }
    data.days.forEach(function (d) {
      var cur = days.get(d.date);
      if (!cur) { added++; }
      else if ((cur.updatedAt || 0) >= (d.updatedAt || 0)) { kept++; return; }
      else { updated++; }
      days.set(d.date, d);
      deletedDays.delete(d.date);
      dirtyDays.add(d.date);
    });
    if (data.plan && (how === 'replace' || !meta.plan)) { meta.plan = data.plan; dirtyMeta.add('plan'); }
    if (data.settings && how === 'replace') { meta.settings = data.settings; dirtyMeta.add('settings'); }
    if (Array.isArray(data.sections)) {
      var cur = how === 'replace' ? [] : (meta.sections || []).slice();
      data.sections.forEach(function (c) { if (c && c.key && !cur.some(function (x) { return x.key === c.key; })) cur.push(c); });
      meta.sections = cur; dirtyMeta.add('sections');
    }
    if (Array.isArray(data.trackers)) {
      var cr = how === 'replace' ? [] : (meta.trackers || []).slice();
      data.trackers.forEach(function (t) { if (t && t.id && !cr.some(function (x) { return x.id === t.id; })) cr.push(t); });
      meta.trackers = cr; dirtyMeta.add('trackers');
    }
    if (Array.isArray(data.trackers)) {
      var tr = how === 'replace' ? [] : (meta.trackers || []).slice();
      data.trackers.forEach(function (t) { if (t && t.id && !tr.some(function (x) { return x.id === t.id; })) tr.push(t); });
      meta.trackers = tr; dirtyMeta.add('trackers');
    }
    if (Array.isArray(data.tasks)) {
      var ct = how === 'replace' ? [] : (meta.tasks || []).slice();
      data.tasks.forEach(function (t) { if (t && t.id && !ct.some(function (x) { return x.id === t.id; })) ct.push(t); });
      meta.tasks = ct; dirtyMeta.add('tasks');
    }
    return flush().then(function () { return { added: added, updated: updated, kept: kept }; });
  }

  function clearAll() {
    days.clear(); meta = {};
    dirtyDays.clear(); dirtyMeta.clear(); deletedDays.clear();
    if (timer) { clearTimeout(timer); timer = null; }
    return (mode === 'idb' ? idbClear() : lsClear());
  }

  root.addEventListener('pagehide', flush);
  root.document && root.document.addEventListener('visibilitychange', function () {
    if (root.document.visibilityState === 'hidden') flush();
  });

  root.Store = {
    init: init, flush: flush, getDay: getDay, saveDay: saveDay, allDays: allDays,
    getMeta: getMeta, setMeta: setMeta, exportAll: exportAll, importAll: importAll, validate: validate,
    clearAll: clearAll, mode: function () { return mode; }, SCHEMA: SCHEMA,
    on: function (type, fn) { listeners[type].push(fn); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
