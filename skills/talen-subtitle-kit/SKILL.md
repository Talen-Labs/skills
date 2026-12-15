---
name: talen-subtitle-kit
description: "提取抖音、小红书视频口播或 B 站已有字幕。有时间轴时可导出 SRT，只有文字时输出逐字稿。 Extract spoken text and existing subtitles from Douyin, Xiaohongshu and Bilibili. Format a transcript and an SRT file with original timing."
license: MIT
metadata:
  title: "视频转文字与字幕整理"
  version: "1.0.2"
  author: "TalenLabs"
---

# 视频转文字与字幕整理

使用 Node.js 18.12+，示例均在本技能目录执行。只发送必要的公开输入至 TalenLabs。用户已提供可直接分析的文件或文字时，仅在本地处理，不联网、不查余额、不扣 TalenLabs 点数。只有在线查询才先运行 `node scripts/cli.mjs balance`，对多个对象先汇总点数上限。命令中示例上限要换成该次预查值，用户已有预算时按预算执行，超出时先确认。不要覆盖用户的文件。

用户提供 SRT 时直接本地运行脚本，保留原文。公开链接按来源选择 douyin-video-transcript、xiaohongshu-video-transcript 或 bilibili-video-subtitle。B 站仅提取公开字幕轨，小红书图片笔记不做口播转写。先检查 point_price，按秒的接口按 setup 加 per_second 乘总秒数向上取整。时长不明时先取得最高点数预算。示例为 5 分钟抖音。

```bash
node scripts/cli.mjs inspect douyin-video-transcript --url "公开视频链接"
node scripts/cli.mjs run douyin-video-transcript --url "公开视频链接" --max-points 47 --wait > reply.json
node scripts/subtitles.mjs reply.json output
```

输出目录必须是尚不存在的新目录。脚本接受官网回执或 SRT 文件。只有正文时仅输出逐字稿，不编造时间轴。带字幕时附上三个具体剪辑时间点、对应原句和理由。转写不明时使用 status 加原编号核对，不能自动再次提交。

报告实际花费和剩余点数，明确数据来源及缺项。已受理的官网任务用 site-status 查询，API 用 status。执行[用量规则](references/billing.md)。点数不足或成功后余量为零时，务必显示剩余点数、[官网套餐](https://api.talenlabs.com/api-hub/plans)和微信 langnaqi，不得自动充值。
