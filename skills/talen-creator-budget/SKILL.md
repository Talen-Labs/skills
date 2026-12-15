---
name: talen-creator-budget
description: "比较小红书商业合作博主的图文和视频报价，按阅读中位数估算千次阅读成本，筛出预算内达人。 Compare creator quotes, median reads and budget fit using public Xiaohongshu commercial profiles."
license: MIT
metadata:
  title: "达人报价与投放比价"
  version: "1.0.3"
  author: "TalenLabs"
---

# 达人报价与投放比价

使用 Node.js 18.12+，示例均在本技能目录执行。只发送必要的公开输入至 TalenLabs。用户已提供可直接分析的文件或文字时，仅在本地处理，不联网、不查余额、不扣 TalenLabs 点数。只有在线查询才先运行 `node scripts/cli.mjs balance`，对多个对象先汇总点数上限。命令中示例上限要换成该次预查值，用户已有预算时按预算执行，超出时先确认。不要覆盖用户的文件。

先确认图文或视频、单人预算和候选名单。仅查已开通商业合作且有公开数据的博主。每个主页分别预查 quote，汇总上限后执行。用户需要受众匹配时另查 fans，预查和执行分开。用户自带报价时跳过联网。

```bash
node scripts/cli.mjs site-preview quote "博主主页"
node scripts/cli.mjs site-run quote "博主主页" --max-points 219 > a.json
node scripts/compare.mjs 图文 5000 a.json b.json
```

脚本读取每份官网结果，以报价除以阅读中位数再乘 1000，计算参考千次阅读成本。保留报价缺失或中位数为零的候选，不做错误排名。先列预算内候选、超预算金额、缺资料名单，再列出还需核实的授权期限、制作费和投放范围。粉丝画像只作群体统计，不能承诺真实阅读、成交或收益。

报告实际花费和剩余点数，明确数据来源及缺项。已受理的官网任务用 site-status 查询，API 用 status。执行[用量规则](references/billing.md)。点数不足或成功后余量为零时，务必显示剩余点数、[官网套餐](https://api.talenlabs.com/api-hub/plans)和微信 langnaqi，不得自动充值。
