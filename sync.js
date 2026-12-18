/* 学习记录云同步 v2（GitHub 私有 Gist，单文件 JSON）
 * 覆盖：错题 SRS 排期、今日清单勾选与手动任务、资料分析训练记录、抽题池记录、收藏词库。
 * 合并规则：按每个 key 的时间戳取较新的一方；收藏词库额外做逐词并集，避免两台设备各加各的丢词。
 * 令牌只存在本机 localStorage，除 api.github.com 外不外发；未配置令牌时行为与纯本地完全一致。
 */
(function () {
  'use strict';
  var CFG = 'wordSyncV1';
  var FILE = 'kaogong-word-fav.json';
  var TS_KEY = 'syncTsV1';
  var RELOAD_KEY = 'syncReloadAt';
  var API = 'https://api.github.com';
  var nativeSet = localStorage.setItem.bind(localStorage);

  var KEYS = ['wordFavoritesV1', 'weekuPairsV1', 'weekuExclV1', 'wordFavDelV1', 'weeku.srs.v1'];
  var PREFIXES = ['review.done.', 'today.manual.', 'zlfx.drill.rec.v1', 'zlfx.quiz.rec.v1', 'zlfx.ans.rec.v1', 'zlfx.re.card.v1', 'zlfx.re.rec.v1', 'flash.rec.'];

  function tracked(k) {
    if (!k) return false;
    if (KEYS.indexOf(k) >= 0) return true;
    for (var i = 0; i < PREFIXES.length; i++) if (k.indexOf(PREFIXES[i]) === 0) return true;
    return false;
  }
  function cfg() { try { return JSON.parse(localStorage.getItem(CFG) || 'null') || {}; } catch (e) { return {}; } }
  function saveCfg(c) { try { localStorage.setItem(CFG, JSON.stringify(c)); } catch (e) {} }
  function lj(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function sj(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function tsMap() { try { return JSON.parse(localStorage.getItem(TS_KEY) || '{}') || {}; } catch (e) { return {}; } }

  function api(path, opt) {
    var c = cfg();
    if (!c.token) return Promise.reject(new Error('未设置令牌'));
    var o = opt || {};
    o.headers = Object.assign({
      'Authorization': 'Bearer ' + c.token,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    }, o.headers || {});
    return fetch(API + path, o).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error('GitHub ' + r.status + ' ' + t.slice(0, 120)); });
      return r.json();
    });
  }

  function findGist() {
    return api('/gists?per_page=100').then(function (list) {
      for (var i = 0; i < list.length; i++) if (list[i].files && list[i].files[FILE]) return list[i].id;
      return null;
    });
  }
  function createGist(payload) {
    var files = {}; files[FILE] = { content: JSON.stringify(payload) };
    return api('/gists', { method: 'POST', body: JSON.stringify({ description: '考公备考站 · 学习记录同步', public: false, files: files }) })
      .then(function (g) { return g.id; });
  }
  function readGist(id) {
    return api('/gists/' + id).then(function (g) {
      var f = g.files && g.files[FILE];
      if (!f) return { v: 2, at: 0, kv: {}, ts: {} };
      if (f.truncated && f.raw_url) {
        return fetch(f.raw_url, { headers: { 'Authorization': 'Bearer ' + cfg().token } }).then(function (r) { return r.json(); });
      }
      try { return JSON.parse(f.content || '{}'); } catch (e) { return { v: 2, at: 0, kv: {}, ts: {} }; }
    });
  }
  function writeGist(id, payload) {
    var files = {}; files[FILE] = { content: JSON.stringify(payload) };
    return api('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: files }) });
  }

  /* 兼容旧快照（v1：words/pairs/excl/del），转成 key-value 形态 */
  function normalize(doc) {
    if (!doc) return { v: 2, at: 0, kv: {}, ts: {} };
    if (doc.v !== 1 && doc.kv) return doc;
    var kv = {}, ts = {}, at = doc.at || 0;
    if (doc.words) kv.wordFavoritesV1 = JSON.stringify({ words: doc.words });
    if (doc.pairs) kv.weekuPairsV1 = JSON.stringify(doc.pairs);
    if (doc.excl) kv.weekuExclV1 = JSON.stringify(doc.excl);
    if (doc.del) kv.wordFavDelV1 = JSON.stringify(doc.del);
    for (var k in kv) ts[k] = at;
    return { v: 2, at: at, kv: kv, ts: ts };
  }

  function snapshot() {
    var kv = {}, ts = tsMap(), now = Date.now();
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!tracked(k)) continue;
      kv[k] = localStorage.getItem(k);
      if (!ts[k]) ts[k] = now;
    }
    return { v: 2, at: now, kv: kv, ts: ts };
  }

  /* 收藏词库逐词并集：同 id 取 newer，再按删除墓碑过滤 */
  function mergeFav(localStr, remoteStr) {
    var a = {}, b = {}, del = {};
    try { a = JSON.parse(localStr || '{}').words || {}; } catch (e) {}
    try { b = JSON.parse(remoteStr || '{}').words || {}; } catch (e) {}
    try { var d = JSON.parse(localStorage.getItem('wordFavDelV1') || '{}'); del = d || {}; } catch (e) {}
    var out = {};
    [b, a].forEach(function (set) {
      for (var k in set) {
        var it = set[k]; if (!it || !it.word) continue;
        var cur = out[k];
        if (!cur || (it.last || it.added || 0) > (cur.last || cur.added || 0)) out[k] = it;
      }
    });
    Object.keys(out).forEach(function (k) {
      if ((del[k] || 0) > (out[k].last || out[k].added || 0)) delete out[k];
    });
    return JSON.stringify({ words: out });
  }

  function mergeInto(local, remote) {
    var R = normalize(remote), L = normalize(local);
    var out = { v: 2, at: Math.max(R.at || 0, L.at || 0), kv: {}, ts: {} };
    var keys = {};
    [R.kv || {}, L.kv || {}].forEach(function (set) { for (var k in set) keys[k] = 1; });
    var changed = 0;
    Object.keys(keys).forEach(function (k) {
      if (!tracked(k)) return;
      var a = L.kv[k], b = R.kv[k];
      var ta = (L.ts && L.ts[k]) || 0, tb = (R.ts && R.ts[k]) || 0;
      var val;
      if (a != null && b != null && a !== b) {
        if (k === 'wordFavoritesV1') val = mergeFav(a, b);
        else val = tb > ta ? b : a;
      } else {
        val = a != null ? a : b;
      }
      if (val == null) return;
      out.kv[k] = val;
      out.ts[k] = Math.max(ta, tb);
      if (localStorage.getItem(k) !== val) { nativeSet(k, val); changed++; }
    });
    sj(TS_KEY, out.ts);
    out.at = Date.now();
    return { doc: out, changed: changed, count: Object.keys(out.kv).length };
  }

  var busy = false, dirty = false, timer = null, lastResult = { changed: 0, count: 0 };

  function syncNow(silent) {
    var c = cfg();
    if (!c.token) return Promise.reject(new Error('未设置令牌'));
    if (busy) { dirty = true; return Promise.resolve(null); }
    busy = true; setStatus('同步中…');
    var idP = c.gist ? Promise.resolve(c.gist) : findGist().then(function (id) {
      if (!id) return createGist(snapshot()).then(function (nid) { c.gist = nid; saveCfg(c); return nid; });
      c.gist = id; saveCfg(c); return id;
    });
    return idP.then(function (id) {
      return readGist(id).then(function (remote) {
        var r = mergeInto(snapshot(), remote);
        lastResult = { changed: r.changed, count: r.count };
        var payload = snapshot();
        var same;
        try {
          var a = Object.assign({}, payload), b = Object.assign({}, normalize(remote));
          delete a.at; delete b.at;
          same = JSON.stringify(a) === JSON.stringify(b);
        } catch (e) { same = false; }
        return (same ? Promise.resolve() : writeGist(id, payload)).then(function () {
          c.lastSync = Date.now(); c.enabled = true; saveCfg(c);
          setStatus('已同步 · ' + r.count + ' 项记录 · ' + timeStr());
          busy = false; dirty = false;
          if (r.changed) {
            try {
              var last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
              if (Date.now() - last > 30000) {
                sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
                location.reload();
              }
            } catch (e) {}
          }
          return r;
        });
      });
    }).catch(function (e) {
      busy = false; dirty = false;
      setStatus('同步失败：' + (e.message || e), true);
      if (!silent) alertBox('同步失败：' + (e.message || e));
      throw e;
    });
  }

  function pushSoon() {
    if (!cfg().enabled) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(function () { if (dirty) syncNow(true).catch(function () {}); }, 6000);
  }

  function timeStr() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function download() {
    var d = new Date(), n = '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    var blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '备考站-学习记录备份-' + n + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
  function restoreFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var j; try { j = JSON.parse(fr.result); } catch (e) { return alertBox('文件不是有效备份'); }
      var r = mergeInto(snapshot(), j || {});
      setStatus('已导入 · ' + r.count + ' 项 · 有 ' + r.changed + ' 项更新');
      location.reload();
    };
    fr.readAsText(file);
  }

  /* ---------- 界面 ---------- */
  var btn, modal, statusEl;
  function setStatus(t, err) {
    if (statusEl) { statusEl.textContent = t; statusEl.style.color = err ? 'var(--bad,#f85149)' : 'var(--sub,#9aa4b2)'; }
    if (btn) btn.title = t;
  }
  function alertBox(t) { setStatus(t, true); }

  function html() {
    return '<div id="syncMask" style="position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99;display:none;align-items:center;justify-content:center;padding:18px">'
      + '<div style="background:#151a21;border:1px solid #242c36;border-radius:12px;max-width:540px;width:100%;padding:18px;color:#e6e9ee;font:13px/1.7 -apple-system,\'PingFang SC\',sans-serif">'
      + '<div style="font-size:calc(15px * var(--fsz,1));font-weight:700;margin-bottom:6px">学习记录云同步</div>'
      + '<div style="color:#9aa4b2;font-size:calc(12px * var(--fsz,1));margin-bottom:12px">错题排期、今日清单、资料分析训练记录、收藏词库，全部存一份到你的 GitHub 私有 Gist。换设备粘同一枚令牌即可，换浏览器、清缓存都不丢。</div>'
      + '<div id="syncBody"></div>'
      + '<div id="syncStatus" style="color:#9aa4b2;font-size:calc(12px * var(--fsz,1));margin-top:10px"></div>'
      + '<div style="display:flex;gap:8px;margin-top:12px;align-items:center;flex-wrap:wrap;border-top:1px solid #242c36;padding-top:12px">'
      + '<span style="color:#9aa4b2;font-size:calc(12px * var(--fsz,1))">不想给令牌？</span>'
      + '<button id="syncDump" style="background:#1d2530;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:6px 12px;font-size:calc(12px * var(--fsz,1));cursor:pointer">导出备份</button>'
      + '<button id="syncLoad" style="background:#1d2530;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:6px 12px;font-size:calc(12px * var(--fsz,1));cursor:pointer">导入备份</button>'
      + '<input id="syncFile" type="file" accept=".json" style="display:none">'
      + '</div>'
      + '<div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end">'
      + '<button id="syncClose" style="background:#1d2530;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:8px 14px;cursor:pointer">关闭</button>'
      + '</div></div></div>';
  }

  function renderBody() {
    var c = cfg(), body = document.getElementById('syncBody');
    if (!c.token) {
      body.innerHTML =
        '<div style="background:#131922;border:1px solid #242c36;border-radius:8px;padding:12px;font-size:calc(12.5px * var(--fsz,1));color:#9aa4b2;line-height:1.9">'
        + '① 打开 <a href="https://github.com/settings/tokens/new" target="_blank" style="color:#4c8dff">github.com/settings/tokens/new</a><br>'
        + '② Note 随便写，<b style="color:#e6e9ee">只勾 gist</b> 这一项<br>'
        + '③ 生成后复制 <code>ghp_…</code> 粘到下面；手机和电脑粘同一枚</div>'
        + '<div style="display:flex;gap:8px;margin-top:10px"><input id="syncTok" placeholder="ghp_ 开头的令牌" style="flex:1;background:#0e1116;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:9px 11px;font-size:calc(13px * var(--fsz,1))">'
        + '<button id="syncSave" style="background:#4c8dff;border:0;color:#fff;border-radius:8px;padding:9px 14px;font-weight:600;cursor:pointer">保存并连接</button></div>'
        + '<div style="color:#9aa4b2;font-size:calc(11.5px * var(--fsz,1));margin-top:8px">换设备粘同一枚令牌即可，会自动找到你之前那个同步库。</div>';
      document.getElementById('syncSave').onclick = function () {
        var t = (document.getElementById('syncTok').value || '').trim();
        if (!t) return alertBox('先粘贴令牌');
        var n = Object.assign({}, c, { token: t, enabled: true });
        saveCfg(n);
        setStatus('正在连接…');
        syncNow(false).then(function () { renderBody(); }).catch(function () {});
      };
    } else {
      var last = c.lastSync ? new Date(c.lastSync).toLocaleString() : '还没同步过';
      body.innerHTML =
        '<div style="font-size:calc(12.5px * var(--fsz,1));color:#9aa4b2">状态：<b style="color:#2ea043">已开启</b>　Gist：<code>' + (c.gist || '待绑定') + '</code><br>上次同步：' + last + (lastResult.count ? '（本轮 ' + lastResult.count + ' 项记录）' : '') + '</div>'
        + '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">'
        + '<button id="syncNow" style="background:#4c8dff;border:0;color:#fff;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer">立即同步</button>'
        + '<button id="syncOff" style="background:#1d2530;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:8px 14px;cursor:pointer">关闭同步</button>'
        + '<button id="syncForget" style="background:#1d2530;border:1px solid #242c36;color:#f85149;border-radius:8px;padding:8px 14px;cursor:pointer">清除令牌</button></div>'
        + '<div style="color:#9aa4b2;font-size:calc(11.5px * var(--fsz,1));margin-top:10px">改动作答后 6 秒自动上传；每次打开页面先拉取再合并，云端更新的记录会直接覆盖本机旧的。</div>';
      document.getElementById('syncNow').onclick = function () { syncNow(false).then(renderBody).catch(function () {}); };
      document.getElementById('syncOff').onclick = function () { var n = Object.assign({}, cfg(), { enabled: false }); saveCfg(n); renderBody(); };
      document.getElementById('syncForget').onclick = function () {
        if (!confirm('清除令牌后本机不再同步，云端那份快照仍保留。继续？')) return;
        saveCfg({ enabled: false }); renderBody();
      };
    }
    statusEl = document.getElementById('syncStatus');
    document.getElementById('syncDump').onclick = download;
    document.getElementById('syncLoad').onclick = function () { document.getElementById('syncFile').click(); };
    document.getElementById('syncFile').onchange = function (e) { if (e.target.files[0]) restoreFile(e.target.files[0]); };
    var c2 = cfg();
    setStatus(c2.token ? (c2.enabled ? '云同步已开启' : '云同步已关闭') : '未开启云同步');
  }

  function openPanel() {
    if (!modal) {
      var d = document.createElement('div');
      d.innerHTML = html();
      document.body.appendChild(d.firstChild);
      modal = document.getElementById('syncMask');
      modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });
      document.getElementById('syncClose').onclick = function () { modal.style.display = 'none'; };
    }
    renderBody();
    modal.style.display = 'flex';
  }

  /* 拦截本地写入：任何被跟踪的 key 变化都打时间戳，并在 6 秒后推送 */
  function hookStorage() {
    var si = localStorage.setItem.bind(localStorage);
    var ri = localStorage.removeItem.bind(localStorage);
    function mark(k) {
      var ts = tsMap(); ts[k] = Date.now(); si(TS_KEY, JSON.stringify(ts));
      if (cfg().enabled) pushSoon();
    }
    localStorage.setItem = function (k, v) {
      var r = si(k, v);
      if (tracked(k) && k !== TS_KEY) mark(k);
      return r;
    };
    localStorage.removeItem = function (k) {
      var r = ri(k);
      if (tracked(k)) mark(k);
      return r;
    };
    window.addEventListener('beforeunload', function () { if (cfg().enabled && dirty) { try { syncNow(true); } catch (e) {} } });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && cfg().enabled && dirty) syncNow(true).catch(function () {}); });
  }

  function init() {
    hookStorage();
    btn = document.createElement('button');
    btn.textContent = '云同步';
    btn.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:9;background:#151a21;border:1px solid #242c36;color:#9aa4b2;border-radius:999px;padding:7px 13px;font-size:calc(12px * var(--fsz,1));cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4)';
    btn.onclick = openPanel;
    document.body.appendChild(btn);

    window.addEventListener('wordfavsave', pushSoon);
    window.addEventListener('online', function () { if (cfg().enabled) pushSoon(); });

    var c = cfg();
    if (c.token && c.enabled) {
      setStatus('读取云端…');
      syncNow(true).then(function () { setStatus('已同步 · ' + timeStr()); }).catch(function () {});
    } else if (c.token) setStatus('云同步已关闭');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__sync = { now: syncNow, cfg: cfg, merge: mergeInto, snapshot: snapshot };
})();
