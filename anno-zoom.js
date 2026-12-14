/* 标注图点击放大：手机上一眼看不清时，点开看 1:1 原图，可旋转 / 适屏 */
(function () {
  'use strict';
  var css = ''
    + '.annwrap{position:relative;display:block;line-height:0}'
    + '.annwrap .annimg{cursor:zoom-in}'
    + '.annzoom{position:absolute;right:8px;top:8px;background:rgba(14,17,22,.82);border:1px solid #3a4553;color:#dfe6ef;'
    + 'border-radius:999px;padding:3px 9px;font:11px/1.4 -apple-system,"PingFang SC",sans-serif;line-height:1.4;pointer-events:none}'
    + '#annMask{position:fixed;inset:0;z-index:100;background:rgba(6,8,12,.96);display:none;flex-direction:column}'
    + '#annMask .annbar{display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:10px 12px;flex:none}'
    + '#annMask .annbar button{background:#1d2530;border:1px solid #3a4553;color:#e6e9ee;border-radius:8px;padding:7px 12px;'
    + 'font:12px/1.3 -apple-system,"PingFang SC",sans-serif;cursor:pointer}'
    + '#annMask .annbar .grow{flex:1;color:#7f8b9c;font:11px/1.4 -apple-system,"PingFang SC",sans-serif}'
    + '#annBody{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:0 0 16px;display:flex;align-items:flex-start;justify-content:flex-start}'
    + '#annBody img{display:block;margin:0 auto;max-width:none;border-radius:0}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var mask, body, img, rot = 0, oneToOne = false;

  function apply() {
    if (!img) return;
    var w = img.naturalWidth || 1360;
    img.style.width = (oneToOne ? w : Math.min(w, body.clientWidth - 8)) + 'px';
    img.style.transform = rot ? 'rotate(' + rot + 'deg)' : 'none';
    img.style.transformOrigin = 'top left';
    if (oneToOne) {
      var dw = (img.naturalWidth || 1360) - body.clientWidth;
      if (dw > 40) body.scrollLeft = Math.round(dw / 2);
    } else {
      body.scrollLeft = 0;
    }
  }

  function build() {
    mask = document.createElement('div');
    mask.id = 'annMask';
    mask.innerHTML = '<div class="annbar"><span class="grow">点空白处关闭 · 双击切换 1:1</span>'
      + '<button id="annFit">原图</button>'
      + '<button id="annRot">旋转</button>'
      + '<button id="annClose">关闭</button></div><div id="annBody"></div>';
    document.body.appendChild(mask);
    body = mask.querySelector('#annBody');
    mask.querySelector('#annClose').onclick = close;
    mask.querySelector('#annRot').onclick = function () { rot = (rot + 90) % 360; apply(); };
    mask.querySelector('#annFit').onclick = function () { oneToOne = !oneToOne; apply(); };
    mask.addEventListener('click', function (e) { if (e.target === body || e.target === mask) close(); });
  }

  function open(src) {
    if (!mask) build();
    if (!img) {
      img = document.createElement('img');
      body.appendChild(img);
      img.addEventListener('touchstart', tapDismiss, { passive: true });
    }
    img.src = src;
    rot = 0; oneToOne = false;
    mask.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    if (img.complete) apply(); else img.onload = apply;
    apply();
  }

  function close() {
    if (!mask) return;
    mask.style.display = 'none';
    document.body.style.overflow = '';
  }

  var lastTap = 0;
  function tapDismiss(e) {
    var now = Date.now();
    if (now - lastTap < 260) { oneToOne = !oneToOne; apply(); }
    lastTap = now;
  }

  function wrap() {
    var imgs = document.querySelectorAll('img.annimg');
    for (var i = 0; i < imgs.length; i++) {
      var el = imgs[i];
      if (el.closest('.annwrap')) continue;
      var wrapEl = document.createElement('div');
      wrapEl.className = 'annwrap';
      el.parentNode.insertBefore(wrapEl, el);
      wrapEl.appendChild(el);
      var tag = document.createElement('span');
      tag.className = 'annzoom';
      tag.textContent = '点开放大';
      wrapEl.appendChild(tag);
    }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('annimg')) {
      e.preventDefault();
      open(t.getAttribute('src'));
    }
  });

  var wt = null;
  var mo = new MutationObserver(function () { clearTimeout(wt); wt = setTimeout(wrap, 60); });
  function init() {
    wrap();
    mo.observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
