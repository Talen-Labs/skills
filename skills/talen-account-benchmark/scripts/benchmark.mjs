import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const text = x => typeof x === 'string' ? x.trim() : Number.isSafeInteger(x) ? String(x) : '';
function count(x) {
  const s = text(x);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)) return null;
  const n = Number(s.replaceAll(',', ''));
  return Number.isSafeInteger(n) ? n : null;
}
function day(x) {
  const s = text(x);
  let ms;
  if (/^\d{10}(?:\d{3})?$/.test(s)) ms = Number(s) * (s.length === 10 ? 1000 : 1);
  else {
    const match = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/.exec(s);
    if (!match) return null;
    const d = Date.parse(match[1]);
    if (!Number.isFinite(d) || new Date(d).toISOString().slice(0, 10) !== match[1]) return null;
    if (!/(Z|[+-]\d\d:\d\d)$/.test(s)) return match[1];
    ms = Date.parse(s);
  }
  return Number.isFinite(ms) ? new Date(ms + 8 * 3600000).toISOString().slice(0, 10) : null;
}
function median(nums) {
  if (!nums.length) return null;
  const a = nums.slice().sort((x,y) => x-y);
  return (a[(a.length-1)>>1] + a[a.length>>1])/2;
}
function analyze(file) {
  const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const rows = data?.rows ?? data;
  if (!Array.isArray(rows) || data.platform && data.platform !== '抖音') throw Error('需要单个抖音账号的作品数组或官网 rows 结果。');
  const seen = new Set(), authors = new Set(), posts = [];
  let duplicates = 0;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || row.平台 && row.平台 !== '抖音') throw Error('请核对作品行和所属平台。');
    const author = text(row.作者 ?? row.author);
    if (author) authors.add(author);
    const id = text(row.作品编号 ?? row.id), link = text(row.作品链接 ?? row.url);
    const keys = [id && 'id:'+id, link && 'url:'+link].filter(Boolean);
    if (keys.some(k => seen.has(k))) { duplicates++; continue; }
    keys.forEach(k => seen.add(k));
    const likes = count(row.点赞数 ?? row.点赞 ?? row.likes);
    const comments = count(row.评论数 ?? row.评论 ?? row.comments);
    const shares = count(row.分享数 ?? row.分享 ?? row.shares);
    const sum = [likes, comments, shares].every(Number.isInteger) ? likes+comments+shares : null;
    posts.push({
      标题: text(row.作品标题 ?? row.标题 ?? row.title) || null,
      日期: day(row.发布时间 ?? row['发布时间（北京时间）'] ?? row.published ?? row.date),
      作品编号: id || null, 链接: /^https?:\/\//i.test(link) ? link : null,
      点赞: likes, 评论: comments, 分享: shares, 赞评分享合计: Number.isSafeInteger(sum) ? sum : null,
    });
  }
  if (authors.size > 1) throw Error('一个文件只放一个账号，请按作者拆分。');
  const days = [...new Set(posts.map(p => p.日期).filter(Boolean))].sort();
  const gaps = days.slice(1).map((d,i) => (Date.parse(d)-Date.parse(days[i])) / 86400000);
  const complete = posts.filter(p => p.赞评分享合计 !== null);
  const key = complete.length >= 3 ? '赞评分享合计' : '点赞';
  const valid = posts.filter(p => p[key] !== null).sort((x,y) => y[key] - x[key]);
  const base = median(valid.map(p => p[key]));
  for (const p of posts) p.相对倍数 = valid.length >= 3 && base > 0 && p[key] !== null ? +(p[key]/base).toFixed(2) : null;
  return {
    文件: basename(file), 作者: [...authors][0] ?? null, 去重数: duplicates, 作品数: posts.length,
    有日期作品数: posts.filter(p => p.日期).length, 发布天数: days.length,
    首日: days[0] ?? null, 末日: days.at(-1) ?? null, 发布日间隔中位天数: median(gaps),
    比较指标: key, 有效样本数: valid.length, 中位数: base, 点赞中位数: median(posts.map(p => p.点赞).filter(Number.isInteger)),
    作品: [...valid, ...posts.filter(p => p[key] === null)],
  };
}
try {
  const files = process.argv.slice(2);
  if (!files.length) throw Error('用法 node scripts/benchmark.mjs 本账号.json [对标账号.json ...]');
  console.log(JSON.stringify(files.map(analyze), null, 2));
} catch (e) { console.error(e.message); process.exitCode = 1; }
