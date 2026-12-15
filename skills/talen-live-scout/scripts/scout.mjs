import { readFileSync } from 'node:fs';

const [raw,...files] = process.argv.slice(2);
if (!files.length) throw Error('请提供筛选条件 JSON 和至少一份主播列表。');
const filters = JSON.parse(raw);
const fields = new Map([
  ['minFans','fans_num'], ['maxFans','fans_num'], ['minDays','live_day_cnt'],
  ['minViewers','avg_live_viewer_num'], ['minPeak','max_online_people_num'],
  ['minLives','distribution_live_num'],
]);
if (!filters || typeof filters!=='object' || Array.isArray(filters)) throw Error('筛选条件应为 JSON 对象。');
for (const [name,value] of Object.entries(filters)) {
  if (!fields.has(name) || !Number.isSafeInteger(value) || value<0) throw Error('筛选项未知或阈值不是非负整数。');
}
if (filters.minFans>filters.maxFans) throw Error('最低粉丝数大于上限。');
const label = x=>typeof x==='string' ? x.trim() || null : null;
const identifier = x=>Number.isSafeInteger(x) && x>0 ? String(x) : label(x);
const num = x=>{
  const val=String(x).trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(val)) return null;
  const n=Number(val.replaceAll(',',''));
  return n<=Number.MAX_SAFE_INTEGER ? n : null;
};
const seen=new Set(), selected=[], incomplete=[];
let total=0, duplicate=0, excluded=0, invalid=0;
for (const [f,file] of files.entries()) {
  const data=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  const body=data?.result??data;
  const rows=body?.data?.distributor_info_list??body?.distributor_info_list??body;
  if (!Array.isArray(rows)) throw Error('未取得主播列表，请检查任务状态及回执。');
  rows.forEach((entry,i)=>{
    total++;
    const r=entry?.distributor_data_info??entry;
    const uid=identifier(r?.distributor_id), red=identifier(r?.red_id), name=label(r?.distributor_name);
    if (!uid&&!red&&!name) { invalid++; return; }
    const key=uid?'id:'+uid:red?'red:'+red:null;
    if (key&&seen.has(key)) { duplicate++; return; }
    if (key) seen.add(key);
    const row={来源:[f+1,i+1],distributor_id:uid,red_id:red,distributor_name:name};
    for (const field of new Set(fields.values())) row[field]=num(r[field]);
    const missing=[];
    if (!key) missing.push('distributor_id/red_id');
    for (const [filter,bound] of Object.entries(filters)) {
      const field=fields.get(filter), value=row[field];
      if (value===null) missing.push(field);
      else if (filter==='maxFans'?value>bound:value<bound) {excluded++;return;}
    }
    if (missing.length) incomplete.push({...row,待核字段:[...new Set(missing)]});
    else selected.push(row);
  });
}
if (total&&total===invalid) throw Error('无法识别主播，请检查输入列名。');
selected.sort((a,b)=>(b.avg_live_viewer_num??-1)-(a.avg_live_viewer_num??-1));
console.log(JSON.stringify({输入行数:total,无效行:invalid,重复:duplicate,不符合:excluded,入选:selected,待核对:incomplete},null,2));
