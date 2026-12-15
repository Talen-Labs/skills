#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
飞书多维表格写入器 —— 把采集与分析结果落到飞书，做成可协作的表。

做三件事：
  1. init   一键建表：新建多维表格 + 评论表 + 洞察表，字段类型自动配好
  2. push   批量写入：自动补字段、按唯一键去重（重复跑不会写脏数据）
  3. check  连通性体检：验证 app 凭证与多维表格权限

只依赖标准库。

凭证（二选一）：
  export FEISHU_APP_ID=cli_xxx
  export FEISHU_APP_SECRET=xxx
  或写入 ~/.config/feishu-bitable/config.json: {"app_id":"...","app_secret":"..."}

用法：
    python3 feishu.py check
    python3 feishu.py init --name "评论洞察库"
    python3 feishu.py push --app-token bascnXXX --table-id tblXXX --in comments.json --kind comments
    python3 feishu.py push --app-token bascnXXX --table-id tblYYY --in insight.json --kind insight
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta

BASE = "https://open.feishu.cn/open-apis"
CST = timezone(timedelta(hours=8))
UA = "social-comment-insight/1.0 (WorkBuddy Skill)"

# 飞书字段类型码
F_TEXT, F_NUMBER, F_SINGLE, F_MULTI, F_CHECKBOX, F_URL = 1, 2, 3, 4, 7, 15


class FeishuError(RuntimeError):
    pass


# ---------------------------------------------------------------------------
# 凭证与请求
# ---------------------------------------------------------------------------

def load_credentials():
    app_id = os.environ.get("FEISHU_APP_ID", "").strip()
    secret = os.environ.get("FEISHU_APP_SECRET", "").strip()
    if app_id and secret:
        return app_id, secret
    path = os.path.expanduser("~/.config/feishu-bitable/config.json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            cfg = json.load(f) or {}
        app_id = app_id or (cfg.get("app_id") or "").strip()
        secret = secret or (cfg.get("app_secret") or "").strip()
    except (OSError, ValueError):
        pass
    if not (app_id and secret):
        raise FeishuError(
            "未找到飞书应用凭证。请配置：\n"
            "  export FEISHU_APP_ID=cli_xxx\n"
            "  export FEISHU_APP_SECRET=xxx\n"
            "或写入 ~/.config/feishu-bitable/config.json\n\n"
            "应用创建入口：https://open.feishu.cn/app\n"
            "需要开通权限：bitable:app（读写多维表格）\n"
            "并在多维表格右上角「···」→ 添加文档应用 中把该应用加为协作者。"
        )
    return app_id, secret


def _req(method, path, token=None, params=None, body=None, retries=3):
    url = BASE + path
    if params:
        clean = {k: v for k, v in params.items() if v not in (None, "")}
        if clean:
            url += "?" + urllib.parse.urlencode(clean)
    data = None
    headers = {"Content-Type": "application/json; charset=utf-8", "User-Agent": UA}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")

    last = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=40) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            code = payload.get("code")
            if code not in (0, None):
                msg = payload.get("msg", "")
                if code in (99991400, 1254291, 1254607):   # 频控
                    time.sleep(2 ** attempt)
                    last = FeishuError(f"飞书频控({code})：{msg}")
                    continue
                raise FeishuError(f"飞书接口错误({code}) {path}：{msg}")
            return payload.get("data", payload)
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            try:
                p = json.loads(raw)
                code, msg = p.get("code"), p.get("msg")
            except ValueError:
                code, msg = e.code, raw[:200]
            if e.code == 429 or code in (99991400, 1254291):
                time.sleep(2 ** attempt + 1)
                last = FeishuError(f"限流：{msg}")
                continue
            hint = ""
            if code in (91403, 1254302):
                hint = "\n提示：应用没有这张表的编辑权限。请在多维表格右上角「···」→「添加文档应用」中把应用加为协作者。"
            elif code in (99991663, 99991661):
                hint = "\n提示：app_id / app_secret 不正确，或应用未开通 bitable:app 权限。"
            raise FeishuError(f"HTTP {e.code} 飞书错误({code})：{msg}{hint}")
    raise last or FeishuError("飞书请求失败")


_token_cache = {"value": None, "exp": 0}


def get_token(force=False):
    if not force and _token_cache["value"] and time.time() < _token_cache["exp"]:
        return _token_cache["value"]
    app_id, secret = load_credentials()
    data = _req("POST", "/auth/v3/tenant_access_token/internal",
                body={"app_id": app_id, "app_secret": secret})
    tok = data.get("tenant_access_token")
    if not tok:
        raise FeishuError(f"获取 tenant_access_token 失败：{data}")
    _token_cache["value"] = tok
    _token_cache["exp"] = time.time() + int(data.get("expire", 7200)) - 120
    return tok


# ---------------------------------------------------------------------------
# 表结构定义
# ---------------------------------------------------------------------------

COMMENT_FIELDS = [
    ("评论ID", F_TEXT), ("评论内容", F_TEXT), ("点赞", F_NUMBER), ("回复数", F_NUMBER),
    ("评论者", F_TEXT), ("IP属地", F_TEXT), ("评论时间", F_TEXT), ("平台", F_SINGLE),
    ("作品ID", F_TEXT), ("痛点标签", F_MULTI), ("情绪", F_SINGLE), ("抓取时间", F_TEXT),
]

INSIGHT_FIELDS = [
    ("来源作品", F_TEXT), ("平台", F_SINGLE), ("痛点类别", F_SINGLE), ("出现次数", F_NUMBER),
    ("占比", F_NUMBER), ("网友原话", F_TEXT), ("选题角度", F_TEXT), ("抓取时间", F_TEXT),
]


def ensure_fields(token, app_token, table_id, wanted):
    """补齐缺失字段，返回 {字段名: 类型}。"""
    existing = {}
    page_token = None
    while True:
        data = _req("GET", f"/bitable/v1/apps/{app_token}/tables/{table_id}/fields",
                    token=token, params={"page_size": 100, "page_token": page_token})
        for f in data.get("items", []):
            existing[f["field_name"]] = f.get("type")
        page_token = data.get("page_token")
        if not data.get("has_more"):
            break
    created = []
    for name, ftype in wanted:
        if name in existing:
            continue
        _req("POST", f"/bitable/v1/apps/{app_token}/tables/{table_id}/fields",
             token=token, body={"field_name": name, "type": ftype})
        created.append(name)
        time.sleep(0.15)
    if created:
        sys.stderr.write(f"已自动补建字段：{'、'.join(created)}\n")
    return existing


def list_records(token, app_token, table_id, field_names=None, page_size=500):
    out, page_token = [], None
    while True:
        params = {"page_size": page_size}
        if page_token:
            params["page_token"] = page_token
        data = _req("GET", f"/bitable/v1/apps/{app_token}/tables/{table_id}/records",
                    token=token, params=params)
        for r in data.get("items", []):
            f = r.get("fields", {})
            out.append({k: f.get(k) for k in field_names} if field_names else f)
        page_token = data.get("page_token")
        if not data.get("has_more"):
            break
    return out


def batch_create(token, app_token, table_id, records, chunk=100):
    total = 0
    for i in range(0, len(records), chunk):
        part = records[i:i + chunk]
        _req("POST", f"/bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_create",
             token=token, body={"records": [{"fields": r} for r in part]})
        total += len(part)
        sys.stderr.write(f"写入 {total}/{len(records)} 条\n")
        time.sleep(0.3)
    return total


def _clean_text(v, limit=2000):
    s = "" if v is None else str(v)
    return s[:limit]


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0


# ---------------------------------------------------------------------------
# 数据映射
# ---------------------------------------------------------------------------

def map_comments(raw, tags=None):
    """把 tikhub.py 的 comments JSON 映射成飞书记录。

    tags 支持两种形态：
      - {comment_id: {"sentiment": str, "pains": [str]}}   （analyze.py 的 comment_tags）
      - {评论原文前缀: [分类]}                              （旧格式，按文本匹配兜底）
    """
    comments = raw.get("comments") or []
    platform = raw.get("platform", "")
    fetched = raw.get("fetched_at", "")
    tags = tags or {}
    records = []
    for c in comments:
        cid = str(c.get("comment_id") or "")
        if not cid:
            continue
        text = _clean_text(c.get("text"))
        pains, senti = [], ""
        t = tags.get(cid)
        if isinstance(t, dict):
            pains = t.get("pains") or []
            senti = t.get("sentiment") or ""
        elif isinstance(t, list):
            pains = t
        else:
            t2 = tags.get(text[:160])
            if isinstance(t2, list):
                pains = t2
        records.append({
            "评论ID": cid,
            "评论内容": text,
            "点赞": _num(c.get("likes")),
            "回复数": _num(c.get("replies")),
            "评论者": _clean_text(c.get("author"), 100),
            "IP属地": _clean_text(c.get("ip"), 50),
            "评论时间": _clean_text(c.get("created_at"), 50),
            "平台": platform,
            "作品ID": _clean_text(c.get("item_id") or raw.get("item_id"), 200),
            "痛点标签": pains,
            "情绪": senti,
            "抓取时间": fetched,
        })
    return records


def map_insights(ins):
    """把 analyze.py 的结论映射成飞书记录：一行 = 一个痛点类别。"""
    src = ins.get("source", {})
    fetched = src.get("fetched_at", "")
    platform = src.get("platform", "")
    item = str(src.get("item_id", ""))
    rows = []
    for p in ins.get("pains", []):
        samples = "\n".join(f"「{s['text']}」👍{s['likes']}" for s in p.get("samples", []))
        angles = "\n".join(f"· {a}" for a in p.get("angles", []))
        rows.append({
            "来源作品": item,
            "平台": platform,
            "痛点类别": p.get("category", ""),
            "出现次数": _num(p.get("count")),
            "占比": round(_num(p.get("ratio")) * 100, 1),
            "网友原话": _clean_text(samples),
            "选题角度": _clean_text(angles),
            "抓取时间": fetched,
        })
    return rows


def build_pain_lookup(ins):
    """从洞察结论反查每条评论的痛点标签（按原话文本匹配）。"""
    lookup = {}
    for p in ins.get("pains", []):
        cat = p.get("category", "")
        for s in p.get("samples", []):
            lookup.setdefault(s.get("text", "")[:160], []).append(cat)
    return lookup


# ---------------------------------------------------------------------------
# 命令
# ---------------------------------------------------------------------------

def cmd_check(args):
    token = get_token()
    app_id, _ = load_credentials()
    print(json.dumps({
        "app_id": app_id,
        "tenant_access_token": "ok",
        "next": "凭证有效。若写表报权限错误，请在多维表格「···」→「添加文档应用」中加入本应用。",
    }, ensure_ascii=False, indent=2))


def cmd_init(args):
    token = get_token()
    app = _req("POST", "/bitable/v1/apps", token=token, body={"name": args.name})
    app_token = app.get("app", {}).get("app_token") or app.get("app_token")
    if not app_token:
        raise FeishuError(f"创建多维表格失败：{app}")

    def make_table(name, fields):
        body = {"table": {"name": name, "default_view_name": "全部",
                          "fields": [{"field_name": n, "type": t} for n, t in fields]}}
        d = _req("POST", f"/bitable/v1/apps/{app_token}/tables", token=token, body=body)
        return d.get("table_id")

    t_comment = make_table("评论明细", COMMENT_FIELDS)
    t_insight = make_table("洞察结论", INSIGHT_FIELDS)
    print(json.dumps({
        "app_token": app_token,
        "table_id_comments": t_comment,
        "table_id_insight": t_insight,
        "url": f"https://feishu.cn/base/{app_token}",
        "next": "把上面两个 table_id 记下来，push 时分别传入。",
    }, ensure_ascii=False, indent=2))


def cmd_push(args):
    token = get_token()
    with open(args.infile, "r", encoding="utf-8") as f:
        raw = json.load(f)

    if args.kind == "comments":
        field_defs = COMMENT_FIELDS
        tags = {}
        if args.insight:
            with open(args.insight, "r", encoding="utf-8") as f:
                ins = json.load(f)
            # analyze.py 输出的 comment_tags 按评论ID精确对应，比按原文匹配可靠
            tags = ins.get("comment_tags") or {}
            if not tags:
                for p in ins.get("pains", []):
                    for s in p.get("samples", []):
                        tags.setdefault(s.get("text", "")[:160], []).append(p.get("category", ""))
        records = map_comments(raw, tags)
        unique_field = "评论ID"
    elif args.kind == "insight":
        field_defs = INSIGHT_FIELDS
        records = map_insights(raw)
        unique_field = None
    else:
        raise FeishuError("--kind 只能是 comments 或 insight")

    if not records:
        print(json.dumps({"written": 0, "skipped": 0, "note": "输入文件里没有可写入的记录"},
                         ensure_ascii=False, indent=2))
        return

    ensure_fields(token, args.app_token, args.table_id, field_defs)

    skipped = 0
    if unique_field and not args.force:
        existing = list_records(token, args.app_token, args.table_id, [unique_field])
        seen = {str(r.get(unique_field)) for r in existing if r.get(unique_field)}
        before = len(records)
        records = [r for r in records if str(r.get(unique_field)) not in seen]
        skipped = before - len(records)
        sys.stderr.write(f"去重：已存在 {skipped} 条，本次新增 {len(records)} 条\n")

    written = batch_create(token, args.app_token, args.table_id, records) if records else 0
    print(json.dumps({
        "written": written,
        "skipped_duplicate": skipped,
        "table_url": f"https://feishu.cn/base/{args.app_token}?table={args.table_id}",
    }, ensure_ascii=False, indent=2))


def main():
    ap = argparse.ArgumentParser(description="飞书多维表格写入器")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("check", help="验证凭证与权限").set_defaults(func=cmd_check)

    i = sub.add_parser("init", help="新建多维表格与两张数据表")
    i.add_argument("--name", default="社媒评论洞察库")
    i.set_defaults(func=cmd_init)

    p = sub.add_parser("push", help="批量写入（自动补字段 + 去重）")
    p.add_argument("--app-token", required=True)
    p.add_argument("--table-id", required=True)
    p.add_argument("--in", dest="infile", required=True)
    p.add_argument("--kind", required=True, choices=["comments", "insight"])
    p.add_argument("--insight", help="同时传入洞察 JSON，可为评论打上痛点标签")
    p.add_argument("--force", action="store_true", help="跳过去重，强制写入")
    p.set_defaults(func=cmd_push)

    args = ap.parse_args()
    try:
        args.func(args)
    except FeishuError as e:
        sys.stderr.write(f"\n[错误] {e}\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
