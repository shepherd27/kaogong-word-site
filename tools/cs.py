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


NOTES=[
 ('韩信：胯下之辱','人物＋受辱忍让的典故。三条错项全是“典故换人”：指鹿为马是赵高（赵括只有纸上谈兵）；鼓盆而歌是庄子丧妻；御风而行是列子（《逍遥游》里“列子御风”）。记住“谁忍了谁”：韩信忍胯下、娄师德忍唾面。'),
 ('揭竿而起：陈胜','人物＋首义/起事。错项同样是张冠李戴：鸡犬升天是淮南王刘安（李林甫是口蜜腹剑）、暗度陈仓是韩信（萧何是月下追韩信）、怒发冲冠是蔺相如（廉颇是负荆请罪）。手不释卷确为光武帝刘秀。'),
 ('西出阳关无故人','两句诗要构成“情感相反”：前半是离别，对应句须是相逢类；后半是怀才不遇，对应句须是得志类。C 前后都是离别（近义）直接出局；A 后半“壮志未酬”仍是失意（近义）；D 前句思念、后句决绝，凑不成反义。'),
 ('秦时明月—汉时关','同一名句里两个并列成分对举（秦/汉两个朝代），选自王昌龄《出塞》。对应项要“同句并列、且两个成分同层”：将军白发—征夫泪（范仲淹《渔家傲》）都是人。B 抄错字（原文“志在千里”）；A 只对举方位、且落在双关句上；D 是主谓句，拆不出并列成分。'),
 ('刘邦—项羽','同一乱世里争天下的敌对双方（秦末楚汉）。D 朱元璋—陈友谅同为元末争天下；最大的坑是 B：陈胜—吴广是同盟战友，不是对手；C 诸葛亮—周瑜是抗曹盟友，也不算敌对；A 是书里并列人物，无争位关系。'),
 ('唐代：李渊','朝代＋开国皇帝。B 刘彻是汉武帝（西汉开国是刘邦）、C 朱棣是永乐帝（明代开国是朱元璋）、D 玄烨是康熙（清代开国是努尔哈赤）——三个都是“非开国”，只有司马炎是西晋开国。'),
 ('温故而知新','名句/成语＋出处，出处必须一一对得上：相提并论出《史记》、春风化雨出刘向《说苑》、塞翁失马出《淮南子》，三条都是“换了书名”。沧海一粟确出苏轼《前赤壁赋》。'),
 ('史湘云：《红楼梦》','小说人物＋所属作品，考的是“人物不错、书错”。翠翠在《边城》、于连在《红与黑》、爱斯梅拉达在《巴黎圣母院》，三条都错配；姚木兰确在《京华烟云》。'),
 ('碧玉妆成一树高','两句写同一季节、同一物象（前写柳、后写杏，都是春）。D 两句都写雪（梨花喻雪＋雪后寒）；B 荷花是夏、菊花是秋；C 落叶是秋、蝉鸣是夏；A 前春景后牧童，不同域。判据是“季节与物象要同”。'),
 ('举杯邀明月，对影成三人','诗句意象＋物理原理。C 花气＝分子无规则运动，对。A 惊鸿照影是光的反射（非折射）；B 露珠是液化（非凝华）；D 夕阳返照是光的反射/散射，跟固体传声无关。'),
 ('重力：质量','前者是力，后者是决定它的量（G＝mg、F＝pS）。B 电势与电压是同一个东西（电压就是电势差），属于同义量不是决定关系；A 势能与速度无关；D 边长与周长只是几何比例，不是力。'),
 ('廉颇：负荆：请罪','三词是“人物—动作方式—目的”逐层推进。A 破釜、沉舟是两个并列动作，没有目的层；B 草船是工具不是动作；D 赤膊上阵典出许褚，且“上阵”不是“赤膊”的目的。班超投笔→从戎才是标准链条。'),
]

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
        note=''
        for k,t in NOTES:
            if k in it['pair']: note=t; break
        items.append({'no':i,'pair':it['pair'],'note':note,'field':field_of(it['pair'],it.get('kp') or []),
          'opts':opts,'ans':it['ans'],'ansTxt':ansTxt,'rate':int(it.get('rate') or 0),
          'judge':it.get('judge',''),'trap':it.get('trap',''),'src':it.get('src','')})
    items.sort(key=lambda x:(x['rate'],x['no']))
    for k,x in enumerate(items,1): x['rank']=k
    rates=[x['rate'] for x in items if x['rate']]
    out={'ver':g.get('ver',''),'count':len(items),
         'avg':round(sum(rates)/len(rates)) if rates else 0,
         'high':sum(1 for r in rates if r<=50),
         'noted':sum(1 for x in items if x['note']),
         'mid':sum(1 for r in rates if 50<r<=70),
         'tiku':next((n['tiku'] for n in g['nodes'] if n['id']=='L5j'),0),
         'fields':sorted({x['field'] for x in items}),
         'items':items}
    json.dump(out,io.open(OUT,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    print('cs',out['count'],'avg',out['avg'],'high',out['high'],'bytes',os.path.getsize(OUT))

if __name__=='__main__': main()
