// Offline join of suggestion lists and separately quoted keyword measurements.
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) throw Error('请提供下拉词或指数 JSON 文件。');
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/gu,' ') : '';
const numeric = value => {
  const s = String(value).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s.replaceAll(',',''));
  return n <= Number.MAX_SAFE_INTEGER ? n : null;
};
const groups = [
  ['比较选购', /怎么选|推荐|哪款|哪个|对比|区别|测评|评测|平替|排行|好用/],
  ['预算价格', /价格|多少钱|平价|预算|便宜|性价比|元以内/],
  ['避坑答疑', /避坑|怎么办|能不能|为什么|失败|缺点|注意事项/],
  ['教程方法', /怎么|如何|教程|攻略|步骤|做法|新手|入门|配方/],
  ['地点场景', /附近|探店|周边|打卡|路线|出片|通勤|居家/],
];
const terms = new Map();
let skipped = 0, count = 0;
for (const [f,file] of files.entries()) {
  const data = JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const rows = data?.rows ?? data?.data?.sug_items ?? data;
  if (!Array.isArray(rows)) throw Error('未取得关键词列表，请先检查任务状态和回执。');
  rows.forEach((r,i) => {
    count++;
    const word = clean(typeof r === 'string' ? r : r?.联想词 ?? r?.搜索联想词 ?? r?.建议词 ??
      r?.搜索建议 ?? r?.推荐词 ?? r?.搜索词 ?? r?.下拉词 ?? r?.关键词 ?? r?.word ?? r?.text ?? r?.keyword);
    if (!word) { skipped++; return; }
    const key = word.normalize('NFKC').toLowerCase();
    if (!terms.has(key)) terms.set(key,{关键词:word,意图初判:groups.filter(([,re])=>re.test(word)).map(([label])=>label),来源:[],测量:[]});
    const item = terms.get(key);
    const index = numeric(r.搜索指数 ?? r.searchScore), notes = numeric(r.笔记数 ?? r.noteNum);
    const source = [f+1,i+1];
    item.来源.push(source);
    if (index != null || notes != null) item.测量.push({来源:source,搜索指数:index,笔记数:notes,
      指数30天环比:clean(r['搜索指数 30 天环比']) || null});
  });
}
if (count && skipped === count) throw Error('无法识别关键词，请把每条搜索建议单独整理为字符串。');
const rows = Array.from(terms.values());
console.log(JSON.stringify({输入行数:count,跳过:skipped,去重后:rows.length,词表:rows,
  待查指数:rows.filter(t=>!t.测量.some(m=>m.搜索指数!=null)).map(t=>t.关键词)},null,2));
