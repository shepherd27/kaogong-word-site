# -*- coding: utf-8 -*-
"""把 /tmp/tk/*.json（粉笔题库抓来的题）合并进 pool.json"""
import json, io, os, glob, re
POOL='data/pd/pool.json'
G='data/pd/graph.json'
pool=json.load(io.open(POOL,encoding='utf-8'))
g=json.load(io.open(G,encoding='utf-8'))
acc={n['id']:n.get('acc',{}) for n in g['nodes']}
desc={n['id']:n.get('desc','') for n in g['nodes']}
MACRO={'全同关系':('全同','全同'),'交叉关系':('交叉','交叉'),
 '并列关系-矛盾关系':('并列','并列·矛盾'),'并列关系-反对关系':('并列','并列·反对'),
 '并列关系-二级辨析':('并列','并列·二级辨析'),
 '包容关系-种属关系':('种属','包容·种属'),'包容关系-组成关系':('种属','包容·组成'),
 '包容关系-二级辨析':('种属','包容·二级辨析'),
 '近义关系':('语义','近义'),'反义关系':('语义','反义'),'比喻象征义':('比喻','比喻象征'),
 '二级辨析-感情色彩':('语义','语义·色彩'),'偏正':('语法','语法·偏正'),
 '语法关系-其他':('语法','语法·其他'),'拆分-逻辑':('语法','语法·拆分')}
def lab(kp):
    if kp in MACRO: return MACRO[kp]
    if kp.startswith('对应关系-'):
        return ('对应','对应·'+kp.split('-',1)[1])
    return ('对应','对应·'+(kp or '其他'))
def jt(node):
    a=acc.get(node,{})
    rs=a.get('rules') or []
    judge=rs[0] if rs else desc.get(node,'')[:60]
    trap=''
    for r in rs:
        if r.startswith('坑'):
            trap=r.split('：',1)[-1]; break
    return judge,trap

seen={}
for it in pool['items']:
    seen[(re.sub(r'\s+','',it['pair']),it['ans'])]=1
new=[]
files=sorted(glob.glob('/tmp/tk/*.json'))
for f in files:
    d=json.load(io.open(f,encoding='utf-8'))
    node=d['node']
    for q in d['qs']:
        pair=re.sub(r'\s+','',q['stem']).strip()
        if not pair or not q['ans']: continue
        key=(pair,q['ans'])
        if key in seen: continue
        seen[key]=1
        kp=(q['kps'] or [''])[0]
        macro,rl=lab(kp)
        judge,trap=jt(node)
        new.append({'id':'tk%d'%(len(new)+1),'pair':q['stem'].strip(),'ask':'',
          'opts':[{'l':o['l'],'t':o['t']} for o in q['opts']],'ans':q['ans'],
          'rate':q['rate'],'kp':q['kps'] or [],'macro':macro,'relLabel':rl,
          'judge':judge,'trap':trap,'src':q['src'],'sid':pair,'node':node,'from':'tiku','key':d.get('key')})
pool['items']+=new
pool['ver']='pd-20261219b'
json.dump(pool,io.open(POOL,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('files',len(files),'new',len(new),'total',len(pool['items']),'bytes',os.path.getsize(POOL))
