/* 字号调节：右下角 Aa 圆钮，点开选 小/标准/大/特大，或拖动滑杆；值存 localStorage */
(function () {
  'use strict';
  var KEY = 'wordFsV1';
  var BASE = 1, cur = BASE;
  try { var v = parseFloat(localStorage.getItem(KEY)); if (v >= 0.8 && v <= 1.8) cur = v; } catch (e) {}

  function apply() {
    document.documentElement.style.setProperty('--fsz', cur);
    var out = document.getElementById('fzVal');
    if (out) out.textContent = Math.round(cur * 100) + '%';
    var rng = document.getElementById('fzRange');
    if (rng) rng.value = String(Math.round(cur * 100));
    try { localStorage.setItem(KEY, String(cur)); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('fszchange', { detail: cur })); } catch (e) {}
  }

  var css = ''
    + '#fzBtn{position:fixed;right:14px;bottom:18px;z-index:60;width:46px;height:46px;border-radius:50%;'
    + 'background:#1d2530;border:1px solid #3a4553;color:#e6e9ee;display:flex;align-items:center;justify-content:center;'
    + 'font:600 15px/1 -apple-system,"PingFang SC",sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);'
    + 'user-select:none;-webkit-tap-highlight-color:transparent}'
    + '#fzBtn.on{background:#233348;border-color:#4c8dff;color:#cfe3ff}'
    + '#fzPanel{position:fixed;right:14px;bottom:74px;z-index:61;width:236px;background:#151a21;border:1px solid #3a4553;'
    + 'border-radius:12px;padding:12px 13px;box-shadow:0 12px 32px rgba(0,0,0,.5);display:none;'
    + 'font:13px/1.5 -apple-system,"PingFang SC",sans-serif;color:#e6e9ee}'
    + '#fzPanel.show{display:block}'
    + '#fzPanel .hd{display:flex;align-items:center;gap:8px;margin-bottom:9px;color:#9aa4b2;font-size:12px}'
    + '#fzPanel .hd b{color:#e6e9ee;font-size:13px}'
    + '#fzPanel .hd span{margin-left:auto;color:#8b95a5}'
    + '#fzPanel .btns{display:flex;gap:6px;margin-bottom:10px}'
    + '#fzPanel .btns button{flex:1;background:#1d2530;border:1px solid #3a4553;color:#c9d1db;border-radius:8px;'
    + 'padding:8px 0;font:13px/1 -apple-system,"PingFang SC",sans-serif;cursor:pointer}'
    + '#fzPanel .btns button.cur{border-color:#4c8dff;color:#cfe3ff;background:#233348}'
    + '#fzPanel input[type=range]{width:100%;accent-color:#4c8dff}'
    + '#fzPanel .ft{display:flex;justify-content:space-between;color:#7f8b9c;font-size:11px;margin-top:2px}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var btn = document.createElement('div');
  btn.id = 'fzBtn';
  btn.textContent = 'Aa';
  btn.title = '调节字号';

  var panel = document.createElement('div');
  panel.id = 'fzPanel';
  panel.innerHTML = '<div class="hd"><b>字号</b><span id="fzVal">100%</span></div>'
    + '<div class="btns">'
    + '<button data-v="0.9">小</button><button data-v="1">标准</button>'
    + '<button data-v="1.18">大</button><button data-v="1.36">特大</button>'
    + '</div>'
    + '<input id="fzRange" type="range" min="80" max="180" step="2">'
    + '<div class="ft"><span>80%</span><span>拖动可微调</span><span>180%</span></div>';

  function init() {
    document.body.appendChild(btn);
    document.body.appendChild(panel);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      panel.classList.toggle('show');
      btn.classList.toggle('on', panel.classList.contains('show'));
    });
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('button[data-v]');
      if (b) { cur = parseFloat(b.getAttribute('data-v')); apply(); mark(); }
    });
    document.getElementById('fzRange').addEventListener('input', function (e) {
      cur = parseInt(e.target.value, 10) / 100; apply(); mark();
    });
    document.addEventListener('click', function () {
      panel.classList.remove('show'); btn.classList.remove('on');
    });
    apply(); mark();
  }

  function mark() {
    var bs = panel.querySelectorAll('button[data-v]');
    for (var i = 0; i < bs.length; i++) {
      bs[i].classList.toggle('cur', Math.abs(parseFloat(bs[i].getAttribute('data-v')) - cur) < 0.02);
    }
  }

  // 尽早应用，避免闪一下小字
  try { document.documentElement.style.setProperty('--fsz', cur); } catch (e) {}

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
