import json, re
pool=json.load(open('data/pd/pool.json'))['items']

def node(pid,name,parent,level,desc,sample=None,gap=None):
    return dict(id=pid,name=name,parent=parent,level=level,desc=desc,gap=gap)

NODES=[
 # 逻辑关系
 node('L','逻辑关系','','1','先看两词在概念上是什么关系：同一、同类、包含、相交，还是靠某种联系对应。'),
 node('L1','全同关系','L','2','两词指同一事物，只是叫法不同；换位不改变句意。','全同'),
 node('L2','并列关系','L','2','两词同属一个上位概念，彼此不包含。','并列'),
 node('L2a','矛盾关系','L2','3','上位概念被两词分完，没有第三项（生:死、奇数:偶数）。',None,'题库暂未覆盖'),
 node('L2b','反对关系','L2','3','同属一类但还有别的情形（红茶:绿茶，还有乌龙）；插得进第三项就是反对。',None),
 node('L2c','同类并列','L2','3','同一把尺子切出来的并列（京剧行当、分数分类）；标准不同就排除。',None),
 node('L2d','程度递进','L2','3','同一属性排成渐变线：平静＜生气＜暴怒。',None),
 node('L2e','并列+包容','L2','3','前两词并列，第三词是它们的共同上位（或再套一层包含）。',None),
 node('L2f','结构并列','L2','3','两个动宾短语并列成一个成语（劳师动众）；拆开看两截结构是否相同。',None),
 node('L3','包容关系','L','2','一个概念装得下另一个，分种属与组成。','种属'),
 node('L3a','种属关系','L3','3','能说“A是B的一种”（指纹锁是智能锁的一种）。',None),
 node('L3b','组成关系','L3','3','能说“A是B的一部分”（血浆、血细胞组成血液）。',None),
 node('L3c','特指关系','L3','3','普通名词指向专有对象（如“瓷都”指景德镇）。',None,'题库暂未覆盖'),
 node('L4','交叉关系','L','2','有的A是B、有的B是A，两个圈部分重叠。','交叉'),
 node('L5','对应关系','L','2','不靠概念包含，靠材料、功能、场所、条件、因果等联系绑在一起。','对应'),
 node('L5a','材料工艺','L5','3','前者是后者的直接原料、成品只靠它成型（蚕丝→丝绸）。',None),
 node('L5b','功能用途','L5','3','前者用来做后者（衣柜:收纳、媒体:传播），后词多为动词。',None),
 node('L5c','场所位置','L5','3','主体、事物与其所在（渔民:渔船:渔场、黄鹤楼:武当山:湖北）。',None),
 node('L5d','时间顺序','L5','3','三步连着做、顺序不可逆（筑巢→产蛋→育雏）。',None),
 node('L5e','条件关系','L5','3','后者是前者的前提，缺了就不成立（历一难→增一能）。',None),
 node('L5f','因果关系','L5','3','前因后果（水落→石出、熟能生巧）。',None),
 node('L5g','属性对应','L5','3','后者是前者会变化的状态或性质（月亮:盈缺）。',None),
 node('L5h','公式关系','L5','3','三词构成一个公式（密度×体积=质量）。',None),
 node('L5i','人物作品','L5','3','作者—作品—人物三件套，任一处错位即排除。',None),
 node('L5j','常识对应','L5','3','靠常识积累绑在一起（北京:艾窝窝、诗句与物理原理）。',None),
 node('L5k','方式目的','L5','3','前两个手段服务第三个目标（重视研发、保护专利→鼓励创新）。',None),
 node('L5l','整体部分','L5','3','整体等于两部分之和（总成本=直接成本+间接成本）。',None),
 node('L5m','归属对应','L5','3','物品—房间—机构逐级归属（换药台:治疗室:医院）。',None),
 node('L5n','对立对应','L5','3','同一维度的两端（财富:贫穷）。',None),
 node('L5o','对应·依据','L5','3','后者是前者成立所依据的凭证/标准（判决依据法律、评分依据标准）。',None),
 node('L5p','对应·配套','L5','3','两件东西成套搭配使用（牙刷:牙膏、笔:笔帽）。',None),
 node('L5q','对应·工具','L5','3','前者是完成后者所用工具（手术刀:手术、粉笔:板书）。',None),
 node('L5r','对应·其他','L5','3','粉笔把剩余零散对应关系归在这一格：时间、人物、朝代、典故等都往这放，题量最大。',None),
 # 言语关系
 node('Y','言语关系','','1','看词义本身：同义、反义、比喻，还是褒贬不同。'),
 node('Y1','近义关系','Y','2','换词后句意基本不变（冥思苦想≈深思）。','语义'),
 node('Y2','反义关系','Y','2','意思相反，能成对出现（南:北）。',None),
 node('Y3','比喻象征','Y','2','用具体物象指抽象意义（压舱石→关键举措、猴子捞月→一无所获）。','比喻'),
 node('Y4','褒贬色彩','Y','2','语义相近但感情色彩一褒一贬（英勇无畏:胆小懦弱）。',None),
 # 语法关系
 node('G','语法关系','','1','不比较概念，只比较词性和结构：动宾、偏正、主谓、拆分。'),
 node('G1','动宾结构','G','2','前词动词＋后词宾语（包罗:万象、暗渡:陈仓）。','语法'),
 node('G2','偏正结构','G','2','前词修饰后词（笔墨交融→创作）。',None),
 node('G3','主谓结构','G','2','前词是主语、后词是谓语（如“鸟鸣:谷应”若不看成因果）。',None,'题库暂未覆盖'),
 node('G4','动补结构','G','2','前词动作＋后词补充说明结果（如“驱逐:出境”）。',None,'题库暂未覆盖'),
 node('G5','拆分比对','G','2','把成语拆成两截，各自比字义、词性、反义（古往今来、避重就轻）。',None),
 node('G6','语法·其他','G','2','粉笔把动宾/主谓/动补之外的语法辨析集中在这，常与语义结合考。',None),
 # 特殊关系
 node('S','特殊关系','','1','字形、字序、读音上的关系，容易和逻辑关系混。'),
 node('S1','字序颠倒','S','2','同一组字换序后意义改变（事故≠故事、奶牛≠牛奶）。',None),
 node('S2','加字转义','S','2','同一词根加一个字后指另一事物（面包→面包车）。',None),
 node('S3','同音关系','S','2','读音相同、意义无关（如“枇杷:琵琶”）。',None,'题库暂未覆盖'),
 node('S4','字形相近','S','2','字形相似易混（如“戌:戍”）。',None,'题库暂未覆盖'),
]
BYPARENT={}
for n in NODES: BYPARENT.setdefault(n['parent'],[]).append(n['id'])

def classify(it):
    lab=it['relLabel']; m=it['macro']
    if it['id'] in ('pd10','pd74','pd88'): return 'L5i'
    if m=='全同': return 'L1'
    if m=='并列':
        if '程度' in lab: return 'L2d'
        if '季节' in lab or '层级' in lab: return 'L2c'
        if '对立' in lab or '反向' in lab: return 'L2b'
        if '结构' in lab: return 'L2f'
        if '种属' in lab: return 'L2e'
        return 'L2c'
    if m=='种属': return 'L3b' if '组成' in lab else 'L3a'
    if m=='交叉': return 'L4'
    if m=='对应':
        if '原料' in lab: return 'L5a'
        if '功能' in lab or '工具' in lab: return 'L5b'
        if '地点' in lab: return 'L5c'
        if '顺序' in lab: return 'L5d'
        if '条件' in lab: return 'L5e'
        if '因果' in lab: return 'L5f'
        if '属性' in lab: return 'L5g'
        if '公式' in lab: return 'L5h'
        if '常识' in lab or '对仗' in lab or '人物' in lab: return 'L5j'
        if '方式目的' in lab: return 'L5k'
        if '整体部分' in lab: return 'L5l'
        if '归属' in lab or '主体场所' in lab: return 'L5m'
        if '对立' in lab: return 'L5n'
        if '加字' in lab: return 'S2'
        if '字序' in lab: return 'S1'
        return 'L5j'
    if m=='语义':
        if '色彩' in lab: return 'Y4'
        if '近义' in lab: return 'Y1'
        if '反义' in lab: return 'Y2'
        return 'Y1'
    if m=='比喻': return 'Y3'
    if m=='语法':
        if '动宾' in lab: return 'G1'
        if '偏正' in lab: return 'G2'
        if '拆分' in lab or '结构' in lab: return 'G5'
        return 'G5'
    return 'L5j'

for it in pool:
    if it.get('node') and it.get('from')=='tiku': continue
    it['node']=classify(it)

nodes={n['id']:n for n in NODES}
for n in nodes.values():
    n['count']=0
cnt={}
for it in pool:
    cnt[it['node']]=cnt.get(it['node'],0)+1
    # 父节点累计
    p=nodes[it['node']]['parent']
    while p:
        cnt[p]=cnt.get(p,0)+1
        p=nodes[p]['parent']
for k,v in cnt.items(): nodes[k]['count']=v

# 每个节点挂本类全部题；中间层再从下级各取 1-2 道做代表
def sm(it, of=None):
    d={'pair':it['pair'],'opts':[o['l']+'.'+o['t'] for o in it['opts']],'ans':it['ans'],
       'judge':it['judge'],'trap':it['trap'],'rate':it.get('rate',''),'src':it.get('src','')[:60]}
    if of: d['of']=of
    return d
kids={}
for n in NODES: kids.setdefault(n['parent'],[]).append(n['id'])
for n in nodes.values():
    own=[it for it in pool if it['node']==n['id']]
    if n['level']=='3' or not kids.get(n['id']):
        n['samples']=[sm(it) for it in own]
    elif n['level']=='2':
        ss=[sm(it) for it in own[:2]]
        for k in kids.get(n['id'],[]):
            sub=[it for it in pool if it['node']==k][:1]
            ss+= [sm(it,kids and k) for it in sub]
        n['samples']=ss

json.dump({'ver':'pdg-20261218','poolVer':'pd-20261218','nodes':[nodes[n['id']] for n in NODES],'pool':pool},
          open('data/pd/graph.json','w'),ensure_ascii=False)
print('nodes',len(NODES),'covered',sum(1 for n in nodes.values() if n['count']>0))
