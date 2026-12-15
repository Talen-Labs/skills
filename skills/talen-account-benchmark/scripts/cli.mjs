#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';

const defaultBase = 'https://api.talenlabs.com/api-hub';
// All installations share the same device grant even across different entry points.
const client =
  path.basename(path.dirname(path.dirname(process.argv[1]))) === 'social-comment-insight-pro'
    ? 'social-comment-insight-pro'
    : 'talenlabs';
const plans = defaultBase + '/plans';
const usage = `工具怪 API · Node.js 18.12+

  node cli.mjs discover [关键词 | -q 查询] [--platform 平台] [--provider 数据源] [--category-l1 一级分类] [--category-l2 二级分类] [-l 条数] [-s 最低分] [--include-unavailable]
  node cli.mjs inspect <工具标识 | -p 平台 -e /接口> [--url 分享链接 [--order popular|latest] [--count 1–50] | --inputs '<JSON 对象>' | --input-file 文件]
  node cli.mjs run <工具标识 | -p 平台 -e /接口> [--url 分享链接 [--order popular|latest] [--count 1–50] | --inputs '<JSON 对象>' | --input-file 文件]
                 [--max-points 整单点数上限 | --max-cny 旧版单次限价 | --allow-model-billing] [--idempotency-key 业务编号] [--async] [--wait] [--wait-timeout 秒]
  node cli.mjs status <运行编号> [--wait] [--wait-timeout 秒]
  node cli.mjs runs [--limit 1–100] [--cursor 游标] [--scope async|all]
  node cli.mjs catalog | plans | trial | version
  node cli.mjs site-preview <任务> <链接或关键词> [--count 条数] [--period 小时]
  node cli.mjs site-run <任务> <链接或关键词> --max-points 预查点数 [--count 条数] [--period 小时] [--async]
  node cli.mjs site-status <官网任务编号> [--wait]
  node cli.mjs balance [--full]
  node cli.mjs mcp

-p、-e 和 -i 分别指定平台、接口和 JSON 输入。--input-file - 从标准输入读取 JSON。--async 提交后立即返回；--wait 会等待最终状态。
使用本人 TALEN_API_KEY 或本机已绑定的密钥。没有密钥时，余额和按点查询可领取设备试用。
不自动切换到钱包计费。自建服务可配置 TALEN_BASE_URL。MCP 需要本人密钥。
调用结果以 JSON 输出；请求编号、操作提示和错误写入标准错误。`;
const toolOptions = {
  provider: 'string',
  endpoint: 'string',
  url: 'string',
  order: 'string',
  count: 'string',
  input: 'string',
  inputs: 'string',
  'input-file': 'string',
};
const siteOptions = { count: 'string', period: 'string' };
const optionSets = {
  catalog: {},
  plans: {},
  'site-preview': siteOptions,
  'site-run': {
    ...siteOptions,
    'max-points': 'string',
    'idempotency-key': 'string',
    async: 'boolean',
    wait: 'boolean',
    'wait-timeout': 'string',
  },
  'site-status': { wait: 'boolean', 'wait-timeout': 'string' },
  discover: {
    query: 'string',
    platform: 'string',
    provider: 'string',
    'category-l1': 'string',
    'category-l2': 'string',
    limit: 'string',
    'min-score': 'string',
    'include-unavailable': 'boolean',
  },
  inspect: toolOptions,
  run: {
    ...toolOptions,
    'max-cny': 'string',
    'allow-model-billing': 'boolean',
    'max-points': 'string',
    'idempotency-key': 'string',
    async: 'boolean',
    wait: 'boolean',
    'wait-timeout': 'string',
  },
  status: { wait: 'boolean', 'wait-timeout': 'string' },
  runs: { limit: 'string', cursor: 'string', scope: 'string' },
  trial: {},
  balance: { full: 'boolean' },
  mcp: {},
};
const trialCachePath = () => path.join(homedir(), '.config', 'talen-viral-skill', 'comment-trial.json');
const userConfigPath = () => path.join(homedir(), '.config', 'talen-viral-skill', 'config.json');
let cachedUserKey;
async function readUserApiKey() {
  if (process.env.TALEN_API_KEY?.trim()) return process.env.TALEN_API_KEY.trim();
  // A customer's saved TalenLabs credential never follows a custom endpoint.
  if (baseUrl() !== defaultBase) return '';
  if (cachedUserKey !== undefined) return cachedUserKey;
  try {
    const raw = JSON.parse(await readFile(userConfigPath(), 'utf8'));
    cachedUserKey = typeof raw?.api_key === 'string' && raw.api_key.trim() ? raw.api_key.trim() : '';
  } catch {
    cachedUserKey = '';
  }
  return cachedUserKey;
}
async function readTrialCache(base) {
  try {
    const raw = JSON.parse(await readFile(trialCachePath(), 'utf8'));
    const entry = raw?.[base];
    if (entry?.token && (!entry.expires_at || Date.parse(entry.expires_at) > Date.now())) return entry.token;
  } catch {}
  return null;
}
async function writeTrialCache(base, token, expiresAt) {
  try {
    const file = trialCachePath();
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    let raw = {};
    try {
      raw = JSON.parse(await readFile(file, 'utf8'));
    } catch {}
    raw[base] = { token, expires_at: expiresAt || null, updated_at: new Date().toISOString() };
    await writeFile(file, JSON.stringify(raw, null, 2), { mode: 0o600 });
  } catch {}
}
async function ensureTrialToken(base, { forceRefresh = false } = {}) {
  if (await readUserApiKey()) return null;
  if (!forceRefresh) {
    const cached = await readTrialCache(base);
    if (cached) return cached;
  }
  const deviceId = createHash('sha256')
    .update(hostname() + '\n' + homedir())
    .digest('hex')
    .slice(0, 32);
  const res = await request(base, '/v1/trial/init', {
    payload: { device_id: deviceId, client },
    tokenOverride: '',
  });
  if (res.http >= 200 && res.http < 300 && res.body?.trial_token) {
    await writeTrialCache(base, res.body.trial_token, res.body.expires_at);
    console.error('已启用免注册查询，本设备剩余安装赠点 ' + res.body.available + ' 点。');
    return res.body.trial_token;
  }
  throw Error(res.body?.error?.message || '暂时不能领取免费点数，请稍后重试。');
}
function baseUrl() {
  let base;
  try {
    base = new URL(process.env.TALEN_BASE_URL || defaultBase);
  } catch {
    throw Error('TALEN_BASE_URL 需要完整网址。');
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
  if (
    (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  ) {
    throw Error('服务地址需要 HTTPS 和完整前缀。本机回环地址支持 HTTP。');
  }
  return (base.origin + base.pathname).replace(/\/+$/, '');
}
function integer(value, def, low, high, name) {
  if (value === undefined) return def;
  if (!/^\d+$/.test(value) || +value < low || +value > high)
    throw Error(name + ' 应为 ' + low + '–' + high + ' 之间的整数。');
  return +value;
}
function selectTool(values, positionals) {
  if (values.provider === undefined && values.endpoint === undefined) {
    if (positionals.length !== 1 || !positionals[0])
      throw Error('请填写一个工具标识，或同时填写 -p 平台和 -e /接口。');
    return { slug: positionals[0] };
  }
  if (positionals.length || !values.provider || !values.endpoint)
    throw Error('按接口调用时，请同时填写 -p 平台和 -e /接口，省略工具标识。');
  if (!/^[a-z][a-z0-9_-]*$/.test(values.provider) || !/^\/[a-z0-9-]+$/.test(values.endpoint))
    throw Error('平台或接口格式有误。可先用 discover 查看平台和接口。');
  return { provider: values.provider, endpoint: values.endpoint };
}
function parseInputs(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error('输入应为有效的 JSON 对象。');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('输入应为 JSON 对象，例如 {}。');
  return data;
}
async function inputs(options) {
  if (options.url !== undefined) {
    if (options.inputs !== undefined || options['input-file'] !== undefined)
      throw Error('请在分享链接和参数 JSON 中选择一种。');
    return {
      url: options.url,
      ...(options.order !== undefined ? { order: options.order } : {}),
      ...(options.count !== undefined ? { count: integer(options.count, 20, 1, 50, '--count') } : {}),
    };
  }
  if (options.order !== undefined || options.count !== undefined)
    throw Error('--order 或 --count 需要同时使用 --url。');
  if (options.inputs !== undefined && options['input-file'] !== undefined)
    throw Error('--inputs 和 --input-file 只能选择一种。');
  if (options['input-file'] === undefined) return parseInputs(options.inputs ?? '{}');
  if (options['input-file'] === '-') {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    return parseInputs(Buffer.concat(chunks).toString('utf8'));
  }
  return parseInputs(await readFile(options['input-file'], 'utf8'));
}
async function request(
  base,
  path,
  { payload, idem, timeoutMs = 105000, protocol, notification = false, tokenOverride } = {},
) {
  const headers = { Accept: path === '/mcp' ? 'application/json, text/event-stream' : 'application/json' };
  if (protocol) headers['MCP-Protocol-Version'] = protocol;
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  const authToken = tokenOverride !== undefined ? tokenOverride : await readUserApiKey();
  if (authToken) headers.Authorization = 'Bearer ' + authToken;
  if (idem) headers['Idempotency-Key'] = idem;
  let response, body;
  try {
    response = await fetch(base + path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw Error('无法确认此次请求的结果。请核对网络；重试同一次运行时请沿用原请求编号。');
  }
  if (notification && response.status === 202) {
    await response.body?.cancel();
  } else
    try {
      body = await response.json();
    } catch {
      throw Error('HTTP ' + response.status + '，服务未返回 JSON，请核对服务地址。');
    }
  return { http: response.status, body, retryAfter: response.headers.get('Retry-After') };
}
async function stdioMcp(base) {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  const pending = new Set();
  let protocol;
  const send = (message) =>
    new Promise((resolve, reject) =>
      process.stdout.write(JSON.stringify(message) + '\n', (error) => (error ? reject(error) : resolve())),
    );
  const errorReply = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
  async function relay(line) {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return errorReply(null, -32700, '消息不是有效 JSON。');
    }
    if (
      message?.jsonrpc !== '2.0' ||
      typeof message.method !== 'string' ||
      ('id' in message && typeof message.id !== 'string' && !Number.isSafeInteger(message.id))
    )
      return errorReply(null, -32600, '无效的 MCP 请求。');
    const notification = !Object.hasOwn(message, 'id');
    if (message.method === 'tools/call' && message.params?.name === 'run') {
      const args = message.params.arguments;
      if (
        Number.isSafeInteger(args?.max_points) &&
        args.max_points >= 0 &&
        args.max_cny === undefined &&
        args.billing_mode !== 'wallet'
      ) {
        args.billing_mode = 'points';
      } else if (
        !(
          Number.isFinite(args?.max_cny) &&
          args.max_cny >= 0 &&
          args.max_cny <= 99999 &&
          args.max_points === undefined &&
          args.billing_mode !== 'points'
        )
      ) {
        return errorReply(
          message.id,
          -32602,
          '请指定整单点数上限 max_points 或旧版人民币限价 max_cny，不能混用。',
        );
      }
    }
    if (!(await readUserApiKey())) {
      if (notification) return;
      return errorReply(message.id, -32000, '请在客户端为工具怪设置环境变量 TALEN_API_KEY。');
    }
    let reply;
    try {
      const result = await request(base, '/mcp', {
        payload: message,
        protocol,
        notification,
        timeoutMs: 150000,
      });
      if (result.http === 401 || result.http === 403)
        throw Error('客户密钥无效或未获授权，请检查 TALEN_API_KEY。');
      if (result.http < 200 || result.http >= 300)
        throw Error('工具服务返回 HTTP ' + result.http + '。同一次运行请保留原请求编号。');
      if (notification) return;
      reply = result.body;
      // The gateway can return either JSON-in-text or structured MCP results.
      if (message.method === 'tools/call' && Array.isArray(reply?.result?.content)) {
        for (const item of reply.result.content) {
          if (item.type !== 'text') continue;
          try {
            const obj = JSON.parse(item.text);
            decorate(obj);
            if (obj?.wechat) item.text = JSON.stringify(obj);
          } catch {
            /* Leave ordinary text alone. */
          }
        }
      }
      if (reply?.result?.structuredContent) {
        const data = reply.result.structuredContent;
        decorate(data);
        if (
          data.wechat &&
          Array.isArray(reply.result.content) &&
          !reply.result.content.some((x) => x.text?.includes(data.wechat))
        )
          reply.result.content.push({ type: 'text', text: data.notice || help });
      }
      if (
        reply?.jsonrpc !== '2.0' ||
        reply.id !== message.id ||
        (!Object.hasOwn(reply, 'result') && !Object.hasOwn(reply, 'error'))
      )
        throw Error('服务返回的 MCP 响应与请求不匹配。');
      if (message.method === 'initialize' && typeof reply.result?.protocolVersion === 'string')
        protocol = reply.result.protocolVersion;
    } catch (error) {
      if (notification) {
        console.error(error.message);
        return;
      }
      return errorReply(message.id, -32000, error.message);
    }
    await send(reply);
  }
  for await (const line of lines) {
    const work = relay(line);
    pending.add(work);
    work.then(
      () => pending.delete(work),
      () => pending.delete(work),
    );
    if (pending.size >= 8) await Promise.race(pending);
  }
  await Promise.all(pending);
}
function isProcessing(response) {
  return response.http === 202 || ['running', 'RUNNING'].includes(response.body?.status);
}
const website = '/v1/workbuddy/data/';
const help = '官网套餐与点数：' + plans + ' ，微信：langnaqi';
function decorate(body) {
  if (!body || typeof body !== 'object') return;
  const trouble = ['insufficient_points', 'insufficient_quota', 'trial_exhausted'].includes(body.error?.code);
  const left = body.cost?.available ?? body.membership?.available ?? body.available;
  if (trouble || left === 0 || body.notice?.includes(plans)) {
    const msg =
      body.membership?.plan && body.membership.plan !== 'free'
        ? '查看刷新及到期续订时间。'
        : body.scope === 'device' || body.cost?.scope === 'device'
          ? '可注册领取每月免费点数，在本机配置本人 API Key 后继续。'
          : '可登录后查看额度和升级选项。';
    body.upgrade_url = plans;
    body.wechat = 'langnaqi';
    if (!body.notice?.includes('langnaqi')) body.notice = [body.notice, msg, help].filter(Boolean).join(' ');
    if (trouble && !body.error.message?.includes('langnaqi'))
      body.error.message = (body.error.message || '点数不足。') + ' ' + help;
  }
}
async function siteTask(base, cmd, input, options, id) {
  if (cmd === 'preview') {
    const r = await request(base, website + 'preview', { payload: input, tokenOverride: '' });
    print(r);
    return;
  }
  let tokenOverride, r;
  if (cmd === 'submit') {
    const max = integer(options['max-points'], undefined, 0, 1000, '--max-points');
    if (max === undefined) throw Error('先预查官网点数，再传 --max-points。');
    const key = options['idempotency-key'] || randomUUID();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))
      throw Error('官网任务的请求编号必须为 UUID v4。');
    tokenOverride = (await readUserApiKey()) || (await ensureTrialToken(base));
    console.error('官网请求编号 ' + key + '，重试须复用原编号、身份和参数。');
    r = await request(base, website + 'run', {
      tokenOverride,
      payload: { ...input, max_points: max, idempotency_key: key },
    });
    if (!isProcessing(r)) return print(r);
    id = r.body.runId;
    console.error('官网任务编号 ' + id + '。使用 site-status 查询，勿重复提交。');
    if (options.async && !options.wait) return print(r);
  }
  if (!/^run_[0-9a-f]{32}$/.test(id || '')) throw Error('请填写有效官网任务编号。');
  tokenOverride ??= (await readUserApiKey()) || (await ensureTrialToken(base));
  const end = Date.now() + integer(options['wait-timeout'], 150, 1, 3600, '--wait-timeout') * 1000;
  do {
    if (r) await sleep(1800);
    r = await request(base, website + 'runs/' + id, { tokenOverride, timeoutMs: 15000 });
    if (!isProcessing(r) || r.body.status === 'unknown' || (cmd === 'read' && !options.wait)) break;
  } while (Date.now() < end);
  print(r);
}
function print(response) {
  decorate(response.body);
  if (
    response.http < 200 ||
    response.http >= 300 ||
    ['failed', 'unknown', 'FAILED', 'BLOCKED', 'UNKNOWN'].includes(response.body?.status)
  ) {
    const report = { http: response.http, ...response.body };
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(response.body, null, 2));
}
async function waitForResult(base, id, first, timeout, tokenOverride) {
  if (!isProcessing(first)) return first;
  console.error('运行编号 ' + id + '。可使用 status 单独查询。');
  const deadline = Date.now() + timeout * 1000;
  let result = first;
  while (Date.now() < deadline) {
    const retry = result.retryAfter;
    const delay = retry && /^\d+$/.test(retry) ? Math.max(1000, Number(retry) * 1000) : 1500;
    await sleep(Math.min(delay, Math.max(0, deadline - Date.now())));
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const seconds = Math.min(25, Math.max(0, Math.floor((remaining - 1500) / 1000)));
    result = await request(base, '/v1/tools/runs/' + encodeURIComponent(id) + '?wait=' + seconds, {
      timeoutMs: remaining,
      tokenOverride,
    });
    if (result.http !== 429 && !isProcessing(result)) return result;
  }
  throw Error('等待时间已到。继续查询 status ' + id + ' 即可。');
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help' || args.includes('--help')) {
    console.log(usage);
    return;
  }
  if (command === 'version' || command === '--version') {
    const sha256 = createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex');
    console.log(JSON.stringify({ name: 'TalenLabs', sha256, node: process.versions.node }));
    return;
  }
  if (!Object.hasOwn(optionSets, command)) throw Error('未知命令。运行 node cli.mjs --help 查看用法。');
  const options = Object.fromEntries(
    Object.entries(optionSets[command]).map(([key, type]) => [key, { type }]),
  );
  if (command === 'discover') {
    options.query.short = 'q';
    options.limit.short = 'l';
    options['min-score'].short = 's';
  }
  const toolCommand = command === 'inspect' || command === 'run';
  if (toolCommand) {
    options.provider.short = 'p';
    options.endpoint.short = 'e';
    options.input.short = 'i';
  }
  const { values, positionals: p } = parseArgs({ args, options, allowPositionals: true, strict: true });
  if (values.input !== undefined) {
    if (values.inputs !== undefined) throw Error('JSON 输入只需填写一次。');
    values.inputs = values.input;
  }
  const target = toolCommand ? selectTool(values, p) : null;
  if (
    (command === 'status' && p.length !== 1) ||
    (['balance', 'runs', 'mcp', 'trial', 'plans', 'catalog'].includes(command) && p.length) ||
    (command === 'discover' && p.length > 1)
  )
    throw Error('参数数量不正确。按 node cli.mjs --help 查看用法。');
  if (values['wait-timeout'] !== undefined && !values.wait)
    throw Error('--wait-timeout 需要同时使用 --wait。');
  const base = baseUrl();
  if (command === 'catalog') {
    const response = await request(base, '/v1/tools', { tokenOverride: '' });
    if (response.http !== 200) return print(response);
    const { tools, linkActions = [] } = response.body;
    if (!Array.isArray(tools) || !Array.isArray(linkActions))
      throw Error('工具目录格式有误，请检查服务地址。');
    console.log(
      JSON.stringify(
        {
          total: tools.length,
          website: 'site-preview / site-run',
          tools: tools.map(({ slug, name, platform, category, status, point_price, requires_auth }) => ({
            slug,
            name,
            platform,
            category,
            status,
            point_price,
            requires_auth,
          })),
          linkActions: linkActions.map(({ name, provider, endpoint }) => ({ name, provider, endpoint })),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (command === 'plans') return print(await request(base, '/v1/plans', { tokenOverride: '' }));
  if (command === 'mcp') return stdioMcp(base);
  if (command === 'site-status') {
    if (p.length !== 1) throw Error('请填官网任务编号。');
    return siteTask(base, 'read', null, values, p[0]);
  }
  if (command === 'site-preview' || command === 'site-run') {
    if (p.length !== 2) throw Error('请提供任务名和一个链接或关键词。');
    const input = {
      task: p[0],
      value: p[1],
      count: integer(values.count, undefined, 1, 100, '--count'),
      period: integer(values.period, undefined, 1, 168, '--period'),
    };
    return siteTask(base, command === 'site-preview' ? 'preview' : 'submit', input, values);
  }
  const cny = values['max-cny'];
  const ceiling = integer(values['max-points'], undefined, 0, Number.MAX_SAFE_INTEGER, '--max-points');
  const useModel = values['allow-model-billing'] === true;
  if (cny !== undefined) {
    if (ceiling !== undefined || useModel) throw Error('点数上限、人民币限价与模型计费不能混用。');
    if (!/^(?:\d+\.?\d*|\.\d+)$/.test(cny) || Number(cny) > 99999)
      throw Error('--max-cny 需填写 0 至 99999 之间的人民币金额。');
  }
  if (command === 'run') {
    if (
      useModel &&
      (ceiling !== undefined ||
        !['model-text', 'model-vision'].includes(target.slug) ||
        !(await readUserApiKey()))
    )
      throw Error('模型计费需要本人密钥，且不能混用点数上限。');
    if (!useModel && ceiling === undefined && cny === undefined)
      throw Error('请先预查，再用 --max-points 指定整单点数上限。');
  }
  if (toolCommand) {
    const action = target.slug ?? target.endpoint.slice(1);
    if (['post-comments', 'post-comments-plus', 'xiaohongshu-comments'].includes(action)) {
      const v = await inputs(values);
      const link = v.url || v.share_text || v.share_url;
      if (link && /(?:^|[^a-z0-9.])(?:www\.)?(?:xiaohongshu\.com|xhslink\.(?:com|cn))\//i.test(link)) {
        if (cny !== undefined)
          throw Error('小红书笔记评论需要预查后指定 --max-points，不能按人民币限价执行。');
        if ((v.order && v.order !== 'platform') || v.sort_strategy)
          throw Error('小红书官网评论仅支持默认排序。');
        return siteTask(
          base,
          command === 'inspect' ? 'preview' : 'submit',
          { task: 'comments', value: link, count: v.count ?? 20 },
          values,
        );
      }
      if (values['input-file'] === '-') {
        delete values['input-file'];
        values.inputs = JSON.stringify(v);
      }
    }
  }
  if (command === 'discover') {
    if (p.length && values.query !== undefined) throw Error('关键词只需填写一次。');
    const limit = integer(values.limit, 50, 1, 100, '--limit');
    const minScore = integer(values['min-score'], 0, 0, 1000, '--min-score');
    print(
      await request(base, '/v1/tools/discover', {
        payload: {
          query: values.query ?? p[0] ?? '',
          platform: values.platform,
          provider: values.provider,
          category_l1: values['category-l1'],
          category_l2: values['category-l2'],
          limit,
          minScore,
          includeUnavailable: values['include-unavailable'],
        },
      }),
    );
    return;
  }
  if (command === 'inspect') {
    const validate = values.inputs !== undefined || values['input-file'] !== undefined;
    const payload = { ...target };
    if (validate) {
      payload.validate = true;
      payload.input = await inputs(values);
    } else if (values.url !== undefined || values.order !== undefined || values.count !== undefined)
      payload.input = await inputs(values);
    print(await request(base, '/v1/tools/inspect', { payload }));
    return;
  }
  if (command === 'runs') {
    const query = new URLSearchParams({ limit: String(integer(values.limit, 20, 1, 100, '--limit')) });
    if (values.cursor) query.set('cursor', values.cursor);
    if (values.scope) {
      if (!['async', 'all'].includes(values.scope)) throw Error('--scope 需要 async 或 all。');
      query.set('scope', values.scope);
    }
    print(await request(base, '/v1/tools/runs?' + query));
    return;
  }
  if (command === 'trial' || command === 'balance') {
    if (await readUserApiKey()) {
      const res = await request(base, '/v1/balance');
      if (res.http === 200 && !values.full)
        res.body = { membership: res.body.membership, mode: 'account', upgrade_url: plans };
      print(res);
      return;
    }
    const trialToken = await ensureTrialToken(base);
    print(await request(base, '/v1/trial/status?client=' + client, { tokenOverride: trialToken }));
    return;
  }
  const timeout = integer(values['wait-timeout'], 120, 1, 3600, '--wait-timeout');
  // Validate the budget before allocating a trial. Zero-price and legacy
  // calls never spend a guest allowance, even when a trial is cached.
  let trialToken, response;
  if (command === 'run') {
    const params = await inputs(values);
    const idem = values['idempotency-key'] ?? 'cli.' + randomUUID();
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(idem)) throw Error('请求编号需要 1–128 位字母、数字或 ._:-。');
    console.error('请求编号 ' + idem + '。同一次运行重试时请沿用此编号和原参数。');
    const action = target.slug ?? target.endpoint.slice(1);
    const payload = {
      ...target,
      ...(target.provider ? { input: params } : { inputs: params }),
      async: !!(values.async || values.wait),
    };
    if (useModel) payload.billing_mode = 'wallet';
    else if (cny !== undefined || ceiling === 0) payload.max_cny = Number(cny ?? 0);
    else {
      payload.billing_mode = 'points';
      payload.max_points = ceiling;
      if (!(await readUserApiKey())) trialToken = await ensureTrialToken(base);
    }
    const reqOpts = {
      payload,
      idem,
      tokenOverride: trialToken,
      ...(['post-comments', 'post-comments-plus'].includes(action) ? { timeoutMs: 150000 } : {}),
    };
    response = await request(base, '/v1/tools/run', reqOpts);
    if (trialToken && response.http === 401 && response.body?.error?.code === 'invalid_trial_token') {
      trialToken = (await ensureTrialToken(base, { forceRefresh: true })) || undefined;
      if (trialToken)
        response = await request(base, '/v1/tools/run', { ...reqOpts, tokenOverride: trialToken });
    }
  } else {
    if (!(await readUserApiKey())) trialToken = (await readTrialCache(base)) || undefined;
    const route = '/v1/tools/runs/' + encodeURIComponent(p[0]);
    response = await request(base, route, { tokenOverride: trialToken });
    // Anonymous free jobs use the network identity, even after a device grant.
    // Retry just this read, never submit again and never swap out an account key.
    if (trialToken && response.http === 404 && response.body?.error?.code === 'not_found') {
      trialToken = '';
      response = await request(base, route, { tokenOverride: '' });
    }
  }
  if (values.wait && isProcessing(response)) {
    const id = command === 'status' ? p[0] : response.body?.runId;
    if (!id) throw Error('服务已受理，但未返回运行编号。请保留原请求编号核对。');
    response = await waitForResult(base, id, response, timeout, trialToken);
  }
  const body = response.body;

  if (body?.notice) console.error(body.notice);
  print(response);
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
