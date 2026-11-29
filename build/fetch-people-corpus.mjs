#!/usr/bin/env node
// 批量抓取人民网语料，生成静态数据包 data/people-corpus.json.gz
// 用法: node build/fetch-people-corpus.mjs
// 数据源: http://search.people.cn/search-platform/front/search (公开搜索接口)
// 支持断点续传：进度存 data/people-progress.json，重跑会跳过已抓的词
import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, '..');
const PROGRESS = path.join(ROOT, 'data', 'people-progress.json');
const OUT = path.join(ROOT, 'data', 'people-corpus.json.gz');
// 环境自适应：GitHub Actions 用较快参数，本机用保守参数
const IS_CI = !!process.env.GITHUB_ACTIONS;
const MAX_PER_WORD = 3;
const CONCURRENCY = IS_CI ? 4 : 1;
const DELAY = IS_CI ? 150 : 900;
const SAVE_EVERY = 20;
const MAX_RETRY = 3;

const BAD = new Set(['一种哲理', '一种', '一切', '一寸', '一度湮灭', '一致分歧', '丈量感悟',
  '不同意', '不成功', '不均衡', '不仅', '不只更', '不但反而', '不仅更', '不仅也', '不仅而且',
  '不是而是', '不能接受', '不论都', '一些']);

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'words.json'), 'utf8'));
const words = new Set();
for (const r of data.rows) {
  if (!Array.isArray(r) || !Array.isArray(r[4])) continue;
  const ai = Number(r[5]);
  if (!(ai >= 0 && ai < r[4].length)) continue;
  const w = String(r[4][ai] || '').replace(/\s+/g, '');
  if (/^[\u4e00-\u9fa5]{2,4}$/.test(w) && !BAD.has(w)) words.add(w);
}
const allWords = [...words].filter(w => !BAD.has(w)).sort();

// 断点续传
let result = {}, visited = new Set();
if (fs.existsSync(PROGRESS)) {
  try {
    const p = JSON.parse(fs.readFileSync(PROGRESS, 'utf8'));
    result = p.result || {}; visited = new Set(p.visited || []);
    console.error(`续传：已完成 ${visited.size} 词，命中 ${Object.keys(result).length}`);
  } catch (e) { console.error('进度文件损坏，重新开始'); }
}
const wordList = allWords.filter(w => !visited.has(w));
console.error(`待抓 ${wordList.length} / 共 ${allWords.length} 词`);

function saveProgress() {
  const tmp = PROGRESS + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ result, visited: [...visited] }));
  fs.renameSync(tmp, PROGRESS);
}
function saveOut() {
  const payload = { v: 1, built: new Date().toISOString(), source: '人民网搜索 search.people.cn',
    note: '公开新闻语料，仅供个人学习；例句与标题版权归原作者所有。', words: result };
  const gz = zlib.gzipSync(JSON.stringify(payload), { level: 9 });
  fs.writeFileSync(OUT, gz);
}

function search(key, attempt = 0) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ endTime: 0, hasContent: 1, hasTitle: 1, isFuzzy: 1,
      key, limit: 8, sortType: 2, startTime: 0, type: 0 });
    const req = http.request('http://search.people.cn/search-platform/front/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'Origin': 'http://search.people.cn', 'Referer': 'http://search.people.cn/'
      }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        if (finished) return; finished = true;
        try {
          const j = JSON.parse(d);
          resolve((j.data && Array.isArray(j.data.records)) ? j.data.records : []);
        } catch { resolve([]); }
      });
    });
    let finished = false;
    const fail = () => {
      if (finished) return; finished = true;
      if (attempt < MAX_RETRY) {
        const wait = 3000 * (attempt + 1);
        console.error(`  ${key} 失败，${wait / 1000}s 后重试 (${attempt + 1}/${MAX_RETRY})`);
        setTimeout(() => resolve(search(key, attempt + 1)), wait);
      } else resolve([]);
    };
    req.on('error', fail);
    req.setTimeout(12000, () => { req.destroy(); fail(); });
    req.write(body); req.end();
  });
}

const clean = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const stripEm = s => String(s || '').replace(/<\/?em>/g, '');

function pickSentences(raw, word) {
  const text = clean(raw).replace(/^新华社[^。]*。/, '');
  const parts = text.split(/(?<=[。！？；])/);
  const out = [];
  for (const p of parts) {
    const s = p.trim();
    if (s.length >= 8 && s.length <= 120 && s.includes(word)) {
      if (!out.includes(s)) out.push(s);
      if (out.length >= 2) break;
    }
  }
  return out;
}
function processWord(word, records) {
  const items = [];
  for (const x of records) {
    const title = stripEm(clean(x.title));
    const url = String(x.url || '').replace(/^http:\/\//, 'https://');
    if (!title || !url) continue;
    const sents = pickSentences(x.contentOriginal || x.content || '', word);
    if (!sents.length) continue;
    const source = stripEm(clean(x.belongsName)).replace(/#/g, ' ').trim().slice(0, 40);
    let date = '';
    if (x.displayTime) {
      const d = new Date(Number(x.displayTime));
      if (!isNaN(d.getTime())) date = d.toISOString().slice(0, 10);
    }
    items.push({ t: title, u: url, s: sents, f: source, d: date });
    if (items.length >= MAX_PER_WORD) break;
  }
  return items;
}

let done = 0, idx = 0, sinceSave = 0, consecutiveEmpty = 0;
const total = wordList.length;
async function worker() {
  while (idx < total) {
    const word = wordList[idx++];
    const recs = await search(word);
    const items = processWord(word, recs);
    if (items.length) { result[word] = items; consecutiveEmpty = 0; }
    else {
      consecutiveEmpty++;
      if (consecutiveEmpty >= 5) {
        console.error(`连续 ${consecutiveEmpty} 词无结果，暂停 60s 等待限流恢复…`);
        await new Promise(r => setTimeout(r, 60000));
        consecutiveEmpty = 0;
      }
    }
    visited.add(word);
    done++; sinceSave++;
    if (sinceSave >= SAVE_EVERY) { saveProgress(); saveOut(); sinceSave = 0; }
    if (done % 20 === 0) console.error(`进度 ${done}/${total}  累计命中 ${Object.keys(result).length}`);
    await new Promise(r => setTimeout(r, DELAY));
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
saveProgress(); saveOut();
console.error(`完成：${Object.keys(result).length}/${allWords.length} 词有语料, 输出 ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
