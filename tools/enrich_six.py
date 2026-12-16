# -*- coding: utf-8 -*-
"""给 data/zlfx/daily/*.json 的每题补「题型识别」六段所需字段：
s(该点句=解析里出现的数值所在的材料句)、take(解析原文定位句)、tip/f(按细题型给出的关键词与通用式子)。
口径：s 只做“解析里出现的数值落在哪句材料”的机械匹配，不猜；匹配不到就留空，前端显示“无”。
"""
import json, re, glob, os

YEAR = re.compile(r'(19|20)\d{2}')
NUM = re.compile(r'([0-9][0-9,]*\.?[0-9]*)[%％]?')

KEY = [
 ('基期比重','上年/基期的比重是多少'),
 ('两期比重','比重比上年同期升/降几个百分点'),
 ('现期比重','某个时点“占…比重”是多少'),
 ('基期平均数','上年平均每…是多少'),
 ('平均数增长率','平均数比上年增长百分之几'),
 ('现期平均数','平均每…是多少（当年）'),
 ('基期倍数','上年 A 是 B 的几倍'),
 ('现期倍数','A 是 B 的几倍'),
 ('增长量比较','增量最多/最少、增量比谁多'),
 ('增长量计算','增长/减少多少（带单位）'),
 ('混合增长率','总量减某一部分 / 两部分合成整体的增速'),
 ('间隔增长率','隔一年的增长率'),
 ('间隔基期','隔一年的基期值'),
 ('年均增长率','年均增长百分之几'),
 ('基期计算','上年是多少（带单位）'),
 ('基期比较','上年谁多/谁少'),
 ('基期和差','上年两量之和/差'),
 ('现期计算','本期或区间合计是多少'),
 ('一般增长率计算','增长百分之几 / 增速 / 增幅'),
 ('比值计算','两个量直接相除（非占比、非倍数）'),
 ('直接找数','材料直接给出，读数即可'),
 ('简单加减计算','几量相加或相减'),
 ('排序类','由高到低 / 由低到高排列'),
 ('简单计算','一步加减乘除'),
 ('综合分析','“以下说法正确/错误的是”，逐项判'),
]
F = {
 '基期计算':'基期 = 现期 ÷ (1+r)；r 为负写 ÷(1−|r|)',
 '现期计算':'现期 = 基期 × (1+r)；区间合计把各年相加',
 '基期比较':'各自求基期后比大小',
 '基期和差':'分别求基期，再相加或相减',
 '增长量计算':'增长量 = 现期 ÷ (1+r) × r',
 '增长量比较':'先按 现期÷(1+r)×r 估，再横向对比',
 '一般增长率计算':'r = 增长量 ÷ 基期 = 现期 ÷ 基期 − 1',
 '混合增长率':'整体增速落在两部分之间，十字交叉定位',
 '间隔增长率':'r = r1 + r2 + r1×r2',
 '间隔基期':'末期 ÷ (1+r2) ÷ (1+r1)',
 '年均增长率':'(末期÷初期)^(1/n) − 1',
 '现期比重':'比重 = 部分 ÷ 整体',
 '基期比重':'现期比重 × (1+整体增速) ÷ (1+部分增速)',
 '两期比重':'先比 a 与 b 定升降；幅度 ≈ 现期比重×(a−b)÷(1+a)（百分点）',
 '现期平均数':'平均数 = 总量 ÷ 份数',
 '基期平均数':'基期总量 ÷ 基期份数',
 '平均数增长率':'(1+总量增速) ÷ (1+份数增速) − 1',
 '现期倍数':'A ÷ B（“多几倍”再减 1）',
 '基期倍数':'两个基期值相除',
 '比值计算':'分子 ÷ 分母，注意单位换算',
 '直接找数':'直接读数',
 '简单加减计算':'直接加减',
 '排序类':'逐个算（或估）后排序',
 '简单计算':'按题目运算直算',
 '综合分析':'逐项验证，先易后难',
}

def primary(t):
    seg = (t or '').split('·')[0].strip()
    for k, _ in KEY:
        if k in seg:
            return k
    return '综合分析'

def split_sents(text):
    out = []
    for par in (text or '').split('\n'):
        for s in re.split(r'(?<=[。！？])', par):
            s = s.strip()
            if s:
                out.append(s)
    return out

def numbers(ana):
    out = []
    for m in NUM.finditer(ana or ''):
        tok = m.group(0).rstrip('%％')
        core = tok.split('%')[0]
        if YEAR.fullmatch(core.split('.')[0].replace(',', '')):
            continue
        len_digits = len(re.sub(r'[^0-9]', '', core))
        if len_digits < 2:
            continue
        out.append(core)
    seen, res = set(), []
    for x in out:
        if x not in seen:
            seen.add(x); res.append(x)
    return res

def take_of(ana):
    m = re.search(r'可知[：:]([^。]{0,160})。', ana or '')
    if m:
        return m.group(1).strip()
    m2 = re.search(r'定位[^。]{0,20}[，,]([^。]{0,160})。', ana or '')
    return m2.group(1).strip() if m2 else ''

def run(path):
    d = json.load(open(path, encoding='utf-8'))
    stats = {'papers': 0, 'qs': 0, 's_hit': 0}
    for p in d['papers']:
        stats['papers'] += 1
        ss = split_sents(p.get('text'))
        for q in p['qs']:
            stats['qs'] += 1
            pt = primary(q.get('type'))
            q['typeFine'] = pt
            q['tip'] = dict(KEY).get(pt, '')
            q['f'] = F.get(pt, '')
            if not q.get('take'):
                q['take'] = take_of(q.get('ana'))
            if ss and not q.get('s'):
                nums = numbers(q.get('ana'))
                hit = [i for i, s in enumerate(ss) if any(n in s for n in nums)]
                if len(hit) > 4:
                    hit = hit[:4]
                q['s'] = hit
                if hit:
                    stats['s_hit'] += 1
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return stats, len(ss) if 'ss' in dir() else 0

if __name__ == '__main__':
    for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__), '..', 'data/zlfx/daily/2*.json'))):
        st, _ = run(f)
        print(os.path.basename(f), st)
