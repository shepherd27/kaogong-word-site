# -*- coding: utf-8 -*-
"""把题干渲染成带“定位词框 + 箭头指空位”的 SVG（供收藏卡内联使用）。"""
from PIL import ImageFont, ImageDraw, Image
import math

F = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
_f = ImageFont.truetype(F, 31, index=2)
_im = Image.new('RGB', (10, 10))
_d = ImageDraw.Draw(_im)

FS = 31          # 字号（SVG 单位）
LH = 58          # 行高
PAD = 6
TOP = 56         # 顶部留白，给箭头
BLANK_W = 150
AMBER = '#f7aa30'
FG = '#e9edf6'
DIM = '#8c94a3'


def _w(ch):
    return _f.getlength(ch)


def _wrap(tokens, maxw):
    lines, cur, curw = [], [], 0
    for t in tokens:
        w = t[2]
        if curw + w > maxw and cur:
            lines.append(cur); cur = []; curw = 0
        cur.append(t); curw += w
    if cur:
        lines.append(cur)
    return lines


def _tok(stem):
    toks, i = [], 0
    while i < len(stem):
        if stem[i] == '_' and stem[i:i + 3] == '___':
            j = stem.find('___', i + 3)
            if j > 0:
                num = stem[i + 3:j]
                toks.append(('BLANK', num, BLANK_W))
                i = j + 3
                continue
        toks.append(('CH', stem[i], _w(stem[i])))
        i += 1
    return toks


def build(stem, cue='', blank=1, width=1360):
    """返回 (svg, height)。cue 为要框住的原文片段；找不到则只画题干。"""
    stem = (stem or '').replace('\n', ' ')
    toks = _tok(stem)
    lines = _wrap(toks, width - 2 * PAD)
    h = TOP + LH * len(lines) + 16

    # 逐字定位
    pos, blanks, chars = {}, [], []
    runs = []          # 每行连续的正文片段，整段输出，避免逐字排版出现空隙
    y = TOP
    for ln in lines:
        x = PAD
        cur = None
        for kind, val, w in ln:
            base = y + 44
            if kind == 'CH':
                chars.append((val, x, base))
                pos.setdefault(val, []).append((x, x + w))
                if cur is None:
                    cur = [x, base, [val], w]
                    runs.append(cur)
                else:
                    cur[2].append(val); cur[3] += w
            else:
                blanks.append((x, w, base, val))
                cur = None
            x += w
        cur = None
        y += LH

    # 找定位词：在拼好的字符序列里做子串匹配
    plain = ''.join(c[0] for c in chars)
    span = None
    if cue:
        k = plain.find(cue)
        if k < 0:                     # 去掉引号再试一次
            k = plain.replace('“', '').replace('”', '').find(cue.replace('“', '').replace('”', ''))
        if k >= 0 and k + len(cue) <= len(chars):
            xs = [chars[i][1] for i in range(k, k + len(cue))]
            xe = chars[k + len(cue) - 1][1] + _w(chars[k + len(cue) - 1][0])
            span = (min(xs), xe, chars[k][2])

    out = ['<svg class="anno" viewBox="0 0 %d %d" width="100%%" preserveAspectRatio="xMidYMin meet" role="img" aria-label="题干标注">' % (width, h),
           '<g font-family="Noto Sans SC,PingFang SC,Microsoft YaHei,sans-serif" font-size="%d">' % FS]

    for x, base, cs, wsum in runs:
        out.append('<text x="%d" y="%d" fill="%s" textLength="%d" lengthAdjust="spacingAndGlyphs">%s</text>'
                   % (round(x), base, FG, round(wsum), _esc(''.join(cs))))

    for x, w, base, num in blanks:
        out.append('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="%s" stroke-width="2"/>' % (x + 6, base, x + w - 6, base, '#d0d5e0'))
        out.append('<text x="%d" y="%d" fill="%s" font-size="19">%s</text>' % (x + w - 12, base - 8, AMBER, _esc(num)))

    if span:
        x0, x1, base = span
        bx0, bx1 = x0 - 8, x1 + 8
        by0, by1 = base - 34, base + 10
        out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="8" fill="%s" fill-opacity="0.14" stroke="%s" stroke-width="2" stroke-dasharray="11 7"/>'
                   % (round(bx0), round(by0), round(bx1 - bx0), round(by1 - by0), AMBER, AMBER))
        # 标签
        lw = 52
        out.append('<rect x="%d" y="%d" width="%d" height="22" rx="6" fill="%s" fill-opacity="0.18"/>' % (round(bx0 - 2), round(by0 - 25), lw, AMBER))
        out.append('<text x="%d" y="%d" fill="%s" font-size="15">定位词</text>' % (round(bx0 + 6), round(by0 - 9), AMBER))
        if blanks:
            # 箭头指向本题的空位
            tgt = blanks[min(max(blank - 1, 0), len(blanks) - 1)]
            tx, tw, tbase, _ = tgt
            # 从框右侧平缓拱起，落到本题空位上方
            ax0, ay0 = bx1 + 2, by0 + 12
            ax1, ay1 = tx + tw * 0.45, tbase - 32
            cx_, cy_ = (ax0 + ax1) / 2, min(ay0, ay1) - 38
            out.append('<path d="M%.0f %.0f Q%.0f %.0f %.0f %.0f" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/>'
                       % (ax0, ay0, cx_, cy_, ax1, ay1, AMBER))
            dx, dy = ax1 - cx_, ay1 - cy_
            Ln = math.hypot(dx, dy) or 1
            ux, uy = dx / Ln, dy / Ln
            px, py = -uy, ux
            hl, hw = 14, 7
            bsx, bsy = ax1 - ux * hl, ay1 - uy * hl
            out.append('<path d="M%.0f %.0f L%.0f %.0f L%.0f %.0f Z" fill="%s"/>'
                       % (ax1, ay1, bsx + px * hw, bsy + py * hw, bsx - px * hw, bsy - py * hw, AMBER))

    out.append('</g></svg>')
    return ''.join(out), h


def _esc(s):
    return (s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
             .replace('"', '&quot;'))
