/* 错题辨析词 → 自动归入「我的收藏」
 * 只读写 localStorage 里的 wordFavoritesV1（与 shim.js 同一份结构），不加载题库，轻量。
 * 数据源：data/weeku/index.json + data/weeku/<日期>.json（由 build_weeku.py 每日生成）
 */
(function () {
  'use strict';
  var FAVKEY = 'wordFavoritesV1';
  var EXCLKEY = 'weekuExclV1';
  var AUTOKEY = 'weekuAutoV1';
  var PAIRKEY = 'weekuPairsV1';

  function loadJSON(k, dflt) {
    try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? dflt : v; } catch (e) { return dflt; }
  }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function autoOn() { try { return localStorage.getItem(AUTOKEY) !== '0'; } catch (e) { return true; } }
  function setAuto(on) {
    try { on ? localStorage.removeItem(AUTOKEY) : localStorage.setItem(AUTOKEY, '0'); } catch (e) {}
  }

  function importer() {
    if (!autoOn()) return Promise.resolve({ added: 0, skipped: true });
    return fetch('data/weeku/index.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (idx) {
        if (!idx || !idx.days || !idx.days.length) return { added: 0 };
        var days = idx.days.slice(0, 45).map(function (d) { return d.d; });
        return Promise.all(days.map(function (d) {
          return fetch('data/weeku/' + d + '.json', { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; });
        })).then(function (list) {
          var fav = loadJSON(FAVKEY, { words: {} });
          if (!fav || !fav.words || typeof fav.words !== 'object') fav = { words: {} };
          var excl = loadJSON(EXCLKEY, []);
          if (!Array.isArray(excl)) excl = [];
          var pairsStore = loadJSON(PAIRKEY, {});
          if (!pairsStore || typeof pairsStore !== 'object' || Array.isArray(pairsStore)) pairsStore = {};
          var added = 0, changed = false, pChanged = false;
          list.forEach(function (day) {
            if (!day || !day.pairs) return;
            var ts = Date.parse(day.date + 'T19:00:00');
            if (isNaN(ts)) ts = Date.now();
            day.pairs.forEach(function (p) {
              var pmeta = { id: p.id, w: p.w, alt: p.alt, no: p.no, blanks: p.blanks || 1, kp: p.kp, kind: p.kind,
                            note: p.note || '', defs: p.defs || {}, why: p.why || {},
                            stem: p.stem || '', anno: p.anno || '', day: day.date };
              if (pairsStore[p.id] == null || JSON.stringify(pairsStore[p.id]) !== JSON.stringify(pmeta)) {
                pairsStore[p.id] = pmeta; pChanged = true;
              }
              [p.w, p.alt].forEach(function (w) {
                if (!w) return;
                var meta = { kp: p.kp, kind: p.kind, pair: p.w + '/' + p.alt, alt: p.alt, w: p.w,
                             role: (w === p.w ? 'w' : 'alt'), id: p.id,
                             no: p.no, blanks: p.blanks || 1,
                             note: p.note || '', defs: p.defs || {} };
                var cur = fav.words[w];
                if (cur) {   // 已收录过的，补上辨析信息（旧版本没有 role）
                  if (cur.src === 'weeku' && JSON.stringify(cur.weeku) !== JSON.stringify(meta)) {
                    cur.weeku = meta; cur.day = cur.day || day.date; changed = true;
                  }
                  return;
                }
                if (excl.indexOf(w) >= 0) return;
                fav.words[w] = {
                  word: w, added: ts, last: ts, day: day.date, src: 'weeku', count: 1,
                  stats: {}, left: [], right: [], domains: [], kaofa: [], senti: {},
                  weeku: meta
                };
                added++;
              });
            });
          });
          if (added || changed) { saveJSON(FAVKEY, fav); try { window.dispatchEvent(new CustomEvent('wordfavsave')); } catch (e) {} }
          if (pChanged) saveJSON(PAIRKEY, pairsStore);
          return { added: added, total: Object.keys(fav.words).length };
        });
      })
      .catch(function (e) { return { added: 0, error: String((e && e.message) || e) }; });
  }

  window.__weeku = {
    import: importer,
    autoOn: autoOn,
    setAuto: setAuto,
    favWordCount: function () {
      var f = loadJSON(FAVKEY, { words: {} });
      return f && f.words ? Object.keys(f.words).length : 0;
    },
    isFav: function (w) {
      var f = loadJSON(FAVKEY, { words: {} });
      return !!(f && f.words && f.words[w]);
    }
  };
  window.__weekuReady = importer();
})();
