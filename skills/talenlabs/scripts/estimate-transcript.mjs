/** Offline point estimate only. No network, credentials, reservation or charge. */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const SCALE = 1_000_000n;

function whole(value, label, positive = false) {
  if (!/^[0-9]{1,15}$/.test(String(value)) || (positive && BigInt(value) === 0n)) {
    throw new Error(label + (positive ? '须为正整数' : '须为非负整数') + '，最多 15 位。');
  }
  return BigInt(value);
}

function unit(value, label) {
  if (!/^[0-9]{1,15}(?:\.[0-9]{1,6})?$/.test(String(value))) {
    throw new Error(label + '须为非负点数，最多保留 6 位小数。报价未知时不能填 0。');
  }
  const [integer, fraction = ''] = String(value).split('.');
  return BigInt(integer) * SCALE + BigInt(fraction.padEnd(6, '0'));
}

export function estimate({ seconds, setup, perSecond, extra, available }) {
  const duration = whole(seconds, '计费秒数', true);
  const total = unit(setup, '一次解析') + duration * unit(perSecond, '每秒报价') + unit(extra, '其他费用');
  const points = total === 0n ? 1n : (total + SCALE - 1n) / SCALE;
  if (points > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('估算点数过大，请重新核对整单报价。');
  const result = { estimateOnly: true, seconds: Number(duration), estimatedPoints: Number(points) };
  if (available !== undefined) {
    const balance = whole(available, '可用点数');
    result.availablePoints = Number(balance);
    result.shortfallPoints = balance < points ? Number(points - balance) : 0;
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      seconds: { type: 'string' }, setup: { type: 'string' }, 'per-second': { type: 'string' },
      extra: { type: 'string' }, available: { type: 'string' }, help: { type: 'boolean' }
    } });
    if (values.help) {
      console.log('仅供离线估算，不会提交、预留或扣点。\nnode scripts/estimate-transcript.mjs --seconds 计费秒数 --setup 一次解析点数 --per-second 每秒点数 --extra 其他点数 [--available 账号可用点数]');
    } else {
      console.log(JSON.stringify(estimate({ ...values, perSecond: values['per-second'] }), null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
