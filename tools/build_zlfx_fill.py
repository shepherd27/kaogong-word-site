# -*- coding: utf-8 -*-
"""供给不足时的补位构建：优先全新材料，其次「材料复用但题全新」的组。"""
import json, glob, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_zlfx as B

def ana_of(q):
    f = q.get('full', '')
    end = len(f)
    for tok in ('\n题目讨论', '\n考点\n', '\n来源\n'):
        i = f.find(tok)
        if i > 0: end = min(end, i)
    i = f.rfind('\n解析\n', 0, end)
    if i < 0:
        return re.sub(r'\s+', ' ', q['ana']).strip()
    return re.sub(r'\s+', ' ', f[i + 4:end]).strip()


def main(date, limit=10):
    stems, texts = set(), set()
    for f in glob.glob(os.path.join(B.DAILY, '2*.json')):
        if os.path.basename(f) == date + '.json':
            continue
        for ppr in json.load(open(f))['papers']:
            if ppr.get('text'):
                texts.add(re.sub(r'\s+', '', ppr['text'])[:60])
            for q in ppr['qs']:
                stems.add(q['stem'].strip()[:60])
    fresh, dup = [], []
    seen_sig = set()
    for f in sorted(glob.glob('/tmp/zlfx_1_3e_*.json')):
        for g in B.groups_from(f):
            g['imgs'] = [u for u in g['imgs'] if 'formulas' not in u and 'latex=' not in u]
            if len(g['qs']) < 5: continue
            if any(q['stem'].strip()[:60] in stems for q in g['qs']): continue
            sig = (g['imgs'][0] if g['imgs'] else re.sub(r'\s+', '', g['text'])[:40])
            if sig in seen_sig: continue
            seen_sig.add(sig)
            t = re.sub(r'\s+', '', g['text'])[:60] if g['text'] else ''
            (dup if (t and t in texts) else fresh).append(g)
    cand = fresh + dup
    if len(cand) < limit:
        raise SystemExit('候选不足：全新 %d + 复用 %d = %d' % (len(fresh), len(dup), len(cand)))
    picked, by_kind = [], {}
    for g in cand:
        by_kind.setdefault(B.kind_of(g['qs'][0]), []).append(g)
    order = ['文字资料', '统计表', '统计图', '综合资料']
    while len(picked) < limit and any(by_kind.get(k) for k in order):
        for k in order:
            if by_kind.get(k) and len(picked) < limit:
                picked.append(by_kind[k].pop(0))
    imgdir = os.path.join(B.DAILY, 'img', date); os.makedirs(imgdir, exist_ok=True)
    papers = []
    for i, g in enumerate(picked, 1):
        qs = g['qs'][:5]; kind = B.kind_of(qs[0])
        p = {'id': 'p%d' % i, 'kind': kind, 'src': g['src']}
        if g['imgs']:
            rel = 'data/zlfx/daily/img/%s/p%d.png' % (date, i)
            B.save_imgs(g['imgs'], os.path.join(imgdir, 'p%d.png' % i)); p['img'] = rel
        if g['text'] and len(g['text']) > 20: p['text'] = g['text']
        if g in [x for x in dup] and not g['imgs']: p['dupmat'] = True
        elif g in dup: p['dupmat'] = True
        p['qs'] = [{'no': j, 'stem': q['stem'], 'opts': q['opts'], 'ans': q['ans'],
                    'type': B.type_of(q), 'cat': kind, 'kp': q['kps'],
                    'ana': ana_of(q),
                    'rate': (q['rate'] + '%') if q['rate'] else '',
                    'sec': B.sec_of(q.get('secTxt')), 'miss': q['miss'], 'src': q['src']}
                   for j, q in enumerate(qs, 1)]
        papers.append(p)
    doc = {'date': date, 'n': len(papers), 'papers': papers}
    out = os.path.join(B.DAILY, date + '.json')
    json.dump(doc, open(out, 'w'), ensure_ascii=False, indent=1)
    idxp = os.path.join(B.DAILY, 'index.json'); idx = json.load(open(idxp))
    idx['files'] = sorted(set(idx.get('files', [])) | {date + '.json'})
    idx['latest'] = idx['files'][-1][:-5]; idx['updated'] = date
    json.dump(idx, open(idxp, 'w'), ensure_ascii=False)
    print('built', out, 'papers', len(papers), 'fresh', sum(1 for p in papers if not p.get('dupmat')),
          'dupmat', sum(1 for p in papers if p.get('dupmat')),
          'qs', sum(len(p['qs']) for p in papers), 'imgs', sum(1 for p in papers if p.get('img')))

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '2026-12-18')
