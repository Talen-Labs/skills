// Compare only observed likes. Never group unrelated creators by display name.
import { readFileSync } from 'node:fs';

const [floor,...files] = process.argv.slice(2);
if (!files.length || (floor!=='all' && (!/^\d+$/.test(floor) || !Number.isSafeInteger(+floor))))
  throw Error('请指定 all 或最低赞数，以及至少一份 JSON 文件。');
const text = value => typeof value === 'string' ? value.trim() : '';
const id = x => Number.isSafeInteger(x) && x>0 ? String(x) : text(x);
const count = x => {
  const v = String(x).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v)) return null;
  const n = Number(v.replaceAll(',',''));
  return Number.isSafeInteger(n) ? n : null;
};
function median(values) {
  if (!values.length) return null;
  values.sort((a,b)=>a-b);
  const i = Math.floor(values.length/2);
  return values.length%2 ? values[i] : (values[i-1]+values[i])/2;
}
const seen = new Set(), works = [], accounts = new Map();
let skip=0, duplicates=0, total=0;
for (const [f,file] of files.entries()) {
  const data = JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const body = data?.result ?? data?.output ?? data;
  if (data?.error || data?.success===false || /^(pending|running|failed|unknown|processing)$/i.test(data?.status))
    throw Error('原查询尚未完成或未成功。');
  const rows = [body?.data?.data?.items,body?.data?.items,body?.items,body?.rows,body?.data,body].find(Array.isArray) ??
    (body?.id && body?.username && (body?.nickname || body?.title) ? [body] : null);
  if (!rows) throw Error('未取得作品列表，核对任务状态和 raw=false 参数。');
  rows.forEach((r,i)=>{
    total++;
    if (!r || typeof r !== 'object') {skip++; return;}
    const video = id(r.exportId) || id(r.export_id) || id(r.object_id) || id(r.作品ID) || id(r.id);
    const unmark=v=>text(v).replace(/<\/?em(?:\s[^>]*)?>/gi,'').trim();
    const title = unmark(r.title || r.标题 || r.desc || r.description);
    const url = text(r.share_url ?? r.作品链接 ?? r.url);
    const link = /^https?:\/\/\S+$/i.test(url) ? url : '';
    if (!video && !title && !link) {skip++; return;}
    const key = video ? 'video:'+video : link ? 'link:'+link : '';
    if (key && seen.has(key)) {duplicates++; return;}
    if (key) seen.add(key);
    const author = id(r.finder_username) || id(r.username) || id(r.author?.username) || id(r.账号ID);
    const nickname = unmark(r.nickname ?? r.nick_name ?? r.author?.nickname ?? r.source?.title ?? r.作者);
    const likes = count(r.like_count ?? r.likeCount ?? r.likes ?? r.like_num ?? r.点赞数);
    works.push({来源:[f+1,i+1],作品ID:video||null,作品链接:link||null,标题:title||null,
      账号ID:author||null,作者:nickname||null,发布时间:r.pubTime??r.create_time??r.dateTime??null,时长:r.duration??null,点赞数:likes,评论数:count(r.comment_count??r.commentCount??r.评论数)});
    if (!author) return;
    if (!accounts.has(author)) accounts.set(author,{账号ID:author,作者:nickname||null,样本数:0,counts:[]});
    const a = accounts.get(author);
    a.样本数++;
    if (likes!=null) a.counts.push(likes);
  });
}
if (total && total===skip) throw Error('无法识别作品，请检查标识、作品链接或标题。');
const list = works.filter(x=>floor==='all'||(x.点赞数!=null&&x.点赞数>=+floor));
list.sort((x,y)=>(y.点赞数??-1)-(x.点赞数??-1));
const creators = Array.from(accounts.values(),({counts,...a})=>({...a,有赞数样本:counts.length,点赞中位数:median(counts)}));
console.log(JSON.stringify({输入行数:total,跳过:skip,重复:duplicates,去重后:works.length,
  无法判重:works.filter(x=>!x.作品ID&&!x.作品链接).length,缺赞数:works.filter(x=>x.点赞数===null).length,
  全样本作者统计:creators,筛选后:list.length,作品:list},null,2));
