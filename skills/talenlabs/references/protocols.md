# 接入协议与计费

服务根地址为 `https://api.talenlabs.com/api-hub`。下文的 REST 路径都相对于这个地址。请求和响应格式以线上接口定义为准。[OpenAPI](https://api.talenlabs.com/api-hub/openapi.json)

## MCP 客户端

远程连接选择 Streamable HTTP，地址为 `https://api.talenlabs.com/api-hub/mcp`。在客户端的凭据配置中设置 `Authorization: Bearer <客户 API Key>`，或使用受支持的 OAuth 登录。只接受 stdio 的客户端用 `node` 启动，两个参数分别为本 Skill 内 `scripts/cli.mjs` 的绝对路径和 `mcp`，并给该进程传入环境变量 `TALEN_API_KEY`。[MCP 接入与授权](https://api.talenlabs.com/api-hub/agent)

连接后通过客户端列出 MCP 工具。平台提供 `discover`、`inspect`、`run`、`get_run`、`list_runs` 和 `balance`。例如检查杭州实时天气参数时，给 `inspect` 传入下列对象。通过检查后，把同一份已验证参数交给 `run` 的 `inputs`，填写本次按次预算 `max_cny`。

```json
{"slug":"weather-current","input":{"place":"杭州","country":"CN","mode":"current"},"validate":true}
```

## 调用 REST 工具

- 在 `POST /v1/tools/discover` 搜索用途，用 `POST /v1/tools/inspect` 检查参数、状态和报价。两项都支持匿名请求。
- `POST /v1/tools/run` 按工具标识传 `slug` 与 `inputs`，按平台与接口传 `provider`、`endpoint` 与 `input`。请求头用 `Content-Type: application/json`。收费工具通过 `Authorization: Bearer <客户 API Key>` 鉴权。单次请求在 `Idempotency-Key` 头中发送唯一业务编号，重试原调用时复用编号、参数和限价。
- `max_cny` 是按次计费工具的单次人民币上限。它不能限制点数。点数调用用 `max_points` 或 CLI 的 `--max-points` 指定整单最高点数，不能和人民币限价同时使用。转写按[实际时长结算](transcription.md)。要求零费用时，选明示按次且报价为 0 的工具，传 `max_cny: 0`。按秒、按模型用量或金额未知时，先核对计价单位与用户预算。若无法保证用户给出的硬上限，停在报价说明。
- 查询进度用 `GET /v1/tools/runs/{runId}`，可加 `?wait=30`。使用原客户身份，匿名任务保持原网络出口。运行回执中的 `cost.status` 为 `pending` 时用原编号复查，已确认金额见 `cost.amount_cny`。账户余额通过带客户密钥的 `GET /v1/balance` 查询。

例如，通过 HTTP 客户端免费检查输入，无需设置客户密钥。

```sh
curl --silent --show-error --fail \
  -H 'Content-Type: application/json' \
  --data '{"slug":"weather-current","input":{"place":"杭州","country":"CN","mode":"current"},"validate":true}' \
  https://api.talenlabs.com/api-hub/v1/tools/inspect
```

## 选模型或调用聊天 API

用户明确要调用平台模型或为应用接入兼容聊天协议时，先使用客户密钥请求 `GET /v1/models`，从 `data[].id` 选择这把密钥可用的模型。`GET /v1/models/{model}` 可核对指定模型。列表为空时，向用户说明密钥当前可用范围。

原生聊天入口是 `POST /v1/chat/completions`，认证同上，正文包含 `model` 和 `messages`。示意请求中的模型 ID 需替换为上一步返回的 ID。

```json
{"model":"<当前密钥可用的模型 ID>","messages":[{"role":"user","content":"用一句话概括这段内容……"}],"stream":false}
```

原生聊天走模型自身的定价和额度规则，接口定义未提供 `max_cny`。`model-text` 和 `model-vision` 也可在工具目录按任务检索，使用前核对密钥的模型权限与所选模型价格。`price.amount: null` 表示没有固定单次报价，模型按实际用量结算。[模型广场](https://api.talenlabs.com/api-hub/pricing)

## 飞书字段捷径

用户问飞书多维表格能装哪个字段捷径时，通过 `GET /v1/feishu` 查目录，按 `billing`、`status` 与 `install_url` 说明使用方式。标为 `feishu` 的字段按飞书产品的开通条件使用。用户只想用 API 拿数据时，在通用工具目录另行确认对应能力的实际状态和价格。[支持平台与使用说明](https://api.talenlabs.com/check)
