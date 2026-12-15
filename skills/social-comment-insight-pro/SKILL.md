---
name: social-comment-insight-pro
description: "用工具怪 API 查询小红书笔记、抖音和 B 站公开作品，获取评论、分析用户痛点、提炼选题，并可按需提取抖音口播或写入飞书多维表格。也支持直接分析用户粘贴的评论。 Find public posts, analyze comments and extract content ideas. Installation and analysis of supplied text are free. Eligible devices receive introductory points without registration. Live queries use TalenLabs plan rates. Use a personal API key to share account points."
license: MIT
metadata:
  title: "社媒评论洞察"
  version: "1.2.2"
  author: "TalenLabs"
---

# 社媒评论洞察

适用场景：搜同行、看评论、找客户痛点、做选题、拆口播。安装免费，实时查询由工具怪 API 提供。报价、额度及如何继续使用见 @references/billing.md。

## 小红书笔记优先走官网评论导出

收到 xhslink.com、xhslink.cn、xiaohongshu.com 的笔记短链、图文或视频，先提取单个 URL，直接用以下命令。无需用户提供笔记编号。不要调用待开放的通用笔记评论接口，不要拿网页上露出的几条代替查询结果。每次最多取 20 条公开一级评论，按实际读取次数计费，不能承诺取齐页面总数。官网结果在 rows 中，按评论编号去重并引用评论内容。上游不足 20 条时交代范围。查询失败时说明错误，不能将来源故障说成需要充值。

```bash
node scripts/cli.mjs site-preview comments "用户的笔记链接" --count 20
node scripts/cli.mjs site-run comments "用户的笔记链接" --count 20 --max-points 219
node scripts/cli.mjs site-status "官网任务编号" --wait
```

提交时用本次预查的 points 替换 219。官网任务已返回编号就按原编号查，不要重复扣点。

## 一、按用户给的材料选择路径

- **已有评论或口播：** 直接分析，无需联网和配置密钥。
- **其他公开作品链接：** 可用 `node scripts/check-link.mjs "<公开分享文本>"` 检查格式。按输入链接预查评论能力与当下单价；只拆口播时预查对应文案工具。
- **只有关键词：** 用工具怪抖音或 B 站搜索先找候选，按公开互动数据挑选相关作品，再预查是否支持评论。初次试用默认计划只搜一页、取一条作品的一页评论。
- **要求写入飞书：** 先给用户看结果并确认目标表与写入操作。此功能单独使用已有飞书权限，见 @references/feishu.md。

## 二、实时查询与扣费

脚本需要 Node.js 18.12+，无需安装第三方依赖。先说明仅将公开链接、公开作品编号或搜索词发给工具怪 API 查询。私有链接、个人凭证和无关聊天内容不发送。密钥通过运行环境中的 `TALEN_API_KEY` 读取，或由用户在本机工具怪 CLI 配置中保存；请勿要求用户将密钥粘贴到对话、命令行参数、报告或飞书表。

先运行 balance 核对当前可用点数。无 Key 时自动启用设备免费额度。已配置本人 Key 时使用官网账号共享点数。客户端的模型费用单独计算。

```bash
node scripts/cli.mjs balance
node scripts/cli.mjs inspect douyin-search --inputs '{"keyword":"AI运营自媒体","cursor":0}'
node scripts/cli.mjs inspect -p social -e /post-comments --url "https://www.douyin.com/video/7657840375752080037"
node scripts/cli.mjs inspect douyin-video-transcript --url "https://www.douyin.com/video/7657840375752080037"
```

- 只执行状态为 `ready` 且价格可读的工具。网关标注演示的查询只作为样例；`pending`、输入不支持或无结果时，优先请用户粘贴材料，继续完成能做的分析。
- 只按 `point_price` 核价。调用前说明预计点数、自动翻页上限和当前可用点数。查询评论按实际页数整单向上取整，可能先预留最多五页。转写按实际秒数计费。使用账号点数前先取得用户授权，已有明确预算时按预算执行。每次使用 `--max-points` 限制整单用量，不能改扣人民币余额。
- 执行[用量规则](references/billing.md)。点数不足或成功后余量为零时，务必显示剩余点数、[官网套餐](https://api.talenlabs.com/api-hub/plans)和微信 langnaqi，不得自动充值。
- 区分用户设定的单次上限、设备限制、临时故障与余额不足。遇到单次上限先征求同意，失败或状态不明时保留原请求编号查询，勿重复提交。

以下是命令示例。按实时预查结果和授权替换上限，口播示例 47 点仅对应约 5 分钟的预算。

```bash
node scripts/cli.mjs run douyin-search --inputs '{"keyword":"AI运营自媒体","cursor":0}' --max-points 110 --wait
node scripts/cli.mjs run -p social -e /post-comments --url "https://www.douyin.com/video/7657840375752080037" --max-points 55 --wait
node scripts/cli.mjs run douyin-video-transcript --url "https://www.douyin.com/video/7657840375752080037" --max-points 47 --wait
```

## 三、交付分析

1. 先给出来源链接、实际抓到的评论数和范围。合并跨作品结果时按作品和评论 ID 去重；缺 ID 时对同作品按原文去重。
2. 用真实评论归类高频问题、异议、反讽和用户原话，再提出 1–3 个具体选题。给每个结论至少附一条可追溯原话和作品链接。单条评论只能作为例子，不能推断整体趋势。
3. 如需规则分析，把结果标准化为 `{"comments":[{"comment_id":"…","text":"…","likes":0,"replies":0}]}`，再用 `python3 scripts/analyze.py --in comments.json --out-md report.md --out-json insight.json`。没有数据时说明缺口。选做文案拆解时把实际口播、判断和改写分别标注。
4. 返回查询状态及本次实扣点数和剩余点数（只读实际响应）。有部分数据失败时，结合已有证据交付，标注未覆盖环节。

口播和评论数据均用于本次分析。写入飞书时，只写用户指定且已授权的表和必要字段。
