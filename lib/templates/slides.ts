import { htmlShell, embedJson } from './shell.ts';
import type { Intent } from '../agent/intent.ts';
import { hasCap } from '../agent/spec.ts';

interface Slide {
  title: string;
  items: string[];
}

const SLIDE_SCENES: Record<string, Slide[]> = {
  '工作汇报': [
    { title: '本周工作汇报', items: ['汇报人：我 · 周期：本周'] },
    { title: '本周完成', items: ['完成核心需求开发与联调', '修复线上反馈的 3 个问题', '输出下周迭代排期'] },
    { title: '数据与进展', items: ['关键指标达成率 92%', '需求按时交付率 100%'] },
    { title: '下周计划', items: ['推进性能优化', '补齐自动化测试', '跟进用户反馈'] },
  ],
  '产品发布': [
    { title: '新品发布', items: ['一句话记住这次升级的核心价值'] },
    { title: '用户痛点', items: ['流程繁琐，上手成本高', '信息分散，难以统一查看', '缺少实时反馈'] },
    { title: '核心亮点', items: ['一句话生成可用应用', '实时预览与一键回退', '错误自动捕获并可修复'] },
    { title: '立即体验', items: ['打开链接即可试用', '欢迎反馈你的建议'] },
  ],
  '教学讲义': [
    { title: '本节课程', items: ['课程主题 · 课时安排'] },
    { title: '学习目标', items: ['理解核心概念', '掌握基本操作步骤', '能独立完成练习'] },
    { title: '重点讲解', items: ['概念一：定义与示例', '概念二：常见误区', '概念三：实践应用'] },
    { title: '课堂练习', items: ['完成一个最小示例', '记录遇到的问题', '下节课前提交'] },
  ],
  '项目路演': [
    { title: '项目路演', items: ['项目名称 · 一句话定位'] },
    { title: '问题与机会', items: ['目标用户的核心痛点', '市场规模与增长趋势', '现有方案的不足'] },
    { title: '我们的方案', items: ['核心能力与差异化', '技术壁垒与进度', '典型使用场景'] },
    { title: '商业模式与计划', items: ['收入模式', '获客路径', '里程碑与资金用途'] },
  ],
};

function cleanText(s: string): string {
  return s
    .replace(/^[\s>*\-+]+/, '')
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
}

// 把附件里的 markdown / 纯文本行拆成幻灯片：首个 # 作封面标题，## 及以下作分节标题，列表项作要点
function buildDeck(seed: string[], intent: Intent): Slide[] {
  const lines = seed.map((l) => String(l ?? '').trim()).filter(Boolean);
  const slides: Slide[] = [];
  let coverTitle = '';
  const coverMeta: string[] = [];
  let current: Slide | null = null;

  const pushSlide = (title: string) => {
    current = { title, items: [] };
    slides.push(current);
  };

  for (const raw of lines) {
    const h1 = raw.match(/^#\s+(.+)$/);
    const h2 = raw.match(/^#{2,4}\s+(.+)$/);
    const bullet = raw.match(/^(?:[-*+]\s+|\d+[.、)]\s*)(.+)$/);
    if (h1) {
      const text = cleanText(h1[1]);
      if (!coverTitle) {
        coverTitle = text;
      } else {
        pushSlide(text);
      }
      continue;
    }
    if (h2) {
      pushSlide(cleanText(h2[1]));
      continue;
    }
    if (bullet) {
      if (!current) pushSlide('要点');
      current!.items.push(cleanText(bullet[1]));
      continue;
    }
    if (!coverTitle) {
      coverTitle = cleanText(raw);
    } else {
      coverMeta.push(cleanText(raw));
    }
  }

  // 单页要点过多时按 4 条一页拆分，保持版面可读
  const pages: Slide[] = [];
  for (const s of slides) {
    if (s.items.length <= 4) {
      pages.push(s);
      continue;
    }
    for (let i = 0; i < s.items.length; i += 4) {
      pages.push({
        title: i === 0 ? s.title : `${s.title}（续）`,
        items: s.items.slice(i, i + 4),
      });
    }
  }

  if (!coverTitle && !pages.length) {
    // 确认了场景且没有附件内容：按场景给一份可直接讲的默认大纲
    if (intent.scene && SLIDE_SCENES[intent.scene]) {
      const deck = SLIDE_SCENES[intent.scene].map((s, i) =>
        i === 0 ? { title: `${intent.scene} · ${intent.title}`.slice(0, 40), items: s.items } : s,
      );
      return deck;
    }
    // 没有附件内容：按需求生成一份通用大纲
    return [
      { title: intent.prompt || intent.title, items: ['由 mini-Atoms 根据你的需求生成', '可用键盘 ← / → 翻页'] },
      { title: '内容大纲', items: ['背景与目标', '核心要点', '实施步骤', '注意事项'] },
      { title: '下一步', items: ['补充具体内容后重新生成', '或上传 Markdown / 文本文件自动成稿'] },
    ];
  }

  const cover: Slide = {
    title: coverTitle || intent.title,
    items: coverMeta.slice(0, 4),
  };
  if (!pages.length) {
    pages.push({ title: '内容要点', items: coverMeta.length ? coverMeta.slice(0, 4) : ['待补充要点'] });
    cover.items = [];
  }
  return [cover, ...pages];
}

export function slidesTemplate(intent: Intent, storageKey: string, seed: string[] = []): string {
  const deck = buildDeck(seed, intent);
  const themeToggle = hasCap(intent, 'themeToggle');
  const darkTheme = hasCap(intent, 'darkTheme');
  const notes = hasCap(intent, 'notes');
  const fullscreen = hasCap(intent, 'fullscreen');
  const toolBtns = [
    themeToggle ? '<button class="ghost" id="themeBtn" type="button">切换深色主题</button>' : '',
    fullscreen ? '<button class="ghost" id="fsBtn" type="button">全屏播放</button>' : '',
  ]
    .filter(Boolean)
    .join('');
  const notesPanel = notes
    ? `<div class="card" id="notesPanel" style="margin-top:12px">
  <div class="row"><strong>演讲备注</strong><span class="muted" id="noteTip" style="margin-left:auto">按当前页自动保存</span></div>
  <textarea id="notesArea" rows="3" placeholder="这一页想讲什么？写在这里，翻页时自动切换…"></textarea>
</div>`
    : '';

  const body = `
<h1>${intent.title}</h1>
<p class="sub">${intent.scene ? `场景：${intent.scene} · ` : ''}自动分页生成；支持按钮、键盘 ← / → 或空格翻页，当前页码自动记住</p>
<div class="deck-head">
  <span class="muted" id="deck-title"></span>
  <span class="row" style="gap:8px">
    <span class="muted" id="page"></span>
    ${toolBtns}
  </span>
</div>
<div class="progress" id="progress"><i id="bar"></i></div>
<div class="card stage" id="stage"></div>
<div class="row nav">
  <button class="ghost" id="prev" data-act="prev" type="button">← 上一页</button>
  <button id="next" data-act="next" type="button">下一页 →</button>
  <span class="muted" id="hint">也可以用键盘 ← / → 或空格翻页</span>
</div>
${notesPanel}`;

  const css = `
.deck-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.progress{height:6px;background:#e9ecf5;border-radius:99px;overflow:hidden;margin-bottom:12px}
.progress i{display:block;height:100%;width:0;background:var(--brand);transition:width .18s ease}
.stage{min-height:320px;display:flex;flex-direction:column;justify-content:center;padding:26px 28px}
.stage .kicker{font-size:12px;letter-spacing:.08em;color:var(--brand);font-weight:700;margin-bottom:8px}
.stage h2{font-size:24px;line-height:1.35;margin:0 0 14px}
.stage ul{margin:0;padding-left:20px;font-size:16px;line-height:1.8}
.stage li{margin:4px 0}
.stage.cover{text-align:center;align-items:center;background:linear-gradient(160deg,#fff 0%,#f3f5ff 100%)}
.stage.cover h2{font-size:30px;margin-bottom:10px}
.stage.cover ul{list-style:none;padding:0;color:var(--muted);font-size:15px}
.nav{margin-top:12px}
.nav button:disabled{opacity:.45;cursor:not-allowed}
body.dark{background:#12141c;color:#e8eaf2}
body.dark .card{background:#1c1f2b;border-color:#2c3143}
body.dark .stage.cover{background:linear-gradient(160deg,#1c1f2b 0%,#242a44 100%)}
body.dark .progress{background:#2c3143}
body.dark textarea,body.dark .ghost{background:#1c1f2b;color:#e8eaf2;border-color:#2c3143}
#notesArea{width:100%;margin-top:8px;resize:vertical}
@media(max-width:520px){.stage{min-height:260px;padding:18px 16px}.stage h2{font-size:21px}.stage.cover h2{font-size:24px}}
`;

  const script = `
var DECK = ${embedJson(deck)};
var CFG = ${embedJson({ themeToggle, darkTheme, notes, fullscreen })};
var saved = MA.load({ index: 0 });
var index = Math.max(0, Math.min(DECK.length - 1, Number(saved && saved.index) || 0));
var notesMap = (saved && saved.notes && typeof saved.notes === 'object') ? saved.notes : {};
var stageEl = document.getElementById('stage');
var pageEl = document.getElementById('page');
var barEl = document.getElementById('bar');
var titleEl = document.getElementById('deck-title');
var prevBtn = document.getElementById('prev');
var nextBtn = document.getElementById('next');
var notesArea = document.getElementById('notesArea');

function esc(s){
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function saveState(){
  var payload = { index: index, notes: notesMap };
  MA.save(payload);
}

function render(){
  var s = DECK[index] || { title: '', items: [] };
  var cover = index === 0;
  titleEl.textContent = (DECK[0] && DECK[0].title) || '';
  stageEl.className = 'card stage' + (cover ? ' cover' : '');
  stageEl.innerHTML =
    '<div class="kicker">' + (cover ? '演示文稿' : '第 ' + (index + 1) + ' 页') + '</div>' +
    '<h2>' + esc(s.title) + '</h2>' +
    (s.items && s.items.length
      ? '<ul>' + s.items.map(function(x){ return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      : '');
  pageEl.textContent = (index + 1) + ' / ' + DECK.length;
  barEl.style.width = Math.round(((index + 1) / DECK.length) * 100) + '%';
  prevBtn.disabled = index === 0;
  nextBtn.disabled = index === DECK.length - 1;
  if (notesArea){
    notesArea.value = notesMap[index] || '';
    var tip = document.getElementById('noteTip');
    if (tip) tip.textContent = '第 ' + (index + 1) + ' 页备注 · 自动保存';
  }
}

function go(delta){
  var next = Math.max(0, Math.min(DECK.length - 1, index + delta));
  if (next === index) return;
  index = next;
  saveState();
  render();
}

prevBtn.addEventListener('click', function(){ go(-1); });
nextBtn.addEventListener('click', function(){ go(1); });
document.addEventListener('keydown', function(e){
  if (e.key === 'ArrowLeft'){ go(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight' || e.key === ' '){ go(1); e.preventDefault(); }
});

if (notesArea){
  notesArea.addEventListener('input', function(){
    notesMap[index] = notesArea.value;
    saveState();
  });
}

if (CFG.themeToggle){
  var themeBtn = document.getElementById('themeBtn');
  if (themeBtn){
    var syncLabel = function(){
      themeBtn.textContent = document.body.classList.contains('dark') ? '切换浅色主题' : '切换深色主题';
    };
    themeBtn.addEventListener('click', function(){
      document.body.classList.toggle('dark');
      syncLabel();
    });
    syncLabel();
  }
}
if (CFG.darkTheme && !CFG.themeToggle){
  document.body.classList.add('dark');
}

if (CFG.fullscreen){
  var fsBtn = document.getElementById('fsBtn');
  if (fsBtn){
    fsBtn.addEventListener('click', function(){
      try {
        if (document.fullscreenElement){
          document.exitFullscreen();
        } else if (document.documentElement.requestFullscreen){
          document.documentElement.requestFullscreen();
        } else {
          document.body.classList.toggle('fullscreen');
        }
      } catch (e) {
        document.body.classList.toggle('fullscreen');
      }
    });
  }
}

render();
`;

  return htmlShell({ title: intent.title, theme: intent.theme, storageKey, body, script, css });
}
