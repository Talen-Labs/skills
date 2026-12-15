import {readFileSync} from 'node:fs';
const [file,link]=process.argv.slice(2);
if (!file) throw Error('请提供字幕、逐字稿或字幕回执。');
const source=readFileSync(file,'utf8').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
let raw=source, url;
if (link) {
  const u=new URL(link);
  const bv=/^\/video\/(BV[A-Za-z\d]{10})\/?$/.exec(u.pathname);
  const p=u.searchParams.get('p') ?? '1';
  if (u.protocol!=='https:' || !['www.bilibili.com','bilibili.com'].includes(u.host) || !bv || !/^[1-9]\d{0,4}$/.test(p))
    throw Error('请使用含 BV 号和正确分集的 B 站完整链接。');
  url='https://www.bilibili.com/video/'+bv[1]+'/?p='+p;
}
let timed=false;
if (raw.startsWith('{') || /\.json$/i.test(file)) {
  let obj=JSON.parse(raw);
  for (let i=0; obj && i<6; i++) {
    if (obj.success===false || obj.error || /^(pending|processing|failed|unknown|blocked)$/i.test(obj.status))
      throw Error('请检查原任务状态。');
    if (typeof obj.srt==='string' && obj.srt.trim()) {raw=obj.srt;timed=true;break;}
    const next=obj.result ?? obj.output ?? obj.data;
    if (next && typeof next==='object') {obj=next;continue;}
    raw=obj.text ?? obj.transcript;
    break;
  }
  if (typeof raw!=='string' || raw===source) throw Error('回执不含可用字幕。');
}
raw=raw.replace(/\r\n?/g,'\n').trim();
timed=timed || /\.(srt|vtt)$/i.test(file) || raw.includes('-->');
const clean=s=>s.replace(/[\s\u0000-\u001f]+/g,' ').trim();
const esc=s=>clean(s).replace(/[\\[\]|<>*_~!\x60]/g,'\\$&');
const groups=[];
if (timed) {
  const clock=str=>{
    const m=/^(?:(\d{1,5}):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(str);
    if (!m) throw Error('时间戳无效，请检查字幕。');
    return (Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3]))*1000+Number(m[4]);
  };
  let last=-1;
  for (const block of raw.split(/\n[ \t]*\n/)) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(block)) continue;
    const lines=block.split('\n'), idx=lines.findIndex(l=>l.includes('-->'));
    if (idx<0 || idx>1 || lines.slice(idx+1).some(l=>l.includes('-->'))) throw Error('字幕段落分隔有误。');
    const m=/^\s*(\S+)\s*-->\s*(\S+)/.exec(lines[idx]);
    if (!m) throw Error('字幕时间轴无效。');
    const start=clock(m[1]),end=clock(m[2]),text=clean(lines.slice(idx+1).join(' '));
    if (start<last || end<=start || !text) throw Error('请核对字幕顺序、时长和空行。');
    last=start;
    const bucket=Math.floor(start/180000);
    if (groups.at(-1)?.bucket!==bucket) groups.push({bucket,start,end,text:[]});
    const group=groups.at(-1);
    group.end=Math.max(group.end,end);
    group.text.push(text);
  }
} else {
  for (const line of raw.split(/\n+/).filter(x=>x.trim())) groups.push({text:[line]});
}
if (!groups.length) throw Error('未找到可读正文。');
function stamp(ms) {
  const s=Math.floor(ms/1000);
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(k=>String(k).padStart(2,'0')).join(':');
}
console.log('# 课程复习底稿\n\n'+(timed?'按三分钟窗口分组，起止取实际字幕时间。':'只有文字，按原段落编号。')+'\n');
groups.forEach(({start,end,text},i)=>{
  let label='第 '+(i+1)+' 段';
  if (timed) {
    label=stamp(start)+' – '+stamp(end);
    if (url) label='['+label+']('+url+'&t='+Math.floor(start/1000)+')';
  }
  console.log('## '+label+'\n\n> '+esc(text.join(' '))+'\n');
});
