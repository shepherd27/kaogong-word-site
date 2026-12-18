# -*- coding: utf-8 -*-
"""为「一题多空」把同一题的所有空位画进一张标注图：data/weeku/anno/<day>-n<no>-all.webp
   同时把 annoAll 字段写回 day json 的同题各 pair。"""
import io, json, os, re, sys
import preview_multi as pm

HERE = os.path.dirname(os.path.abspath(__file__))


def main(day='2026-12-14'):
    path = os.path.join(HERE, 'data/weeku/%s.json' % day)
    d = json.load(io.open(path, encoding='utf-8'))
    cues = json.load(io.open(os.path.join(HERE, 'data/weeku/cues-%s.json' % day), encoding='utf-8'))
    groups = {}
    for p in d['pairs']:
        groups.setdefault((p['q'], str(p['no'])), []).append(p)
    outdir = os.path.join(HERE, 'data/weeku/anno')
    cands = [g for g in groups.items() if len(g[1]) > 1]
    if len(sys.argv) > 2:  # 只做指定题号
        cands = [g for g in cands if g[0][1] == sys.argv[2]]
    for (q, no), rows in cands:
        rows.sort(key=lambda r: r['blank'])
        stem = rows[0]['stem']
        items = [(r['blank'], cues.get(r['id'], '') or r['w']) for r in rows]
        answers = {r['blank']: (r['w'], r['alt']) for r in rows}
        pm.W = 800
        im = pm.render_multi(stem, items, answers)
        name = '%s-n%s-%s-all.webp' % (day.replace('-', ''), no, q[-6:])
        im.save(os.path.join(outdir, name), 'WEBP', quality=82, method=6)
        rel = 'data/weeku/anno/' + name + '?v=20261215'
        for r in rows:
            r['annoAll'] = rel
        print('saved', rel, im.size, '空数', len(rows))
    json.dump(d, io.open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main(*sys.argv[1:])
