/* 收藏 / 错题词库 云端同步（GitHub Gist，单文件 JSON）
 * 零后端：把 localStorage 里的收藏、错题配对表、排除表、删除墓碑合并后存进一个私有 Gist。
 * 首次在任意设备粘贴一枚「只勾 gist 权限」的 GitHub 令牌即可；换设备粘同一枚令牌，自动认领同一个 Gist。
 * 令牌只存在本机 localStorage，不上传到除 api.github.com 外的任何地方。
 */
(function () {
  'use strict';
  var CFG = 'wordSyncV1';
  var FILE = 'kaogong-word-fav.json';
  var K_FAV = 'wordFavoritesV1', K_PAIR = 'weekuPairsV1', K_EXCL = 'weekuExclV1', K_DEL = 'wordFavDelV1';
  var API = 'https://api.github.com';

  function cfg() {
    try { return JSON.parse(localStorage.getItem(CFG) || 'null') || {}; } catch (e) { return {}; }
  }
  function saveCfg(c) { try { localStorage.setItem(CFG, JSON.stringify(c)); } catch (e) {} }
  function lj(k, d) {
    try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; }
  }
  function sj(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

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
      for (var i = 0; i < list.length; i++) {
        if (list[i].files && list[i].files[FILE]) return list[i].id;
      }
      return null;
    });
  }

  function createGist(payload) {
    return api('/gists', {
      method: 'POST',
      body: JSON.stringify({
        description: '逻辑填空备考站 · 收藏同步',
        public: false,
        files: (function () { var f = {}; f[FILE] = { content: JSON.stringify(payload) }; return f; })()
      })
    }).then(function (g) { return g.id; });
  }

  function readGist(id) {
    return api('/gists/' + id).then(function (g) {
      var f = g.files && g.files[FILE];
      if (!f) return { v: 1, words: {}, pairs: {}, excl: [], del: {}, at: 0 };
      if (f.truncated && f.raw_url) {
        return fetch(f.raw_url, { headers: { 'Authorization': 'Bearer ' + cfg().token } }).then(function (r) { return r.json(); });
      }
      try { return JSON.parse(f.content || '{}'); } catch (e) { return { v: 1, words: {}, pairs: {}, excl: [], del: {}, at: 0 }; }
    });
  }

  function writeGist(id, payload) {
    var f = {}; f[FILE] = { content: JSON.stringify(payload) };
    return api('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: f }) });
  }

  function snapshot() {
    return {
      v: 1, at: Date.now(),
      words: lj(K_FAV, { words: {} }).words || {},
      pairs: lj(K_PAIR, {}),
      excl: lj(K_EXCL, []),
      del: lj(K_DEL, {})
    };
  }

  function merge(local, remote) {
    var changed = false;
    var del = Object.assign({}, remote.del || {});
    for (var w in (local.del || {})) del[w] = Math.max(del[w] || 0, local.del[w] || 0);
    var words = {};
    var src = [remote.words || {}, local.words || {}];
    src.forEach(function (set) {
      for (var k in set) {
        var it = set[k]; if (!it || !it.word) continue;
        var cur = words[k];
        if (!cur) { words[k] = it; continue; }
        if ((it.last || it.added || 0) > (cur.last || cur.added || 0)) { words[k] = it; changed = true; }
      }
    });
    for (var k2 in Object.keys(words)) { /* noop */ }
    Object.keys(words).forEach(function (k) {
      if ((del[k] || 0) > ((words[k].last || words[k].added || 0))) { delete words[k]; changed = true; }
    });
    var pairs = Object.assign({}, remote.pairs || {});
    for (var id in (local.pairs || {})) {
      var a = pairs[id], b = local.pairs[id];
      if (!a || ((b && b.day) || '') > ((a && a.day) || '')) { if (JSON.stringify(a) !== JSON.stringify(b)) changed = true; pairs[id] = b; }
    }
    var excl = local.excl || [];
    var rex = remote.excl || [];
    var seen = {}; var ux = [];
    rex.concat(excl).forEach(function (w) { if (!seen[w]) { seen[w] = 1; ux.push(w); } });
    if (ux.length !== excl.length) changed = true;

    sj(K_FAV, { words: words });
    sj(K_PAIR, pairs);
    sj(K_EXCL, ux.slice(-3000));
    sj(K_DEL, del);
    return { changed: changed, count: Object.keys(words).length };
  }

  var busy = false, dirty = false, timer = null;

  function syncNow(silent) {
    var c = cfg();
    if (!c.token) return Promise.reject(new Error('未设置令牌'));
    if (busy) return Promise.resolve(null);
    busy = true; setStatus('同步中…');
    var idP = c.gist ? Promise.resolve(c.gist) : findGist().then(function (id) {
      if (!id) return createGist(snapshot()).then(function (nid) { c.gist = nid; saveCfg(c); return nid; });
      c.gist = id; saveCfg(c); return id;
    });
    return idP.then(function (id) {
      return readGist(id).then(function (remote) {
        var r = merge(snapshot(), remote);
        var payload = snapshot();
        var same = false;
        try {
          var a = Object.assign({}, payload), b = Object.assign({}, remote);
          delete a.at; delete b.at;
          same = JSON.stringify(a) === JSON.stringify(b);
        } catch (e) {}
        var writeP = same ? Promise.resolve() : writeGist(id, payload);
        return writeP.then(function () {
          c.lastSync = Date.now(); c.enabled = true; saveCfg(c);
          setStatus('已同步 · ' + r.count + ' 个词');
          busy = false; dirty = false;
          if (r.changed) {
            try {
              var last = Number(sessionStorage.getItem('syncReloadAt') || 0);
              if (Date.now() - last > 30000) {
                sessionStorage.setItem('syncReloadAt', String(Date.now()));
                location.reload();
              }
            } catch (e) {}
          }
          return r;
        });
      });
    }).catch(function (e) {
      busy = false; setStatus('同步失败：' + (e.message || e), true);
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

  function download() {
    var d = new Date(), n = '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    var blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '逻辑填空-收藏备份-' + n + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
  function restoreFile(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var j; try { j = JSON.parse(fr.result); } catch (e) { return alertBox('文件不是有效备份'); }
      var r = merge(snapshot(), j || {});
      setStatus('已导入 · 共 ' + r.count + ' 个词');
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
      + '<div style="background:#151a21;border:1px solid #242c36;border-radius:12px;max-width:520px;width:100%;padding:18px;color:#e6e9ee;font:13px/1.7 -apple-system,\'PingFang SC\',sans-serif">'
      + '<div style="font-size:calc(15px * var(--fsz,1));font-weight:700;margin-bottom:6px">收藏云同步</div>'
      + '<div style="color:#9aa4b2;font-size:calc(12px * var(--fsz,1));margin-bottom:12px">用你自己的 GitHub 私有 Gist 存一份收藏快照：换电脑、换浏览器、清缓存都不丢。令牌只存在本机，不会上传到别处。</div>'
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
        + '② Note 随便写，Expiration 选 No expiration，<b style="color:#e6e9ee">只勾 gist</b> 这一项<br>'
        + '③ 生成后复制 <code>ghp_…</code> 粘到下面</div>'
        + '<div style="display:flex;gap:8px;margin-top:10px"><input id="syncTok" placeholder="ghp_ 开头的令牌" style="flex:1;background:#0e1116;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:9px 11px;font-size:calc(13px * var(--fsz,1))">'
        + '<button id="syncSave" style="background:#4c8dff;border:0;color:#fff;border-radius:8px;padding:9px 14px;font-weight:600;cursor:pointer">保存并连接</button></div>'
        + '<div style="color:#9aa4b2;font-size:calc(11.5px * var(--fsz,1));margin-top:8px">换设备时粘同一枚令牌即可，会自动找到你之前那个同步库。</div>';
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
        '<div style="font-size:calc(12.5px * var(--fsz,1));color:#9aa4b2">状态：<b style="color:#2ea043">已开启</b>　Gist：<code>' + (c.gist || '待绑定') + '</code><br>上次同步：' + last + '</div>'
        + '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">'
        + '<button id="syncNow" style="background:#4c8dff;border:0;color:#fff;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer">立即同步</button>'
        + '<button id="syncOff" style="background:#1d2530;border:1px solid #242c36;color:#e6e9ee;border-radius:8px;padding:8px 14px;cursor:pointer">关闭同步</button>'
        + '<button id="syncForget" style="background:#1d2530;border:1px solid #242c36;color:#f85149;border-radius:8px;padding:8px 14px;cursor:pointer">清除令牌</button></div>'
        + '<div style="color:#9aa4b2;font-size:calc(11.5px * var(--fsz,1));margin-top:10px">改动后 6 秒自动上传；每次打开页面会自动拉取合并。</div>';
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

  function init() {
    btn = document.createElement('button');
    btn.textContent = '云同步';
    btn.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:9;background:#151a21;border:1px solid #242c36;color:#9aa4b2;border-radius:999px;padding:7px 13px;font-size:calc(12px * var(--fsz,1));cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4)';
    btn.onclick = openPanel;
    document.body.appendChild(btn);

    window.addEventListener('wordfavsave', pushSoon);
    window.addEventListener('online', function () { if (cfg().enabled) pushSoon(); });

    var c = cfg();
    if (c.token && c.enabled) syncNow(true).catch(function () {});
    else if (c.token) setStatus('云同步已关闭');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__sync = { now: syncNow, cfg: cfg };
})();
