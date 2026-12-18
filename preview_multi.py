# -*- coding: utf-8 -*-
"""预览：把一道多空题的所有空位+定位词画在同一张图里（一张图看全题）。仅出样张，不改站点。"""
import io, json, os, re, sys, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
F = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
W, S = 800, 2
PAD, TOP, LH = 16, 74, 58
BLANK_W = 120
BG, FG, AMBER, DIM = (30, 34, 42), (236, 239, 246), (247, 170, 48), (150, 158, 173)
NOSTART = '”’，。、；：！？）》」』'


def ft(sz, idx=2):
    return ImageFont.truetype(F, sz, index=idx)


def layout(stem, f):
    toks, i = [], 0
    while i < len(stem):
        if stem[i] == '_' and stem[i:i + 3] == '___':
            j = stem.find('___', i + 3)
            if j > 0:
                toks.append(('BLANK', stem[i + 3:j], BLANK_W * S)); i = j + 3; continue
        toks.append(('CH', stem[i], f.getlength(stem[i]))); i += 1

    kept = ''.join(t[1] for t in toks if t[0] == 'CH')
    expect = re.sub(r'___[①②③④⑤⑥⑦⑧⑨]?_*___', '', stem)
    if kept != re.sub(r'\s', '', expect):
        raise SystemExit('丢字！')

    LIM = W * S - 2 * PAD * S - 72 * S
    lines, cur, curw = [], [], 0
    for t in toks:
        w = t[2]
        if curw + w > LIM and cur and not (t[0] == 'CH' and t[1] in NOSTART):
            lines.append(cur); cur = []; curw = 0
        cur.append(t); curw += w
    lines.append(cur)

    chars, blanks = [], []
    y = TOP * S
    for ln in lines:
        x = PAD * S
        for kind, val, w in ln:
            base = y + 44 * S
            if kind == 'CH':
                chars.append((val, x, base, w))
            else:
                blanks.append((x, w, base, val, len(chars)))
            x += w
        y += LH * S
    return chars, blanks, len(lines)


def frame(d, box, color, rad=9 * S, wd=2 * S):
    xa, ya, xb, yb = box
    seg = [(xa + rad, ya, xb - rad, ya), (xb - rad, ya, xb, ya + rad), (xb, ya + rad, xb, yb - rad),
           (xb - rad, yb - rad, xb, yb), (xb - rad, yb, xa + rad, yb), (xa + rad, yb, xa, yb - rad),
           (xa, yb - rad, xa, ya + rad), (xa, ya + rad, xa + rad, ya)]
    dash, gap = 11 * S, 7 * S
    for a, b, c, e in seg:
        L = math.hypot(c - a, e - b)
        n = max(1, int(L // (dash + gap)))
        for k in range(n + 1):
            s0 = k * (dash + gap); s1 = min(s0 + dash, L)
            if s0 >= L: break
            r1, r2 = s0 / L, s1 / L
            d.line([(a + (c - a) * r1, b + (e - b) * r1), (a + (c - a) * r2, b + (e - b) * r2)], fill=color, width=wd)


def arrow(d, box, tgt, color):
    bx0, by0, bx1, by1 = box
    tx, tw, tbase, _, _ = tgt
    tcx = tx + tw * 0.5

    if abs(tbase - (by0 + by1) / 2) > 30 * S:   # 不同行：只在空位上方放短箭头
        ax0, ay0 = tcx, tbase - 52 * S
        ax1, ay1 = tcx, tbase - 27 * S
        d.line([(ax0, ay0), (ax1, ay1)], fill=color, width=3 * S)
        ux, uy = 0, 1
    elif tcx < bx0:                        # 同行：短弧
        ax0, ay0 = bx0 - 3 * S, (by0 + by1) / 2
        ax1, ay1 = tx + tw * 0.86, tbase - 26 * S
        cx, cy = (ax0 + ax1) / 2, min(ay0, ay1) - 16 * S
        pts = [((1 - t / 24) ** 2 * ax0 + 2 * (1 - t / 24) * (t / 24) * cx + (t / 24) ** 2 * ax1,
                (1 - t / 24) ** 2 * ay0 + 2 * (1 - t / 24) * (t / 24) * cy + (t / 24) ** 2 * ay1) for t in range(25)]
        d.line(pts, fill=color, width=3 * S, joint='curve')
        dx, dy = ax1 - cx, ay1 - cy
        L = math.hypot(dx, dy) or 1
        ux, uy = dx / L, dy / L
    elif tcx > bx1:
        ax0, ay0 = bx1 + 3 * S, (by0 + by1) / 2
        ax1, ay1 = tx + tw * 0.14, tbase - 26 * S
        cx, cy = (ax0 + ax1) / 2, min(ay0, ay1) - 16 * S
        pts = [((1 - t / 24) ** 2 * ax0 + 2 * (1 - t / 24) * (t / 24) * cx + (t / 24) ** 2 * ax1,
                (1 - t / 24) ** 2 * ay0 + 2 * (1 - t / 24) * (t / 24) * cy + (t / 24) ** 2 * ay1) for t in range(25)]
        d.line(pts, fill=color, width=3 * S, joint='curve')
        dx, dy = ax1 - cx, ay1 - cy
        L = math.hypot(dx, dy) or 1
        ux, uy = dx / L, dy / L
    else:                                  # 空位正上/正下方：短箭头，别拉长线
        ax0, ay0 = tcx, tbase - 52 * S
        ax1, ay1 = tcx, tbase - 27 * S
        d.line([(ax0, ay0), (ax1, ay1)], fill=color, width=3 * S)
        ux, uy = 0, 1

    hl, hw = 12 * S, 6 * S
    d.polygon([(ax1, ay1), (ax1 - ux * hl + (-uy) * hw, ay1 - uy * hl + ux * hw),
               (ax1 - ux * hl - (-uy) * hw, ay1 - uy * hl - ux * hw)], fill=color)


def lead(d, box, tgt):
    """跨行时用细虚线把框和空位连起来，不画大箭头，避免压字。"""
    bx0, by0, bx1, by1 = box
    tx, tw, tbase, _, _ = tgt
    tcx = tx + tw * 0.5
    if tbase < by0:
        ax0, ay0 = tcx, by0 - 2 * S
        ax1, ay1 = tx + tw * 0.5, tbase - 24 * S
    else:
        ax0, ay0 = tcx, by1 + 2 * S
        ax1, ay1 = tx + tw * 0.5, tbase - 24 * S
    L = math.hypot(ax1 - ax0, ay1 - ay0) or 1
    n = int(L // (9 * S))
    for k in range(n + 1):
        r1 = (k * 16 * S) / L
        r2 = min((k * 16 * S + 9 * S) / L, 1)
        d.line([(ax0 + (ax1 - ax0) * r1, ay0 + (ay1 - ay0) * r1),
                (ax0 + (ax1 - ax0) * r2, ay0 + (ay1 - ay0) * r2)], fill=AMBER, width=2 * S)


def render_multi(stem, items, answers):
    """items: [(blankNo, cue)]; answers: {blankNo: (正确词, 你选的词)}"""
    CIRCLED = '①②③④⑤⑥⑦⑧⑨'
    items = [(CIRCLED[int(no) - 1] if str(no).isdigit() else str(no), cue) for no, cue in items]
    answers = {(CIRCLED[int(k) - 1] if str(k).isdigit() else str(k)): v for k, v in answers.items()}
    f = ft(30 * S)
    chars, blanks, nlines = layout(stem, f)
    plain = ''.join(c[0] for c in chars)
    H = TOP * S + LH * S * nlines + 30 * S + 78 * S
    img = Image.new('RGB', (W * S, H), BG)
    tmp = ImageDraw.Draw(img)

    # 框只框“同一行内”的那一段，跨行的定位词截到本行末尾，绝不越出画布
    def line_end(k):
        base = chars[k][2]
        j = k
        while j + 1 < len(chars) and chars[j + 1][2] == base and abs(chars[j + 1][1] - (chars[j][1] + chars[j][3])) < 1 * S:
            j += 1
        return j

    cue_pos = []
    for no, cue in items:
        occ = [m.start() for m in re.finditer(re.escape(cue), plain)]
        if not occ:
            continue
        b = [x for x in blanks if x[3] == no]
        bci = b[0][4] if b else 0
        best = None
        for k in occ:
            c1 = min(line_end(k), k + len(cue) - 1)
            cover = len(plain[k:c1 + 1]) / max(1, len(cue))
            score = (cover, -abs(k - bci))
            if best is None or score > best[0]:
                best = (score, k, c1)
        k, c1 = best[1], best[2]
        bb = tmp.textbbox((chars[k][1], chars[k][2]), plain[k:c1 + 1], font=f, anchor='ls')
        cue_pos.append((no, (max(4 * S, bb[0] - 7 * S), bb[1] - 5 * S,
                             min(W * S - 4 * S, bb[2] + 7 * S), bb[3] + 6 * S)))

    # 箭头层：画在文字下面，细一点，免得压字
    lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    for no, box in cue_pos:
        b = [x for x in blanks if x[3] == no]
        if b:
            arrow(ld, box, b[0], (247, 170, 48, 235))
    img = Image.alpha_composite(img.convert('RGBA'), lay).convert('RGB')

    d = ImageDraw.Draw(img)
    for ch, x, base, w in chars:
        d.text((x, base), ch, font=f, fill=FG, anchor='ls')
    for x, w, base, num, ci in blanks:
        d.line([(x + 16 * S, base), (x + w - 16 * S, base)], fill=(208, 213, 224), width=2 * S)
        d.text((x + w - 14 * S, base - 13 * S), num, font=ft(18 * S), fill=AMBER, anchor='ls')

    ov = Image.new('RGBA', img.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    for no, box in cue_pos:
        od.rounded_rectangle(list(box), radius=9 * S, fill=AMBER + (22,))
    img = Image.alpha_composite(img.convert('RGBA'), ov.filter(ImageFilter.GaussianBlur(2 * S)))
    d = ImageDraw.Draw(img)
    for no, box in cue_pos:
        frame(d, box, AMBER)
        d.text((box[2] - 2 * S, box[1] - 6 * S), no, font=ft(17 * S), fill=AMBER, anchor='rs')

    y = H - 96 * S
    d.line([(PAD * S, y - 14 * S), (W * S - PAD * S, y - 14 * S)], fill=(60, 68, 80), width=1 * S)
    fsm, fok = ft(16 * S), ft(19 * S)
    limit = W * S - 2 * PAD * S
    x, yy = PAD * S, y + 12 * S
    for no, (ok, mine) in sorted(answers.items(), key=lambda kv: CIRCLED.find(kv[0])):
        seg = '你选 ' + (mine or '-')
        wseg = 24 * S + fok.getlength(ok) + 8 * S + fsm.getlength(seg) + 40 * S
        if x + wseg > limit and x > PAD * S:
            x = PAD * S; yy += 40 * S
        d.text((x, yy), no, font=fsm, fill=AMBER, anchor='ls'); x += 24 * S
        d.text((x, yy), ok, font=fok, fill=(126, 231, 165), anchor='ls'); x += fok.getlength(ok) + 8 * S
        d.text((x, yy), seg, font=fsm, fill=(248, 140, 140), anchor='ls'); x += fsm.getlength(seg) + 40 * S

    return img.convert('RGB').resize((W, H // S), Image.LANCZOS)


def main(day, ex, no, wpx=None):
    global W
    if wpx:
        W = int(wpx)
    d = json.load(io.open(os.path.join(HERE, 'data/weeku/%s.json' % day), encoding='utf-8'))
    cues = json.load(io.open(os.path.join(HERE, 'data/weeku/cues-%s.json' % day), encoding='utf-8'))
    rows = [p for p in d['pairs'] if p['q'] == ex and str(p['no']) == str(no)]
    stem = rows[0]['stem']
    items, answers = [], {}
    for p in rows:
        items.append((p['blank'], cues.get(p['id'], '') or p['w']))
        answers[p['blank']] = (p['w'], p['alt'])
    im = render_multi(stem, items, answers)
    out = os.path.join(HERE, 'multi-sample%s.png' % (('-p%d' % W) if wpx else ''))
    im.save(out, 'PNG')
    print('saved', out, im.size)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)
