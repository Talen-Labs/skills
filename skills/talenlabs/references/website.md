# 官网任务清单

用 `node scripts/cli.mjs site-preview 任务名 "输入"` 核价，再用 `site-run` 和完全相同的输入、选项及 `--max-points 报价` 提交。输入有空格时保留引号。URL 中无需自行添加参数。实际可用性以官网预查为准。

| 任务名 | 输入及选项 |
| --- | --- |
| comments | 公开作品链接。小红书、视频号、TikTok 仅支持 --count 20。抖音、B 站、快手、微博、YouTube、X 可选 20、50、100 |
| post | 公开作品链接，如小红书、抖音、B 站、视频号或 TikTok |
| creator | 作者主页或支持的作品链接。小红书商业合作博主可选 --count 8、16、20 |
| transcript | TikTok 公开视频。其他平台用 discover 搜索字幕或转写 |
| hits | 抖音关键词，可用 --period 1、24、72、168 指定小时数 |
| keyword | 小红书关键词 |
| fans、quote | 小红书商业合作博主主页或博主编号，分别查粉丝画像、报价 |

以下任务名需带 lookup: 前缀。

- `lookup:youtube-video` YouTube视频详情，填写视频 ID 或链接。

- `lookup:youtube-search` YouTube视频搜索，填写关键词。

- `lookup:youtube-captions` YouTube字幕提取，填写视频 ID 或链接，可在末尾加空格和语言代码。

- `lookup:youtube-channel-videos` YouTube频道作品，填写频道 ID 或频道链接。

- `lookup:kuaishou-video` 快手作品详情，填写作品分享链接。

- `lookup:kuaishou-profile` 快手作者资料，填写用户 ID 或主页链接。

- `lookup:kuaishou-user-videos` 快手作者作品，填写数字用户 ID。

- `lookup:weibo-search` 微博搜索，填写关键词。

- `lookup:weibo-post` 微博博文详情，填写数字微博 ID。

- `lookup:weibo-trending` 微博热搜榜，填写榜单。

- `lookup:x-user-posts` X账号帖子，填写账号名或主页链接。

- `lookup:tiktok-search` TikTok视频搜索，填写关键词。

- `lookup:tiktok-user-profile` TikTok作者资料，填写账号名或主页链接。

- `lookup:xiaohongshu-suggestions` 小红书搜索联想词，填写关键词。

- `lookup:xiaohongshu-comment-replies` 小红书评论回复，填写笔记 ID 和评论 ID，用空格隔开。
