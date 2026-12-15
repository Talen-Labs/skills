import { readFileSync } from 'node:fs';

const text = x => typeof x === 'string' ? x.trim() : Number.isSafeInteger(x) ? String(x) : '';
function views(x) {
  const s = text(x);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)) return null;
  const n = Number(s.replaceAll(',', ''));
  return Number.isSafeInteger(n) ? n : null;
}
const themes = [
  ['教程', /\b(how to|tutorial|guide|tips?|diy)\b|教程|步骤|怎么|技巧/iu],
  ['对比测评', /\b(review|reviews|vs|versus|test|comparison|compare)\b|对比|测评|评测|实测/iu],
  ['开箱', /\b(unboxing|unbox|haul)\b|开箱/iu],
  ['避坑', /\b(avoid|mistakes?|fails?|warning)\b|避坑|踩雷|误区|别买/iu],
  ['价格预算', /\b(cheap|budget|affordable|price|cost)\b|平价|价格|预算|性价比/iu],
];
function read(file, platform) {
  if (file === '-') return null;
  const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const rows = data?.rows ?? data;
  if (!Array.isArray(rows) || data.platform && data.platform.toLowerCase() !== platform.toLowerCase()) throw Error('请按 TikTok、YouTube 顺序传入各自的官网结果或作品数组。');
  const seen = new Set(), list = [];
  let duplicate = 0, skipped = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('每条作品须为对象。');
    const title = text(r.标题 ?? r.视频标题 ?? r.作品标题 ?? r.标题文案 ?? r.文案 ?? r.描述 ?? r.title ?? r.desc);
    const url = text(r.视频链接 ?? r.作品链接 ?? r.链接 ?? r.原链接 ?? r.url ?? r.video_url);
    const id = text(r.视频编号 ?? r.作品编号 ?? r.视频ID ?? r.作品ID ?? r.video_id ?? r.id);
    const keys = [id && 'id:'+id, url && 'url:'+url].filter(Boolean);
    if (!title) { skipped++; continue; }
    if (keys.some(k => seen.has(k))) { duplicate++; continue; }
    keys.forEach(k => seen.add(k));
    list.push({标题:title, 编号:id||null, 链接:/^https?:\/\//i.test(url)?url:null,
      作者:text(r.作者 ?? r.频道 ?? r.频道名称 ?? r.author ?? r.channel) || null,
      发布时间:text(r.发布时间 ?? r.发布日期 ?? r.published ?? r.date) || null,
      播放:views(r.播放量 ?? r.播放数 ?? r.播放次数 ?? r.观看次数 ?? r.浏览量 ?? r.播放 ?? r.views ?? r.view_count),
      标题线索:themes.filter(([,pattern]) => pattern.test(title.normalize('NFKC'))).map(([label]) => label)});
  }
  if (rows.length && !list.length) throw Error(platform+' 缺少可识别的标题，请先按说明映射字段。');
  list.sort((a,b) => (b.播放 ?? -1) - (a.播放 ?? -1));
  return {样本数:list.length, 重复:duplicate, 缺标题:skipped, 有播放数据:list.filter(r => r.播放 !== null).length, 作品:list};
}
try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args.every(s=>s==='-')) throw Error('用法 node scripts/topics.mjs tiktok.json youtube.json，仅查单平台时用 - 代替未查的文件。');
  const sources = {TikTok:read(args[0],'TikTok'), YouTube:read(args[1],'YouTube')};
  const matches = [];
  for (const [topic] of themes) {
    const entry = {角度:topic};
    for (const [key,src] of Object.entries(sources)) {
      const posts = src?.作品.filter(r => r.标题线索.includes(topic));
      entry[key] = posts ? {命中数:posts.length, 示例:posts[0]?.标题 ?? null} : null;
    }
    if (entry.TikTok?.命中数 || entry.YouTube?.命中数) matches.push(entry);
  }
  console.log(JSON.stringify({标题角度:matches, ...sources}, null, 2));
} catch (e) { console.error(e.message); process.exitCode=1; }
