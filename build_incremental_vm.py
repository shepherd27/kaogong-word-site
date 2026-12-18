import gzip,json,glob,re,os,collections,time
from urllib.parse import urlparse
T0=time.time()
def log(*a): print("[%5.0fs]"%(time.time()-T0),*a,flush=True)

# 1. base
base={}; fmap=collections.defaultdict(collections.Counter); urls_base=set()
for f in sorted(glob.glob("data/people/s*.json.gz")):
    j=json.loads(gzip.open(f,'rt',encoding='utf-8').read())
    for w,items in j['w'].items():
        base[w]=items
        for it in items:
            urls_base.add(it.get('u',''))
            fmap[urlparse(it.get('u','')).hostname or ''][it.get('f','')]+=1
log("base words",len(base),"urls",len(urls_base))
host2f={h:c.most_common(1)[0][0] for h,c in fmap.items() if c}
LOCAL_RE=re.compile(r"^[a-z]{2,3}\.people\.com\.cn$")
def chan(u):
    h=urlparse(u).hostname or ''
    if h in host2f: return host2f[h]
    if LOCAL_RE.match(h): return '地方'
    return '新闻'

lex=set(json.loads(gzip.open("data/lexicon.json.gz",'rt',encoding='utf-8').read())['w'].keys())
vocab=set(base.keys())
V2={w for w in vocab if len(w)==2}; V3={w for w in vocab if len(w)==3}; V4={w for w in vocab if len(w)>=4}
log("vocab",len(vocab),"lex",len(lex))

SENT=re.compile(r'[^。！？!?\n]+[。！？!?]?')
BOIL=('责任编辑','原标题','分享到','扫一扫','点击查看','来源：','编辑：','【编辑')
new=[]
docs=[json.loads(l) for l in open("people/docs_all.jsonl",encoding='utf-8')]
log("docs",len(docs))
for d in docs:
    u=d['u']; m=re.search(r"/(20\d\d)/(\d{2})(\d{2})/",u)
    dt=f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ''
    f=chan(u); title=d['t']
    seen=set()
    for sent in SENT.findall(d['b']):
        s=re.sub(r'\s+',' ',sent).strip()
        if len(s)<12 or len(s)>260: continue
        if any(b in s for b in BOIL): continue
        n=len(s)
        for i in range(n):
            for L,V in ((2,V2),(3,V3),(4,V4)):
                if i+L>n: break
                w=s[i:i+L]
                if w in V:
                    if w in seen: continue
                    seen.add(w)
                    if n>88:
                        st=max(0,min(i-38,n-88)); sn=s[st:st+88]
                    else: sn=s
                    new.append((w,u,dt,f,title,sn))
    if len(new)%5000<40: pass
log("candidates",len(new))

# 2. merge
merged=collections.defaultdict(list)
for w,items in base.items():
    for x in items:
        s=x.get('s'); sl=s if isinstance(s,list) else [s]
        merged[w].append({'t':x.get('t',''),'u':x.get('u',''),'d':x.get('d',''),'f':x.get('f',''),'s':[y for y in sl if isinstance(y,str)]})
added=0
for w,u,dt,f,t,sn in new:
    merged[w].append({'t':t,'u':u,'d':dt,'f':f,'s':[sn]}); added+=1
def qkey(x): return x.get('d','')
WOUT={}; kept=0; dropped=0
for w,lst in merged.items():
    seen=set(); uniq=[]
    for x in lst:
        k=(x.get('u',''), x['s'][0] if x['s'] else '')
        if k in seen: continue
        seen.add(k); uniq.append(x)
    uniq.sort(key=qkey,reverse=True)
    out=[]; ch=set()
    for x in uniq:
        c=x.get('f','')
        if c in ch: continue
        ch.add(c); out.append(x)
        if len(out)>=3: break
    kept+=len(out); dropped+=len(uniq)-len(out)
    WOUT[w]=out
log("merged words",len(WOUT),"pairs in",added,"kept",kept,"dropped",dropped)

# 3. shards
idx=json.loads(gzip.open("data/people/idx.json.gz",'rt',encoding='utf-8').read())
N=idx['n']; wmap=idx['w']
sh=[dict() for _ in range(N)]
missing=0
for w,items in WOUT.items():
    no=wmap.get(w)
    if no is None: missing+=1; continue
    sh[no][w]=items
for no in range(N):
    p=f"data/people/s{no:02d}.json.gz"
    with gzip.open(p,'wt',encoding='utf-8',compresslevel=9) as fh:
        json.dump({'w':sh[no]},fh,ensure_ascii=False,separators=(',',':'))
log("shards written, missing idx",missing)
tot=sum(os.path.getsize(f"data/people/s{n:02d}.json.gz") for n in range(N))
mx=max(os.path.getsize(f"data/people/s{n:02d}.json.gz") for n in range(N))
log("total shards %.0fKB max %.0fKB"%(tot/1024,mx/1024))
ndocs=len({x['u'] for lst in WOUT.values() for x in lst})
log("distinct urls in corpus",ndocs,"hit words",sum(1 for v in WOUT.values() if v))
