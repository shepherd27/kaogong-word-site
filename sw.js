/* 备考工作台 · 离线缓存 v2：页面与数据「网络优先」，在线永远拿最新 */
const VER='kg-v36-202612312345';
const CORE=[
 './','./index.html','./drill.html','./today.html','./stats.html','./search.html','./weeku.html','./home.html','./cuoti.html','./quiz.html','./pd.html','./pm.html','./changshi.html','./lbcuoti.html','./jjcuoti.html','./jjjiexi.html','./pdf.html','./fupan.html',
 './srs.js','./sync.js','./pako.min.js','./shim.js','./ui-zoom.js','./anno-zoom.js','./qr.js',
 './manifest.webmanifest','./icon.svg',
 './data/zlfx/daily/index.json','./data/zlfx/pool/pool.json','./data/weeku/index.json','./data/cuoti/zl/index.json','./data/cuoti/lb/index.json','./data/weeku/err.json','./data/pd/pool.json'
];
function put(req,r){
  if(!r||r.status!==200)return;
  const cp=r.clone();
  caches.open(VER).then(c=>c.put(req,cp)).catch(()=>{});
}
function fromCache(req,fallbackKey){
  return caches.match(req,{ignoreSearch:true}).then(hit=>{
    if(hit)return hit;
    if(fallbackKey)return caches.match(fallbackKey,{ignoreSearch:true}).then(h=>h||Response.error());
    return Response.error();
  });
}
// 网络优先，失败/超时才回落到缓存
function netFirst(req,fallbackKey,ms){
  const ctrl=(typeof AbortController!=='undefined')?new AbortController():null;
  const timer=ctrl?setTimeout(()=>{try{ctrl.abort();}catch(e){}},ms||8000):null;
  const r2=ctrl?new Request(req,{signal:ctrl.signal}):req;
  return fetch(r2)
    .then(r=>{ if(timer)clearTimeout(timer); put(req,r); return r; })
    .catch(()=>{ if(timer)clearTimeout(timer); return fromCache(req,fallbackKey); });
}
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(VER).then(c=>Promise.all(CORE.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VER).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',e=>{
  if(e.data==='skipwaiting')self.skipWaiting();
});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin)return;
  // SW 脚本本身不走缓存，保证随时能检测到新版本
  if(/\/sw\.js$/.test(url.pathname)){
    e.respondWith(fetch(req).catch(()=>Response.error()));
    return;
  }
  const isHtml=req.mode==='navigate'||/\.html?$/.test(url.pathname);
  if(isHtml){
    // 页面：网络优先，断网才用缓存（解决「一直不刷新」）
    e.respondWith(netFirst(req,'./index.html'));
    return;
  }
  if(/\/data\//.test(url.pathname)){
    // 带时间戳 ?t= 的数据：网络优先，旧数据不再粘住
    if(url.search.indexOf('t=')>=0){
      e.respondWith(netFirst(req));
      return;
    }
    // 带版本号 ?v= 的数据内容不变 → 缓存优先
    if(url.search.indexOf('v=')>=0){
      e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{put(req,r);return r;})));
      return;
    }
    // 普通数据：先出缓存、后台更新
    e.respondWith(caches.match(req,{ignoreSearch:true}).then(hit=>{
      const net=fetch(req).then(r=>{put(req,r);return r;});
      if(hit){net.catch(()=>{});return hit;}
      return net;
    }));
    return;
  }
  // 静态资源：带 ?v= 常驻缓存；不带版本号走网络优先，代码改动立刻生效
  if(url.search.indexOf('v=')>=0){
    e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{put(req,r);return r;})));
    return;
  }
  e.respondWith(netFirst(req));
});
