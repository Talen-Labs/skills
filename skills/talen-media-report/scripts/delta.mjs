import {readFileSync} from 'node:fs';

const metrics = {
  点赞: ['likes','digg_count','点赞数'],
  播放: ['plays','play_count','播放数'],
  分享: ['shares','share_count','分享数']
};
function count(n) {
  const v = typeof n === 'string' && /^\d+$/.test(n.trim()) ? Number(n) : n;
  return Number.isSafeInteger(v) && v >= 0 ? v : null;
}
function rows(obj) {
  if (!obj || typeof obj !== 'object' || obj.error || obj.success === false ||
      /^(failed|failure|pending|running|unknown|blocked|processing)$/i.test(obj.status)) return;
  if (Array.isArray(obj)) return obj;
  return ['statistics_list','rows','items','result','data','output','taskData'].map(k=>rows(obj[k])).find(Array.isArray);
}
function read(file) {
  const data = rows(JSON.parse(readFileSync(file,'utf8')));
  if (!data?.length) throw Error('未找到已完成的统计数据，请核对原回执。');
  const map = new Map();
  for (const line of data) {
    const raw = line?.aweme_id_str ?? line?.aweme_id ?? line?.id ?? line?.作品编号;
    const id = typeof raw === 'string' ? raw.trim() : Number.isSafeInteger(raw) ? String(raw) : '';
    if (!/^\d+$/.test(id)) throw Error('缺少精确作品编号，请用原始文本。');
    if (map.has(id)) throw Error('同一期有重复编号，请先确认采集时间。');
    const item = {};
    for (const [k,fields] of Object.entries(metrics)) {
      item[k]=count(fields.map(key=>line[key]).find(x=>x!=null));
    }
    map.set(id,item);
  }
  if (![...map.values()].some(x=>Object.values(x).some(v=>v!=null))) throw Error('没有可识别的互动指标。');
  return map;
}
const args = process.argv.slice(2);
if (args.length<1 || args.length>2) throw Error('传入一份快照，或按先旧后新传入两份。');
const current = read(args.at(-1));
const table = [...current].map(([编号,累计])=>({编号,累计}));
if (args.length===1) {
  console.log(JSON.stringify({口径:'仅累计，缺期初',作品:table},null,2));
} else {
  const before = read(args[0]);
  const matched = table.filter(r=>before.has(r.编号));
  const totals={};
  for (const k of Object.keys(metrics)) {
    const summary={可比数:0,净变化:null,减少数:0};
    for (const row of matched) {
      const old = before.get(row.编号)[k], now=row.累计[k];
      const change = old==null || now==null ? null : now-old;
      row.期初 = before.get(row.编号);
      (row.变化??={})[k] = change;
      if (change==null) continue;
      summary.可比数++;
      summary.净变化=(summary.净变化??0)+change;
      if (!Number.isSafeInteger(summary.净变化)) throw Error('合计超出安全精度。');
      if (change<0) summary.减少数++;
    }
    totals[k]=summary;
  }
  matched.sort((a,b)=>(b.变化.点赞??-Infinity)-(a.变化.点赞??-Infinity));
  console.log(JSON.stringify({指标:totals,同批:matched,首次出现:table.filter(r=>!before.has(r.编号)),
    本期未返回:[...before.keys()].filter(id=>!current.has(id))},null,2));
}
