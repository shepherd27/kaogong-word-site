import re,sys,json,time,threading,queue,urllib.request,collections
from concurrent.futures import ThreadPoolExecutor, as_completed
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
SKIP=('责任编辑','来源：','分享到','扫一扫','Copyright','版权所有','京ICP','人民网北京','【编辑','编辑：')
def get(u,t=20):
    r=urllib.request.Request(u,headers={'User-Agent':UA,'Referer':'http://www.people.cn/'})
    return urllib.request.urlopen(r,timeout=t).read()
def body(html):
    title=re.search(r"<title>(.*?)</title>",html,re.S)
    title=re.sub(r"<.*?>","",title.group(1)).strip() if title else ''
    paras=re.findall(r"<p[^>]*>(.*?)</p>",html,re.S)
    ts=[]
    for p in paras:
        t=re.sub(r"<.*?>","",p).replace('&nbsp;',' ').replace('&ldquo;','“').replace('&rdquo;','”').replace('&amp;','&').strip()
        if len(t)>12 and not any(s in t for s in SKIP): ts.append(t)
    text='\n'.join(ts)
    if len(text)<320:
        m=re.search(r'id="rm_txt_zw"[\s\S]{0,20000}',html) or re.search(r'class="rm_txt_con"[\s\S]{0,20000}',html)
        if m:
            t2=re.sub(r"<.*?>","\n",m.group(0))
            t2=re.sub(r"\n+","\n",t2).strip()
            if len(t2)>len(text): text=t2
    return title,text
def run(url):
    try:
        html=get(url)
        if isinstance(html,bytes):
            for enc in ('utf-8','gbk','gb18030'):
                try: s=html.decode(enc); break
                except: s=None
            if not s: s=html.decode('utf-8','ignore')
        else: s=html
        t,b=body(s)
        if len(b)<150: return None
        return {'u':url,'t':t,'b':b}
    except Exception as e:
        return None
if __name__=='__main__':
    limit=int(sys.argv[1]); conc=int(sys.argv[2])
    urls=[l.strip() for l in open('people/urls_new.txt') if l.strip()][:limit]
    t0=time.time(); ok=0; bad=0
    res=[]
    with ThreadPoolExecutor(max_workers=conc) as ex:
        futs=[ex.submit(run,u) for u in urls]
        for i,f in enumerate(as_completed(futs)):
            r=f.result()
            if r: res.append(r); ok+=1
            else: bad+=1
            if (i+1)%100==0: print(i+1,"ok",ok,"bad",bad,"%.0fs"%(time.time()-t0),flush=True)
    print("done ok",ok,"bad",bad,"%.1fs"%(time.time()-t0))
    if ok:
        print("avg chars",sum(len(r['b']) for r in res)//ok)
        print(json.dumps(res[0],ensure_ascii=False)[:300])
