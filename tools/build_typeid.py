# -*- coding: utf-8 -*-
# 从题库池 + 每日 10 篇生成「题型识别」题库：只有题干 + 4 个题型选项，不含材料与数据。
import json, os, re, random, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POOL = os.path.join(ROOT, "data/zlfx/pool/pool.json")
DAILY_DIR = os.path.join(ROOT, "data/zlfx/daily")
OUT = os.path.join(ROOT, "data/zlfx/typeid.json")

TIP = {
 "现期比重": "问本期「占比/比重/比率是多少」，是一个时点的比重",
 "两期比重": "问「比重比上年同期上升/下降几个百分点」，比重前后两期做差",
 "基期比重": "问「上年/基期的比重是多少」，要的是上一期的比重",
 "比值计算": "两个量直接相除成一个比值（利润率、单位产值等），不是占比",
 "现期平均数": "问「平均每…、人均、单位面积」是多少，本期平均",
 "基期平均数": "问「上年的平均数是多少」，平均＋基期",
 "现期倍数": "问「A是B的几倍」，本期倍数",
 "基期倍数": "问「上年A是B的几倍」，倍数＋基期",
 "增长量计算": "问「增长/减少了多少」，答案带具体单位",
 "增长量比较": "问「增量最大/最小」或「A的增量比B多多少」，比大小",
 "一般增长率计算": "问「增长百分之几/增速/增幅」，答案带 %",
 "混合增长率": "两部分合成整体求增速，材料不给这部分单列值",
 "间隔增长率": "问「隔一年（2023比2021）增长百分之几」",
 "间隔基期": "问隔一年的基期值，连除两次",
 "基期计算": "问「上年是多少」，答案带单位",
 "基期比较": "问「上年谁多谁少/有几个」，比的是基期值",
 "基期和差": "问「上年两个量之和/差是多少」",
 "简单加减计算": "几个数直接加减求和差",
 "直接找数": "不要算，直接在材料里读数",
 "排序类": "按从大到小/从小到大排出顺序",
 "综合分析": "「以下说法正确/错误的有几项」，逐项核对",
}

WHY = {
 "现期比重": "现期比重问的是一个时点的占比，题干没有「比上年」的变化要求",
 "两期比重": "两期比重必须出现「比重＋比上年同期/变化」这类两期比较",
 "基期比重": "基期比重问的是上一期的比重，题干会出现「上年/基期」",
 "比值计算": "比值计算是两量相除成比值（利润率、单产），不是「占…的比重」",
 "现期平均数": "现期平均数问本期的「平均每/人均/单位面积」",
 "基期平均数": "基期平均数问上一期的平均数，会带「上年」",
 "现期倍数": "现期倍数问本期的「几倍/是多少倍」",
 "基期倍数": "基期倍数问上一期的倍数关系",
 "增长量计算": "增长量计算问「增长/减少了多少」，一定有具体单位",
 "增长量比较": "增长量比较问的是「谁多谁少/最大最小」，不是算一个数",
 "一般增长率计算": "增长率问「增长百分之几」，答案单位是 %",
 "混合增长率": "混合增长率要两部分合成整体，材料缺少其中一部分",
 "间隔增长率": "间隔增长率是隔一年的复合增速，题干会指明跨两年",
 "间隔基期": "间隔基期求的是隔一年的具体量，不是增速",
 "基期计算": "基期计算求上一期的一个量，答案带单位",
 "基期比较": "基期比较比的是两个基期值的大小，不是求本期",
 "基期和差": "基期和差要的是上一期两个量的和或差",
 "简单加减计算": "简单加减只是几个数求和差，不涉及增长率",
 "直接找数": "直接找数是读数，题干不会出现增长、比重这类运算词",
 "排序类": "排序类要求排出顺序，题干会出现「从高到低/由小到大」",
 "综合分析": "综合分析是「以下说法正确/错误」的逐项核对，不是单一计算",
}

GROUPS = [
 ["现期比重", "两期比重", "基期比重", "比值计算", "现期平均数", "基期平均数"],
 ["增长量计算", "增长量比较", "一般增长率计算", "间隔增长率", "混合增长率"],
 ["基期计算", "基期比较", "基期和差", "间隔基期"],
 ["现期倍数", "基期倍数"],
 ["直接找数", "简单加减计算", "排序类"],
 ["综合分析"],
]
CANON = {"一般增长率计算（含拉动增长率）": "一般增长率计算", "简单计算": "简单加减计算"}


def canon(t):
    """题型字段可能是「A · B」这种多标签，取第一个能识别的；材料类型（统计表等）不算题型。"""
    t = (t or "").strip()
    if not t:
        return None
    t = CANON.get(t, t)
    if t in TIP:
        return t
    for seg in re.split(r"[、·/+]+", t):
        seg = seg.strip()
        if not seg:
            continue
        seg = CANON.get(seg, seg)
        if seg in TIP:
            return seg
    return None


def dedupe_mat(t):
    """材料文字有时被拼了两遍，按开头片段切掉重复的后半段。"""
    t = (t or "").strip()
    if len(t) < 200:
        return t
    key = t[:60]
    i = t.find(key, 60)
    if i > 0:
        t = t[:i].strip()
    return t


def raw_pairs():
    """返回 (题干, 题型原文, 来源) —— 题库池与每日 10 篇一起进。"""
    out = []
    pool = json.load(open(POOL))
    for p in pool["papers"]:
        for q in p["qs"]:
            kp = q.get("kp")
            kp = " ".join(kp) if isinstance(kp, list) else (kp or "")
            out.append((q.get("stem") or "", q.get("type") or "",
                        " · ".join([x for x in [kp, p.get("src") or ""] if x]), "题库池",
                        dedupe_mat(p.get("text")), p.get("img") or ""))
    for f in sorted(glob.glob(os.path.join(DAILY_DIR, "2*.json"))):
        if os.path.basename(f) == "index.json":
            continue
        d = json.load(open(f))
        for p in d.get("papers") or []:
            for q in p.get("qs") or []:
                kp = q.get("kp")
                kp = " ".join(kp) if isinstance(kp, list) else (kp or "")
                out.append((q.get("stem") or "", q.get("type") or "",
                            " · ".join([x for x in [kp, q.get("src") or p.get("src") or ""] if x]), "每日10篇",
                            dedupe_mat(p.get("text")), p.get("img") or ""))
    return out


def main():
    items = []
    dropped = 0
    seen = set()
    for stem, t0, src, from_, mat, matimg in raw_pairs():
        t = canon(t0)
        if not t or t in ("统计表", "文字资料", "综合资料"):
            dropped += 1
            continue
        s = (stem or "").strip()
        if not s:
            dropped += 1
            continue
        key = re.sub(r"\s+|\u3000", "", s)
        if key in seen:
            dropped += 1
            continue
        # 只保留「看题干问法就能定题型」的题，避免材料年份不可见时判出矛盾
        if t.startswith("基期") or t.startswith("间隔"):
            if not re.search(r"上年|去年|基期|同期|隔|相比|比.{0,6}年", s):
                dropped += 1
                continue
        if t == "两期比重" and not re.search(r"上年|同期|相比|升|降|提高|下降|变化|百分点", s):
            dropped += 1
            continue
        seen.add(key)
        items.append({"stem": s, "type": t, "src": src, "from": from_,
                      "mat": (mat or "").strip(), "matimg": matimg or ""})
    random.seed(20261222)
    qs = []
    for i, it in enumerate(items, 1):
        t = it["type"]
        near = [x for g in GROUPS if t in g for x in g if x != t]
        others = [x for x in TIP if x != t and x not in near]
        pool4 = near[:3] if len(near) >= 3 else near + others[:3 - len(near)]
        opts = [t] + pool4[:3]
        # 换个顺序，正确答案不总在同一个位置
        rot = i % 4
        opts = opts[rot:] + opts[:rot]
        qs.append({
            "no": i,
            "stem": it["stem"],
            "opts": [{"l": "ABCD"[k], "t": o} for k, o in enumerate(opts)],
            "ans": "ABCD"[opts.index(t)],
            "type": t,
            "kp": it["src"],
            "tip": TIP[t],
            "why": {o: WHY[o] for o in opts if o != t},
            "mat": it.get("mat") or "",
            "matimg": it.get("matimg") or "",
            "s": [], "ds": [],
        })
    papers = []
    for k in range(0, len(qs), 20):
        chunk = qs[k:k + 20]
        papers.append({"id": "tp%d" % (k // 20 + 1), "kind": "只判题型", "text": "",
                       "mode": "type", "src": "第 %d–%d 题 · 题库池＋每日 10 篇（题干可判）" % (k + 1, k + len(chunk)),
                       "qs": chunk})
    out = {"date": "pool", "mode": "type", "sents": [], "papers": papers}
    json.dump(out, open(OUT, "w"), ensure_ascii=False)
    print("带材料 %d 道（图片 %d / 文字 %d）" % (sum(1 for q in qs if q.get("mat") or q.get("matimg")),
          sum(1 for q in qs if q.get("matimg")), sum(1 for q in qs if q.get("mat"))))
    print("可判题型 %d 道，分 %d 组（剔除 %d 道：材料类型/无题型/重复/题干不足以定题型）" % (len(qs), len(papers), dropped))
    print("来源分布：", {"题库池": sum(1 for i in items if i["from"] == "题库池"),
                        "每日10篇": sum(1 for i in items if i["from"] == "每日10篇")})
    print("类型分布：", {t: sum(1 for q in qs if q["type"] == t) for t in TIP})


if __name__ == "__main__":
    main()
