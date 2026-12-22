/* 备考工作台 · 离线缓存 v1 */
const VER='kg-v26-202612222150';
const CORE=[
 './','./index.html','./drill.html','./today.html','./stats.html','./search.html','./weeku.html','./home.html','./cuoti.html','./quiz.html','./pd.html','./pm.html','./changshi.html',
 './srs.js','./sync.js','./pako.min.js','./shim.js','./ui-zoom.js','./anno-zoom.js','./qr.js',
 './manifest.webmanifest','./icon.svg',
 './data/zlfx/daily/index.json','./data/zlfx/pool/pool.json','./data/weeku/index.json','./data/cuoti/zl/index.json','./data/cuoti/lb/index.json','./data/weeku/err.json','./data/pd/pool.json'
];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(VER).then(c=>Promise.all(CORE.map(u=>c.add(u).catch(()=>{})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VER).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin)return;
  const isHtml=req.mode==='navigate'||/\.html?($|\?)/.test(url.pathname);
  if(isHtml){
    // 页面：先出缓存（秒开），后台静默更新；下次打开即是新版本
    e.respondWith(caches.match(req,{ignoreSearch:true}).then(hit=>{
      const net=fetch(req).then(r=>{const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp)).catch(()=>{});return r;});
      if(hit){net.catch(()=>{});return hit;}
      return net.catch(()=>caches.match('./index.html',{ignoreSearch:true}));
    }));
    return;
  }
  if(/\/data\//.test(url.pathname)){
    // 带版本号的数据（?v=...）内容永久不变 → 先查缓存，避免每次开页重复下载
    if(url.search.indexOf('v=')>=0){
      e.respondWith(caches.match(req).then(hit=>{
        if(hit)return hit;
        return fetch(req).then(r=>{const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp)).catch(()=>{});return r;});
      }));
      return;
    }
    // 普通数据：先出缓存，后台更新（stale-while-revalidate）
    e.respondWith(caches.match(req,{ignoreSearch:true}).then(hit=>{
      const net=fetch(req).then(r=>{if(r&&r.status===200){const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp)).catch(()=>{});}return r;});
      if(hit){net.catch(()=>{});return hit;}
      return net;
    }));
    return;
  }
  // 静态资源按精确 URL 匹配（带 ?v= 的新脚本能立刻换新，不会被旧缓存粘住）
  e.respondWith(caches.match(req).then(hit=>{
    if(hit)return hit;
    return fetch(req).then(r=>{if(r&&r.status===200){const cp=r.clone();caches.open(VER).then(c=>c.put(req,cp)).catch(()=>{});}return r;})
      .catch(()=>hit);
  }));
});
