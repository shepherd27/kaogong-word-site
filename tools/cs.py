# -*- coding: utf-8 -*-
"""常识对应（L5j）作答对照表：从 pool.json 自动生成 data/pd/cs.json
新题入库后（ingest → build_graph）直接重跑本脚本，表就自动更新，无需手改。
"""
import json, io, os, re

POOL='data/pd/pool.json'
GRAPH='data/pd/graph.json'
OUT='data/pd/cs.json'

FIELDS=[
 ('物理化学',['直线传播','重力','质量','压强','浓度','反应速率','增量','增速','分子','光','压强','杠杆','浮力','热']),
 ('历史人物',['刘邦','项羽','李渊','赵括','张良','陈胜','尉迟','韩信','石崇','唐代','战国','西晋','司马炎','班超','娄师德','朱元璋','陶侃','管仲','孙膑']),
 ('成语典故',['揭竿而起','胯下之辱','负荆','温故','投笔','唾面','手不释卷']),
 ('民俗饮食',['艾窝窝','节日','习俗','节气']),
 ('文学文句',['明月','婵娟','屈原','菡萏','绿荷','论语','红楼','水浒','路漫漫','求索','但愿','妆成','西出','阳关','史湘云','京华烟云','赤壁赋']),
 ('地理地名',['波罗的海','北海','大西洋','陕北','窑洞','江西','南昌','豫章','北京','北海']),
 ('草木生物',['荷花','柳','杏花','花'])]

def field_of(pair, kps):
    t=pair
    best,name=-1,'其他常识'
    for nm,keys in FIELDS:
        sc=sum(1 for k in keys if k in t)
        if sc>best: best,name=sc,nm
    return name if best>0 else '其他常识'

def main():
    g=json.load(io.open(GRAPH,encoding='utf-8')) if os.path.exists(GRAPH) else {'ver':'','nodes':[]}
    allp=json.load(io.open(POOL,encoding='utf-8'))['items']
    node=[n for n in g['nodes'] if n['id']=='L5j']
    byk={(i['pair'].strip(),i['ans']):i for i in allp}
    pool=[]
    for s in (node[0].get('samples') if node else []):
        k=(s['pair'].strip(),s['ans'])
        if k in byk: pool.append(byk[k])
    items=[]
    for i,it in enumerate(pool,1):
        ansTxt=''
        opts=[]
        for o in it.get('opts',[]):
            ok=(o['l']==it['ans'])
            opts.append({'l':o['l'],'t':o['t'],'ok':ok})
            if ok: ansTxt=o['t']
        items.append({'no':i,'pair':it['pair'],'field':field_of(it['pair'],it.get('kp') or []),
          'opts':opts,'ans':it['ans'],'ansTxt':ansTxt,'rate':int(it.get('rate') or 0),
          'judge':it.get('judge',''),'trap':it.get('trap',''),'src':it.get('src','')})
    items.sort(key=lambda x:(x['rate'],x['no']))
    for k,x in enumerate(items,1): x['rank']=k
    rates=[x['rate'] for x in items if x['rate']]
    out={'ver':g.get('ver',''),'count':len(items),
         'avg':round(sum(rates)/len(rates)) if rates else 0,
         'high':sum(1 for r in rates if r<=50),
         'mid':sum(1 for r in rates if 50<r<=70),
         'tiku':next((n['tiku'] for n in g['nodes'] if n['id']=='L5j'),0),
         'fields':sorted({x['field'] for x in items}),
         'items':items}
    json.dump(out,io.open(OUT,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('cs',out['count'],'avg',out['avg'],'high',out['high'],'bytes',os.path.getsize(OUT))

if __name__=='__main__': main()
