import {readFileSync} from 'node:fs';
const [kind,limit,...files]=process.argv.slice(2);
if(!['图文','视频'].includes(kind)||!Number.isFinite(+limit)||+limit<0||!files.length)throw Error('请提供图文或视频、预算、回执文件');
const valid=n=>Number.isFinite(n)&&n>=0;
const rows=files.flatMap(file=>JSON.parse(readFileSync(file,'utf8')).rows).map(x=>{
 const fee=x[kind+'报价（元）'],n=x.阅读中位数;
 return {博主:x.博主,报价:valid(fee)?fee:null,阅读中位数:valid(n)?n:null,
 超预算金额:valid(fee)?Math.max(0,fee-limit):null,参考千次阅读成本:valid(fee)&&valid(n)&&n>0?Math.round(fee*100000/n)/100:null};
});
rows.sort((a,b)=>(a.超预算金额??Infinity)-(b.超预算金额??Infinity)||(a.参考千次阅读成本??Infinity)-(b.参考千次阅读成本??Infinity));
console.log(JSON.stringify(rows,null,2));
