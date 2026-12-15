# 从用户的问题选择工具

以下名称是定位候选的线索。使用当天的 `discover` 和 `inspect` 确认开放状态、参数、收费和输出。示例命令在 Skill 安装目录执行。

| 用户想得到什么 | 怎么选 |
| --- | --- |
| 「杭州现在多少度」「明早会下雨吗」 | 用 `weather-current`。当前天气用 `mode=current`；预报用 `mode=forecast`，按目的地当地时间挑选返回的时段。地点重名先用 `weather-location` 查国家、地区和坐标，再把对应经纬度传给天气接口。按返回要求注明 OpenWeather 来源。 |
| 「这条 B 站视频是谁发的、多少播放」「读一下这条 X 帖子」 | 分别检查 `bilibili-public-video`、`x-public-post`，参数 `url`。这两个详情工具在原人民币模式下可匿名、限频、零元使用。点数模式需重新核对报价和身份。B 站视频详情含标题、简介和互动数据；X 可返回帖子正文。B 站简介和口播字幕属于不同字段。 |
| 「这段视频讲了什么」「提取原话」 | 用「字幕」或「文案」加平台检索，检查 `bilibili-video-subtitle` 或 `douyin-video-transcript` 等。核实是否有可读字幕、时长和语种限制。长视频先看[文案提取与长视频计费](transcription.md)，按整条视频询价。查询前有资料不全时，可返回已取得的标题或简介并标明范围。 |
| 「这条作品的评论在讨论啥」「作者还发过什么」 | 在[完整工具目录](https://api.talenlabs.com/api-hub/v1/tools)的 `linkActions` 找支持来源的操作。小红书笔记评论用[官网任务](website.md)的 `site-preview comments` 和 `site-run comments`。其他平台评论可用 `social /post-comments`；视频号可查 `/post-comments-plus`。读作品详情看 `/post-detail` 或 `/post-columns`。作者资料查 `/user-profile`，作者作品列表查 `/user-posts`。明确收集范围、排序和实际返回条数。 |
| 「某平台现在什么内容热门」「搜某个主题」 | 热门榜、热搜词、关键词搜作品、作者作品列表各自输出不同。用「热门」「热搜」「搜索」等短词和平台筛选。要 B 站热门视频时可检查 `bilibili-public-popular`，要匹配指定关键词时检查 `bilibili-search`。 |
| 「把文件里的声音调大」「用指定模型处理图片」 | 按「音量」「图片理解」等实际动作查找。有些媒体工具只接受可直接下载的媒体 URL，社媒分享页不能当文件输入。核对单价单位、时长、模型及结果有效期。模型工具的 `conditional` 和空价格须结合可用模型及计价说明判断。开发者明确要求模型原生调用时，走[接入协议](protocols.md)。 |
| 「有哪些免费工具」「看我的余额」「刚才那个任务完成了吗」 | 完整列表用 `catalog`，按用途和报价筛选用 `discover` 加 `inspect`。账户余额用 `balance`，任务进度用 `status <runId>`。使用同一个客户身份查询历史任务；按 `runs` 查已有任务可找回运行编号。 |

### 地名输入

```sh
node scripts/cli.mjs discover 天气 --platform OpenWeather
node scripts/cli.mjs inspect weather-current --inputs '{"place":"杭州","country":"CN","mode":"forecast"}'
node scripts/cli.mjs run weather-current --inputs '{"place":"杭州","country":"CN","mode":"forecast"}' --max-cny 0 --wait
```

以上零元示例仅用于确认没有点数扣费的人民币模式。这里用目录返回的 `slug`。当前天气服务标明 `requires_auth: true`，需要配置客户 Key，日额度以接口说明为准。预报只能回答返回时间范围内的问题。遇到地名解析失败或天气源暂不可用，先检查原任务的终态。若地点已能确定，可使用实际查得的经纬度查询；仍失败时说明天气源暂不可用。

### 作品链接输入

```sh
node scripts/cli.mjs inspect bilibili-public-video --inputs '{"url":"https://www.bilibili.com/video/BV17x411w7KC"}'
node scripts/cli.mjs run bilibili-public-video --url 'https://www.bilibili.com/video/BV17x411w7KC' --max-cny 0 --wait
```

对于其他社媒链接，不同动作和平台接受的字段不同。下面只检查抖音作品的评论接口匹配以及报价。抖音此接口目前使用平台默认顺序，其他平台可用的排序见 `comment_orders`。

```sh
node scripts/cli.mjs inspect -p social -e /post-comments --inputs '{"url":"https://www.douyin.com/video/7534641277405531446","count":20}'
```

统一链接接口可返回 `matched.slug`、`matched.inputs`、参数校验与匹配后的价格。通过校验后，可用同一 `provider`、`endpoint` 和原始参数运行，保留统一接口的排序、条数和分页行为。如果改走底层工具，则重新检查该工具的参数。例如直接调用 `douyin-work` 的字段是 `share_url`，直接调用 `douyin-comments` 需要 `aweme_id`。长数字 ID 保留为字符串。如果一个链接只是短链或主页，且本次检查无法定位目标，按服务返回的说明补足作品链接或作者标识。

### 当前目录没有直接命中时

用 `discover --include-unavailable` 区分搜索词不匹配、待开放和固定演示。可按新的分类、平台名或功能短词再查，选出实际匹配的 `slug` 后照常 `inspect`。只有现成接口能做到部分目标时，先说明能取得的字段。比如只有播放数和评论总数，不能据此总结评论原话。[实时工具目录](https://api.talenlabs.com/api-hub/v1/tools)
