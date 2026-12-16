#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""人民网语料每日增量：sitemap -> 新链接 -> 抓正文 -> 追加 people/docs_all.jsonl"""
import re, json, time, sys, os
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
SKIP = ('责任编辑', '来源：', '分享到', '扫一扫', 'Copyright', '版权所有', '京ICP', '【编辑', '编辑：')
T0 = time.time()
def log(*a): print('[%4.0fs]' % (time.time() - T0), *a, flush=True)

def get(u, t=25):
    r = urllib.request.Request(u, headers={'User-Agent': UA, 'Referer': 'http://www.people.cn/'})
    return urllib.request.urlopen(r, timeout=t).read()

def body(html):
    title = re.search(r'<title>(.*?)</title>', html, re.S)
    title = re.sub(r'<.*?>', '', title.group(1)).strip() if title else ''
    paras = re.findall(r'<p[^>]*>(.*?)</p>', html, re.S)
    ts = []
    for p in paras:
        t = re.sub(r'<.*?>', '', p)
        t = t.replace('&nbsp;', ' ').replace('&ldquo;', '“').replace('&rdquo;', '”').replace('&amp;', '&').strip()
        if len(t) > 12 and not any(s in t for s in SKIP):
            ts.append(t)
    text = '\n'.join(ts)
    if len(text) < 320:
        m = re.search(r'id="rm_txt_zw"[\s\S]{0,20000}', html) or re.search(r'class="rm_txt_con"[\s\S]{0,20000}', html)
        if m:
            t2 = re.sub(r'<.*?>', '\n', m.group(0))
            t2 = re.sub(r'\n+', '\n', t2).strip()
            if len(t2) > len(text):
                text = t2
    return title, text

def fetch(u):
    try:
        raw = get(u)
        s = None
        for enc in ('utf-8', 'gbk', 'gb18030'):
            try:
                s = raw.decode(enc); break
            except Exception:
                pass
        if s is None:
            s = raw.decode('utf-8', 'ignore')
        t, b = body(s)
        if len(b) < 150:
            return None
        return {'u': u, 't': t, 'b': b}
    except Exception:
        return None

# ---- 1. sitemap ----
log('读 sitemap 索引')
idx_xml = get('http://www.people.cn/sitemap_index.xml').decode('utf-8', 'ignore')
smaps = re.findall(r'<loc>(.*?)</loc>', idx_xml)
log('共', len(smaps), '个频道 sitemap')

urls, lastmods = [], {}
def one(sm):
    try:
        x = get(sm).decode('utf-8', 'ignore')
        # 人民网频道 sitemap 里 url 条目没有 <url> 包裹标签，直接按 loc+lastmod 配对抓
        return re.findall(r'<loc>(.*?)</loc>[\s\S]{0,200}?<lastmod>(.*?)</lastmod>', x) \
            or [(u, '') for u in re.findall(r'<loc>(.*?)</loc>', x)]
    except Exception:
        return []
blocks = []
with ThreadPoolExecutor(max_workers=12) as ex:
    for r in ex.map(one, smaps):
        blocks.extend(r)
for bl in blocks:
    u = (bl[0] if isinstance(bl, tuple) else bl).strip()
    d = bl[1].strip()[:10] if isinstance(bl, tuple) else ''
    urls.append(u); lastmods[u] = d

# 只留最近两天（人民网 sitemap 有滞后）
today = time.strftime('%Y-%m-%d')
ystr = time.strftime('%Y-%m-%d', time.localtime(time.time() - 86400))
keep = [u for u in urls if lastmods.get(u, '') >= ystr]
log('sitemap 链接', len(urls), '近两天', len(keep))

# ---- 2. 去重（已在 docs_all.jsonl 里的跳过）----
known = set()
pat = re.compile(rb'"u": "(.*?)"')
with open('people/docs_all.jsonl', 'rb') as fh:
    for line in fh:
        m = pat.search(line)
        if m:
            known.add(m.group(1).decode('utf-8', 'ignore'))
log('语料已有文章', len(known))

new = [u for u in keep if u not in known]
new.sort(reverse=True)
log('待抓新文章', len(new))
with open('people/urls_new.txt', 'w', encoding='utf-8') as fh:
    fh.write('\n'.join(new))

# ---- 3. 抓正文 ----
res, bad = [], 0
fh = open('people/docs_all.jsonl', 'a', encoding='utf-8')
with ThreadPoolExecutor(max_workers=32) as ex:
    futs = {ex.submit(fetch, u): u for u in new}
    for i, f in enumerate(as_completed(futs)):
        r = f.result()
        if r:
            res.append(r)
            fh.write(json.dumps(r, ensure_ascii=False) + '\n')
            if len(res) % 50 == 0:
                fh.flush()
        else:
            bad += 1
        if (i + 1) % 200 == 0:
            log('抓取', i + 1, '成功', len(res), '失败', bad)
fh.close()

log('抓取完成 成功', len(res), '失败', bad)
log('NEW_DOCS', len(res))
