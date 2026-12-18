import sys,json,time
from concurrent.futures import ThreadPoolExecutor,as_completed
from crawl_vm import run
urls=[l.strip() for l in open('people/urls_vm.txt') if l.strip()]
urls=[l.split('\t')[0] for l in urls]
urls=list(dict.fromkeys(urls))
print("urls",len(urls),flush=True)
t0=time.time(); res=[]
with ThreadPoolExecutor(max_workers=12) as ex:
    futs={ex.submit(run,u):u for u in urls}
    done=0
    for f in as_completed(futs):
        r=f.result(); done+=1
        if r: res.append(r)
        if done%500==0: print(done,"ok",len(res),"%.0fs"%(time.time()-t0),flush=True)
print("final ok",len(res),"of",len(urls),"%.1fs"%(time.time()-t0))
with open('people/docs_vm_20261201.jsonl','w',encoding='utf-8') as fh:
    for r in res:
        fh.write(json.dumps(r,ensure_ascii=False)+"\n")
print("chars",sum(len(r['b']) for r in res))
