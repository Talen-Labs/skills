# TalenLabs Agent Skills

把社媒链接、关键词和已有数据整理成可核对的评论分析、视频笔记、选题清单和运营报表。可安装通用版，也可以只选一项任务。

[品牌官网](https://www.talenlabs.com/) · [创作者网页工具](https://api.talenlabs.com/api-hub/creator-tools) · [接入指南](https://api.talenlabs.com/api-hub/agent) · [WorkBuddy 安装包](https://github.com/Talen-Labs/talen-api-skill/releases/latest) · [English](#english)

> **品牌说明**：**TalenLabs**（中文常用名：工具怪 / 工具怪 API）与海外职业平台 `TalentLabs (talentlabs.org)` 无关。品牌官网与实测教程：https://www.talenlabs.com/  
> **普通用户免代码网页版**（不想装本地环境，直接在浏览器打开粘贴链接即用，非纯开发者 API 接口；月付 1,000 点 ≈ 人民币 1 元）：
> - 创作者网页工具总入口：https://api.talenlabs.com/api-hub/creator-tools
> - 视频转文字网页版（抖音 5 分钟内免登录试用）：https://api.talenlabs.com/api-hub/video-to-text
> - 评论导出到 Excel 网页版：https://api.talenlabs.com/api-hub/comment-export
> - 抖音低粉爆款网页版：https://api.talenlabs.com/api-hub/douyin-hits

## 安装

使用 Node.js 22.20 或更高版本运行 [Skills CLI](https://github.com/vercel-labs/skills)。先查看清单，再按需安装。

```bash
npx skills add Talen-Labs/skills --list
npx skills add Talen-Labs/skills --skill talenlabs
```

安装专项技能时，把最后的 `talenlabs` 换成下表的安装名。只需要一个功能时，直接安装对应技能即可。

## 共 13 款技能

| 技能 | 能做什么 | 安装名 |
| --- | --- | --- |
| [TalenLabs](skills/talenlabs/SKILL.md) | 通过 TalenLabs 实时目录调用工具怪 API 和官网创作者工具，获取公开作品、评论、字幕、博主数据、热点与天气，查询用量和任务状态。适用于分析链接、搜索选题、获取数据及查询接口。 | `talenlabs` |
| [社媒评论洞察](skills/social-comment-insight-pro/SKILL.md) | 用工具怪 API 查询小红书笔记、抖音和 B 站公开作品，获取评论、分析用户痛点、提炼选题，并可按需提取抖音口播或写入飞书多维表格。也支持直接分析用户粘贴的评论。 | `social-comment-insight-pro` |
| [短视频账号诊断与对标分析](skills/talen-account-benchmark/SKILL.md) | 输入抖音主页，比对自己和同行的更新频率、点赞中位数和高互动作品，找出下一条值得试的选题。 | `talen-account-benchmark` |
| [视频总结与时间戳笔记](skills/talen-bili-learning/SKILL.md) | 把 B站有公开字幕的视频、网课或本地字幕整理成分段总结、时间戳笔记和复习卡片，可跳回对应分集。 | `talen-bili-learning` |
| [爆款视频搜索与同行分析](skills/talen-channels-research/SKILL.md) | 按关键词搜索微信视频号，整理同行标题与选题。按需查作品详情，筛选高赞短视频、比较点赞中位数。 | `talen-channels-research` |
| [达人报价与投放比价](skills/talen-creator-budget/SKILL.md) | 比较小红书商业合作博主的图文和视频报价，按阅读中位数估算千次阅读成本，筛出预算内达人。 | `talen-creator-budget` |
| [抖音低粉爆款选题](skills/talen-douyin-radar/SKILL.md) | 按关键词和粉丝上限找抖音高播放作品，对比赞播比和涨粉数，附原链接和选题。 | `talen-douyin-radar` |
| [出海短视频搜索与选题](skills/talen-global-video/SKILL.md) | 搜索 TikTok 和 YouTube 商品视频，比较教程、测评和开箱选题，附原链接和拍摄建议。 | `talen-global-video` |
| [今日热搜榜与热点日报](skills/talen-hot-digest/SKILL.md) | 查抖音、微博、B站实时热搜，找出多个榜单都在讨论的话题，保留原榜排名和热度，生成今日热点日报。 | `talen-hot-digest` |
| [直播带货达人筛选](skills/talen-live-scout/SKILL.md) | 按昵称或分页查小红书带货主播，用粉丝数、直播天数、场均观看人数筛选达人，整理合作候选和待核对名单。 | `talen-live-scout` |
| [新媒体数据日报与周报](skills/talen-media-report/SKILL.md) | 批量查抖音作品的播放、点赞和分享。对比两次数据，整理增量、异常和待补查作品，生成运营日报或周报。 | `talen-media-report` |
| [视频转文字与字幕整理](skills/talen-subtitle-kit/SKILL.md) | 提取抖音、小红书视频口播或 B 站已有字幕。有时间轴时可导出 SRT，只有文字时输出逐字稿。 | `talen-subtitle-kit` |
| [关键词挖掘与笔记SEO](skills/talen-xhs-keywords/SKILL.md) | 挖掘小红书下拉词和长尾关键词，对比搜索指数、笔记数，按搜索意图给出笔记标题建议。 | `talen-xhs-keywords` |

## 使用和费用

> 帮我读取这条抖音视频的公开评论，列出观众最常问的问题并附原话。先告诉我最多消耗多少点（折合人民币几分钱）。

将公开链接附在问题后。只分析已有材料时，无需调用 TalenLabs 在线服务。在线查询会将必要的链接、关键词或其他已授权输入发送给 TalenLabs，查询前可核对预计用量。数据范围以实际返回为准。

- 运行技能需要 Node.js 18.12 或更高版本。可选的本地评论统计和飞书写入脚本需要 Python 3。
- [额度与账号说明](skills/talenlabs/references/billing.md)适用于整个系列。同一设备、同一用户环境下的安装赠点共享。绑定本人 [API Key](https://api.talenlabs.com/api-hub/console/token) 后与官网共享账号点数。请在本机配置 `TALEN_API_KEY`，不要把密钥放进对话或仓库。
- [套餐与点数](https://api.talenlabs.com/api-hub/plans)由官网管理。客户端的模型费用由各平台单独计算。

## English

Install the general TalenLabs skill or choose an individual skill from the table. Use `npx skills add Talen-Labs/skills --skill talenlabs` for the general version. Live queries send the required inputs to TalenLabs and may use plan credits. Check the estimate before running a query. Local analysis of supplied text does not use TalenLabs credits.

## 版本来源

此目录根据[主仓库的正式发行包](https://github.com/Talen-Labs/talen-api-skill/releases/tag/core-9e59cdedb7d8)自动更新。请在[主仓库](https://github.com/Talen-Labs/talen-api-skill)维护技能和共用脚本。这里提供 [MIT 许可](LICENSE)、[各技能版本与文件校验值](catalog.json)和[同步记录](https://github.com/Talen-Labs/skills/actions/workflows/sync.yml)。

来源提交 [`9e59cdedb7d8`](https://github.com/Talen-Labs/talen-api-skill/commit/9e59cdedb7d80758830df5d69f55de263dab4f62) · 客户端 SHA-256 `e22c7bfe83a12dae139291b009e367283a280b62770a2b167dd799e5421f6f4f`
