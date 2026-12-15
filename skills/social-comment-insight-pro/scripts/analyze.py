#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
评论洞察分析器 —— 把 tikhub.py 抓回的原始评论，压成可直接做决策的结论。

不依赖大模型、不联网，纯本地规则分析。输出两部分：
  1. 结构化 JSON（供 Agent 继续推理 / 写入飞书）
  2. Markdown 报告（可直接给人看或贴进文档）

核心产出：
  - 清洗后的有效评论量与噪声比例
  - 高频词（中文 n-gram + 英文词，含停用词过滤）
  - 痛点类别分布（价格 / 踩坑 / 求教程 / 选择困难 / 物流 …）
  - 情绪倾向分布
  - 每类痛点下的网友原话（保留口语，不做改写）
  - 基于痛点自动生成的选题角度

用法：
    python3 analyze.py --in comments.json --out-md report.md --out-json insight.json
    python3 analyze.py --in comments.json --top 15
"""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict

# ---------------------------------------------------------------------------
# 词典
# ---------------------------------------------------------------------------

# 高频但无信息量的词（中文电商/内容评论区）
STOPWORDS = set("""
这个 那个 我们 你们 他们 她们 它们 自己 什么 怎么 为什么 因为 所以 但是 可是 然后
就是 还是 也是 都是 不是 没有 可以 可能 应该 需要 觉得 感觉 知道 看到 听到 想要
一直 已经 一下 一点 一些 一样 这样 那样 怎样 这种 那种 这些 那些 这里 那里 哪里
真的 真的很 非常 特别 比较 有点 很多 好多 多少 几个 一个 一次 时候 时间 现在 以前
以后 之后 之前 今天 明天 昨天 今年 去年 明年 大家 别人 人家 东西 事情 问题 情况
视频 评论 主播 博主 up 楼主 老师 老板 谢谢 感谢 关注 点赞 转发 收藏 分享 支持
哈哈 哈哈哈 呵呵 emmm 嗯嗯 哦哦 啊啊 好的 好滴 行吧 是啊 对啊 是的 不是吧
表情 感谢感谢 666 233 打卡 路过 前排 沙发 学到了 受教了 收藏了 码住
""".split())

# 纯表情/无内容判定
EMOJI_RE = re.compile(
    r"[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F1E6-\U0001F1FF"
    r"\u2190-\u21FF\u2B00-\u2BFF\[\]a-zA-Z0-9\s，。、！？~,.!?·…—\-_:：;；'\"“”‘’()（）]+"
)
# 抖音/快手/B站 的「[文字表情]」标记，如 [感谢][666][捂脸]
TEXT_EMOJI_RE = re.compile(r"\[[^\[\]]{1,8}\]")

# 纯虚词字：一个词如果全由这些字组成，基本无信息量（「给了我」「的时候」「这种算」）
STOP_CHARS = set("的了是我你他她它这那什么吗呢吧啊哦嗯个么不没很都就还也才又再和与或在为对从到把被给让说想要会能可己些样种时候过起去来上下中啦呀嘛哈算做")

# 痛点 / 意图分类词典：类别 -> 触发词
PAIN_LEXICON = {
    "价格与成本": ["贵", "太贵", "便宜", "价格", "多少钱", "几块", "成本", "利润", "毛利",
                   "性价比", "预算", "亏", "赚", "回本", "定价", "报价", "收费", "免费",
                   "打折", "优惠", "券", "刀", "美金", "美元", "利润空间"],
    "踩坑与避雷": ["坑", "踩坑", "被骗", "骗人", "避雷", "翻车", "假的", "智商税",
                   "不靠谱", "血亏", "亏了", "后悔", "上过当", "割韭菜", "别买", "慎入",
                   "失败", "退货", "投诉", "维权"],
    "求方法与教程": ["怎么做", "如何", "教程", "求教", "求带", "求分享", "教一下",
                     "详细", "步骤", "流程", "方法", "思路", "干货", "入门", "小白",
                     "从哪开始", "怎么学", "有没有教程", "求链接", "求资料"],
    "选择困难与对比": ["哪个好", "选哪个", "区别", "对比", "推荐", "适合", "纠结",
                       "不知道选", "有什么不同", "更好", "还是", "vs", "差别"],
    "物流与履约": ["物流", "快递", "发货", "运费", "清关", "海关", "时效", "几天到",
                   "海外仓", "头程", "尾程", "签收", "丢件", "破损"],
    "产品与质量": ["质量", "材质", "做工", "尺寸", "尺码", "色差", "包装", "耐用",
                   "效果", "好用", "难用", "瑕疵", "正品", "版本"],
    "平台与规则": ["平台", "规则", "封号", "限流", "审核", "违规", "政策", "算法",
                   "流量", "权重", "开店", "保证金", "类目", "侵权", "商标", "专利"],
    "市场与选品": ["市场", "需求", "选品", "爆款", "趋势", "竞争", "蓝海", "红海",
                   "销量", "客单", "复购", "转化", "人群", "国家", "地区", "本地化"],
    "售后与信任": ["售后", "退款", "客服", "保修", "信任", "靠谱吗", "真的假的",
                   "有保障", "担保", "发票"],
    "情感认同": ["同意", "说得对", "确实", "真实", "太真实", "深有同感", "共鸣",
                 "说到点子上", "一针见血", "感同身受", "有道理", "支持你"],
}

POSITIVE_WORDS = ["好", "棒", "赞", "喜欢", "有用", "干货", "感谢", "谢谢", "厉害",
                  "优秀", "真实", "认同", "支持", "学到", "受益", "清晰", "专业",
                  "靠谱", "推荐", "收藏", "牛", "强", "绝了", "到位"]
NEGATIVE_WORDS = ["差", "烂", "坑", "骗", "垃圾", "失望", "难用", "退货", "投诉",
                  "贵", "亏", "后悔", "翻车", "避雷", "假", "无效", "没用", "误导",
                  "智商税", "割韭菜", "不靠谱"]

# 选题角度模板：类别 -> 可执行的选题方向
ANGLE_TEMPLATES = {
    "价格与成本": [
        "把「{kw}」的真实成本拆开算一遍，回答评论区最常问的那个价格问题",
        "同价位三个档位横向对比，说清差价到底差在哪里",
    ],
    "踩坑与避雷": [
        "把评论区出现最多的三个坑做成「避雷清单」，一条一条讲怎么绕开",
        "用「我踩过的坑」第一人称复盘，比讲道理更容易让人信",
    ],
    "求方法与教程": [
        "针对「{kw}」做一期从零到一的操作演示，把评论区问的步骤一步步走完",
        "把高频提问整理成 Q&A 快问快答，一个问题 20 秒",
    ],
    "选择困难与对比": [
        "直接做二选一/三选一的对比测评，给出明确结论而不是「看需求」",
        "按人群分场景给建议：新手选 A，预算有限选 B，追求效果选 C",
    ],
    "物流与履约": [
        "把发货到签收的全流程时效拍出来，用真实单据回应时效质疑",
        "讲清头程/清关/尾程各环节的成本和卡点，给出可落地的省钱方案",
    ],
    "产品与质量": [
        "拿评论区质疑最多的那个细节做特写实拍，用细节建立信任",
        "做一次极限测试或长期使用回访，用时间换可信度",
    ],
    "平台与规则": [
        "把最新平台规则变化翻译成「对普通人意味着什么」，配具体案例",
        "讲一次真实的限流/封号复盘，说清触发原因和恢复动作",
    ],
    "市场与选品": [
        "用数据说话：把一个细分市场的需求、竞争、客单讲透",
        "反向选品：从评论区抱怨里倒推还没被满足的需求",
    ],
    "售后与信任": [
        "公开一次真实的售后处理过程，把信任成本变成内容资产",
        "把保障条款讲成人话，明确什么情况能退、多久能到账",
    ],
    "情感认同": [
        "顺着「太真实了」这条情绪线，做一期同类人群的处境共鸣",
        "把评论区的高赞原话做成开头钩子，正文给出解法",
    ],
}


# ---------------------------------------------------------------------------
# 清洗与统计
# ---------------------------------------------------------------------------

def is_meaningful(text):
    """剔除纯表情、纯标点、过短的无效评论。"""
    t = (text or "").strip()
    if len(t) < 4:
        return False
    t = TEXT_EMOJI_RE.sub("", t)          # 先去掉 [感谢] 这类文本表情
    stripped = EMOJI_RE.sub("", t)
    if len(stripped.strip()) < 4:
        return False
    # 至少要有 3 个连续汉字或含实义英文词，挡掉「@某人 来了」这种
    if not re.search(r"[\u4e00-\u9fff]{3,}", stripped) and not re.search(r"[a-zA-Z]{4,}", stripped):
        return False
    return True


def tokenize(text):
    """中文取连续汉字片段，英文取单词；过滤停用词。

    策略：2-6 字的片段整体保留；更长的句子才做 2-4 字滑窗，
    随后由 suppress_substrings() 抑制被长词包含的碎片。
    """
    tokens = []
    text = TEXT_EMOJI_RE.sub(" ", text or "")
    for m in re.findall(r"[\u4e00-\u9fff]{2,}", text):
        # 取 2-3 字词：既能让「选品」「物流」这类实体词跨评论累积频次，
        # 又不会像整句切分那样把不同表述全切成 count=1 的孤立串。
        if len(m) <= 3:
            tokens.append(m)
            continue
        for n in (4, 3, 2):
            for i in range(len(m) - n + 1):
                tokens.append(m[i:i + n])
    for w in re.findall(r"[a-zA-Z]{3,}", text.lower()):
        tokens.append(w)
    out = []
    for t in tokens:
        if t in STOPWORDS or len(t) < 2:
            continue
        if len(set(t)) == 1:          # "好好好" 这类
            continue
        if all(ch in STOP_CHARS for ch in t):   # 全是虚词字
            continue
        out.append(t)
    return out


def _bigrams(s):
    return {s[i:i + 2] for i in range(len(s) - 1)}


def suppress_substrings(counter, limit):
    """去掉碎片：被长词包含的、或与同频词重叠的短片段。

    例：「祝老板生意兴隆」切出的「老板生意」「板生意兴」互为重叠碎片，
    只保留其中一个；而「选品」不与任何更长词重叠，正常保留。
    """
    ordered = sorted(counter.items(), key=lambda kv: (-len(kv[0]), -kv[1]))
    kept = []
    for word, cnt in ordered:
        if cnt < 2:
            continue
        grams = _bigrams(word)
        drop = False
        for longer, lcnt in kept:
            if word in longer and cnt <= lcnt:        # 是长词的子串
                drop = True
                break
            if cnt == lcnt and grams & _bigrams(longer):   # 同频且重叠
                drop = True
                break
        if drop:
            continue
        kept.append((word, cnt))
        if len(kept) >= limit:
            break
    kept.sort(key=lambda kv: -kv[1])
    return kept


def classify_pains(text):
    hits = []
    for cat, words in PAIN_LEXICON.items():
        for w in words:
            if w in text:
                hits.append(cat)
                break
    return hits


def sentiment_of(text):
    pos = sum(1 for w in POSITIVE_WORDS if w in text)
    neg = sum(1 for w in NEGATIVE_WORDS if w in text)
    if neg > pos:
        return "negative"
    if pos > neg:
        return "positive"
    return "neutral"


def engagement(c):
    try:
        return int(c.get("likes") or 0) * 2 + int(c.get("replies") or 0) * 3
    except (TypeError, ValueError):
        return 0


# ---------------------------------------------------------------------------
# 主分析
# ---------------------------------------------------------------------------

def analyze(raw, top_n=12):
    comments = raw.get("comments") or raw.get("items") or []
    total = len(comments)

    valid = [c for c in comments if is_meaningful(c.get("text", ""))]
    noise = total - len(valid)

    # 高频词：按评论去重计频，避免刷屏账号把词频拉高
    word_counter = Counter()
    for c in valid:
        for t in set(tokenize(c["text"])):
            word_counter[t] += 1
    keywords = [{"word": w, "count": n, "ratio": round(n / max(len(valid), 1), 3)}
                for w, n in suppress_substrings(word_counter, top_n)]

    # 痛点分布 + 原话
    pain_counts = Counter()
    pain_samples = defaultdict(list)
    sentiments = Counter()
    comment_tags = {}
    for c in valid:
        text = c["text"]
        senti = sentiment_of(text)
        sentiments[senti] += 1
        cats = classify_pains(text)
        cid = str(c.get("comment_id") or "")
        if cid:
            comment_tags[cid] = {"sentiment": senti, "pains": cats}
        for cat in cats:
            pain_counts[cat] += 1
            if len(pain_samples[cat]) < 5:
                pain_samples[cat].append({
                    "text": text[:160],
                    "likes": c.get("likes", 0),
                    "author": c.get("author", ""),
                    "created_at": c.get("created_at", ""),
                })

    pains = []
    # 选题模板里嵌入的主题词：优先取有实义的长词，避免把「美工路过」这类碎片塞进去
    angle_kw = keywords[0]["word"] if keywords else "这个话题"
    for cat, n in pain_counts.most_common():
        samples = sorted(pain_samples[cat], key=lambda x: -int(x["likes"] or 0))[:3]
        pains.append({
            "category": cat,
            "count": n,
            "ratio": round(n / max(len(valid), 1), 3),
            "samples": samples,
            "angles": [tpl.format(kw=angle_kw) for tpl in ANGLE_TEMPLATES.get(cat, [])],
        })

    # 高互动评论
    top_comments = sorted(valid, key=engagement, reverse=True)[:top_n]
    top_comments = [{
        "text": c["text"][:200],
        "likes": c.get("likes", 0),
        "replies": c.get("replies", 0),
        "author": c.get("author", ""),
        "ip": c.get("ip", ""),
        "created_at": c.get("created_at", ""),
    } for c in top_comments]

    # 地域分布（有 IP 属地的平台）
    regions = Counter(c.get("ip") or "未知" for c in valid if c.get("ip")).most_common(8)

    avg_len = round(sum(len(c["text"]) for c in valid) / max(len(valid), 1), 1)

    # 覆盖度提示：样本太少时结论不可靠
    confidence = "high" if len(valid) >= 80 else "medium" if len(valid) >= 30 else "low"

    return {
        "source": {
            "platform": raw.get("platform", ""),
            "item_id": raw.get("item_id") or raw.get("keyword", ""),
            "fetched_at": raw.get("fetched_at", ""),
        },
        "volume": {
            "total": total,
            "valid": len(valid),
            "noise": noise,
            "noise_ratio": round(noise / total, 3) if total else 0,
            "avg_length": avg_len,
        },
        "confidence": confidence,
        "confidence_note": {
            "high": "样本充足，痛点分布可直接用于选题决策",
            "medium": "样本中等，建议再补 1-2 个同类作品/笔记交叉验证",
            "low": "样本偏少，只能作为方向参考，不要直接当结论",
        }[confidence],
        "keywords": keywords,
        "pains": pains,
        "sentiment": {
            "positive": sentiments["positive"],
            "negative": sentiments["negative"],
            "neutral": sentiments["neutral"],
            "negative_ratio": round(sentiments["negative"] / max(len(valid), 1), 3),
        },
        "comment_tags": comment_tags,
        "top_comments": top_comments,
        "regions": [{"region": r, "count": n} for r, n in regions],
    }


def to_markdown(ins):
    src, vol = ins["source"], ins["volume"]
    lines = []
    lines.append(f"# 评论洞察报告 · {src.get('platform','')} `{src.get('item_id','')}`")
    lines.append("")
    lines.append(f"抓取时间：{src.get('fetched_at','')}　|　"
                 f"有效样本：**{vol['valid']}** / {vol['total']} 条"
                 f"（噪声 {vol['noise']} 条，占 {vol['noise_ratio']*100:.0f}%）"
                 f"　|　平均长度 {vol['avg_length']} 字")
    lines.append("")
    lines.append(f"> 置信度：**{ins['confidence']}** —— {ins['confidence_note']}")
    lines.append("")

    if ins["keywords"]:
        lines.append("## 一、评论在说什么（高频词）")
        lines.append("")
        lines.append("| 词 | 出现评论数 | 覆盖率 |")
        lines.append("| --- | ---: | ---: |")
        for k in ins["keywords"]:
            lines.append(f"| {k['word']} | {k['count']} | {k['ratio']*100:.0f}% |")
        lines.append("")

    lines.append("## 二、痛点分布（按出现频次）")
    lines.append("")
    if not ins["pains"]:
        lines.append("_未识别出明确痛点类别，可能是样本过少或评论以情绪表达为主。_")
        lines.append("")
    for p in ins["pains"]:
        lines.append(f"### {p['category']}　{p['count']} 条（{p['ratio']*100:.0f}%）")
        lines.append("")
        lines.append("网友原话：")
        for s in p["samples"]:
            ip = f" · {s['author']}" if s["author"] else ""
            lines.append(f"- 「{s['text']}」{ip}　👍{s['likes']}")
        if p["angles"]:
            lines.append("")
            lines.append("可做的选题角度：")
            for a in p["angles"]:
                lines.append(f"- {a}")
        lines.append("")

    s = ins["sentiment"]
    lines.append("## 三、情绪倾向")
    lines.append("")
    total_s = max(s["positive"] + s["negative"] + s["neutral"], 1)
    lines.append(f"- 正向 {s['positive']} 条（{s['positive']/total_s*100:.0f}%）")
    lines.append(f"- 负向 {s['negative']} 条（{s['negative']/total_s*100:.0f}%）")
    lines.append(f"- 中性 {s['neutral']} 条（{s['neutral']/total_s*100:.0f}%）")
    lines.append("")
    if s["negative_ratio"] >= 0.3:
        lines.append("> 负向占比偏高，说明内容承诺与实际体验有落差，本身就是高价值选题。")
        lines.append("")

    if ins["regions"]:
        lines.append("## 四、评论者地域分布")
        lines.append("")
        lines.append("　".join(f"{r['region']} {r['count']}" for r in ins["regions"]))
        lines.append("")

    lines.append("## 五、高互动评论（优先当选题钩子）")
    lines.append("")
    lines.append("| 点赞 | 回复 | 评论 |")
    lines.append("| ---: | ---: | --- |")
    for c in ins["top_comments"]:
        text = c["text"].replace("|", "\\|")
        lines.append(f"| {c['likes']} | {c['replies']} | {text} |")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append("_数据来源：TikHub API。结论基于规则统计，最终判断请结合业务常识与账号定位。_")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description="评论洞察分析（本地规则，不联网）")
    ap.add_argument("--in", dest="infile", required=True, help="tikhub.py 输出的 JSON")
    ap.add_argument("--out-md", help="Markdown 报告输出路径")
    ap.add_argument("--out-json", help="结构化结论 JSON 输出路径")
    ap.add_argument("--top", type=int, default=12, help="高频词与高互动评论条数")
    args = ap.parse_args()

    try:
        with open(args.infile, "r", encoding="utf-8") as f:
            raw = json.load(f)
    except (OSError, ValueError) as e:
        sys.stderr.write(f"[错误] 读取输入失败：{e}\n")
        sys.exit(1)

    ins = analyze(raw, top_n=args.top)
    md = to_markdown(ins)

    if args.out_json:
        with open(args.out_json, "w", encoding="utf-8") as f:
            json.dump(ins, f, ensure_ascii=False, indent=2)
        sys.stderr.write(f"已写入 {args.out_json}\n")
    if args.out_md:
        with open(args.out_md, "w", encoding="utf-8") as f:
            f.write(md)
        sys.stderr.write(f"已写入 {args.out_md}\n")
    if not args.out_md and not args.out_json:
        print(md)
    else:
        print(md)


if __name__ == "__main__":
    main()
