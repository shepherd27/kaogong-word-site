/* 标注图放大：点开后可滑杆缩放、双指捏合、滚轮缩放、拖拽平移、旋转 */
(function () {
  'use strict';
  var css = ''
    + '.annwrap{position:relative;display:block;line-height:0}'
    + '.annwrap .annscroll{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch}'
    + '.annwrap .annimg{cursor:zoom-in;width:calc(100% * var(--fsz,1));height:auto;display:block}'
    + '.annwrap .annslide{position:absolute;left:8px;bottom:8px;background:rgba(14,17,22,.86);border:1px solid #3a4553;'
    + 'color:#dfe6ef;border-radius:999px;padding:3px 9px;font-size:calc(11px * var(--fsz,1));line-height:1.4;pointer-events:none;display:none}'
    + '.annwrap .annslide.on{display:inline-block}'
    + '.annzoom{position:absolute;right:8px;top:8px;background:rgba(14,17,22,.82);border:1px solid #3a4553;color:#dfe6ef;'
    + 'border-radius:999px;padding:3px 9px;font-size:calc(11px * var(--fsz,1));line-height:1.4;pointer-events:none}'
    + '#annMask{position:fixed;inset:0;z-index:100;background:rgba(6,8,12,.97);display:none;flex-direction:column}'
    + '#annMask .annbar{display:flex;gap:8px;align-items:center;padding:9px 11px;flex:none}'
    + '#annMask .annbar button{background:#1d2530;border:1px solid #3a4553;color:#e6e9ee;border-radius:8px;padding:7px 11px;'
    + 'font-size:calc(12px * var(--fsz,1));line-height:1.3;cursor:pointer;flex:none}'
    + '#annMask .annbar input[type=range]{flex:1;min-width:60px;accent-color:#4c8dff}'
    + '#annMask .annbar .pct{color:#8b95a5;font-size:calc(11px * var(--fsz,1));width:38px;text-align:right;flex:none}'
    + '#annBody{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:0 0 16px;display:block}'
    + '#annBody img{display:block;margin:0 auto;max-width:none;border-radius:0;touch-action:none}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var mask, body, img, rot = 0, z = 1, fitW = 0, natW = 800;

  function apply() {
    if (!img) return;
    fitW = Math.min(natW, Math.max(200, body.clientWidth - 8));
    img.style.width = Math.round(fitW * z) + 'px';
    img.style.transform = rot ? 'rotate(' + rot + 'deg)' : 'none';
    img.style.transformOrigin = 'top left';
    var pct = document.getElementById('annPct');
    if (pct) pct.textContent = Math.round(z * 100) + '%';
    var rng = document.getElementById('annRange');
    if (rng) rng.value = String(Math.min(300, Math.round(z * 100)));
  }

  function build() {
    mask = document.createElement('div');
    mask.id = 'annMask';
    mask.innerHTML = '<div class="annbar">'
      + '<input id="annRange" type="range" min="40" max="300" step="5" value="100">'
      + '<span class="pct" id="annPct">100%</span>'
      + '<button id="annFit">适屏</button>'
      + '<button id="annOne">1:1</button>'
      + '<button id="annRot">旋转</button>'
      + '<button id="annClose">关闭</button></div><div id="annBody"></div>';
    document.body.appendChild(mask);
    body = mask.querySelector('#annBody');
    mask.querySelector('#annClose').onclick = close;
    mask.querySelector('#annRot').onclick = function () { rot = (rot + 90) % 360; apply(); };
    mask.querySelector('#annFit').onclick = function () { z = 1; apply(); };
    mask.querySelector('#annOne').onclick = function () { z = natW / fitW; apply(); };
    document.getElementById('annRange').addEventListener('input', function (e) {
      z = parseInt(e.target.value, 10) / 100; apply();
    });
    mask.addEventListener('click', function (e) { if (e.target === body || e.target === mask) close(); });

    body.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      z = Math.max(0.4, Math.min(3, z * (1 - e.deltaY * 0.0016)));
      apply();
    }, { passive: false });

    var pinch = null;
    body.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) pinch = { d: dist(e), z: z };
    }, { passive: true });
    body.addEventListener('touchmove', function (e) {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        z = Math.max(0.4, Math.min(3, pinch.z * dist(e) / pinch.d));
        apply();
      }
    }, { passive: false });
    body.addEventListener('touchend', function () { pinch = null; }, { passive: true });

    var drag = null;
    body.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, l: body.scrollLeft, t: body.scrollTop };
    });
    body.addEventListener('pointermove', function (e) {
      if (!drag) return;
      body.scrollLeft = drag.l - (e.clientX - drag.x);
      body.scrollTop = drag.t - (e.clientY - drag.y);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
      body.addEventListener(n, function () { drag = null; });
    });
  }

  function dist(e) {
    var a = e.touches[0], b = e.touches[1];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
  }

  function open(src) {
    if (!mask) build();
    if (!img) {
      img = document.createElement('img');
      body.appendChild(img);
      img.addEventListener('touchstart', tapToggle, { passive: true });
      img.onload = function () { natW = img.naturalWidth || natW; apply(); };
    }
    img.src = src;
    rot = 0;
    z = 1;                                     // 默认适屏，整行完整；要更大就拖滑杆或双指放大
    natW = img.naturalWidth || natW;
    mask.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    apply();
  }

  function close() {
    if (!mask) return;
    mask.style.display = 'none';
    document.body.style.overflow = '';
  }

  var lastTap = 0;
  function tapToggle() {
    var now = Date.now();
    if (now - lastTap < 260) { z = (z > 1.05) ? 1 : natW / fitW; apply(); }
    lastTap = now;
  }

  function wrap() {
    var imgs = document.querySelectorAll('img.annimg');
    for (var i = 0; i < imgs.length; i++) {
      var el = imgs[i];
      if (el.closest('.annwrap')) continue;
      var wrapEl = document.createElement('div');
      wrapEl.className = 'annwrap';
      var sc = document.createElement('div');
      sc.className = 'annscroll';
      el.parentNode.insertBefore(wrapEl, el);
      wrapEl.appendChild(sc);
      sc.appendChild(el);
      var tag = document.createElement('span');
      tag.className = 'annzoom';
      tag.textContent = '点开放大 · 可缩放';
      wrapEl.appendChild(tag);
      var hint = document.createElement('span');
      hint.className = 'annslide';
      hint.textContent = '← 左右滑动看全 →';
      wrapEl.appendChild(hint);
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('annimg')) {
      e.preventDefault();
      open(t.getAttribute('src'));
    }
  });

  function checkOverflow() {
    var wraps = document.querySelectorAll('.annwrap');
    for (var i = 0; i < wraps.length; i++) {
      var sc = wraps[i].querySelector('.annscroll');
      if (!sc) continue;
      var hint = wraps[i].querySelector('.annslide');
      if (hint) hint.classList.toggle('on', sc.scrollWidth > sc.clientWidth + 4);
    }
  }

  document.addEventListener('fszchange', function () { setTimeout(checkOverflow, 30); });
  window.addEventListener('resize', function () { setTimeout(checkOverflow, 60); });

  var wt = null;
  var mo = new MutationObserver(function () { clearTimeout(wt); wt = setTimeout(function () { wrap(); checkOverflow(); }, 60); });
  function init() {
    wrap();
    setTimeout(checkOverflow, 80);
    mo.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
