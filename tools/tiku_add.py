# -*- coding: utf-8 -*-
"""把粉笔题库官方考点题量并入 graph.json（tiku 字段），可重跑"""
import json, io, os
P='data/pd/graph.json'
d=json.load(io.open(P,encoding='utf-8'))
M={
 'L1':118,'L4':148,'L2a':49,'L2b':409,'L2c':114,
 'L3a':552,'L3b':235,
 'L5a':154,'L5b':222,'L5g':86,'L5d':113,'L5f':185,'L5k':92,'L5e':79,
 'L5c':186,'L5j':363,'Y1':233,'Y2':194,'Y3':108,'Y4':38,
 'G2':69,'G5':56,'G6':218,
 'L5o':32,'L5p':25,'L5q':78,'L5r':618,
}
AGG={'L':3356,'Y':542,'G':279,'S':0,'ROOT':4062}
NEW=[
 dict(id='L5o',name='对应·依据',parent='L5',level='3',desc='后者是前者成立所依据的凭证/标准（判决依据法律、评分依据标准）。',gap='题库 32 题，你还没做'),
 dict(id='L5p',name='对应·配套',parent='L5',level='3',desc='两件东西成套搭配使用（牙刷:牙膏、笔:笔帽）。',gap='题库 25 题，你还没做'),
 dict(id='L5q',name='对应·工具',parent='L5',level='3',desc='前者是完成后者所用工具（手术刀:手术、粉笔:板书）。',gap='题库 78 题，你还没做'),
 dict(id='L5r',name='对应·其他',parent='L5',level='3',desc='粉笔把剩余零散对应关系归在这一格：时间、人物、朝代、典故等都往这放，题量最大。',gap='题库 618 题，你还没做'),
 dict(id='G6',name='语法·其他',parent='G',level='2',desc='粉笔把动宾/主谓/动补之外的语法辨析集中在这，常与语义结合考。',gap='题库 218 题，你还没做'),
]
ids={n['id'] for n in d['nodes']}
for nn in NEW:
    if nn['id'] not in ids:
        nn.update({'count':0,'samples':[]})
        d['nodes'].append(nn)
for n in d['nodes']:
    n['tiku']=M.get(n['id'], AGG.get(n['id'],0))
# 中间层：官方没给数的按子节点求和
kids={}
for n in d['nodes']: kids.setdefault(n['parent'],[]).append(n)
def sumup(pid):
    ch=kids.get(pid,[])
    if not ch: return 0
    tot=0
    for c in ch:
        if c['tiku']<=0: c['tiku']=sumup(c['id'])
        tot+=c['tiku']
    return tot
for n in d['nodes']:
    if n['tiku']<=0 and kids.get(n['id']) and n['id'] not in ('S','ROOT'):
        n['tiku']=sumup(n['id'])
d['tikuTotal']=4062
d['ver']='pdg-20261219e'
json.dump(d,io.open(P,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('bytes',os.path.getsize(P),'nodes',len(d['nodes']))
print('tiku sum leaves', sum(M.values()))
