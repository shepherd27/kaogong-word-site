import json,time
from concurrent.futures import ThreadPoolExecutor,as_completed
from crawl_vm import run
urls=[l.strip() for l in open('people/urls_todo.txt') if l.strip()]
print("todo",len(urls),flush=True)
t0=time.time(); res=[]
with ThreadPoolExecutor(max_workers=12) as ex:
    futs=[ex.submit(run,u) for u in urls]
    for i,f in enumerate(as_completed(futs)):
        r=f.result()
        if r: res.append(r)
        if (i+1)%500==0: print(i+1,"ok",len(res),"%.0fs"%(time.time()-t0),flush=True)
print("ok",len(res),"of",len(urls),"%.1fs"%(time.time()-t0))
old=[json.loads(l) for l in open('people/docs_all.jsonl',encoding='utf-8')]
seen={d['u'] for d in old}
newr=[]
for r in res:
    if r['u'] not in seen: newr.append(r); seen.add(r['u'])
with open('people/docs_all.jsonl','w',encoding='utf-8') as fh:
    for d in old+newr: fh.write(json.dumps(d,ensure_ascii=False)+"\n")
print("total docs",len(old)+len(newr),"added",len(newr))
