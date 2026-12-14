#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""重建人民网语料分片，并保留命中句的上一句 / 下一句（前后语境）。
用法：python3 build_people_ctx.py
输入：people/docs_all.jsonl、data/people/idx.json.gz（词 -> 分片号）
输出：data/people/s00..s63.json.gz
条目格式：{t 标题, u 链接, d 日期, f 频道, s:[命中句], p 上一句, n 下一句}
"""
import gzip, json, re, collections, os, sys, time

T0 = time.time()
def log(*a): print("[%4.0fs]" % (time.time() - T0), *a, flush=True)

SENT = re.compile(r'[^。！？!?\n]+[。！？!?]?')
BOIL = ('责任编辑', '原标题', '分享到', '扫一扫', '点击查看', '来源：', '编辑：', '【编辑',
        '人民网北京', '人民网记者', '网友评论', '版权')
LOCAL_RE = re.compile(r"^[a-z]{2,3}\.people\.com\.cn$")
PREV_MAX, MATCH_MAX, NEXT_MAX = 80, 260, 80

idx = json.loads(gzip.open('data/people/idx.json.gz', 'rt', encoding='utf-8').read())
N = idx['n']
WMAP = idx['w']                      # word -> shard
VOCAB = set(WMAP.keys())
V2 = {w for w in VOCAB if len(w) == 2}
V3 = {w for w in VOCAB if len(w) == 3}
V4 = {w for w in VOCAB if len(w) >= 4}

# 频道：按站点域名映射
CHAN = {
    'politics.people.com.cn': '时政', 'opinion.people.com.cn': '评论', 'finance.people.com.cn': '财经',
    'society.people.com.cn': '社会', 'world.people.com.cn': '国际', 'culture.people.com.cn': '文化',
    'edu.people.com.cn': '教育', 'health.people.com.cn': '健康', 'sports.people.com.cn': '体育',
    'scitech.people.com.cn': '科技', 'energy.people.com.cn': '能源', 'env.people.com.cn': '环保',
    'legal.people.com.cn': '法治', 'military.people.com.cn': '军事', 'travel.people.com.cn': '旅游',
    'house.people.com.cn': '房产', 'auto.people.com.cn': '汽车', 'it.people.com.cn': 'IT',
    'theory.people.com.cn': '理论', 'cpc.people.com.cn': '党建', 'history.people.com.cn': '文史',
}
def chan(u):
    m = re.match(r'https?://([^/]+)/', u)
    h = m.group(1) if m else ''
    if h in CHAN: return CHAN[h]
    if LOCAL_RE.match(h): return '地方'
    return '新闻'

def norm(s):
    return re.sub(r'\s+', ' ', s).strip()

entries = collections.defaultdict(list)      # word -> [ {t,u,d,f,s,p,n} ]
seen = collections.defaultdict(set)          # word -> {(url, match)} 去重
docs = 0
with open('people/docs_all.jsonl', encoding='utf-8') as fh:
    for line in fh:
        if not line.strip():
            continue
        d = json.loads(line)
        docs += 1
        u = d.get('u', '')
        m = re.search(r"/(20\d\d)/(\d{2})(\d{2})/", u)
        dt = f"{m.group(1)}-{m.group(2)}-{m.group(3)}" if m else ''
        f = chan(u)
        title = d.get('t', '')
        sents = []
        for raw in SENT.findall(d.get('b', '')):
            s = norm(raw)
            if len(s) < 8:
                continue
            if any(b in s for b in BOIL):
                continue
            sents.append(s)
        if not sents:
            continue
        n = len(sents)
        for i, s in enumerate(sents):
            ln = len(s)
            if ln < 12 or ln > 400:
                continue
            hit = set()
            for j in range(ln):
                for L, V in ((2, V2), (3, V3), (4, V4)):
                    if j + L > ln: break
                    w = s[j:j + L]
                    if w in V and w not in hit:
                        hit.add(w)
            if not hit:
                continue
            prev = sents[i - 1] if i > 0 else ''
            nxt = sents[i + 1] if i + 1 < n else ''
            # 邻居句要像正文：够长、且以句末标点收尾（排除图片说明、小标题）
            if len(prev) < 15 or not prev.endswith(('。', '！', '？', '…', '”')):
                prev = ''
            if len(nxt) < 15 or not nxt.endswith(('。', '！', '？', '…', '”')):
                nxt = ''
            pv = prev[-PREV_MAX:] if prev else ''
            nx = nxt[:NEXT_MAX] if nxt else ''
            ms = s if ln <= MATCH_MAX else None
            for w in hit:
                k = (u, s)
                if k in seen[w]:
                    continue
                seen[w].add(k)
                text = ms
                if text is None:
                    pos = s.find(w)
                    st = max(0, min(pos - 60, ln - MATCH_MAX))
                    text = s[st:st + MATCH_MAX]
                entries[w].append({'t': title, 'u': u, 'd': dt, 'f': f,
                                   's': [text], 'p': pv, 'n': nx})
        if docs % 2000 == 0:
            log('docs', docs, 'words', len(entries))

log('docs scanned', docs, 'hit words', len(entries))

def dkey(x):
    return x.get('d', '')

WOUT = {}
for w in VOCAB:
    lst = entries.get(w, [])
    lst.sort(key=dkey, reverse=True)
    out, ch = [], set()
    for x in lst:
        c = x.get('f', '')
        if c in ch:
            continue
        ch.add(c)
        out.append(x)
        if len(out) >= 3:
            break
    if out:
        WOUT[w] = out

sh = [dict() for _ in range(N)]
missing = 0
for w, items in WOUT.items():
    no = WMAP.get(w)
    if no is None:
        missing += 1
        continue
    sh[no][w] = items

for no in range(N):
    p = 'data/people/s%02d.json.gz' % no
    with gzip.open(p, 'wt', encoding='utf-8', compresslevel=9) as fh:
        json.dump({'w': sh[no]}, fh, ensure_ascii=False, separators=(',', ':'))

tot = sum(os.path.getsize('data/people/s%02d.json.gz' % n) for n in range(N))
mx = max(os.path.getsize('data/people/s%02d.json.gz' % n) for n in range(N))
log('shards written total %.0fKB max %.0fKB' % (tot / 1024, mx / 1024))
log('words with corpus', len(WOUT), 'entries', sum(len(v) for v in WOUT.values()), 'missing idx', missing)
