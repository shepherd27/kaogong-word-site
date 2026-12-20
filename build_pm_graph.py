#!/usr/bin/env python3
# 把 data/pd/graph.json 瘦身成页面直接用的版本：
#   1) 去掉 pool 大数组（页面只用题量），改写成 poolN
#   2) 抽出 ver.json（极小，用来给 graph.json 打版本号，让浏览器能长期缓存）
import json, os, sys

SRC = os.path.join(os.path.dirname(__file__), 'data/pd/graph.json')
DST = os.path.join(os.path.dirname(__file__), 'data/pd/graph-lite.json')
VER = os.path.join(os.path.dirname(__file__), 'data/pd/ver.json')

def main():
    d = json.load(open(SRC))
    pool = d.pop('pool', []) or []
    d['poolN'] = len(pool) if pool else d.get('poolN', 100)
    json.dump(d, open(DST, 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'ver': d['ver'], 'poolN': d['poolN'], 'tikuTotal': d.get('tikuTotal')},
              open(VER, 'w'), ensure_ascii=False, separators=(',', ':'))
    a, b = os.path.getsize(SRC), os.path.getsize(DST)
    print('graph-lite: %.1fKB -> %.1fKB (-%d%%)  ver=%s poolN=%s'
          % (a/1024, b/1024, round((1-b/a)*100), d['ver'], d['poolN']))

if __name__ == '__main__':
    main()
