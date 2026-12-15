import {readFileSync} from 'node:fs';

const sources = {douyin: '抖音', weibo: '微博', bili: 'B站'};
const clean = value => String(value).replace(/[\u0000-\u001f\s]+/g, ' ').trim();
const escape = s => clean(s).replace(/[\\[\]|<>*_~!\x60]/g, '\\$&');
const field = (row, names) => names.map(k => row[k]).find(v =>
  (typeof v === 'string' || typeof v === 'number') && clean(v) !== '');
const seen = new Set(), boards = [], hits = new Map();

function entries(x) {
  for (let i=0; x && i<8; i++) {
    if (x.success === false || x.error || /^(unknown|failed|processing|pending|blocked)$/i.test(x.status))
      throw Error('任务未成功，请核对原任务。');
    if (Array.isArray(x)) return x;
    for (const v of [x.rows,x.word_list,x.trending?.list,x.list,x.realtime,x.items,x.results,x.chart?.rows])
      if (Array.isArray(v) && v.length) return v;
    x=x.result ?? x.output ?? x.data;
  }
  return [];
}
for (const arg of process.argv.slice(2)) {
  const match = /^(douyin|bili|weibo)=(.+)$/.exec(arg);
  if (!match || seen.has(match[1])) throw Error('每个平台仅提供一份文件，格式如 douyin=榜单.json');
  const [,id,path]=match, platform=sources[id];
  seen.add(id);
  const rows=entries(JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')));
  const lines=[];
  rows.forEach((row,i) => {
    if (typeof row==='string') row={title:row};
    if (!row || typeof row!=='object') return;
    const word=field(row,['keyword','word','title','topic','word_scheme','name','display_name','热搜词','热搜话题','话题','热词','话题或作品','热搜','标题','关键词','词条']);
    if (word===undefined) return;
    const rank=field(row,['rank','平台标注名次','排名','名次','榜单排名','排行']);
    const rawHeat=field(row,['heat','hot_value','heat_score','num','hot','热度','热搜热度','热度值','热度指数']);
    const place=rank===undefined ? '第'+(i+1)+'条' : '名次 '+escape(rank);
    const key=clean(word).normalize('NFKC').replace(/^#|#$/g,'').trim().toLowerCase();
    if (!key) return;
    if (!hits.has(key)) hits.set(key,new Map());
    const refs=hits.get(key);
    if (!refs.has(platform)) refs.set(platform,platform+' '+place);
    lines.push('| '+place+' | '+escape(word)+' | '+(rawHeat===undefined?'未提供':escape(rawHeat))+' |');
  });
  if (!lines.length) throw Error(platform+'没有可辨认的榜单，请核对原始字段后单独处理。');
  boards.push('## '+platform+' · '+lines.length+' 条\n\n| 名次或返回顺序 | 话题 | 原榜热度 |\n| --- | --- | --- |\n'+lines.join('\n'));
}
if (!boards.length) throw Error('请传入至少一份热搜榜。');
const common=[...hits].filter(([,r]) => r.size>1).sort((a,b)=>b[1].size-a[1].size)
  .map(([k,r])=>'- '+escape(k)+'（'+[...r.values()].join('、')+'）');
console.log('# 热搜榜简报\n\n“第几条”仅指返回顺序。热度沿用各平台口径。\n');
if (boards.length>1) console.log('## 多榜同词\n\n'+(common.join('\n') || '样本中未发现相同词条。')+'\n');
console.log(boards.join('\n\n'));
