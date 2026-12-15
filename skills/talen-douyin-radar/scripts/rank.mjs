import {readFileSync} from 'node:fs';
const [file,ceiling]=process.argv.slice(2);
const cap=ceiling===undefined?Infinity:Number(ceiling);
if(!(cap>0))throw Error('粉丝上限应大于零');
const data=JSON.parse(readFileSync(file,'utf8'));
const rows=data.rows??data;
const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
const seen=new Set(),list=[];
for(const row of rows){
 const url=row['作品链接'],fans=num(row['粉丝数']),views=num(row['播放量']),likes=num(row['点赞数']);
 if(!url||seen.has(url)||views===null||cap!==Infinity&&(fans===null||fans>=cap))continue;
 seen.add(url);
 list.push({...row,赞播比:views&&likes!==null?(100*likes/views).toFixed(2)+'%':null});
}
list.sort((a,b)=>b.播放量-a.播放量);
console.log(JSON.stringify({样本数:rows.length,符合条件:list.length,作品:list},null,2));
