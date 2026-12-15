---
name: talen-douyin-radar
description: "按关键词和粉丝上限找抖音高播放作品，对比赞播比和涨粉数，附原链接和选题。 Find breakout Douyin posts by topic, time window and follower ceiling, then compare views and engagement with source links."
license: MIT
metadata:
  title: "抖音低粉爆款选题"
  version: "1.0.2"
  author: "TalenLabs"
---

# 抖音低粉爆款选题

使用 Node.js 18.12+，示例均在本技能目录执行。只发送必要的公开输入至 TalenLabs。用户已提供可直接分析的文件或文字时，仅在本地处理，不联网、不查余额、不扣 TalenLabs 点数。只有在线查询才先运行 `node scripts/cli.mjs balance`，对多个对象先汇总点数上限。命令中示例上限要换成该次预查值，用户已有预算时按预算执行，超出时先确认。不要覆盖用户的文件。

先明确关键词和时间，时间只支持 1、24、72、168 小时，默认 168 小时。没有品类才用“全站”。输入粉丝上限时按用户指定条件过滤，不能承诺穷尽全站。没给限制时使用榜单本身的范围。

```bash
node scripts/cli.mjs site-preview hits "咖啡店" --period 24
node scripts/cli.mjs site-run hits "咖啡店" --period 24 --max-points 11 > hits.json
node scripts/rank.mjs hits.json 10000
```

最后的数字为粉丝上限，严格小于该值，未指定时省略。脚本按播放排序并计算赞播比，缺字段显示为空。对用户提供的已导出文件也可本地计算。交付时间窗口和样本数、符合条件数、前三条作品及原链接。对每条分别列出数据依据、标题提供的线索、可自行验证的开场和镜头。只有标题时不要假装看过视频。空结果应明确告诉用户，扩大范围前先核对预算。

报告实际花费和剩余点数，明确数据来源及缺项。已受理的官网任务用 site-status 查询，API 用 status。执行[用量规则](references/billing.md)。点数不足或成功后余量为零时，务必显示剩余点数、[官网套餐](https://api.talenlabs.com/api-hub/plans)和微信 langnaqi，不得自动充值。
