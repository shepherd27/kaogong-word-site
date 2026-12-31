# 把已入库的错题按「同一思路」聚类成思路线，输出 data/fupan/threads.json
# 思路名 / 识别信号 / 动作由主 Agent 手写，不按考点字符串机械拼
import json, glob, os, collections, datetime

SITE = '/home/user/Doubao/chats/38456422327732738/word-site'
OUT = SITE + '/data/fupan'

def short(s, n=64):
    s = (s or '').replace('\n', ' ')
    return s if len(s) <= n else s[:n] + '…'

# ---------- 读题 ----------
items = {'lc': [], 'zl': [], 'lb': [], 'jj': []}
for f in sorted(glob.glob(SITE + '/data/weeku/20*.json')):
    d = json.load(open(f))
    for p in d.get('pairs', []):
        items['lc'].append({
            'qid': p['id'], 'date': d['date'], 'no': str(p.get('no', '')), 'mod': 'lc',
            'stem': short(p.get('stem')), 'mine': p.get('mineIdx'), 'ans': p.get('correctIdx'),
            'kp': (p.get('kind') or '') + '·' + (p.get('kp') or ''),
            'rawkp': p.get('kp') or '', 'kind': p.get('kind') or '',
            'w': p.get('w'), 'alt': p.get('alt'),
        })
for mod in ('zl', 'lb'):
    for f in sorted(glob.glob(SITE + '/data/cuoti/%s/*.json' % mod)):
        d = json.load(open(f))
        for it in d.get('items', []):
            items[mod].append({
                'qid': it['id'], 'date': d['date'], 'no': str(it.get('no', '')), 'mod': mod,
                'stem': short(it.get('stem')), 'mine': it.get('mine'), 'ans': it.get('ans'),
                'kp': '·'.join(it.get('kp') or []), 'rawkp': '·'.join(it.get('kp') or []),
            })
d = json.load(open(SITE + '/data/jj/decomp.json'))
for it in d['items']:
    items['jj'].append({
        'qid': it['id'], 'date': it['date'], 'no': str(it.get('no', '')), 'mod': 'jj',
        'stem': short(it.get('stem')), 'mine': it.get('mine'), 'ans': it.get('ans'),
        'kp': (it.get('askc') or '') + '·' + (it.get('gap') or ''), 'rawkp': it.get('gt') or '',
        'gap': it.get('gap'), 'askc': it.get('askc'), 'ex': it.get('ex'),
    })

# 同一道题多个空会拆成多组词对：按 (日期,题号) 合并成一行
def merge_lc(qs):
    out, seen = [], {}
    for q in qs:
        k = (q['date'], q['no'])
        if k in seen:
            o = seen[k]
            if q['mine'] is not None:
                o['mine'] = str(o['mine']) + ' / ' + str(q['mine'])
            if q['ans'] is not None:
                o['ans'] = str(o['ans']) + ' / ' + str(q['ans'])
            o['n_blank'] += 1
        else:
            q = dict(q); q['n_blank'] = 1; seen[k] = q; out.append(q)
    return out

# ---------- 思路线定义（手写） ----------
T = [
 # 判断推理 · 加强削弱
 dict(id='jj-gap', mod='jj', name='差一个词：论据和结论之间要搭桥', match=lambda q: q['rawkp'] == '概念跳跃',
      trigger='论据讲 A，结论讲 B，A 和 B 不是同一件事（温差→生物、改善→痴呆、数字化→稳链）。',
      rule='把结论里那个论据没交代的词写出来，只挑同时含 A 与 B 的选项；只重复 A 或只谈 B 的，力度为零。',
      steps=['结论圈出主词，看论据里有没有它；', '没有就是桥的落点，选项必须两个词都在；', '“机制说得通”但另一个词缺席的，一律不选。']),
 dict(id='jj-strength', mod='jj', name='两个都能加强：比落点、比一般化', match=lambda q: q['rawkp'] == '论据强度',
      trigger='两个选项看着都在支持，或者一个是“往往/大都”，一个是“某个案例”。',
      rule='先找论点限定词（环保 / 主要 / 离不开），谁的落点踩在限定词上谁赢；“工艺成熟、产量大”只是生产条件。',
      steps=['给论点划限定词；', '把两个候选的落点各写三个字；', '对不上限定词的降一档，个例降一档。']),
 dict(id='jj-need', mod='jj', name='取反检验：没有它，结论还立不立', match=lambda q: q['askc'] == '前提' or q['rawkp'] == '必要条件',
      trigger='问“需要补充的前提 / 假设”，或者选项本身是一句“必须有”。',
      rule='把选项否掉再看结论：结论立刻塌 → 是前提；还能立 → 只是加分项。',
      steps=['先把结论写成一句人话；', '逐项取反，不塌的立刻排；', '两三个都不塌时，选把论据和结论焊住的那个。']),
 dict(id='jj-measure', mod='jj', name='建议类：机制通不通、剂量够不够', match=lambda q: q['rawkp'] == '措施有效性',
      trigger='题干出现“建议、应该、推广、小憩、某疗法”，问它有没有效。',
      rule='先问机制（这一步真能起作用吗），再问剂量（量级够不够）；给数字的选项通常最硬。',
      steps=['把建议拆成“做了什么→改了什么”；', '找链条断点；', '只谈好处不谈机制的，力度次一级。']),
 dict(id='jj-topic', mod='jj', name='先给题干定题：题外话不选', match=lambda q: q['rawkp'] in ('话题偷换', '话题相关'),
      trigger='四个选项都在讲同一领域的事，但有的偏到种群交流、繁殖、分布。',
      rule='用一句话写“这题问的是 X”，凡答 Y 的（even 正确）先划掉；定题比读选项快。',
      steps=['题干结论落点写成 X；', '每项问一句“它在答 X 吗”；', '答别的即使为真也不选。']),
 dict(id='jj-cause', mod='jj', name='主要得益于：别的通路要掐掉', match=lambda q: q['rawkp'] == '他因排除',
      trigger='结论里有“主要得益于 / 主要原因”，而题干给了多个可能因素。',
      rule='“主要”必须独占：把其他通路逐条排掉，剩下的那条才叫主要。',
      steps=['列出全部候选因素；', '找一次排除两条的选项；', '只证明“它也起作用”的，撑不起“主要”。']),
 dict(id='jj-data', mod='jj', name='比大小先统一口径', match=lambda q: q['rawkp'] == '数据口径',
      trigger='四个人、四个科目、几个极值和均值混在一起比总分。',
      rule='先统一口径：比总成绩就用“最低分 vs 平均分”一刀切，别逐科讨论。',
      steps=['把要比较的量写清楚（总分）；', '找能把所有项一次框住的界；', '逐个条件代进去验证。']),

 # 逻辑填空
 dict(id='lc-focus', mod='lc', name='两个近义词，差在动作的方向和力度', match=lambda q: '词义侧重' in (q['rawkp'] or ''),
      trigger='四个选项里有一对近义词（望而却步 / 敬而远之）。',
      rule='先查词义速览，写出两者差的那半句（敢不敢 / 对人对事），再看语境要哪半句。',
      steps=['标出近义词对；', '各写一句“它强调什么”；', '用空后的结果词（降低吸引力）验证。']),
 dict(id='lc-degree', mod='lc', name='程度词先标出来', match=lambda q: '程度轻重' in (q['rawkp'] or ''),
      trigger='空前后出现“略有、稍、极、彻底、完全”，或选项之间是“有点 / 非常”的差别。',
      rule='把程度词圈出来，语境轻就选轻的词，重就选重的词；跨档就错。',
      steps=['圈程度词；', '给选项排轻重；', '对齐档位。']),
 dict(id='lc-color', mod='lc', name='先判褒贬，再挑词', match=lambda q: '感情色彩' in (q['rawkp'] or ''),
      trigger='选项里有褒义、贬义、中性三种味道的词。',
      rule='先看语境是夸还是贬，再排掉反向色彩的词；中性词留最后比搭配。',
      steps=['找语境评价词；', '标褒贬；', '色彩不符直接划。']),
 dict(id='lc-colloc', mod='lc', name='先问主语是谁、和谁搭', match=lambda q: '搭配对象' in (q['rawkp'] or ''),
      trigger='选项意思差不多，但搭的主语/宾语不同（劳动者 / 岗位 / 政策）。',
      rule='先定主语是人还是物、是上级还是下级，再看动词能不能落在它身上。',
      steps=['圈主语；', '写“谁能做这个动作”；', '搭不上的划掉。']),
 dict(id='lc-parallel', mod='lc', name='并列或反义：两个空同向还是反向', match=lambda q: '关联关系' in (q['rawkp'] or ''),
      trigger='多空题，空与空之间是“、”“和”“而非”。',
      rule='先把两空的关系判成同向或反向，再各自找对应词；只看单个空容易被带偏。',
      steps=['标连接词；', '判同向/反向；', '两空一起验一遍通不通。']),
 dict(id='lc-echo', mod='lc', name='空位和哪一句呼应', match=lambda q: True,
      trigger='题干里有一句解释性的分句，空位其实是在复述它。',
      rule='先找离空最近的那句解释（往往在空后），把它的关键词抄到选项旁比对。',
      steps=['找解释句；', '抄关键词；', '比对选项的侧重。']),

 # 资料分析
 dict(id='zl-growth', mod='zl', name='增长率 / 增量：先定基期再套口径', match=lambda q: any(k in q['rawkp'] for k in ('增长率', '增长量', '增长贡献')),
      trigger='问“同比增速 / 增长量 / 增量最多”。',
      rule='先把基期年份写出来（题干年份 -1），再决定用增长率还是增长量公式；增量比大小可用“大大则大”。',
      steps=['写基期；', '套公式；', '比大小时先看现期与增长率方向。']),
 dict(id='zl-share', mod='zl', name='比重：先判升降，再算差', match=lambda q: '比重' in q['rawkp'],
      trigger='问“占比比上年上升/下降几个百分点”。',
      rule='先比部分增速与整体增速判升降，再套 a-b/1+a 算差；判反方向是最常见错。',
      steps=['找部分与整体的增速；', '判升降；', '算差值。']),
 dict(id='zl-times', mod='zl', name='倍数：谁除以谁', match=lambda q: '倍数' in q['rawkp'],
      trigger='问“是……的多少倍 / 约是……几倍”。',
      rule='把“A 是 B 的几倍”写成 A÷B，基期就各自退一年；分子分母颠倒是最常见错。',
      steps=['圈“是/比”；', '写成分数；', '检查基期。']),
 dict(id='zl-avg', mod='zl', name='平均数：总量÷个数，时间口径对齐', match=lambda q: '平均数' in q['rawkp'],
      trigger='问“月均 / 人均 / 平均每个”。',
      rule='分母的“个数”要和分子的时间一致（月均就除月数），别拿全年总量除 12 之外的数。',
      steps=['写分子总量；', '写分母个数；', '对齐时间。']),
 dict(id='zl-direct', mod='zl', name='直接找数：先圈表头与单位', match=lambda q: any(k in q['rawkp'] for k in ('直接找数', '基期比较', '统计表', '统计图', '综合资料')),
      trigger='题目像“数一数有几个 / 排第几 / 哪个最高”。',
      rule='先圈表头、单位、年份，再逐行数；数到 3 个就回读一遍题干的限定词。',
      steps=['圈限定词（地区/年份/口径）；', '逐行标记；', '复查边界。']),

 # 类比推理
 dict(id='lb-oppose', mod='lb', name='并列反对：同层级、不交叉', match=lambda q: '并列关系' in q['rawkp'],
      trigger='两个词是同一大类下的并列项（水力发电 / 活火山）。',
      rule='先确认同一层级（都是能源 / 都是地貌），再排除包含与交叉；方向反了就是错项。',
      steps=['判同层级；', '排包含；', '代入造句。']),
 dict(id='lb-order', mod='lb', name='三个词是同一件事的三个阶段', match=lambda q: '先后顺序' in q['rawkp'],
      trigger='三个词像流程（拍卖登记 → 公开竞价 → 落槌成交）。',
      rule='先排时间顺序，再看能不能缺一环；顺序颠倒或跳步的错。',
      steps=['排顺序；', '看是否连续；', '代入验证。']),
 dict(id='lb-contain', mod='lb', name='包容种属：方向别反', match=lambda q: '包容关系' in q['rawkp'],
      trigger='一个词是另一个词的一种（传感器 ⊂ 电子器件）。',
      rule='画圈：小类落进大类；选项里方向反的（大类落小类）先划。',
      steps=['画大小圈；', '定方向；', '验造句“A 是 B 的一种”。']),
 dict(id='lb-common', mod='lb', name='常识对应：人—作品、人—配偶', match=lambda q: '纯常识' in q['rawkp'],
      trigger='题干给的是人物与作品、人物与配偶这类常识绑定。',
      rule='先把常识关系说成人话（作者-作品 / 夫妻），再找同型；同名不同人是最常见坑。',
      steps=['说出关系；', '验另一组是否同型；', '排同名干扰。']),
 dict(id='lb-way', mod='lb', name='手段与目的：别只看字面', match=lambda q: '方式目的' in q['rawkp'],
      trigger='两个成语一个是做法一个是后果（围湖造田 / 饮鸩止渴）。',
      rule='先判“做法→恶果”的方向，再看是不是自伤式手段；只对字面的不算。',
      steps=['拆做法与结果；', '判方向；', '找同型。']),
 dict(id='lb-place', mod='lb', name='动作与场景绑定', match=lambda q: '地点' in q['rawkp'],
      trigger='一个词是动作，一个是它发生的场景（奋进 / 新征程）。',
      rule='先问“这个动作发生在哪个场”，再看另一组是否同型；抽象场景也算场景。',
      steps=['定场景；', '验同型；', '排字面相近项。']),
 dict(id='lb-antonym', mod='lb', name='反义要成对，且同一维度', match=lambda q: '反义关系' in q['rawkp'],
      trigger='题干两个词意思相反（釜底抽薪 / 扬汤止沸）。',
      rule='反义必须同一维度（都是“治标治本”），跨维度反义是假反义。',
      steps=['说反在哪；', '验同维度；', '代入。']),
]

# 手写复盘原话：notes.json 覆盖（{thread_id: "你写的原话"}），重建不丢
NOTES_P = OUT + '/notes.json'
NOTES = {}
if os.path.exists(NOTES_P):
    try: NOTES = json.load(open(NOTES_P))
    except Exception: NOTES = {}

# ---------- 聚类 ----------
# 优先级：先精确匹配，逻辑填空先具体后兜底
order = {'lc': ['lc-focus', 'lc-degree', 'lc-color', 'lc-colloc', 'lc-parallel', 'lc-echo'],
         'zl': ['zl-growth', 'zl-share', 'zl-times', 'zl-avg', 'zl-direct'],
         'lb': ['lb-oppose', 'lb-order', 'lb-contain', 'lb-common', 'lb-way', 'lb-place', 'lb-antonym'],
         'jj': ['jj-gap', 'jj-strength', 'jj-need', 'jj-measure', 'jj-topic', 'jj-cause', 'jj-data']}

thread_by_id = {t['id']: t for t in T}
buckets = collections.defaultdict(list)
for mod, qs in items.items():
    for q in qs:
        picked = None
        for tid in order[mod]:
            t = thread_by_id[tid]
            if tid == 'lc-echo':
                continue
            try:
                if t['match'](q):
                    picked = tid
                    break
            except Exception:
                pass
        if not picked:
            picked = 'lc-echo' if mod == 'lc' else order[mod][-1]
        buckets[picked].append(q)

for tid, qs in list(buckets.items()):
    if qs and qs[0]['mod'] == 'lc':
        buckets[tid] = merge_lc(qs)

threads = []
for t in T:
    qs = sorted(buckets.get(t['id'], []), key=lambda x: (x['date'], x['no']), reverse=True)
    threads.append({
        'id': t['id'], 'mod': t['mod'], 'name': t['name'],
        'trigger': t['trigger'], 'rule': t['rule'], 'steps': t['steps'],
        'count': len(qs), 'items': qs, 'mine': NOTES.get(t['id'], ''), 'source': 'ai',
    })
threads.sort(key=lambda x: (-x['count'], x['mod']))

os.makedirs(OUT, exist_ok=True)
data = {'ver': 'fp-' + datetime.datetime.now().strftime('%Y%m%d%H%M'),
        'updated': datetime.date.today().isoformat(),
        'total': sum(x['count'] for x in threads),
        'threads': threads}
json.dump(data, open(OUT + '/threads.json', 'w'), ensure_ascii=False, indent=1)

idx = {'mod': 'fp', 'ver': data['ver'],
       'days': [{'d': data['updated'], 'n': len(threads)}],
       'total': data['total']}
json.dump(idx, open(OUT + '/index.json', 'w'), ensure_ascii=False)
print('threads', len(threads), 'items', data['total'], 'ver', data['ver'])
for t in threads:
    print('  %-10s %-2d  %s' % (t['mod'], t['count'], t['name']))
