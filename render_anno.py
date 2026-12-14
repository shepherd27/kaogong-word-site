# -*- coding: utf-8 -*-
"""为 weeku 每一条辨析pair渲染“定位词框＋箭头指向空位”的标注图。

用法：python3 render_anno.py 2026-12-14 [--scale 1]
输入：data/weeku/<day>.json + data/weeku/cues-<day>.json（pair id -> 定位词片段）
输出：data/weeku/anno/<pair id>.webp，并把 p['anno'] 写回 day json
"""
import io, json, os, re, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math

HERE = os.path.dirname(os.path.abspath(__file__))
F = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
def ft(sz, idx=2):
    return ImageFont.truetype(F, sz, index=idx)

W = 800
S = 2                # 超采样倍数
BG = (30, 34, 42)
FG = (236, 239, 246)
AMBER = (247, 170, 48)
DIM = (150, 158, 173)
BLANK_W = 120


def pick_cue(stem, blank_no, note=''):
    """没人工指定时自动挑定位词：先看解析里引号内被点名的词，再取空位前后最近的短语。"""
    import re
    cands = [q for q in re.findall('“(.+?)”', note or '') if q and q in stem and '___' not in q]
    if cands:
        cands.sort(key=len)
        return cands[0]
    marks = [m.start() for m in re.finditer(r'___([①②③④⑤⑥⑦⑧⑨])___', stem)]
    if not marks:
        return ''
    i = min(max(blank_no - 1, 0), len(marks) - 1)
    at = marks[i]
    segs = re.split(r'[，。；：、！？,;]', stem[:at])
    before = segs[-1].strip() if segs else ''
    m2 = re.search(r'___[①②③④⑤⑥⑦⑧⑨]___', stem[at:])
    after_raw = stem[at + (m2.end() if m2 else 7):]
    segs2 = re.split(r'[，。；：、！？,;]', after_raw)
    after = segs2[0].strip() if segs2 else ''
    STOP = '的地得了着过及和与并就也都还又而且是在把被让给对为以之其这那'
    def clean(t):
        return t.strip().strip(STOP).strip()
    pick = ''
    for seg in (before, after):
        seg = seg.replace('“', '').replace('”', '')
        c = clean(seg)
        if 2 <= len(c) <= 12:
            pick = c[-8:] if seg == before else c[:8]
            break
    if not pick:
        for seg in (before, after):
            c = clean(seg.replace('“', '').replace('”', ''))
            if len(c) > 12:
                pick = (c[-8:] if seg == before else c[:8])
                break
    return pick.strip('的地得')


def render(stem, cue, blank):
    f = ft(30 * S)
    PAD = 8 * S
    TOP = 62 * S
    LH = 56 * S

    toks, i = [], 0
    while i < len(stem):
        if stem[i] == '_' and stem[i:i + 3] == '___':
            j = stem.find('___', i + 3)
            if j > 0:
                toks.append(('BLANK', stem[i + 3:j], BLANK_W * S)); i = j + 3; continue
        toks.append(('CH', stem[i], f.getlength(stem[i]))); i += 1

    # 自查：除空位外，题干每个字都必须被画进图里，少一个就报错
    kept = ''.join(t[1] for t in toks if t[0] == 'CH')
    expect = re.sub(r'___[①②③④⑤⑥⑦⑧⑨]?_*___', '', stem)
    expect = re.sub(r'\s', '', expect)
    if kept != expect:
        raise SystemExit('题干丢字：\n  drawn=%s\n  want =%s' % (kept, expect))

    # 折行（避头点：标点不在行首）；右侧预留 72px 让被“悬挂”的标点也有位置，绝不裁字
    NOSTART = '”’，。、；：！？）》」』'
    LIM = W * S - 2 * PAD - 72 * S
    lines, cur, curw = [], [], 0
    for t in toks:
        w = t[2]
        if curw + w > LIM and cur and not (t[0] == 'CH' and t[1] in NOSTART):
            lines.append(cur); cur = []; curw = 0
        cur.append(t); curw += w
    lines.append(cur)
    # 自查 2：每一行都不能超出画布右边界，否则右边会被裁掉
    for ln in lines:
        if sum(t[2] for t in ln) > W * S - 2 * PAD:
            raise SystemExit('行宽溢出会被裁字：%r' % (''.join(t[1] for t in ln),))
    H = TOP + LH * len(lines) + 30 * S

    chars, blanks = [], []
    y = TOP
    for ln in lines:
        x = PAD
        for kind, val, w in ln:
            base = y + 44 * S
            if kind == 'CH':
                chars.append((val, x, base))
            else:
                blanks.append((x, w, base, val))
            x += w
        y += LH

    img = Image.new('RGB', (W * S, H), BG)
    d = ImageDraw.Draw(img)
    for ch, x, base in chars:
        d.text((x, base), ch, font=f, fill=FG, anchor='ls')
    for x, w, base, num in blanks:
        d.line([(x + 16 * S, base), (x + w - 16 * S, base)], fill=(208, 213, 224), width=2 * S)
        d.text((x + w - 14 * S, base - 12 * S), num, font=ft(18 * S), fill=AMBER, anchor='ls')

    plain = ''.join(c[0] for c in chars)
    k = plain.find(cue) if cue else -1
    span = None
    if k >= 0 and k + len(cue) <= len(chars):
        x0 = chars[k][1]; xe = chars[k + len(cue) - 1][1] + f.getlength(chars[k + len(cue) - 1][0])
        ybase = chars[k][2]
        bb = d.textbbox((chars[k][1], ybase), cue, font=f, anchor='ls')
        bx0 = max(4 * S, min(x0 - 8 * S, bb[0] - 6 * S))
        bx1 = min(W * S - 4 * S, max(xe + 8 * S, bb[2] + 6 * S))
        span = (bx0, bx1, bb[1] - 4 * S, bb[3] + 6 * S)

    if span:
        bx0, bx1, by0, by1 = span
        ov = Image.new('RGBA', img.size, (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        od.rounded_rectangle([bx0, by0, bx1, by1], radius=9 * S, fill=AMBER + (26,))
        img = Image.alpha_composite(img.convert('RGBA'), ov.filter(ImageFilter.GaussianBlur(2 * S)))

        # 箭头：从框右侧拱起，落到空位中线，箭头朝下
        tgt = blanks[min(max(blank - 1, 0), len(blanks) - 1)] if blanks else None
        if tgt and abs(tgt[2] - chars[k][2]) > 6 * S:
            tgt = None   # 定位词和空位不在同一行，不画箭头免得跨行乱窜
        if tgt:
            tx, tw, tbase, _ = tgt
            if bx0 > tx + tw * 0.5:      # 框在空位右侧，箭头朝左
                ax0, ay0 = bx0 - 4 * S, by0 + 14 * S
                ax1, ay1 = tx + tw * 0.22, tbase - 30 * S
            else:
                ax0, ay0 = bx1 + 4 * S, by0 + 14 * S
                ax1, ay1 = tx + tw * 0.80, tbase - 30 * S
            cx, cy = (ax0 + ax1) / 2, min(ay0, ay1) - 46 * S
            pts = []
            for n in range(41):
                t = n / 40
                px = (1 - t) ** 2 * ax0 + 2 * (1 - t) * t * cx + t ** 2 * ax1
                py = (1 - t) ** 2 * ay0 + 2 * (1 - t) * t * cy + t ** 2 * ay1
                pts.append((px, py))
            img = Image.alpha_composite(img, Image.new('RGBA', img.size, (0, 0, 0, 0)))
        d = ImageDraw.Draw(img)
        # 虚线框
        dash_round(d, [bx0, by0, bx1, by1], AMBER, rad=9 * S, width=2 * S)
        # 标签

        if tgt:
            d.line(pts, fill=AMBER, width=3 * S, joint='curve')
            # 箭头：指向曲线末端切线方向
            dx, dy = ax1 - cx, ay1 - cy
            L = math.hypot(dx, dy) or 1
            ux, uy = dx / L, dy / L
            pxv, pyv = -uy, ux
            hl, hw = 14 * S, 7 * S
            bsx, bsy = ax1 - ux * hl, ay1 - uy * hl
            d.polygon([(ax1, ay1), (bsx + pxv * hw, bsy + pyv * hw), (bsx - pxv * hw, bsy - pyv * hw)], fill=AMBER)

    out = img.convert('RGB').resize((W, H // S), Image.LANCZOS)
    return out


def dash_round(dr, box, color, rad=8, dash=11, gap=7, width=2):
    xa, ya, xb, yb = box
    seg = [(xa + rad, ya, xb - rad, ya), (xb - rad, ya, xb, ya + rad), (xb, ya + rad, xb, yb - rad),
           (xb - rad, yb - rad, xb, yb), (xb - rad, yb, xa + rad, yb), (xa + rad, yb, xa, yb - rad),
           (xa, yb - rad, xa, ya + rad), (xa, ya + rad, xa + rad, ya)]
    for a, b, c, e in seg:
        L = math.hypot(c - a, e - b)
        n = max(1, int(L // (dash + gap)))
        for k in range(n + 1):
            s = k * (dash + gap); f2 = min(s + dash, L)
            if s >= L: break
            r1, r2 = s / L, f2 / L
            dr.line([(a + (c - a) * r1, b + (e - b) * r1), (a + (c - a) * r2, b + (e - b) * r2)], fill=color, width=width)


def main(day):
    pj = os.path.join(HERE, 'data/weeku/%s.json' % day)
    day_data = json.load(io.open(pj, encoding='utf-8'))
    cues = {}
    cj = os.path.join(HERE, 'data/weeku/cues-%s.json' % day)
    if os.path.exists(cj):
        cues = json.load(io.open(cj, encoding='utf-8'))
    outdir = os.path.join(HERE, 'data/weeku/anno')
    os.makedirs(outdir, exist_ok=True)
    for p in day_data['pairs']:
        cue = cues.get(p['id'], '') or pick_cue(p['stem'], p['blank'], p.get('note', ''))
        im = render(p['stem'], cue, p['blank'])
        name = p['id'] + '.webp'
        im.save(os.path.join(outdir, name), 'WEBP', quality=82, method=6)
        p['anno'] = 'data/weeku/anno/%s?v=%d' % (name, W * 1000 + 801)
    json.dump(day_data, io.open(pj, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('rendered', len(day_data['pairs']), '-> data/weeku/anno/')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '2026-12-14')
