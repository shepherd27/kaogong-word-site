# -*- coding: utf-8 -*-
"""组装某天的「资料分析10篇」题库：解析页抽取结果 -> data/zlfx/daily/<date>.json + 材料图。"""
import json, glob, os, re, sys, io, time, urllib.request
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DAILY = os.path.join(ROOT, 'data/zlfx/daily')
KINDS = {'文字资料', '统计图', '统计表', '综合资料'}

def norm_src(s):
    s = re.sub(r'第\d+题.*$', '', s or '')
    s = re.sub(r'\s+', '', s)
    return s[:45]

def load_existing():
    stems, texts = set(), set()
    for f in glob.glob(os.path.join(DAILY, '2*.json')):
        for p in json.load(open(f))['papers']:
            if p.get('text'):
                texts.add(re.sub(r'\s+', '', p['text'])[:60])
            for q in p['qs']:
                stems.add(q['stem'].strip()[:60])
    return stems, texts

def groups_from(path):
    key = os.path.basename(path)[5:-5]
    d = json.load(open(path))
    cur, gl = None, []
    for n in d:
        if n['t'] == 'mat':
            cur = {'key': key, 'gi': len(gl), 'imgs': n['imgs'], 'text': n['text'], 'qs': []}
            gl.append(cur)
        else:
            cur['qs'].append(n['q'])
    for g in gl:
        g['src'] = g['qs'][0].get('src', '')
    return gl

def fetch_img(url):
    import aha_browser_use as bu
    if not url:
        raise SystemExit('空图片地址')
    if url.startswith('//'):
        url = 'https:' + url
    r = bu.download(url)
    return Image.open(r['path']).convert('RGB')

def save_imgs(imgs, out):
    if len(imgs) == 1:
        fetch_img(imgs[0]).save(out)
        return
    pics = [fetch_img(u) for u in imgs]
    w = max(p.width for p in pics)
    h = sum(p.height for p in pics) + 12 * (len(pics) - 1)
    canvas = Image.new('RGB', (w, h), 'white')
    y = 0
    for p in pics:
        canvas.paste(p, (0, y)); y += p.height + 12
    canvas.save(out)

def kind_of(q):
    for k in q['kps']:
        if k in KINDS:
            return k
    return '文字资料'

def type_of(q):
    for k in q['kps']:
        if k not in KINDS:
            return k
    return ''

def sec_of(s):
    if not s:
        return None
    v = 0
    m = re.search(r'(\d+)分', s)
    if m: v += int(m.group(1)) * 60
    m = re.search(r'(\d+)秒', s)
    if m: v += int(m.group(1))
    return v

def build(date, limit=10):
    stems, texts = load_existing()
    cand = []
    seen_sig = set()
    for f in sorted(glob.glob('/tmp/zlfx_1_3e_*.json')):
        for g in groups_from(f):
            if len(g['qs']) < 5:
                continue
            if any(q['stem'].strip()[:60] in stems for q in g['qs']):
                continue
            if g['text'] and re.sub(r'\s+', '', g['text'])[:60] in texts:
                continue
            sig = (g['imgs'][0] if g['imgs'] else re.sub(r'\s+', '', g['text'])[:40])
            if sig in seen_sig:
                continue
            seen_sig.add(sig)
            cand.append(g)
    # 种类尽量均衡：按 kind 轮转挑选
    picked, by_kind = [], {}
    for g in cand:
        by_kind.setdefault(kind_of(g['qs'][0]), []).append(g)
    order = ['文字资料', '统计表', '统计图', '综合资料']
    while len(picked) < limit and any(by_kind.get(k) for k in order):
        for k in order:
            if by_kind.get(k) and len(picked) < limit:
                picked.append(by_kind[k].pop(0))
    if len(picked) < limit:
        raise SystemExit('候选不足：只有 %d 篇' % len(picked))

    imgdir = os.path.join(DAILY, 'img', date)
    os.makedirs(imgdir, exist_ok=True)
    papers = []
    for i, g in enumerate(picked, 1):
        qs = g['qs'][:5]
        kind = kind_of(qs[0])
        p = {'id': 'p%d' % i, 'kind': kind, 'src': g['src']}
        if g['imgs']:
            rel = 'data/zlfx/daily/img/%s/p%d.png' % (date, i)
            save_imgs(g['imgs'], os.path.join(imgdir, 'p%d.png' % i))
            p['img'] = rel
        if g['text'] and len(g['text']) > 20:
            p['text'] = g['text']
        if not g['imgs'] and not p.get('text'):
            raise SystemExit('材料既无图也无文字：%s#%d' % (g['key'], g['gi']))
        p['qs'] = []
        for j, q in enumerate(qs, 1):
            p['qs'].append({
                'no': j,
                'stem': q['stem'],
                'opts': q['opts'],
                'ans': q['ans'],
                'type': type_of(q),
                'cat': kind,
                'kp': q['kps'],
                'ana': re.sub(r'\s+', ' ', q['ana']).strip(),
                'rate': (q['rate'] + '%') if q['rate'] else '',
                'sec': sec_of(q.get('secTxt')),
                'miss': q['miss'],
                'src': q['src'],
            })
        papers.append(p)

    doc = {'date': date, 'n': len(papers), 'papers': papers}
    out = os.path.join(DAILY, date + '.json')
    json.dump(doc, open(out, 'w'), ensure_ascii=False, indent=1)
    # 更新 index
    idxp = os.path.join(DAILY, 'index.json')
    idx = json.load(open(idxp))
    files = set(idx.get('files', [])) | {date + '.json'}
    idx['files'] = sorted(files)
    idx['latest'] = max(idx['files'])[:-5] if idx['files'] else date
    idx['updated'] = date
    json.dump(idx, open(idxp, 'w'), ensure_ascii=False)
    print('built', out, 'papers', len(papers), 'qs', sum(len(p['qs']) for p in papers),
          'imgs', len([p for p in papers if p.get('img')]))

if __name__ == '__main__':
    build(sys.argv[1] if len(sys.argv) > 1 else '2026-12-17')
