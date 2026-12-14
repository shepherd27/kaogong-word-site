(function () {
  'use strict';

  var HKEY = 'wordHistoryV1';
  var FAVKEY = 'wordFavoritesV1';
  var HISTORY = loadHistory();
  var FAVORITES = loadFavorites();

  function loadHistory() {
    try {
      var j = JSON.parse(localStorage.getItem(HKEY) || 'null');
      if (j && j.words && typeof j.words === 'object') return j;
    } catch (e) {}
    return { words: {} };
  }
  function saveHistory() {
    try { localStorage.setItem(HKEY, JSON.stringify(HISTORY)); } catch (e) {}
  }
  function loadFavorites() {
    try {
      var j = JSON.parse(localStorage.getItem(FAVKEY) || 'null');
      if (j && j.words && typeof j.words === 'object') return j;
    } catch (e) {}
    return { words: {} };
  }
  function saveFavorites() {
    var txt = '';
    try { txt = JSON.stringify(FAVORITES); localStorage.setItem(FAVKEY, txt); } catch (e) {}
    if (txt) { try { idbSet('fav:v1', txt).catch(function () {}); } catch (e) {} }
    try { window.dispatchEvent(new CustomEvent('wordfavsave')); } catch (e) {}
  }
  var DELKEY = 'wordFavDelV1';
  function markDeleted(words) {
    try {
      var d = JSON.parse(localStorage.getItem(DELKEY) || '{}') || {};
      var now = Date.now();
      (words || []).forEach(function (w) { if (w) d[w] = now; });
      localStorage.setItem(DELKEY, JSON.stringify(d));
    } catch (e) {}
  }
  // 浏览器清过缓存、localStorage 丢了的时候，从 IndexedDB 里把收藏捞回来
  function restoreFavorites() {
    return idbGet('fav:v1').then(function (cached) {
      if (!cached) return;
      var j; try { j = JSON.parse(cached); } catch (e) { return; }
      if (!j || !j.words || typeof j.words !== 'object') return;
      var changed = false;
      for (var k in j.words) {
        var inc = j.words[k], cur = FAVORITES.words[k];
        if (!inc || !inc.word) continue;
        if (!cur) { FAVORITES.words[k] = inc; changed = true; }
        else if ((inc.added || 0) > (cur.added || 0) || (inc.last || 0) > (cur.last || 0)) {
          FAVORITES.words[k] = Object.assign({}, cur, inc); changed = true;
        }
      }
      if (changed) saveFavorites();
    }).catch(function () {});
  }
  function addFavorite(w) {
    if (!w) return;
    var h = HISTORY.words[w] || {
      word: w, last: Date.now(), stats: {}, left: [], right: [],
      domains: [], kaofa: [], senti: { neg: 0, pos: 0, neu: 0 }
    };
    var prev = FAVORITES.words[w];
    weekuExcl(w, false);   // 手动收藏过的词，从「不再自动收录」名单里移除
    FAVORITES.words[w] = Object.assign({}, h, {
      word: w,
      added: (prev && prev.added) || Date.now(),
      def: (typeof meaningOf === 'function' ? meaningOf(w) : ((MEAN && MEAN[w]) || '')) || (prev && prev.def) || ''
    });
    saveFavorites();
  }
  var WEXCL_KEY = 'weekuExclV1';
  function weekuExcl(w, add) {
    try {
      var a = JSON.parse(localStorage.getItem(WEXCL_KEY) || '[]');
      if (!Array.isArray(a)) a = [];
      var i = a.indexOf(w);
      if (add && i < 0) a.push(w);
      else if (!add && i >= 0) a.splice(i, 1);
      else return;
      localStorage.setItem(WEXCL_KEY, JSON.stringify(a.slice(-3000)));
    } catch (e) {}
  }
  function removeFavorite(w) {
    if (w) {
      var fv = FAVORITES.words[w];
      if (fv && fv.src === 'weeku') weekuExcl(w, true);   // 手动删掉错题词，不再自动加入
      delete FAVORITES.words[w];
      markDeleted([w]);
    } else {
      var ks = [];
      for (var k in FAVORITES.words) {
        if (FAVORITES.words[k] && FAVORITES.words[k].src === 'weeku') weekuExcl(k, true);
        ks.push(k);
      }
      markDeleted(ks);
      FAVORITES = { words: {} };
    }
    saveFavorites();
  }

  var ROWS = null, HAYS = null, BY_ID = null, DATA_PROMISE = null;
  var HIT_CACHE = new Map();

  function recordSearch(data, scope, bump) {
  const now = Date.now();
  let favChanged = false;
  for (const w of data.words || []) {
    const st = data.stats[w] || {};
    const co = data.collocations[w] || { left: [], right: [] };
    const sc = data.scenes[w] || {};
    const prev = HISTORY.words[w];
    const entry = {
      word: w,
      count: bump ? (((prev && prev.count) || 0) + 1) : ((prev && prev.count) || 1),
      first: (prev && prev.first) || now,
      last: now,
      scope,
      stats: {
        total: st.total || 0,
        sampled: st.sampled || 0,
        unique: st.sampled || st.unique || 0,
        asCorrect: st.asCorrect || 0,
        asDistractor: st.asDistractor || 0,
        inStem: st.inStem || 0,
        inMaterial: st.inMaterial || 0,
        inAnalysis: st.inAnalysis || 0
      },
      left: (co.left || []).slice(0, 4),
      right: (co.right || []).slice(0, 4),
      domains: (sc.domains || []).slice(0, 2),
      kaofa: (sc.kaofa || []).slice(0, 3),
      senti: sc.sentiment || { neg: 0, pos: 0, neu: 0 }
    };
    HISTORY.words[w] = entry;
    const fav = FAVORITES.words[w];
    if (fav) {
      FAVORITES.words[w] = Object.assign({}, entry, { added: fav.added || entry.last });
      favChanged = true;
    }
  }
  saveHistory();
  if (favChanged) saveFavorites();
}

  const DOMAINS = [
  ['政治/治理', ['政府', '政策', '改革', '治国', '政党', '干部', '制度', '治理', '廉政', '腐败', '作风', '基层', '群众', '战略', '部署', '落实', '机制', '体制', '职能', '党建', '监督', '执法', '法治', '政务', '大局', '中央', '地方', '部门', '职责', '担当', '使命']],
  ['经济/产业', ['经济', '市场', '企业', '产业', '金融', '投资', '消费', '增长', '价格', '房价', '贸易', '就业', '产能', '成本', '效益', '资本', '财政', '税收', '供需', '融资', '利润', '商业', '生产', '经营', '营收']],
  ['社会民生', ['社会', '民生', '教育', '医疗', '养老', '住房', '城乡', '人口', '保障', '福利', '社区', '公共服务', '扶贫', '脱贫', '社保', '医保', '户籍', '收入', '家庭', '儿童', '老年', '残疾', '救助', '公益']],
  ['生态环保', ['生态', '环境', '污染', '碳排放', '环保', '资源', '气候', '绿色', '节能', '减排', '雾霾', '水质', '土壤', '生物多样性', '森林', '湿地', '垃圾', '能耗', '低碳']],
  ['医疗卫生', ['疾病', '病毒', '疫情', '医疗', '健康', '治疗', '药物', '免疫', '临床', '细菌', '感染', '疫苗', '医院', '患者', '症状', '诊断', '手术', '护理', '卫生', '防控']],
  ['科技/信息', ['科技', '技术', '创新', '数字', '人工智能', '网络', '数据', '信息', '研发', '智能', '算法', '芯片', '互联网', '平台', '信息化', '自动化', '大数据', '云计算', '软件', '系统']],
  ['人际/心理', ['心理', '情绪', '情感', '人际', '沟通', '态度', '性格', '感受', '焦虑', '压力', '关系', '交往', '信任', '理解', '尊重', '孤独', '心态', '认知', '认同', '共情']],
  ['文化/文艺', ['文化', '文学', '艺术', '作品', '创作', '传统', '历史', '审美', '语言', '诗词', '小说', '绘画', '音乐', '戏剧', '影视', '经典', '文脉', '传承', '人文', '书香']],
  ['职场/管理', ['管理', '团队', '员工', '工作', '效率', '组织', '领导', '执行', '考核', '项目', '任务', '协作', '绩效', '培训', '岗位', '流程', '决策', '运营']],
];

const STYLES = [
  ['公文/时评', ['坚决', '必须', '进一步', '切实', '全面', '推动', '加强', '落实', '有关', '各地', '部门', '深入', '持续', '着力', '统筹', '推进']],
  ['学术/科技', ['研究', '数据', '实验', '分析', '机制', '效应', '临床', '统计', '指标', '模型', '理论', '验证']],
  ['文学/描写', ['仿佛', '宛如', '心境', '暮色', '岁月', '眼神', '微笑', '沉默', '记忆', '风景']],
  ['口语', ['咱', '啥', '吧', '呢', '挺', '老是', '反正', '大伙', '咋', '呗', '嘛']],
];

const NEG_WORDS = ['问题', '困难', '风险', '危机', '下滑', '腐败', '污染', '恶性', '矛盾', '挑战', '不足', '缺失', '恶化', '蔓延', '上涨', '压力', '隐患', '损害', '阻碍', '困境', '威胁', '衰退'];
const POS_WORDS = ['发展', '进步', '提升', '改善', '成效', '优势', '机遇', '繁荣', '稳定', '成就', '突破', '活力', '和谐', '幸福', '成功'];

function escLike(s) {
  return s.replace(/[\\%_]/g, (m) => '\\' + m);
}

function safeJson(s, fallback) {
  try { return JSON.parse(s); } catch { return fallback; }
}

function answerIdx(row) {
  let i = Number(row.answerIndex);
  if (Number.isInteger(i) && i >= 0) return i;
  const a = String(row.answer ?? '').trim();
  if (/^[A-Ha-h]$/.test(a)) return a.toUpperCase().charCodeAt(0) - 65;
  const n = parseInt(a, 10);
  return Number.isInteger(n) ? n : -1;
}

const PUNCT = /[\s，。；：！？、“”‘’（）《》〈〉【】—…·,.;:!?"'()\[\]{}<>\/\\|@#$%^&*+=~`0-9A-Za-z]/;
const STOP = /[的了是在与和而其他此该这那也都就着过并或及]/;

function countOcc(text, kw) {
  let n = 0, from = 0;
  while (true) {
    const i = text.indexOf(kw, from);
    if (i < 0) break;
    n++; from = i + kw.length;
  }
  return n;
}

// 搭配切片（两段式）：
// ① 先用虚词/标点划出紧贴词条的连续汉字（最多 4 字），不靠「截 2 字」硬切；
// ② 再在 2–4 字里挑「在这批真题文本中反复出现」的那个长度：能成活词组就取长的，
//    活不成（如「果被」「明星天」）就退回短的一层，实在没有就不显示。
// 这样「如果被束之高阁」只留介词「被」，「遏制互联网乱象」能给出「互联网」。
const VIRT_STOP = /[的了着过是在与和而或及并且也都就才又很更最太再还却但如果若虽然即使因由使让所其之此该这那各每等已正曾未会能可要应须]/;
const PREP_ONE = /[被把将对向给为以于从自]/;
const POSTN_ONE = /[后前时中上下里外期间内]/;
const QUOTE = /[“”「」‘’"'＂]/;
// 主语、时间状语这类成分重复得多，但不算这个词的搭配
const NOISE_USE = /^(?:人们|我们|他们|大家|我国|国家|社会|政府|企业|单位|群众|个人|目前|近年|当前|如今|现在|未来|过去|同时|此外|因此|但是|然而|并且|以及|各种|一些|许多|相关|有关|方面|问题|情况|现象|工作|事情|过程中|基础上|程度上|一个|一种|一项|一批|一类|这个|那个|这种|那种|这些|那些|每个|各个|任何|所有|整个|其中|之一|比喻|形容|意在|指的是|表示|强调|说明|用来|指代|含贬义|含褒义|词语|此处|句中|语境|选项|正确答案|语义|释义|原文)$/;

function sideBuf(text, i, side, max) {
  max = max || 4;
  let buf = '', stop = '', n = 0;
  if (side === 'left') {
    for (let j = i - 1; j >= 0 && n < max; j--, n++) {
      const ch = text[j];
      if (!/[\u4e00-\u9fa5]/.test(ch) || VIRT_STOP.test(ch)) { stop = ch; break; }
      buf = ch + buf;
    }
  } else {
    for (let j = i; j < text.length && n < max; j++, n++) {
      const ch = text[j];
      if (!/[\u4e00-\u9fa5]/.test(ch) || VIRT_STOP.test(ch)) { stop = ch; break; }
      buf += ch;
    }
  }
  return { buf: buf, stop: stop };
}

function candLens(buf, side) {
  const n = buf.length, out = [];
  for (let L = Math.min(4, n); L >= 2; L--) out.push(side === 'left' ? buf.slice(n - L) : buf.slice(0, L));
  return out;
}

function collectCollocations(texts, word, leftMap, rightMap, qid, opts, corpus, gcache, raw) {
  const add = (map, k) => {
    if (NOISE_USE.test(k)) return;
    let v = map.get(k);
    if (!v) { v = { c: 0, ids: new Set() }; map.set(k, v); }
    v.c++;
    if (qid != null) v.ids.add(String(qid));
  };
  if (!texts || !texts.length) return;

  // 频次判据的语料：这道题的全部原文（题干+材料+解析），不是只挑含词的句子
  const gc = gcache || new Map();
  const gcount = (s) => {
    if (!corpus) return 0;
    let v = gc.get(s);
    if (v == null) { v = countOcc(corpus, s); gc.set(s, v); }
    return v;
  };
  const isOpt = (s) => Array.isArray(opts) && opts.some((o) => String(o).trim() === s);
  // 常用词表校验：整串得是词，内部每个二字组也得是词，防止切出「果被」「到有效」「明星天」这种半截
  const lexOk = (s) => {
    if (!LEXICON) return true;
    if (!(LEXICON[s] > 0)) return false;
    for (let k = 0; k + 2 <= s.length; k++) if (!(LEXICON[s.slice(k, k + 2)] > 0)) return false;
    return true;
  };

  // 打分选词：2–4 字全部当候选，贴词的加权；3/4 字额外要求「内部没有断点、
  // 整串频次不低于相邻 2 字组」，这样「互联网」能取三字，「得到有」「到有效」这类拼不起来的会被淘汰。
  const pickSide = (buf, side) => {
    if (!buf) return '';
    const n = buf.length;
    let best = '', bs = -1;
    for (let a = 0; a < n; a++) {
      for (let L = 2; L <= Math.min(4, n - a); L++) {
        const s = buf.slice(a, a + L);
        if (isOpt(s) || !lexOk(s)) continue;
        const g = gcount(s);
        if (g < 2) continue;
        if (L >= 3) {
          let mn = Infinity, broken = false;
          for (let k = 0; k + 2 <= L; k++) {
            const gg = gcount(s.slice(k, k + 2));
            if (gg < 1) { broken = true; break; }
            if (gg < mn) mn = gg;
          }
          if (broken || g < 0.4 * mn) continue;
        }
        const near = side === 'left' ? (a + L === n) : (a === 0);
        const score = L * g * (near ? 1.5 : 1) * (L === 2 ? 1.2 : 1);
        if (score > bs) { bs = score; best = s; }
      }
    }
    // 贴词侧若能凑成更长的词表词（「互联」→「互联网」），且语料里真出现过，优先用长词
    if (best && best.length === 2) {
      const bg = gcount(best);
      for (let L = 4; L >= 3; L--) {
        if (L > n) continue;
        const s2 = side === 'left' ? buf.slice(n - L) : buf.slice(0, L);
        if (s2.length !== L || !lexOk(s2) || isOpt(s2)) continue;
        const g2 = gcount(s2);
        if (g2 >= 1 && g2 * 2 >= bg) { best = s2; break; }
      }
    }
    return best;
  };

  // 弱展示兜底用：取这段连续汉字里最稳的 2 字组（频次要够，否则不给，避免「分阶」「分阶段促」这种半截字）
  const bestTwo = (buf, side) => {
    const n = buf.length;
    let best = '', bg = 0;
    for (let a = 0; a + 2 <= n; a++) {
      const s = buf.slice(a, a + 2);
      if (NOISE_USE.test(s) || isOpt(s) || !lexOk(s)) continue;
      const g = gcount(s);
      const near = side === 'left' ? (a + 2 === n) : (a === 0);
      if (g >= 3 && (g > bg || (g === bg && near))) { bg = g; best = s; }
    }
    return best;
  };

  for (const rawText of texts) {
    // 题干里正确项会写成 [[词]]，去掉标记才能读到它前后的字
    const text = String(rawText || '').replace(/\[\[|\]\]/g, '');
    let from = 0;
    while (true) {
      const i = text.indexOf(word, from);
      if (i < 0) break;
      // 两侧都被引号包住 = 在说“某某”这个词，不是在用这个词
      if (QUOTE.test(i > 0 ? text[i - 1] : '') && QUOTE.test(text[i + word.length] || '')) {
        from = i + word.length;
        continue;
      }
      const L = sideBuf(text, i, 'left');
      const R = sideBuf(text, i + word.length, 'right');
      const lk = pickSide(L.buf, 'left') || (L.buf ? '' : (PREP_ONE.test(L.stop) ? L.stop : ''));
      const rk = pickSide(R.buf, 'right') || (R.buf ? '' : (POSTN_ONE.test(R.stop) ? R.stop : ''));
      if (lk) add(leftMap, lk);
      if (rk) add(rightMap, rk);
      if (raw) {
        if (L.buf) { const s = bestTwo(L.buf, 'left'); if (s) add(raw.l, s); }
        if (R.buf) { const s = bestTwo(R.buf, 'right'); if (s) add(raw.r, s); }
      }
      from = i + word.length;
    }
  }
}

function sentencesWith(text, word) {
  if (!text) return [];
  return text.split(/[。！？\n；]/).map((s) => s.trim()).filter((s) => s && s.includes(word));
}

function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function dedupeList(arr, keyFn, limit) {
  const seen = new Set();
  const out = [];
  for (const it of arr) {
    const k = keyFn(it);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
    if (out.length >= limit) break;
  }
  return out;
}

function competitorFor(opts, ai, w) {
  if (ai < 0 || opts[ai] == null) return '';
  const ansParts = splitSlots(opts[ai]);
  let slot = -1;
  for (const o of opts) {
    const s = String(o);
    if (!s.includes(w)) continue;
    const parts = splitSlots(s);
    const idx = parts.findIndex((p) => p.includes(w));
    if (idx >= 0) { slot = idx; break; }
  }
  if (slot >= 0 && ansParts[slot] && ansParts[slot].length <= 14) return clip(ansParts[slot], 24);
  return '';
}

function splitSlots(s) {
  const str = String(s || '');
  let parts = str.split(/[\u3000 ]{2,}/).filter(Boolean);
  if (parts.length === 1) parts = str.split(/\s+/).filter(Boolean);
  return parts;
}

function slotIndexFor(opts, ai, w) {
  for (let i = 0; i < opts.length; i++) {
    const s = String(opts[i]);
    if (!s.includes(w)) continue;
    const parts = splitSlots(s);
    const idx = parts.findIndex((p) => p.includes(w));
    if (idx >= 0) return idx;
  }
  return -1;
}

function buildFill(content, slots, targetIdx, markVal) {
  const re = /[\u00A0 \u3000]{2,}|_{2,}|＿{2,}/g;
  let out = '', last = 0, idx = 0, m;
  while ((m = re.exec(content)) !== null) {
    out += content.slice(last, m.index);
    let val = idx < slots.length ? slots[idx] : m[0];
    if (idx === targetIdx) val = '[[' + (markVal || val) + ']]';
    out += val;
    last = m.index + m[0].length;
    idx++;
  }
  out += content.slice(last);
  return { text: out, blanks: idx };
}

function stripInstr(s) {
  return String(s || '')
    .replace(/(?:依次)?填入[^。！？\n]{0,25}?是[：:]/g, '')
    .replace(/(?:依次)?填入[^。！？\n]{0,25}?(?:一项|一组|选项)[。！？]?/g, '')
    .replace(/[。\s]*是[（(]\s*[）)][。.]?/g, '');
}

const DEF_LEADS = ['是指', '指的是', '意为', '意思是', '用来形容', '泛指', '形容', '比喻', '表示', '指', '即'];
const DEF_META_START = /^(?:强调|均|符合|不符|排除|当选|保留|可精|精准|对应|侧重|语义|语境|文意|文段|故|因此|体现|说明|与|由|但|而|且|同样|可以|能体现|显然|恰好|介绍|通过|将|该|本|[A-H]项|一般|常用|多用于|常用于|搭配|因而|所以|可见)/;
const DEF_META_ANY = /(?:在此|此处|这项|该项|都侧重|对比可知|不能形容|不能搭配|成语|词语|选项|两项|三项|三个|代入|体现|含义|搭配不当|尚可|更符合|更恰当|可以表现|显然|排除|当选|保留)/;

// 从解析里抽出干净的一条释义：只留「指…／比喻…」之后的定义性小句，
// 一碰到语境评价（符合文意、与…不符、当选、排除…）就截断。
function tidyDef(s) {
  // 去掉分号串联里近乎重复的片段："指阻止、使停止；指阻止" -> "指阻止、使停止"
  var segs = String(s || '').split(/[；;]/).map(function (x) { return x.trim(); }).filter(Boolean);
  if (segs.length < 2) return String(s || '').trim();
  var core = function (x) {
    return x.replace(/^(?:泛指|指的是|是指|指|即|谓|形容|表示|用来|用以)/, '').replace(/[，,。、：:\s]/g, '');
  };
  var kept = [], prev = '';
  for (var i = 0; i < segs.length; i++) {
    var c = core(segs[i]);
    if (!c) continue;
    if (prev && (prev.indexOf(c) >= 0 || c.indexOf(prev) >= 0)) continue;
    kept.push(segs[i]);
    prev = prev && prev.length >= c.length ? prev : (prev + c).slice(-Math.max(prev.length, c.length) - 6);
    prev = prev || c;
    prev = kept.join('').replace(/[，,。、：:\s]/g, '').replace(/^(?:泛指|指的是|是指|指|即|谓|形容|表示|用来|用以)/, '');
  }
  return kept.join('；');
}
function defOf(s, w) {
  const t0 = String(s || '');
  let pos = -1;
  for (const [l, r] of [['“', '”'], ['"', '"'], ['「', '」'], ['‘', '’']]) {
    const i = t0.indexOf(l + w + r);
    if (i >= 0) { pos = i + (l + w + r).length; break; }
  }
  if (pos < 0) {
    const i = t0.indexOf(w);
    if (i < 0) return '';
    pos = i + w.length;
  }
  let tail = t0.slice(pos).replace(/^[”"』’]+/, '');
  tail = tail.replace(/^[（(][^）)]{0,12}[）)]/, '').replace(/^[，,、：:\s]+/, '');
  let lead = '';
  for (const L of DEF_LEADS) { if (tail.indexOf(L) === 0) { lead = L; break; } }
  if (!lead) return '';
  let body = tail.slice(lead.length).split(/[。\n]/)[0];
  if (/^(?:转折|递进|并列|因果|条件|假设|让步|对比|解释|强调|总起|总结|照应|修饰|限定)/.test(body)) return '';
  const keep = [];
  for (const c of body.split(/[，,；;]/)) {
    const cc = c.trim();
    if (!cc) continue;
    if (DEF_META_START.test(cc) || DEF_META_ANY.test(cc) || /[“”]/.test(cc)) break;
    keep.push(cc);
  }
  let out = keep.join('，').replace(/^[，,；;、\s]+|[，,；;、\s]+$/g, '');
  if (!out) return '';
  if (out.length > 70) out = out.slice(0, 70).replace(/[，,；;、\s]+$/, '') + '…';
  return tidyDef(lead + out);
}

function isDefinition(s, w) {
  if (s.includes('出处')) return false;
  const quoted = s.includes('“' + w + '”') || s.includes('"' + w + '"') || s.includes('「' + w + '」');
  return quoted && /指|是指|意为|表示/.test(s);
}

function buildOptionNotes(analysis, opts) {
  const notes = {};
  if (!analysis) return notes;
  const re = /([A-H])\s*(?:项|选项|[.．])/g;
  const marks = [];
  let m;
  while ((m = re.exec(analysis)) !== null) {
    if (m.index > 0 && /[、,，]/.test(analysis[m.index - 1])) continue;
    marks.push({ L: m[1], idx: m.index, end: m.index + m[0].length });
  }
  for (let i = 0; i < marks.length; i++) {
    const stop = i + 1 < marks.length ? marks[i + 1].idx : analysis.length;
    let seg = analysis.slice(marks[i].end, stop).trim();
    const segs = seg.split(/[。；;\n]/).map((s) => s.replace(/^[，,、\s]+/, '').trim()).filter(Boolean);
    seg = segs[0] || '';
    if (seg.length < 10 && segs[1]) seg += '；' + segs[1];
    const cut = seg.search(/[A-H]\s*(?:项|选项|三项)/);
    if (cut > 0) seg = seg.slice(0, cut).trim();
    seg = seg.replace(/[，,、；;\s]+$/, '');
    if (seg.length < 4) continue;
    (notes[marks[i].L] = notes[marks[i].L] || []).push(clip(seg, 110));
  }
  for (const L of Object.keys(notes)) notes[L] = dedupeList(notes[L], (x) => x.slice(0, 20), 2);
  for (let i = 0; i < opts.length; i++) {
    const L = String.fromCharCode(65 + i);
    if (notes[L] && notes[L].length) continue;
    const parts = splitSlots(opts[i]).filter((w) => w.length >= 2);
    for (const w of parts) {
      const idx = analysis.indexOf(w);
      if (idx < 0) continue;
      const seg = analysis.slice(idx, idx + 90).split(/[。；\n]/)[0].trim();
      if (/指|比喻|形容|意为|表示|侧重|强调|用于/.test(seg)) { notes[L] = [clip(seg, 110)]; break; }
    }
  }
  return notes;
}

function clipAround(text, radius) {
  text = stripInstr(text);
  const i = text.indexOf('[[');
  if (i < 0) return clip(text, radius * 2);
  let start = Math.max(0, i - radius);
  let end = Math.min(text.length, i + radius * 2);
  const before = text.slice(0, start);
  const p = Math.max(before.lastIndexOf('。'), before.lastIndexOf('！'), before.lastIndexOf('？'), before.lastIndexOf('\n'));
  if (p >= 0) start = p + 1;
  const after = text.slice(end);
  const qs = [after.indexOf('。'), after.indexOf('！'), after.indexOf('？'), after.indexOf('\n')].filter((x) => x >= 0).sort((a, b) => a - b);
  if (qs.length) end = end + qs[0] + 1;
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

const KAOFA = [
  ['固定搭配', ['搭配', '固定搭配', '惯用', '组合']],
  ['程度轻重', ['程度', '过重', '过轻', '轻重', '语气过']],
  ['感情色彩', ['褒贬', '感情色彩', '贬义', '褒义', '色彩']],
  ['适用对象', ['适用对象', '修饰对象', '用于', '适用']],
  ['语义侧重', ['侧重', '侧重点', '强调', '语义差异', '语义']],
  ['语境呼应', ['语境', '呼应', '对应', '照应']],
  ['语体色彩', ['语体', '书面语', '口语']],
  ['望文生义', ['望文生义']],
  ['语义重复', ['重复', '赘余']],
  ['语法功能', ['词性', '语法', '作谓语', '作宾语', '成分']],
];

function kaofaOf(analysis, w) {
  const sents = sentencesWith(analysis, w);
  const pool = sents.length ? sents.join(' ') : analysis;
  const tags = [];
  for (const [name, kws] of KAOFA) if (kws.some((k) => pool.includes(k))) tags.push(name);
  return tags.length ? tags : ['语境辨析'];
}

function pickReason(analysis, w) {
  const sents = sentencesWith(analysis, w);
  const keys = ['不当', '不恰当', '不符', '排除', '程度', '过重', '过轻', '搭配不当', '误用', '不宜', '不能', '对象'];
  const hit = sents.find((s) => keys.some((k) => s.includes(k)));
  return clip(hit || sents[0] || '', 120);
}

  function fnv(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

  function sampleIds(list, cap, seed) {
  if (list.length <= cap) return { picked: list };
  const scored = list.map((r) => ({ r, k: fnv(seed + '|' + (r.questionId || r.id)) }));
  scored.sort((a, b) => a.k - b.k);
  return { picked: scored.slice(0, cap).map((x) => x.r) };
}

  function hitIds(word) {
    var c = HIT_CACHE.get(word);
    if (c) return c;
    var out = [];
    for (var i = 0; i < ROWS.length; i++) {
      if (HAYS[i].indexOf(word) >= 0) out.push({ id: ROWS[i].id, questionId: ROWS[i].questionId });
    }
    if (HIT_CACHE.size > 300) HIT_CACHE.clear();
    HIT_CACHE.set(word, out);
    return out;
  }

  function fetchRows(ids) {
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var r = BY_ID.get(ids[i]);
      if (r) out.push(r);
    }
    return out;
  }

  function cleanDefinition(s, w) {
  let t = String(s || '');
  const we = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const qi = t.search(new RegExp('[“"「]' + we + '[”"」]'));
  if (qi >= 0) {
    t = t.slice(qi).replace(new RegExp('^[“"「]' + we + '[”"」]\\s*'), '');
  } else {
    t = t.replace(/^[A-H]\s*(?:项|选项)?\s*[、，,]?\s*/, '');
  }
  t = t.replace(/^而?\s*/, '').replace(/^[，,、：:\s]+/, '');
  t = t.split(/[，,]\s*(?:与|和)[^，,]{0,30}(?:语义重复|重复|不符|矛盾|无关)/)[0];
  t = t.split(/[，,]\s*(?:与|和)?(?:文意|语境|文段|题意|语义)[^，,]{0,10}(?:不符|不合)/)[0];
  t = t.split(/[，,]\s*(?:文段|材料|题干)[^，,]{0,12}(?:并未|没有|未)/)[0];
  t = t.split(/[，,]\s*(?:并未|没有体现|未曾)/)[0];
  t = t.split(/[，,]\s*(?:故)?(?:排除|不选|错误|不当|不宜)/)[0];
  t = t.replace(/[，,；;、\s]+$/, '');
  return clip(t, 78);
}

function shortMeaning(s, w) {
  let t = String(s || '').replace(/\s+/g, ' ').trim();
  if (w) {
    const marks = [['“', '”'], ['"', '"'], ['「', '」']];
    for (const m of marks) {
      const j = t.indexOf(m[0] + w + m[1]);
      if (j >= 0) { t = t.slice(j + m[0].length + w.length + m[1].length); break; }
    }
  }
  t = t.replace(/^[，,、：:\s]+/, '');
  t = t.replace(/^[A-H]\s*(?:项|选项)?\s*[、，,：:]?\s*/, '');
  t = t.replace(/^[“"「][^”"」]{1,16}[”"」]\s*/, '');
  t = t.replace(/^(?:指|是指|意为|意思是|形容|表示|比喻|侧重|强调)\s*/, '');
  t = t.split(/[，,]\s*(?:符合|当选|正确|故|排除|不选|错误|不当|不符|与文意|与语境|和文意|文段|材料|题干)/)[0];
  t = t.split(/[，,]\s*与[^，,]{0,24}(?:搭配|语义|重复|不符|矛盾|无关)/)[0];
  t = t.split(/[，,]\s*(?:B|C|D|A)\s*项/)[0];
  t = t.replace(/[，,；;、\s]+$/, '');
  return clip(t, 60);
}

function pickFocus(anaSents, w) {
  const usable = (s) => /指|意为|是指|形容|表示|侧重|强调/.test(s);
  const cleanHit = anaSents.find((s) => isDefinition(s, w) && usable(s) && !/排除|不符|不当/.test(s));
  const softHit = anaSents.find((s) => usable(s) && !/排除|不符|不当/.test(s));
  const anyHit = anaSents.find((s) => isDefinition(s, w));
  const pick = cleanHit || softHit || anyHit;
  return pick ? cleanDefinition(pick, w) : '';
}

function runSearch(rawQ, scope) {
  const words = [...new Set(String(rawQ || '').split(/[,，、;；\s]+/).map((s) => s.trim()).filter(Boolean))];
  if (!words.length) return { words: [], stats: {}, collocations: {}, cooccur: [], scenes: {}, questions: [], total: 0 };

  const stats = {};
  const collocations = {};
  const scenes = {};
  const questions = [];
  const candidates = [];
  const seen = new Set();
  const optionSets = [];
  const SAMPLE = 300;

  for (const w of words) {
    const hits = hitIds(w, scope);
    const total = hits.length;
    const { picked } = sampleIds(hits, SAMPLE, w);
    const rows = picked.length ? fetchRows(picked.map((r) => r.id)) : [];
    const corpus = rows.map((r) => (r.content || '') + '\n' + (r.material || '') + '\n' + (r.analysis || '')).join('\u0001');
    const gcache = new Map();
    const rawMaps = { l: new Map(), r: new Map() };

    const st = { word: w, total, sampled: rows.length, asCorrect: 0, asDistractor: 0, inStem: 0, inMaterial: 0, inAnalysis: 0, unique: rows.length };
    const leftMap = new Map();
    const rightMap = new Map();
    const localSeen = new Set();
    const scene = { sample: 0, domains: new Map(), styles: new Map(), neg: 0, pos: 0, neu: 0, examples: [], contexts: [], contrasts: [], defs: [], kaofa: new Map(), loseTo: new Map(), degree: '', focus: '' };

    for (const row of rows) {
      if (localSeen.has(row.questionId)) continue;
      localSeen.add(row.questionId);
      const opts = Array.isArray(row.options) ? row.options : safeJson(row.options, []);
      const ai = answerIdx(row);
      const content = row.content || '';
      const material = row.material || '';
      const analysis = row.analysis || '';
      const optHit = opts.map((o, i) => (String(o).includes(w) ? i : -1)).filter((i) => i >= 0);
      const stemHit = content.includes(w);
      const matHit = material.includes(w);
      const anaHit = analysis.includes(w);
      const correctHit = optHit.includes(ai);
      const distractorHit = optHit.some((i) => i !== ai);
      if (correctHit) st.asCorrect++;
      if (distractorHit) st.asDistractor++;
      if (stemHit) st.inStem++;
      if (matHit) st.inMaterial++;
      if (anaHit) st.inAnalysis++;

      const anaSents = sentencesWith(analysis, w);
      const contentSents = sentencesWith(content, w);
      const matSents = sentencesWith(material, w);
      const evidence = [...contentSents, ...matSents, ...anaSents];
      let sentiLabel = 'neu';
      let qDomains = [];
      let kaoTags = [];

      if (correctHit || distractorHit || evidence.length) {
        scene.sample++;
        let sceneText = '';
        let exampleSents = [];
        if (correctHit) {
          sceneText = content + ' ' + anaSents.join(' ');
          exampleSents = anaSents.length ? anaSents : [content];
        } else if (distractorHit) {
          sceneText = anaSents.join(' ') || content;
          exampleSents = anaSents;
          const ans = competitorFor(opts, ai, w);
          if (ans && !ans.includes(w)) scene.loseTo.set(ans, (scene.loseTo.get(ans) || 0) + 1);
        } else {
          sceneText = evidence.join(' ');
          exampleSents = evidence;
        }

        for (const [name, kws] of DOMAINS) {
          if (kws.some((k) => sceneText.includes(k))) {
            scene.domains.set(name, (scene.domains.get(name) || 0) + 1);
            qDomains.push(name);
          }
        }
        for (const [name, kws] of STYLES) {
          const c = kws.reduce((n, k) => n + countOcc(sceneText, k), 0);
          if (c > 0) scene.styles.set(name, (scene.styles.get(name) || 0) + c);
        }
        let ng = 0, ps = 0;
        for (const k of NEG_WORDS) ng += countOcc(sceneText, k);
        for (const k of POS_WORDS) ps += countOcc(sceneText, k);
        if (ng > ps) { scene.neg++; sentiLabel = 'neg'; }
        else if (ps > ng) { scene.pos++; sentiLabel = 'pos'; }
        else { scene.neu++; sentiLabel = 'neu'; }

        kaoTags = kaofaOf(analysis, w);
        for (const k of kaoTags) scene.kaofa.set(k, (scene.kaofa.get(k) || 0) + 1);

        if ((correctHit || distractorHit) && ai >= 0 && opts[ai] != null) {
          const slots = splitSlots(opts[ai]);
          const tIdx = slotIndexFor(opts, ai, w);
          const isCloze = slots.length >= 1 && slots.every((s) => s.length <= 8) && /填入|横线|划横线/.test(content);
          if (tIdx >= 0 && slots.length && isCloze) {
            if (correctHit) {
              const f = buildFill(content, slots, tIdx, null);
              if (f.text.includes('[[')) scene.contexts.push({ text: clipAround(f.text, 70), paper: row.paperName, qid: row.questionId, kaofa: kaoTags });
            } else {
              const f = buildFill(content, slots, tIdx, null);
              const c = buildFill(content, slots, tIdx, '×' + w);
              if (f.text.includes('[[') && c.text.includes('[[')) {
                scene.contrasts.push({ text: clipAround(c.text, 70), correct: clipAround(f.text, 70), answer: slots[tIdx], reason: pickReason(analysis, w), paper: row.paperName, qid: row.questionId, kaofa: kaoTags });
              }
            }
          }
        }
        for (const s of anaSents) {
          const dTxt = defOf(s, w);
          if (dTxt) { scene.defs.push({ text: dTxt, clean: true, paper: row.paperName, qid: row.questionId }); break; }
        }

        for (const s of exampleSents) {
          if (!s || s.length < 6) continue;
          if (scene.examples.length < 30) scene.examples.push({ text: clip(s, 160), paper: row.paperName, role: correctHit ? 'correct' : distractorHit ? 'distractor' : 'stem' });
        }
        // 解析里「C项“某某”指……」是对选项的引用，紧贴引号的那种会在 collect 里被跳过；
        // 解析里真正的语境用法（如「无法遏制环境恶化」）仍然计入
        collectCollocations(evidence, w, leftMap, rightMap, row.questionId || row.id, opts, corpus, gcache, rawMaps);
        if (!scene.focus) {
          const fS = anaSents.length ? pickFocus(anaSents, w) : '';
          if (fS) scene.focus = fS;
        }
        if (!scene.degree) {
          const dS = anaSents.find((s) => /过重|过轻|偏重|偏轻|程度较轻|程度较重|较重|较轻/.test(s));
          if (dS) scene.degree = clip(dS, 78);
        }
      }

      if (seen.has(row.questionId)) continue;
      seen.add(row.questionId);
      optionSets.push({ qid: row.questionId, opts: opts.map(String) });

      let role = 'analysis';
      if (correctHit) role = 'correct';
      else if (distractorHit) role = 'distractor';
      else if (stemHit) role = 'stem';
      else if (matHit) role = 'material';

      candidates.push({
        id: row.id,
        qid: row.questionId,
        word: w,
        role,
        senti: sentiLabel,
        domains: qDomains,
        kaofa: kaoTags,
        chapter: row.chapter,
        paper: row.paperName,
        category: row.paperCategory,
        content: content.slice(0, 600),
        materialSnippet: matHit ? (matSents[0] || material.slice(0, 160)) : '',
        options: opts.map(String).slice(0, 8),
        optionNotes: buildOptionNotes(analysis, opts),
        answerIndex: ai,
        answerText: ai >= 0 && opts[ai] != null ? String(opts[ai]) : '',
        analysisSnippet: (anaSents.join(' ') || analysis.slice(0, 180)).slice(0, 200),
        hasAnalysis: !!analysis
      });
    }
    st.unique = localSeen.size;
    stats[w] = st;

    const top = (m) => {
      const pass = [...m.entries()].filter(([, v]) => v.ids.size >= 2 || v.c >= 3);
      // 「环境恶化」已经算进来了，就把同题数更短的「环境」让掉，避免同一处重复列两条
      const keep = pass.filter(([s, v]) => !pass.some(([t, u]) => t !== s && t.length > s.length && t.includes(s) && u.ids.size >= v.ids.size));
      return keep.sort((a, b) => (b[1].ids.size - a[1].ids.size) || (b[1].c - a[1].c)).slice(0, 12).map(([s, v]) => ({ s, c: v.c, q: v.ids.size }));
    };
    // 没到「2 题以上」门槛的，留几条原句里的真实搭配做参考展示
    const topRaw = (m) => [...m.entries()].sort((a, b) => b[1].c - a[1].c).slice(0, 3).map(([s, v]) => ({ s, c: v.c, q: v.ids.size }));
    collocations[w] = { left: top(leftMap), right: top(rightMap), leftRaw: topRaw(rawMaps.l), rightRaw: topRaw(rawMaps.r) };

    const seenEx = new Set();
    const examples = [];
    for (const e of scene.examples) {
      if (seenEx.has(e.text)) continue;
      seenEx.add(e.text);
      examples.push(e);
      if (examples.length >= 6) break;
    }
    scenes[w] = {
      sample: scene.sample,
      hitTotal: total,
      sampled: rows.length,
      focus: scene.focus || '',
      degree: scene.degree || '',
      domains: [...scene.domains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, count]) => ({ name, count })),
      styles: [...scene.styles.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => ({ name, count })),
      sentiment: { neg: scene.neg, pos: scene.pos, neu: scene.neu },
      kaofa: [...scene.kaofa.entries()].sort((a, b) => {
        const order = ['固定搭配', '程度轻重', '感情色彩', '适用对象', '语义侧重', '语体色彩', '望文生义', '语义重复', '语法功能', '语境呼应', '语境辨析'];
        const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
        return (ia - ib) || (b[1] - a[1]);
      }).slice(0, 6).map(([name, count]) => ({ name, count })),
      loseTo: [...scene.loseTo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, c]) => ({ s, c })),
      contexts: dedupeList(scene.contexts, (x) => x.text.replace(/[^\u4e00-\u9fa5]/g, '').slice(0, 24), 3),
      contrasts: dedupeList(scene.contrasts, (x) => x.text.replace(/[^\u4e00-\u9fa5]/g, '').slice(0, 24), 3),
      dict: tidyDef(meaningOf(w)),
      definitions: dedupeList(scene.defs, (x) => x.text.slice(0, 30), 2),
      examples
    };
  }

  const cooccur = [];
  if (words.length > 1) {
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j < words.length; j++) {
        const a = words[i], b = words[j];
        let n = 0;
        for (const o of optionSets) {
          if (o.opts.some((x) => x.includes(a)) && o.opts.some((x) => x.includes(b))) n++;
        }
        if (n > 0) cooccur.push({ a, b, count: n });
      }
    }
    cooccur.sort((x, y) => y.count - x.count);
  }

  const rank = { correct: 0, distractor: 1, stem: 2, material: 3, analysis: 4 };
  const QUOTA = { correct: 20, distractor: 12, stem: 8, material: 6, analysis: 5 };
  const byRole = { correct: [], distractor: [], stem: [], material: [], analysis: [] };
  for (const q of candidates) (byRole[q.role] || byRole.analysis).push(q);
  for (const k of Object.keys(byRole)) {
    const arr = byRole[k].sort((a, b) => fnv(a.word + '|' + a.id) - fnv(b.word + '|' + b.id));
    questions.push(...arr.slice(0, QUOTA[k] || 3));
  }
  questions.sort((a, b) => rank[a.role] - rank[b.role] || (a.paper || '').localeCompare(b.paper || ''));

  const diff = buildDiff(words, stats, collocations, scenes);

  return { words, stats, collocations, cooccur, scenes, questions, diff, total: questions.length, sampled: true };
}

// 近义词差异对照：全部来自真题证据（释义/解析原话、搭配统计、情感分布、反例胜负）
function buildDiff(words, stats, collocations, scenes) {
  if (words.length < 2) return null;
  const rows = words.map((w) => {
    const st = stats[w] || {};
    const sc = scenes[w] || {};
    const co = collocations[w] || { left: [], right: [] };
    const s = sc.sentiment || { neg: 0, pos: 0, neu: 0 };
    const tot = (s.neg || 0) + (s.pos || 0) + (s.neu || 0);
    let color = '中性';
    if (tot) {
      const ratio = ((s.neg || 0) - (s.pos || 0)) / tot;
      color = ratio > 0.15 ? '偏贬' : ratio < -0.15 ? '偏褒' : '中性';
    }
    return {
      word: w,
      hitTotal: st.total || 0,
      sampled: st.sampled || 0,
      focus: sc.focus || '',
      degree: sc.degree || '',
      color,
      colorStat: '贬' + (s.neg || 0) + '/褒' + (s.pos || 0) + '/中' + (s.neu || 0),
      // 只保留重复出现的搭配，避免自动切分出的偶发二字噪声
      objects: (function () {
        const arr = (co.right && co.right.length) ? co.right : (co.left || []);
        const strong = arr.filter((x) => (x.c || 0) >= 2);
        return strong.length ? strong : arr.slice(0, 2);
      })(),
      colloc: co.left || [],
      rival: sc.loseTo || [],
      asCorrect: st.asCorrect || 0,
      asDistractor: st.asDistractor || 0
    };
  });
  return { rows };
}

  function mdFmt(t) {
  return String(t || '').replace(/\[\[([\s\S]*?)\]\]/g, '**$1**');
}

function mdReport(data, rawQ) {
  const lines = [];
  lines.push('# 词条：' + (data.words[0] || rawQ));
  lines.push('');
  lines.push('## 词群');
  lines.push(data.words.join(' / '));
  lines.push('');
  lines.push('## 词义速览');
  for (const w of data.words) {
    const sc = data.scenes[w];
    const c = data.collocations[w] || { left: [], right: [] };
    const defs = [...new Set((sc.definitions || []).map((e) => (e.clean ? e.text : shortMeaning(e.text, w))).filter(Boolean))];
    const meaning = (sc.dict && sc.dict.trim()) || (defs.length ? defs.join('；') : (sc.focus ? shortMeaning(sc.focus, w) : '解析未给出直接释义'));
    const uses = [
      ...c.left.map((x) => ({ ...x, side: '左' })),
      ...c.right.map((x) => ({ ...x, side: '右' }))
    ].sort((a, b) => (b.q || b.c) - (a.q || a.c) || b.c - a.c).slice(0, 8);
    lines.push('');
    lines.push('### ' + w);
    lines.push('- ' + (defs.length ? '释义' : '语义侧重') + '：' + meaning);
    lines.push('- 常用搭配（抽样 ' + sc.sampled + ' 题）：' + (uses.map((x) => (x.side === '左' ? x.s + '·' + w : w + '·' + x.s) + '（' + (x.q || x.c) + '题/' + x.c + '次）').join('、') || '这批题里它多出现在选项位置，前后没有重复成分'));
    lines.push('- 常见语境：' + (sc.domains.slice(0, 4).map((d) => d.name + '(' + d.count + '题)').join('、') || '—'));
    if (sc.kaofa && sc.kaofa.length) lines.push('- 考法：' + sc.kaofa.slice(0, 4).map((k) => k.name + '(' + k.count + ')').join('、'));
    if (sc.contexts && sc.contexts[0]) lines.push('- 正确语境：' + mdFmt(sc.contexts[0].text) + '　——' + (sc.contexts[0].paper || ''));
  }
  lines.push('');
  lines.push('## 使用场景卡（均基于真题统计）');
  for (const w of data.words) {
    const sc = data.scenes[w];
    const c = data.collocations[w] || { left: [], right: [] };
    lines.push('');
    lines.push('### ' + w + '（样本 ' + sc.sampled + ' / 命中 ' + sc.hitTotal + ' 题）');
    lines.push('- 主题领域：' + (sc.domains.map((d) => d.name + '(' + d.count + ')').join('、') || '样本不足，未能归类'));
    lines.push('- 语体倾向：' + (sc.styles.map((d) => d.name + '(' + d.count + ')').join('、') || '无明显标记'));
    lines.push('- 情感语境：负面 ' + sc.sentiment.neg + ' / 正面 ' + sc.sentiment.pos + ' / 中性 ' + sc.sentiment.neu);
    lines.push('- 常见对象：左 ' + (c.left.map((x) => x.s + '(' + x.c + '次/' + (x.q || 0) + '题)').join('、') || '—') + '；右 ' + (c.right.map((x) => x.s + '(' + x.c + '次/' + (x.q || 0) + '题)').join('、') || '—'));
    if (sc.kaofa && sc.kaofa.length) lines.push('- 考法分布：' + sc.kaofa.map((x) => x.name + '(' + x.count + ')').join('、'));
    if (sc.loseTo.length) lines.push('- 反例（作干扰项时败给）：' + sc.loseTo.map((x) => x.s + '(' + x.c + ')').join('、'));
    if (sc.contexts && sc.contexts.length) {
      lines.push('- 正确语境（原题回填）：');
      for (const e of sc.contexts) lines.push('  - ' + mdFmt(e.text) + '　——' + (e.paper || '') + '｜' + (e.kaofa || []).join('/'));
    }
    if (sc.contrasts && sc.contrasts.length) {
      lines.push('- 反例对照：');
      for (const e of sc.contrasts) lines.push('  - ' + mdFmt(e.text) + '（本题正解：' + e.answer + '）' + (e.reason ? '　理由：' + e.reason : '') + '　——' + (e.paper || ''));
    }
    if (sc.definitions && sc.definitions.length) {
      lines.push('- 释义原话：');
      for (const e of sc.definitions) lines.push('  - ' + e.text + '　——' + (e.paper || ''));
    }
  }
  lines.push('');
  if (data.diff && data.diff.rows.length) {
    lines.push('## 近义词差异对照（自动归纳，均取真题证据）');
    lines.push('');
    lines.push('| 词 | 语义侧重 | 程度轻重 | 感情色彩 | 典型搭配 | 常败给 |');
    lines.push('|---|---|---|---|---|---|');
    for (const r of data.diff.rows) {
      const obj = (r.objects || []).slice(0, 3).map((x) => x.s + '(' + x.c + ')').join('、') || '—';
      const riv = (r.rival || []).slice(0, 2).map((x) => x.s + '(' + x.c + ')').join('、') || '—';
      lines.push('| ' + [r.word, r.focus || '—', r.degree || '—', r.color + '（' + r.colorStat + '）', obj, riv].join(' | ') + ' |');
    }
    lines.push('');
    lines.push('> 侧重/程度取自解析原话，色彩按命中语境统计，对象为右邻搭配频次。');
  }
  lines.push('');
  if (data.cooccur.length) {
    lines.push('## 同组共现（命题人对照考查）');
    for (const c of data.cooccur) lines.push(`- ${c.a} ↔ ${c.b}：${c.count} 题`);
    lines.push('');
  }
  lines.push('## 真题语境');
  const groups = { correct: '作为正确项', distractor: '作为干扰项', stem: '题干/材料命中', material: '题干/材料命中', analysis: '仅解析命中' };
  const shown = { correct: 12, distractor: 8, stem: 5, material: 3, analysis: 2 };
  const used = {};
  for (const q of data.questions) {
    const k = groups[q.role];
    used[k] = used[k] || 0;
    if (used[k] >= (shown[q.role] || 0)) continue;
    used[k]++;
    lines.push('');
    lines.push(`### [${k}] ${q.paper || ''} · ${q.chapter || ''}`);
    lines.push(q.content.replace(/\n/g, ' '));
    q.options.forEach((o, i) => {
      const L = String.fromCharCode(65 + i);
      const nt = ((q.optionNotes || {})[L] || []).join('；');
      lines.push(`- ${L}. ${o}${i === q.answerIndex ? '  ✔' : ''}${nt ? '　（' + nt + '）' : ''}`);
    });
    if (q.analysisSnippet) lines.push('> ' + q.analysisSnippet.replace(/\n/g, ' '));
  }
  lines.push('');
  lines.push('## 易错点');
  lines.push('- ');
  lines.push('');
  lines.push(`> 统计：${data.words.map((w) => `${w} 命中${data.stats[w].total}题／抽样${data.stats[w].sampled}题(正确项${data.stats[w].asCorrect}/干扰项${data.stats[w].asDistractor})`).join('；')}`);
  // 人民网语料
  var anyPeople = false;
  for (const w of data.words) {
    const items = peopleForSync(w) || [];
    if (!items.length) continue;
    anyPeople = true;
    lines.push('');
    lines.push('## 人民网语料 · ' + w);
    for (const it of items) {
      lines.push('');
      lines.push('### [' + it.t + '](' + it.u + ')');
      for (const s of (it.s || [])) lines.push('> ' + s);
      lines.push('> —— ' + (it.f || '') + (it.d ? ' · ' + it.d : '') + ' · 人民网');
    }
  }
  if (anyPeople) lines.push('', '> 人民网语料为公开报道，版权归原作者所有，仅供个人学习。');
  return lines.join('\n');
}

  /* ---------- 静态数据加载 ---------- */
  var LOAD_EL = null;
  var STYLE_ADDED = false;

  function ensureStyle() {
    if (STYLE_ADDED) return;
    STYLE_ADDED = true;
    var st = document.createElement('style');
    st.textContent = '#__loadbar{position:fixed;left:0;right:0;top:0;z-index:99999;background:#0d1117;border-bottom:1px solid #30363d;padding:8px 12px;font:12px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#c9d1d9;box-shadow:0 2px 8px rgba(0,0,0,.35)}#__loadbar .t{margin-bottom:5px}#__loadbar .b{height:5px;background:#21262d;border-radius:3px;overflow:hidden}#__loadbar .b i{display:block;height:100%;background:linear-gradient(90deg,#2f81f7,#3fb950);transition:width .2s}#__loadbar .c{float:right;color:#8b949e;cursor:pointer;margin-left:10px}';
    document.head.appendChild(st);
  }

  function showLoad(text, pct, canClose) {
    ensureStyle();
    if (!LOAD_EL) {
      LOAD_EL = document.createElement('div');
      LOAD_EL.id = '__loadbar';
      document.body.appendChild(LOAD_EL);
    }
    LOAD_EL.innerHTML = '<div class="t">' + text + (canClose ? '<span class="c" id="__loadclose">收起</span>' : '') + '</div>' +
      '<div class="b"><i style="width:' + Math.max(0, Math.min(100, pct || 0)) + '%"></i></div>';
    var c = document.getElementById('__loadclose');
    if (c) c.onclick = function () { hideLoad(); };
  }

  function hideLoad() {
    if (LOAD_EL) { LOAD_EL.remove(); LOAD_EL = null; }
  }

  function idbOpen() {
    return new Promise(function (res, rej) {
      try {
        var r = indexedDB.open('word-static', 1);
        r.onupgradeneeded = function () { try { r.result.createObjectStore('kv'); } catch (e) {} };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      } catch (e) { rej(e); }
    });
  }
  function idbGet(k) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction('kv', 'readonly');
        var q = t.objectStore('kv').get(k);
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { rej(q.error); };
      });
    }).catch(function () { return null; });
  }
  function idbSet(k, v) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction('kv', 'readwrite');
        t.objectStore('kv').put(v, k);
        t.oncomplete = function () { res(); };
        t.onerror = function () { rej(t.error); };
      });
    }).catch(function () {});
  }

  function getVersion() {
    return fetch('data/version.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function isGhPages() {
    return /\.github\.io$/.test(location.hostname);
  }
  function qs(v) {
    return '?v=' + encodeURIComponent(v);
  }
  function localUrl(v) {
    return 'data/words.json.gz' + qs(v);
  }
  function cdnHosts(v) {
    var q = qs(v);
    return [
      'https://fastly.jsdelivr.net/gh/shepherd27/kaogong-word-site@main/data/words.json.gz' + q,
      'https://gcore.jsdelivr.net/gh/shepherd27/kaogong-word-site@main/data/words.json.gz' + q,
      'https://cdn.jsdelivr.net/gh/shepherd27/kaogong-word-site@main/data/words.json.gz' + q
    ];
  }

  function decompressBlob(blob) {
    if (typeof DecompressionStream !== 'undefined') {
      return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text();
    }
    // 老浏览器（如 iOS Safari < 16.4）用 pako 后备解压
    if (typeof pako === 'undefined') {
      return Promise.reject(new Error('当前浏览器不支持 gzip 解压，请升级浏览器'));
    }
    return blob.arrayBuffer().then(function (buf) {
      var out = pako.ungzip(new Uint8Array(buf));
      return new TextDecoder('utf-8').decode(out);
    });
  }

  function readResponse(res, onProgress, total, onData) {
    if (!res.body || !res.body.getReader) {
      return res.blob().then(decompressBlob);
    }
    var reader = res.body.getReader();
    var chunks = [];
    var got = 0;
    function pump() {
      return reader.read().then(function (x) {
        if (x.done) return decompressBlob(new Blob(chunks));
        chunks.push(x.value);
        got += x.value.length;
        if (onProgress) onProgress(got, total);
        if (onData) onData();
        return pump();
      });
    }
    return pump();
  }

  function fetchWhole(urls, onProgress) {
    var i = 0;
    function tryNext(lastErr) {
      if (i >= urls.length) return Promise.reject(lastErr || new Error('题库加载失败'));
      var url = urls[i++];
      var ctrl = new AbortController();
      var idle = null;
      function arm() {
        clearTimeout(idle);
        idle = setTimeout(function () { ctrl.abort(); }, 45000);
      }
      arm();
      return fetch(url, { cache: 'no-store', signal: ctrl.signal }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var total = Number(res.headers.get('content-length') || 0);
        return readResponse(res, onProgress, total, arm);
      }).then(function (text) {
        clearTimeout(idle);
        return text;
      }).catch(function (e) {
        clearTimeout(idle);
        return tryNext(e);
      });
    }
    return tryNext();
  }

  /* jsDelivr 大文件直连容易被网络重置，改成 1MB Range 分片 + 多 CDN 重试 */
  function downloadChunked(v, bytes, onProgress) {
    var hosts = cdnHosts(v);
    var CHUNK = 1024 * 1024;
    var total = Number(bytes) || 0;
    if (!total) return Promise.reject(new Error('缺少分片大小'));
    var n = Math.ceil(total / CHUNK);
    var parts = new Array(n);
    var loaded = 0;
    var next = 0;
    var fullBlob = null;
    var failed = null;

    function getChunk(i, attempt) {
      if (fullBlob) return Promise.resolve();
      if (attempt >= 3) return Promise.reject(new Error('分片下载失败'));
      var host = attempt === 0 ? hosts[0] : (attempt === 1 ? hosts[1] : hosts[2]);
      var start = i * CHUNK;
      var end = Math.min(total - 1, start + CHUNK - 1);
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 25000);
      return fetch(host, {
        headers: { Range: 'bytes=' + start + '-' + end },
        cache: 'no-store',
        signal: ctrl.signal
      }).then(function (res) {
        if (res.status === 200) {
          return res.blob().then(function (b) { clearTimeout(timer); fullBlob = b; next = n; });
        }
        if (res.status !== 206) { clearTimeout(timer); throw new Error('HTTP ' + res.status); }
        return res.arrayBuffer().then(function (buf) {
          clearTimeout(timer);
          if (buf.byteLength !== end - start + 1) throw new Error('分片长度不符');
          if (fullBlob) return;
          parts[i] = new Uint8Array(buf);
          loaded += buf.byteLength;
          onProgress(loaded, total);
        });
      }).catch(function (e) {
        clearTimeout(timer);
        if (fullBlob) return;
        return new Promise(function (r) { setTimeout(r, 400 * (attempt + 1)); }).then(function () {
          return getChunk(i, attempt + 1);
        });
      });
    }

    function worker() {
      if (next >= n || fullBlob) return Promise.resolve();
      var i = next++;
      return getChunk(i, 0).then(worker).catch(function (e) { failed = failed || e; });
    }

    var workers = [];
    for (var w = 0; w < 4; w++) workers.push(worker());
    return Promise.all(workers).then(function () {
      if (fullBlob) return decompressBlob(fullBlob);
      if (failed) throw failed;
      return decompressBlob(new Blob(parts));
    });
  }

  // 原题库用连续不换行空格表示横线，网页里会完全看不见，这里换成可见的横线标记
  function blankify(s) {
    return String(s || '')
      .replace(/[\u00a0\u3000][ \u00a0\u3000]{1,}/g, '____')
      .replace(/(^|\n)[\u3000 ]{2,}/g, '$1');
  }

  function parseRows(text) {
    var d = JSON.parse(text);
    var ch = d.chapters || [];
    var pa = d.papers || [];
    var rows = new Array(d.rows.length);
    for (var i = 0; i < d.rows.length; i++) {
      var r = d.rows[i];
      rows[i] = {
        id: r[0],
        questionId: r[1],
        chapter: ch[r[2]] || '',
        content: blankify(r[3] || ''),
        options: r[4] || [],
        answerIndex: r[5],
        material: blankify(r[6] || ''),
        analysis: r[7] || '',
        paperName: pa[r[8]] || ''
      };
    }
    return rows;
  }

  function initData(text) {
    var rows = parseRows(text);
    ROWS = rows;
    BY_ID = new Map();
    for (var j = 0; j < rows.length; j++) BY_ID.set(rows[j].id, rows[j]);
    HAYS = rows.map(function (r) {
      return [r.content, JSON.stringify(r.options), r.material, r.analysis].filter(Boolean).join('\n');
    });
    HIT_CACHE.clear();
  }

  /* ---------- 补充题库（事业单位联考 C 类逻辑填空） ---------- */
  var SUP_IDB = 'supplement:v1';
  var SUP_VER = '20261126a';
  function supUrls() {
    var local = 'data/supplement.json.gz?v=' + encodeURIComponent(SUP_VER);
    if (isGhPages()) {
      return [local].concat(cdnHosts(SUP_VER).map(function (u) {
        return u.replace('words.json.gz', 'supplement.json.gz');
      }));
    }
    return [local];
  }
  function mergeSupplement(text) {
    if (!text || !ROWS) return 0;
    var extra = parseRows(text);
    var added = 0;
    for (var i = 0; i < extra.length; i++) {
      var r = extra[i];
      if (BY_ID.has(r.id)) continue;
      BY_ID.set(r.id, r);
      ROWS.push(r);
      HAYS.push([r.content, JSON.stringify(r.options), r.material, r.analysis].filter(Boolean).join('\n'));
      added++;
    }
    if (added) HIT_CACHE.clear();
    return added;
  }
  function loadSupplement() {
    return idbGet(SUP_IDB).then(function (cached) {
      if (cached) { mergeSupplement(cached); return; }
      return fetchWhole(supUrls(), null).then(function (text) {
        mergeSupplement(text);
        idbSet(SUP_IDB, text);
      }).catch(function () { /* 补充包失败不影响主库 */ });
    }).catch(function () {});
  }

  /* ---------- 人民网语料（分片包：查询时只拉命中的那一片，别整包拖 945KB） ---------- */
  var PEOPLE_VER = '202612141625';
  var PEOPLE_N = 64;
  var PEOPLE_IDX = null;   // { word: 分片号 }
  var PEOPLE_SHARD = {};   // 分片号 -> { word: [{t,u,s,f,d}] }
  var PEOPLE_IDX_IDB = 'people-idx:' + PEOPLE_VER;
  var PEOPLE_SHARD_IDB = 'people-shard:' + PEOPLE_VER + ':';
  function peopleUrlList(file) {
    var local = 'data/people/' + file + '.json.gz?v=' + encodeURIComponent(PEOPLE_VER);
    if (isGhPages()) {
      var cdn = cdnHosts(PEOPLE_VER).map(function (u) {
        return u.replace('words.json.gz', 'people/' + file + '.json.gz');
      });
      return cdn.concat([local]);
    }
    return [local];
  }
  var PEOPLE_IDX_PROMISE = null;
  function loadPeopleIdx() {
    if (PEOPLE_IDX) return Promise.resolve(PEOPLE_IDX);
    if (PEOPLE_IDX_PROMISE) return PEOPLE_IDX_PROMISE;
    PEOPLE_IDX_PROMISE = idbGet(PEOPLE_IDX_IDB).then(function (cached) {
      if (cached) {
        try { PEOPLE_IDX = JSON.parse(cached).w || {}; } catch (e) {}
        if (PEOPLE_IDX) return PEOPLE_IDX;
      }
      return fetchWhole(peopleUrlList('idx'), null).then(function (text) {
        try { PEOPLE_IDX = JSON.parse(text).w || {}; } catch (e) { PEOPLE_IDX = {}; }
        idbSet(PEOPLE_IDX_IDB, text);
        return PEOPLE_IDX;
      });
    }).catch(function () { PEOPLE_IDX = PEOPLE_IDX || {}; return PEOPLE_IDX; });
    return PEOPLE_IDX_PROMISE;
  }
  function loadShard(no) {
    if (PEOPLE_SHARD[no]) return Promise.resolve(PEOPLE_SHARD[no]);
    var file = 's' + (no < 10 ? '0' : '') + no;
    return idbGet(PEOPLE_SHARD_IDB + no).then(function (cached) {
      if (cached) {
        try { PEOPLE_SHARD[no] = JSON.parse(cached).w || {}; } catch (e) {}
        if (PEOPLE_SHARD[no]) return PEOPLE_SHARD[no];
      }
      return fetchWhole(peopleUrlList(file), null).then(function (text) {
        try { PEOPLE_SHARD[no] = JSON.parse(text).w || {}; } catch (e) { PEOPLE_SHARD[no] = {}; }
        idbSet(PEOPLE_SHARD_IDB + no, text);
        return PEOPLE_SHARD[no];
      });
    });
  }
  function peopleFor(word) {
    var w = String(word || '').trim();
    if (!w) return Promise.resolve([]);
    return loadPeopleIdx().then(function (idx) {
      var no = idx[w];
      if (no === undefined || no === null) return [];
      return loadShard(no).then(function (m) { return (m && m[w]) || []; });
    }).catch(function () { return []; });
  }
  function peopleForSync(word) {
    var w = String(word || '').trim();
    if (!PEOPLE_IDX || !w) return [];
    var no = PEOPLE_IDX[w];
    if (no === undefined || no === null) return [];
    var m = PEOPLE_SHARD[no];
    return (m && m[w]) || [];
  }


  /* ---------- 常用词表（判断取出来的字组是不是一个词，避免半截字） ---------- */
  var LEX_IDB = 'lexicon:v1';
  var LEX_VER = '20261129a';
  var LEXICON = null;
  function lexUrls() {
    var local = 'data/lexicon.json.gz?v=' + encodeURIComponent(LEX_VER);
    if (isGhPages()) {
      return [local].concat(cdnHosts(LEX_VER).map(function (u) {
        return u.replace('words.json.gz', 'lexicon.json.gz');
      }));
    }
    return [local];
  }
  function loadLexicon() {
    return idbGet(LEX_IDB).then(function (cached) {
      if (cached) { try { LEXICON = JSON.parse(cached).w || null; } catch (e) {} return; }
      return fetchWhole(lexUrls(), null).then(function (text) {
        try { LEXICON = JSON.parse(text).w || null; } catch (e) {}
        idbSet(LEX_IDB, text);
      }).catch(function () {});
    }).catch(function () {});
  }

  /* ---------- 词典释义（现代汉语词典风格，优先于解析原话） ---------- */
  var MEAN_IDB = 'mean:v3';
  var MEAN_VER = '20261214b';
  var MEAN = null;
  function meanUrls() {
    // 只走本站：jsDelivr 的 @main 会按路径缓存旧文件，新版词典会被它盖住
    return ['data/mean.json.gz?v=' + encodeURIComponent(MEAN_VER)];
  }
  function loadMean() {
    return idbGet(MEAN_IDB).then(function (cached) {
      if (cached) { try { MEAN = JSON.parse(cached); } catch (e) {} window.__meanDbg = { src: 'idb', n: MEAN ? Object.keys(MEAN).length : -1, len: cached ? cached.length : 0 }; if (MEAN) return; }
      return fetchWhole(meanUrls(), null).then(function (text) {
        try { MEAN = JSON.parse(text); } catch (e) { MEAN = null; }
        window.__meanDbg = { src: 'net', n: MEAN ? Object.keys(MEAN).length : -1, len: text.length };
        if (MEAN) idbSet(MEAN_IDB, text);
      }).catch(function () {});
    }).catch(function () {});
  }

  /* ---------- AI 释义（人工核准的口语化释义，覆盖词典未收的高频词） ---------- */
  var AIDEF_IDB = 'aidef:v3';
  var AIDEF_VER = '20261214c';
  var AIDEF = null;
  function loadAidef() {
    return idbGet(AIDEF_IDB).then(function (cached) {
      if (cached) { try { AIDEF = JSON.parse(cached).w || null; } catch (e) {} if (AIDEF) return; }
      return fetchWhole(['data/aidef.json.gz?v=' + encodeURIComponent(AIDEF_VER)], null).then(function (text) {
        try { AIDEF = JSON.parse(text).w || null; } catch (e) { AIDEF = null; }
        if (AIDEF) idbSet(AIDEF_IDB, text);
      }).catch(function () {});
    }).catch(function () {});
  }
  /* ---------- 在线查询：词不在本地词典时，按首字拉取词典分片（64 片，按需 100KB） ---------- */
  var DICT_VER = '20261214d';
  var DICT_N = 64;
  var DICT_IDB = 'dict:v3:';
  var DICT_SHARD = {};      // 片号 -> {词: 释义}
  var ODEF = {};            // 已查到的在线释义（持久化，越用越全）
  var ODEF_IDB = 'odef:v3';
  var ODEF_DIRTY = false;

  function loadOdef() {
    return idbGet(ODEF_IDB).then(function (cached) {
      if (!cached) return;
      var j; try { j = JSON.parse(cached); } catch (e) { return; }
      if (j && typeof j === 'object') ODEF = j;
    }).catch(function () {});
  }
  function saveOdef() {
    if (!ODEF_DIRTY) return;
    ODEF_DIRTY = false;
    var keep = {}, n = 0;
    for (var k in ODEF) { if (n++ > 6000) break; keep[k] = ODEF[k]; }
    idbSet(ODEF_IDB, JSON.stringify(keep));
  }
  function shardNo(w) { return w.charCodeAt(0) % DICT_N; }
  function shardName(no) { return 'd' + (no < 10 ? '0' : '') + no; }
  function loadDictShard(no) {
    if (DICT_SHARD[no]) return Promise.resolve(DICT_SHARD[no]);
    return idbGet(DICT_IDB + no).then(function (cached) {
      if (cached) { try { DICT_SHARD[no] = JSON.parse(cached).w || {}; } catch (e) {} }
      if (DICT_SHARD[no]) return DICT_SHARD[no];
      return fetchWhole(['data/dict/' + shardName(no) + '.json.gz?v=' + encodeURIComponent(DICT_VER)], null).then(function (text) {
        try { DICT_SHARD[no] = JSON.parse(text).w || {}; } catch (e) { DICT_SHARD[no] = {}; }
        idbSet(DICT_IDB + no, text);
        return DICT_SHARD[no];
      });
    }).catch(function () { DICT_SHARD[no] = DICT_SHARD[no] || {}; return DICT_SHARD[no]; });
  }
  function onlineDef(w) {
    w = String(w || '').trim();
    if (!w || !/[\u4e00-\u9fa5]/.test(w)) return Promise.resolve('');
    var local = meaningOf(w);
    if (local) return Promise.resolve(tidyDef(local));
    if (ODEF[w]) return Promise.resolve(ODEF[w]);
    return loadDictShard(shardNo(w)).then(function (sh) {
      var t = (sh && sh[w]) || '';
      if (t) {
        t = tidyDef(t);
        // 只做了逐字解释（“越：跨过；俎：……”），没有整词义，直接不用
        if ((t.match(/：/g) || []).length >= 2 && t.indexOf('。') < 0) t = '';
        if (t) { ODEF[w] = t; ODEF_DIRTY = true; saveOdef(); }
      }
      return t;
    }).catch(function () { return ''; });
  }

  window.__onlineDef = onlineDef;

  function messyDef(t) {
    // 词典里多义项被冒号/分号串成一长串的，视为脏释义，交给在线分片重取
    if (!t) return true;
    var semi = (t.match(/[；;]/g) || []).length;
    if (semi >= 3) return true;
    if (t.indexOf('﹐') >= 0) return true;
    if (t.length > 42 && semi >= 2) return true;
    if (t.indexOf('：') > 0) return true;
    // 只做了逐字解释（“超：跨过；俎：……”），没有整词义
    if ((t.match(/：/g) || []).length >= 2 && !/[。]/.test(t.slice(1))) return true;
    return false;
  }
  function meaningOf(w) {
    if (AIDEF && AIDEF[w]) return AIDEF[w];
    var m = MEAN && MEAN[w];
    if (m && !messyDef(m)) return m;
    return '';
  }

  function loadData() {
    var version = '1';
    var bytes = 0;
    return getVersion().then(function (j) {
      version = (j && j.v) || '1';
      bytes = Number(j && j.bytes) || 0;
      return idbGet('words:' + version);
    }).then(function (cached) {
      if (cached) {
        initData(cached);
        return loadSupplement().then(loadPeopleIdx).then(loadLexicon).then(loadMean).then(loadAidef).then(loadOdef).then(restoreFavorites).then(function () { hideLoad(); });
      }
      showLoad('首次加载题库…（约 ' + (bytes ? (bytes / 1048576).toFixed(1) : '6') + 'MB，之后会缓存）', 0);
      var progress = function (got, total) {
        var pct = total ? Math.round(got / total * 100) : 0;
        showLoad('首次加载题库 ' + (got / 1048576).toFixed(1) + (total ? ' / ' + (total / 1048576).toFixed(1) : '') + ' MB（' + pct + '%）', pct);
      };
      var task;
      if (isGhPages()) {
        task = downloadChunked(version, bytes, progress).catch(function () {
          return fetchWhole(cdnHosts(version).concat([localUrl(version)]), progress);
        });
      } else {
        task = fetchWhole([localUrl(version)], progress).catch(function () {
          return downloadChunked(version, bytes, progress);
        });
      }
      return task.then(function (text) {
        showLoad('正在解析题库…', 100);
        initData(text);
        idbSet('words:' + version, text);
        return loadSupplement().then(loadPeopleIdx).then(loadLexicon).then(loadMean).then(loadAidef).then(loadOdef).then(restoreFavorites).then(function () { hideLoad(); });
      });
    });
  }

  function ensureData() {
    if (ROWS) return Promise.resolve();
    if (DATA_PROMISE) return DATA_PROMISE;
    DATA_PROMISE = loadData().catch(function (e) {
      DATA_PROMISE = null;
      hideLoad();
      throw e;
    });
    return DATA_PROMISE;
  }

  /* ---------- /api 兼容层 ---------- */
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;

  function jsonRes(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  function handleApi(u, init) {
    var p = u.pathname;
    if (p === '/api/favorites') {
      var favMethod = String((init && init.method) || 'GET').toUpperCase();
      var favWord = u.searchParams.get('w') || '';
      if (favMethod === 'POST') {
        if (!favWord) return Promise.resolve(jsonRes({ error: '缺少 w 参数' }, 400));
        addFavorite(favWord);
        return Promise.resolve(jsonRes({ ok: true, count: Object.keys(FAVORITES.words).length, word: FAVORITES.words[favWord] }));
      }
      if (favMethod === 'DELETE') {
        removeFavorite(favWord);
        return Promise.resolve(jsonRes({ ok: true, count: Object.keys(FAVORITES.words).length }));
      }
      // 收藏列表不等整库下载完：最多等 1.5 秒，拿不到就先返回（释义缺了也不影响列表）
      var warm = ensureData().catch(function () {});
      var quick = new Promise(function (res) { setTimeout(res, 1500); });
      return Promise.race([warm, quick]).then(function () {
        // 错题词是另一个脚本写进 localStorage 的，重新读一遍，免得拿到开页时的旧快照
        try { var fresh = loadFavorites(); if (fresh && fresh.words) FAVORITES = fresh; } catch (e) {}
        var favList = Object.keys(FAVORITES.words).map(function (k) {
          var it = FAVORITES.words[k] || {};
          var dd = meaningOf(k) || ODEF[k] || '';
          return Object.assign({}, it, { word: k, def: dd });
        });
        favList.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
        return jsonRes({ count: favList.length, words: favList });
      });
    }
    if (p === '/api/history') {
      var method = String((init && init.method) || 'GET').toUpperCase();
      if (method === 'DELETE') {
        var w = u.searchParams.get('w');
        if (w) delete HISTORY.words[w];
        else HISTORY = { words: {} };
        saveHistory();
        return Promise.resolve(jsonRes({ ok: true, count: Object.keys(HISTORY.words).length }));
      }
      var list = Object.keys(HISTORY.words).map(function (k) {
        var it = HISTORY.words[k] || {};
        return Object.assign({}, it, { word: k, def: it.def || meaningOf(k) });
      });
      list.sort(function (a, b) { return (b.last || 0) - (a.last || 0); });
      return Promise.resolve(jsonRes({ count: list.length, words: list }));
    }
    return ensureData().then(function () {
      if (p === '/api/search') {
        var q = u.searchParams.get('q') || '';
        var data = runSearch(q, 'verbal');
        if (u.searchParams.get('record') !== '0' && data.words.length) recordSearch(data, 'verbal', true);
        return jsonRes(data);
      }
      if (p === '/api/word') {
        var word = (u.searchParams.get('w') || '').trim();
        if (!word) return jsonRes({ error: '缺少 w 参数' }, 400);
        var wd = runSearch(word, 'verbal');
        recordSearch(wd, 'verbal', false);
        return jsonRes(wd);
      }
      if (p === '/api/people') {
        var pw = (u.searchParams.get('q') || '').trim();
        if (!pw) return jsonRes({ items: [] });
        return peopleFor(pw).then(function (items) { return jsonRes({ items: items || [] }); });
      }
      if (p === '/api/analysis') {
        var id = Number(u.searchParams.get('id'));
        var qid = u.searchParams.get('qid') || '';
        var row = null;
        if (Number.isInteger(id) && id > 0) row = BY_ID.get(id) || null;
        if (!row && qid) {
          for (var i = 0; i < ROWS.length; i++) {
            if (String(ROWS[i].questionId) === qid) { row = ROWS[i]; break; }
          }
        }
        return jsonRes({ analysis: (row && row.analysis) || '' });
      }
      return jsonRes({ error: 'not found' }, 404);
    }).catch(function (e) {
      return jsonRes({ error: String((e && e.message) || e) }, 500);
    });
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var u;
    try { u = new URL(url, location.href); } catch (e) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(e);
    }
    if (u.pathname.indexOf('/api/') !== 0) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(new Error('fetch 不可用'));
    }
    return handleApi(u, init || {});
  };

  /* 导出 Markdown：页面原来是 location.href='/api/export'，这里改成本地 Blob 下载 */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#exp') : null;
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var input = document.getElementById('q');
    var q = input ? input.value.trim() : '';
    if (!q) return;
    b.disabled = true;
    ensureData().then(function () {
      var data = runSearch(q, 'verbal');
      var md = mdReport(data, q);
      var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '词条-' + (data.words[0] || 'report') + '.md';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    }).catch(function (e2) {
      alert('导出失败：' + ((e2 && e2.message) || e2));
    }).then(function () { b.disabled = false; });
  }, true);

  window.__wordStatic = {
    ensureData: ensureData,
    search: function (q) { return runSearch(q, 'verbal'); },
    md: function (q) { return mdReport(runSearch(q, 'verbal'), q); },
    people: function (w) { return peopleFor(w); },
    peopleSync: function (w) { return peopleForSync(w); },
    rows: function () { return ROWS; },
    chunked: downloadChunked,
    whole: fetchWhole
  };

  function preload() {
    setTimeout(function () { ensureData().catch(function () {}); }, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preload);
  else preload();
})();
