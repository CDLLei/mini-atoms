import { analyzeIntent, buildIntent, truncatePrompt } from './intent.ts';
import type { Intent, TemplateKind } from './intent.ts';
import { selfCheck } from './selfcheck.ts';
import { generateMock } from './mock.ts';
import type { MockEvent } from './mock.ts';
import { classifyChat, classifyQuestion, isBroadRequest, qaReply, isTimeQuestion, timeReply } from './converse.ts';
import {
  normalizeFlow,
  refineSceneQuestion,
  DEFAULT_OPTION,
  CONFIRM_OPTION,
  isDefaultOption,
  isConfirmOption,
  isContinueOption,
  isExplicitSkip,
  isRequirementClear,
  isDetailedRequirement,
  applyFlowToIntent,
} from './refine.ts';
import type { RouteDecision } from './router.ts';
import {
  analyzeRequest,
  customClarifyReply,
  customFeatureQuestion,
  customFeatureCovered,
  customPlanQuestion,
  customPlanBrief,
  customProceedFromDefaultScene,
  customProceedFromDefaultFeature,
  customSpecBlock,
} from './custom.ts';
import type { CustomBrief } from './custom.ts';
import {
  extractSpec,
  mergeSpec,
  applySpec,
  looksLikeModification,
  specLabels,
  specSummary,
  FEATURES,
  ADDONS,
} from './spec.ts';
import { buildStorageKey } from '../templates/index.ts';

export interface GenerateLlmOptions {
  projectId: string;
  prompt: string;
  signal?: AbortSignal;
  mode?: 'team' | 'engineer';
  attachment?: import('./attachment.ts').Attachment;
  flow?: ReturnType<typeof normalizeFlow>;
  existing?: {
    kind: TemplateKind | 'custom' | 'backend';
    index?: number;
    title?: string;
    scene?: string;
    features?: string[];
    addons?: string[];
    /** 后端项目模板标识（ops / vuln） */
    recipe?: string;
    /** 自由创作版本的上一版代码（用于迭代修改） */
    code?: string;
  };
  /** AI 意图路由器的决策（存在时以模型判断为准，取代关键词规则） */
  route?: RouteDecision;
}

const KIND_TITLE: Record<TemplateKind, string> = {
  todo: '待办清单',
  notes: '快速笔记',
  kanban: '任务看板',
  form: '报名表单',
  dashboard: '数据概览',
  slides: '演示文稿',
};

function analysisTitle(kind: string): string {
  return KIND_TITLE[kind as TemplateKind] ?? '应用';
}

// 未命中 6 类模板、但明确是要做「可交互的小应用/小游戏/小工具」时，交给模型自由创作，不回落默认模板
const FREE_BUILD_WORDS = [
  '游戏', '小游戏', '贪吃蛇', '俄罗斯方块', '猜数字', '扫雷', '打砖块', '井字棋', '五子棋', '拼图', '迷宫',
  '猜拳', '骰子', '打地鼠', '弹球', '连连看', '飞机大战', '2048',
  '计算器', '倒计时', '计时器', '秒表', '番茄钟', '时钟', '日历', '转盘', '抽奖', '画板', '白板', '调色板',
  '播放器', '编辑器', '翻译', '词典',
];

function looksLikeFreeBuild(raw: string): boolean {
  const t = raw.toLowerCase();
  return FREE_BUILD_WORDS.some((w) => t.includes(w));
}

// 明确是「做一个可运行产物」而不是写文章/问答：模型误判 none 或不可用时兜底走自由创作
const BUILD_NOUN_RE =
  /(网站|网页|页面|应用|app|系统|平台|商城|商店|小程序|工具|程序|游戏|看板|面板|表单|清单|笔记本|播放器|计算器|演示文稿|幻灯片|ppt)/i;
const CONTENT_ONLY_RE = /(文章|播客|作文|论文|小说|故事|诗歌|邮件|总结|周报|日报|文案|策划书|计划书|演讲稿)/;
function looksLikeBuild(raw: string): boolean {
  const t = raw.trim();
  if (!t || CONTENT_ONLY_RE.test(t)) return false;
  return BUILD_NOUN_RE.test(t);
}

// 只有「帮我做个网站」这类没给任何具体方向的泛请求才先给方向菜单；带具体功能/对象的请求交给 AI 分析
const VAGUE_BROAD_RE =
  /^(?:请|帮我|帮忙|给我)?(?:做|生成|创建|搭建|制作|写|来|搞|弄)?(?:一?[个份款])?(?:网页|网站|页面|应用|app|项目|工具|程序|系统|平台|作品|产品)$/i;

function isVagueBroad(raw: string): boolean {
  const t = raw.trim().replace(/[\s。.!！?？,，、~～]/g, '').toLowerCase();
  return isBroadRequest(t) && VAGUE_BROAD_RE.test(t);
}

function freeTitle(raw: string): string {
  const cleaned = truncatePrompt(raw, 120)
    .replace(/^(?:请|帮我|帮忙|麻烦)?\s*(?:使用|用)?\s*(?:react|html|js|vue)?\s*(?:直接生成|生成|做|开发|实现|写|创建|来个|整一个|弄一个)\s*(?:一个|款|个)?/i, '')
    .replace(/^[，。,.：:\s]+/, '')
    .trim();
  const sentence = cleaned.split(/[。！？!?，,\n]/)[0].trim() || cleaned;
  const title = truncatePrompt(sentence || raw, 20);
  return title || '自由创作';
}

const SYSTEM_PROMPT = [
  '你是 mini-Atoms 的应用生成引擎。根据用户需求输出一个可直接运行的单文件 HTML 应用。',
  '硬性要求：',
  '1. 只输出 HTML 代码本身，不要任何解释文字、不要 markdown 围栏；以 <!doctype html> 开头，以 </html> 结尾。',
  '2. 样式全部写在 <head> 内的一个 <style> 中，交互脚本写在 </body> 前的内联 <script> 中（不要用 src 外链），禁止任何外链（无 http(s):// 的 script/link/img 引用）；系统会自动把样式与脚本拆成 styles.css / app.js 形成多文件项目。',
  '3. 交互数据存 localStorage，key 使用用户消息里明确指定好的 key（原样使用，不要替换成别的值）；读写都用 try/catch 包裹，存储不可用时降级到内存变量，保证当次操作仍立即生效。',
  '4. 页面末尾必须保留一行 <!--MA_GUARD--> 占位注释。',
  '5. 布局需兼容手机窄屏（375px 无横向滚动）。',
  '6. 禁止用 <form> 提交或页面跳转刷新：按钮一律 type="button" 并监听 click，输入框监听 Enter 键；每次增删改后立即持久化并重绘，禁止 location.reload。',
].join('\n');

// 模型常在代码前写说明、代码后写总结，甚至包 ```html 围栏：统一切出纯 HTML 正文
class FenceStripper {
  private raw = '';
  private emitted = 0; // raw 下标：已输出到的位置
  private start: number | null = null; // 正文起点的 raw 下标（确定后不再变动）

  // 返回正文起点的 raw 下标；null 表示开头仍未判定（说明文字/围栏还没收全）
  private findStart(): number | null {
    if (this.start !== null) return this.start;
    const r = this.raw;
    const fenceAt = r.indexOf('```');
    if (fenceAt === 0) {
      const nl = r.indexOf('\n');
      if (nl < 0) return null;
      this.start = nl + 1;
      return this.start;
    }
    const docIdx = r.search(/<!doctype\s+html/i);
    if (docIdx >= 0 && (fenceAt < 0 || docIdx < fenceAt)) {
      this.start = docIdx;
      return this.start;
    }
    if (fenceAt > 0) {
      const nl = r.indexOf('\n', fenceAt);
      if (nl < 0) return null;
      this.start = nl + 1;
      return this.start;
    }
    if (/^\s*<(?:!doctype|html|head|body)/i.test(r)) {
      this.start = 0;
      return 0;
    }
    return null;
  }

  // 末尾可能是尚未完整的闭合围栏（` / `` / ```），先扣住不输出；遇到 </html> 或闭合围栏后停止输出
  private safeEnd(): number {
    const tail = this.raw.match(/`{1,3}$/);
    return tail ? this.raw.length - tail[0].length : this.raw.length;
  }

  private drain(endRaw: number): string {
    const start = this.findStart();
    if (start === null) return '';
    if (this.emitted < start) this.emitted = start;
    let end = Math.max(start, endRaw);
    const closeFence = this.raw.indexOf('```', Math.max(start, 1));
    if (closeFence >= 0) end = Math.min(end, closeFence);
    const closeHtml = this.raw.toLowerCase().indexOf('</html>', Math.max(start, 0));
    if (closeHtml >= 0) end = Math.min(end, closeHtml + 7);
    if (end <= this.emitted) return '';
    const out = this.raw.slice(this.emitted, end);
    this.emitted = end;
    return out;
  }

  push(chunk: string): string {
    this.raw += chunk;
    return this.drain(this.safeEnd());
  }

  flush(): string {
    return this.drain(this.safeEnd());
  }
}

function stripFencesFinal(raw: string): string {
  let s = raw.trim();
  const fence = s.match(/```(?:html)?\s*\n?([\s\S]*?)```/i);
  if (fence) s = fence[1];
  else {
    s = s.replace(/^```(?:html)?\s*\n?/i, '');
    s = s.replace(/\n?```\s*$/i, '');
  }
  s = s.trim();
  const start = s.search(/<!doctype\s+html/i);
  const end = s.toLowerCase().lastIndexOf('</html>');
  if (start >= 0) s = s.slice(start, end > start ? end + 7 : undefined);
  else if (end >= 0) s = s.slice(0, end + 7);
  return s.trim();
}

function abortError(): DOMException {
  return new DOMException('aborted', 'AbortError');
}

// 非流式调用模型做“判断/改写”（需求分析、澄清文案增强），失败返回 null 由规则文案兜底
export async function askModel(
  system: string,
  user: string,
  maxTokens = 220,
  timeoutMs = 12_000,
  signal?: AbortSignal,
): Promise<string | null> {
  const apiKey = process.env.LLM_API_KEY ?? '';
  const baseUrl = (process.env.LLM_BASE_URL ?? '').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        stream: false,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = json.choices?.[0]?.message?.content?.trim();
    return text || null;
  } catch {
    if (signal?.aborted) throw abortError();
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const ENRICH_SYSTEM = [
  '你是 mini-Atoms 的需求分析师，正在多轮澄清用户想做的应用。',
  '请用一句话（不超过 80 字）给出你的【AI 研判】：先点明你从用户当前输入里读到的真实意图，再给出下一步最该确认的点。',
  '不要重复系统将要问的分步问题，不要输出列表、不要加引号、不要加前缀。',
].join('\n');

// 把本地决策层产出的澄清/追问事件流原样转发；若配置了模型，则为回复追加一条模型研判
async function* relayClarify(
  opts: GenerateLlmOptions,
  step: (text: string) => MockEvent,
  inputOverride?: string,
): AsyncGenerator<MockEvent, void, unknown> {
  const mockOpts = inputOverride !== undefined ? { ...opts, prompt: inputOverride } : opts;
  const events: MockEvent[] = [];
  for await (const ev of generateMock(mockOpts as Parameters<typeof generateMock>[0])) events.push(ev);
  const replyIdx = events.findIndex((e) => e.event === 'reply');
  if (replyIdx < 0) {
    for (const ev of events) yield ev;
    return;
  }
  const replyEv = events[replyIdx];
  if (replyEv.event === 'reply') {
    const brief = await askModel(
      ENRICH_SYSTEM,
      `用户当前输入：${truncatePrompt(mockOpts.prompt, 200)}\n系统已判定类型/状态：${replyEv.data.flow ? `${replyEv.data.flow.kind} · ${replyEv.data.flow.step}` : '对话回复'}`,
    );
    if (brief) {
      yield step('正在分析你的需求…');
      yield {
        event: 'reply',
        data: { ...replyEv.data, text: `思考：${brief}\n${replyEv.data.text}` },
      };
      for (let i = replyIdx + 1; i < events.length; i += 1) yield events[i];
      return;
    }
  }
  for (const ev of events) yield ev;
}

type StepFn = (text: string, role?: string) => MockEvent;

function nowText(): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date());
}

function qaSystemPrompt(): string {
  return [
    '你是 mini-Atoms 的 AI 助手 Alex：既能自然对话问答，也能帮用户生成可运行的小应用。',
    `现在是 ${nowText()}（Asia/Shanghai，UTC+8）。凡涉及当前时间/日期/星期，一律以这个时间为准。`,
    '当前用户是在咨询或聊天，不是让你生成应用：直接、准确、简明地用中文回答，不要输出 HTML，不要假设要生成应用。',
    '如果用户的问题其实是想做应用，先用一句话回答，再引导他说清想要的应用类型和功能。',
  ].join('\n');
}

function looksTruncated(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (t.length <= 4) return true;
  return /(?:是|为|在|于|：|:|，|,|、|的)$/.test(t);
}

// 已有项目里的提问：附上项目背景，让模型知道当前版本已生成、可下载，不把提问当修改需求重新生成
function existingProjectContext(existing: NonNullable<GenerateLlmOptions['existing']>): string {
  const ver = `v${existing.index ?? 1}`;
  const name = existing.title ? `「${existing.title}」` : '当前应用';
  const kindLabel = existing.kind === 'custom' ? '自由创作' : existing.kind;
  return [
    `【当前项目背景】用户已有生成版本 ${ver}${name}（类型：${kindLabel}），已通过生成自检；右侧可实时预览，可导出单文件 HTML 或项目 zip；数据保存在浏览器 localStorage，下载后可直接本地打开使用。`,
    '【重要】用户这句话是在提问 / 确认，不是要求修改代码：请结合上述背景直接、简明回答，不要声称已重新生成或修改。若用户确实想增改功能，在回答末尾用一句话提示他直接说出要改的点即可。',
  ].join('\n');
}

function existingQaFallback(existing: NonNullable<GenerateLlmOptions['existing']>): string {
  const ver = `v${existing.index ?? 1}`;
  const name = existing.title ? `「${existing.title}」` : '当前应用';
  return `当前 ${ver}${name}已生成并通过自检，右侧可直接预览；点「导出」可下载 HTML 或项目 zip，本地直接打开即可使用，数据保存在浏览器 localStorage，刷新不丢。如果你发现哪里不对或想加功能，直接说出要改的点（例如「加上导出 CSV」），我会基于 ${ver} 修改。`;
}

// 通用问答 / 咨询：直接调大模型并流式回传（reply_delta），失败返回 false 由调用方回落规则回复
async function* answerWithModel(opts: GenerateLlmOptions, step: StepFn, systemExtra?: string): AsyncGenerator<MockEvent, boolean, unknown> {
  const { prompt, signal } = opts;
  const apiKey = process.env.LLM_API_KEY ?? '';
  const baseUrl = (process.env.LLM_BASE_URL ?? '').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const input = truncatePrompt(prompt, 2000);
  yield step('正在思考…', 'Alex · 工程师');

  // 时间/日期类问题用本机时钟直接作答：稳定、即时，不依赖模型是否被上游截断
  if (isTimeQuestion(input)) {
    yield step('回答完成', 'Alex · 工程师');
    yield { event: 'reply', data: { text: timeReply(input) } };
    return true;
  }

  async function* streamCompletion(emitDeltas: boolean): AsyncGenerator<MockEvent, string, unknown> {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 45_000);
    const onAbort = () => timeout.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0.6,
          max_tokens: 900,
          messages: [
            { role: 'system', content: qaSystemPrompt() + (systemExtra ? `\n${systemExtra}` : '') },
            { role: 'user', content: input },
          ],
        }),
        signal: timeout.signal,
      });
      if (!res.ok || !res.body) {
        return '';
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let rest = '';
      let full = '';
      let seq = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        rest += decoder.decode(value, { stream: true });
        let cut = rest.indexOf('\n');
        while (cut >= 0) {
          const line = rest.slice(0, cut).trim();
          rest = rest.slice(cut + 1);
          cut = rest.indexOf('\n');
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const json = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
            const piece = json.choices?.[0]?.delta?.content ?? '';
            if (!piece) continue;
            full += piece;
            seq += 1;
            if (emitDeltas) yield { event: 'reply_delta', data: { seq, text: piece } };
          } catch {
            /* 非 JSON 心跳/注释行，忽略 */
          }
        }
      }
      return full.trim();
    } catch (err) {
      if (signal?.aborted) throw abortError();
      return '';
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  try {
    let text = yield* streamCompletion(true);
    if (!text) return false;
    if (looksTruncated(text)) {
      // 上游偶发提前断流（如只回了「现在是」）：静默重试一次，取更完整的一份
      try {
        const retry = yield* streamCompletion(false);
        if (retry.length > text.length) text = retry;
      } catch (err) {
        if (signal?.aborted) throw err;
      }
    }
    yield step('回答完成', 'Alex · 工程师');
    yield { event: 'reply', data: { text } };
    return true;
  } catch (err) {
    if (signal?.aborted) throw abortError();
    return false;
  }
}

// llm provider：OpenAI 兼容 /chat/completions 流式；澄清/判断与 mock 共用决策层，生成走真模型，失败回落 mock
export async function* generateLlm(opts: GenerateLlmOptions): AsyncGenerator<MockEvent, void, unknown> {
  const { projectId, prompt, signal } = opts;
  const apiKey = process.env.LLM_API_KEY ?? '';
  const baseUrl = (process.env.LLM_BASE_URL ?? '').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const route = opts.route;
  let input = truncatePrompt(prompt);

  let stepNo = 0;
  const step: StepFn = (text, role) => ({
    event: 'step',
    data: { id: `l${++stepNo}`, text, ts: Date.now(), role },
  });

  // AI 路由判定为对话 / 问答：直接由模型回答（已有项目时附上项目背景），不进入生成链路
  if (route && (route.action === 'chat' || route.action === 'question')) {
    const qaCtx = route.action === 'question' && opts.existing ? existingProjectContext(opts.existing) : undefined;
    const ok = yield* answerWithModel(opts, step, qaCtx);
    if (!ok) {
      if (route.action === 'question') {
        if (opts.existing) {
          yield step('模型暂不可用，按当前项目状态直接回答', 'Alex · 工程师');
          yield { event: 'reply', data: { text: existingQaFallback(opts.existing) } };
        } else {
          yield step('模型暂不可用，按问答方式回复', 'Alex · 工程师');
          yield { event: 'reply', data: qaReply(input) };
        }
      } else {
        yield* generateMock(opts as Parameters<typeof generateMock>[0]);
      }
    }
    return;
  }

  // 身份/能力类问答交给大模型；纯问候/致谢/确认保留本地快速回复（无 AI 路由时的规则兜底）
  const chatKind = route ? null : classifyChat(input);
  if (chatKind) {
    if (chatKind === 'identity') {
      const ok = yield* answerWithModel(opts, step);
      if (!ok) yield* generateMock(opts as Parameters<typeof generateMock>[0]);
      return;
    }
    yield* generateMock(opts as Parameters<typeof generateMock>[0]);
    return;
  }

  if (!route && input.length < 3 && !isContinueOption(input)) {
    yield {
      event: 'error',
      data: { stage: 'analyze', message: '需求描述太短，请至少输入 3 个字', retryable: true },
    };
    return;
  }

  // 1) 路由：问答 / 澄清流程 / AI 需求分析（判断类型 + 基于实际输入发散澄清选项）
  const flow = normalizeFlow(opts.flow);
  const uniq = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
  const existingRaw = opts.existing;
  // AI 判 build：忽略已有版本，按全新需求生成
  const existing = route?.action === 'build' ? undefined : existingRaw;
  // flow_answer：把模型给出的作答方式归一化成流程状态机可解析的规范输入
  if (route?.action === 'flow_answer' && flow) {
    if (route.flowAnswer === 'default' || route.flowAnswer === 'skip') input = DEFAULT_OPTION;
    else if (route.flowAnswer === 'confirm') input = flow.step === 'plan' ? CONFIRM_OPTION : '继续';
    else if (route.flowAnswer === 'continue') input = '继续';
  }
  // 已有项目里只是提问（即便命中「有问题」等反馈词）：先直接回答，不触发重新生成
  // 有 AI 路由时以路由为准：modify 强制走迭代，flow_answer 不走迭代，其余由路由决定
  const askInExisting =
    route?.action === 'modify' || route?.action === 'flow_answer'
      ? false
      : Boolean(existing && !flow && !opts.attachment && classifyQuestion(input));
  const isIteration =
    route?.action === 'modify'
      ? Boolean(existing && !opts.attachment)
      : route && route.action !== undefined
        ? false
        : Boolean(existing && !opts.attachment && !askInExisting && looksLikeModification(input));
  const customExisting = isIteration && existing?.kind === 'custom';
  const ruleBase = analyzeIntent(input);
  const ruleMatched = ruleBase.matched;
  // 游戏/工具类关键词优先于模板关键词（如「分数统计」不应误判为数据概览）
  const freeBuild = looksLikeFreeBuild(input);
  let customBrief: CustomBrief | null = null;
  let intent: Intent | null = null;
  let autoClearKind: TemplateKind | null = null;

  // 1.1) 自由创作澄清流程的后续步骤：场景 → 功能 → 方案确认
  if (!opts.attachment && !isIteration && flow && flow.kind === 'custom') {
    if (flow.step === 'scene') {
      if (isDefaultOption(input)) {
        const r = customProceedFromDefaultScene(flow);
        customBrief = r.brief;
        yield step(r.stepText, 'Emma · 产品经理');
      } else {
        // 「继续 / 好」推进下一步：场景取 AI 发散的第一个选项；多选 / 自定义文本完整保留
        const scene = isContinueOption(input) ? (flow.scenes?.[0] ?? '通用场景') : truncatePrompt(input, 160);
        // 自适应：这一步回答里已经带上 ≥2 项功能重点 → 跳过功能步，直接给方案确认卡（2 步收口）
        const covered = isContinueOption(input) ? null : customFeatureCovered(flow, input);
        if (covered) {
          const r = customPlanQuestion({ ...flow, scene }, covered);
          yield step(
            `需求澄清（2/2）：已确认场景「${scene}」，且已给出功能重点（${covered}）→ 跳过单独选功能，直接输出方案卡`,
            'Emma · 产品经理',
          );
          yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
          return;
        }
        const r = customFeatureQuestion(flow, scene);
        yield step(`需求澄清（1/3）：已确认场景「${scene}」→ ${r.step}`, 'Emma · 产品经理');
        yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
        return;
      }
    } else if (flow.step === 'features') {
      if (isDefaultOption(input)) {
        const r = customProceedFromDefaultFeature(flow);
        customBrief = r.brief;
        yield step(r.stepText, 'Emma · 产品经理');
      } else {
        // 「继续 / 好」推进下一步：功能取 AI 发散的第一个选项
        const feature = isContinueOption(input)
          ? (flow.featureOptions?.[0] ?? '核心功能')
          : truncatePrompt(input, 200);
        const r = customPlanQuestion(flow, feature);
        yield step(`需求澄清（2/3）：已确认重点功能「${feature}」→ ${r.step}`, 'Emma · 产品经理');
        yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
        return;
      }
    } else {
      const r = customPlanBrief(flow, input);
      customBrief = r.brief;
      yield step(r.stepText, 'Emma · 产品经理');
    }
  }

  if (!opts.attachment && !isIteration) {
    if (!flow && !route && classifyQuestion(input)) {
      // 通用问答 / 咨询：直接调大模型流式回答，失败回落内置规则回复
      const ok = yield* answerWithModel(opts, step, existing ? existingProjectContext(existing) : undefined);
      if (!ok) {
        if (existing) {
          yield step('模型暂不可用，按当前项目状态直接回答', 'Alex · 工程师');
          yield { event: 'reply', data: { text: existingQaFallback(existing) } };
        } else {
          yield* generateMock(opts as Parameters<typeof generateMock>[0]);
        }
      }
      return;
    }
    if (flow && flow.kind !== 'custom' && flow.step !== 'plan') {
      yield* relayClarify(opts, step, input);
      return;
    }
    if (!flow && !customExisting && !isExplicitSkip(input)) {
      const routeKind = route?.action === 'build' && route.kind && route.kind !== 'custom' ? route.kind : null;
      if (routeKind) {
        // AI 路由已判定类型：模板类不再二次调用模型分析，直接按模板进入澄清或直出
        if (isRequirementClear(routeKind, input)) {
          autoClearKind = routeKind;
          yield step(
            `AI 理解：${route?.understanding || `需求「${truncatePrompt(input, 20)}」`} → 按「${analysisTitle(routeKind)}」模板，需求已说清多项功能重点，跳过澄清直接编码`,
            'Emma · 产品经理',
          );
        } else {
          const q = refineSceneQuestion(routeKind, input);
          yield step(
            `AI 理解：${route?.understanding || `「${truncatePrompt(input, 20)}」`} → 按「${analysisTitle(routeKind)}」模板确认需求（可多选 / 可直接写想法）`,
            'Emma · 产品经理',
          );
          yield { event: 'reply', data: { text: q.text, choices: q.choices, flow: q.flow } };
          return;
        }
      } else {
        // 泛泛的「帮我做个网站」：先给方向选项；其余交给 AI 按实际输入判断类型并发散澄清
        if (!ruleMatched && !freeBuild && isVagueBroad(input) && route?.action !== 'build') {
          yield* relayClarify(opts, step);
          return;
        }
        yield step('AI 正在分析需求类型与关键信息…', 'Emma · 产品经理');
        const analysis = await analyzeRequest(
          input,
          { ruleKind: ruleBase.kind, ruleMatched, freeBuild },
          askModel,
          signal,
        );
      if (signal?.aborted) throw abortError();
      if (!analysis) {
        // 模型不可用：命中模板沿用规则分类；游戏/工具类走自由创作澄清；其余回退原决策层
        if (ruleMatched && !freeBuild) {
          if (isRequirementClear(ruleBase.kind, input)) {
            autoClearKind = ruleBase.kind;
            yield step(
              `AI 判断（规则回退）：需求已说清场景与多项功能重点 → 跳过澄清，直接按「${analysisTitle(ruleBase.kind)}」编码`,
              'Emma · 产品经理',
            );
          } else {
            const q = refineSceneQuestion(ruleBase.kind, input);
            yield step(`AI 判断（规则回退）：按「${analysisTitle(ruleBase.kind)}」模板确认需求`, 'Emma · 产品经理');
            yield { event: 'reply', data: { text: q.text, choices: q.choices, flow: q.flow } };
            return;
          }
        } else if (freeBuild || looksLikeBuild(input)) {
          if (isDetailedRequirement(input)) {
            customBrief = { title: freeTitle(input), brief: input, addons: [], autoFill: [] };
            yield step('AI 判断：需求描述已足够具体 → 跳过澄清，直接交由模型自由创作', 'Emma · 产品经理');
          } else {
            const r = customClarifyReply({ kind: 'custom' }, input, freeTitle(input));
            yield step(r.stepText, 'Emma · 产品经理');
            yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
            return;
          }
        } else {
          yield* relayClarify(opts, step);
          return;
        }
      } else if (analysis.kind === 'none') {
        // 模型把建站/做系统类需求误判成内容问答：按实际输入兜底改走自由创作澄清
        if (looksLikeBuild(input)) {
          if (isDetailedRequirement(input)) {
            customBrief = { title: freeTitle(input), brief: input, addons: [], autoFill: [] };
            yield step('AI 判断：需求描述已足够具体 → 跳过澄清，直接交由模型自由创作', 'Emma · 产品经理');
          } else {
            const r = customClarifyReply({ kind: 'custom' }, input, freeTitle(input));
            yield step(r.stepText, 'Emma · 产品经理');
            yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
            return;
          }
        } else {
          yield step('AI 判断：这是内容/知识类请求，不属于要做可交互应用 → 直接回答，不生成应用', 'Emma · 产品经理');
          yield { event: 'reply', data: { text: qaReply(input).text } };
          return;
        }
      } else if (analysis.kind === 'custom' || freeBuild) {
        // 非固定模板需求：不套默认模板，按实际输入发散澄清选项后由模型从零创作
        const title = analysis.title?.trim() || freeTitle(input);
        if (isDetailedRequirement(input)) {
          customBrief = { title, brief: input, addons: [], autoFill: [] };
          yield step(`AI 判断：需求描述已足够具体 → 跳过澄清，直接自由创作「${title}」`, 'Emma · 产品经理');
        } else {
          const r = customClarifyReply({ ...analysis, kind: 'custom' }, input, title);
          yield step(r.stepText, 'Emma · 产品经理');
          yield { event: 'reply', data: { text: r.text, choices: r.choices, flow: r.flow } };
          return;
        }
      } else if (isRequirementClear(analysis.kind as TemplateKind, input)) {
        // 命中固定模板且需求已说清场景与 ≥3 项功能重点 → 不再多问，直接生成
        autoClearKind = analysis.kind as TemplateKind;
        yield step(
          `AI 判断：${analysis.understanding || `需求「${truncatePrompt(input, 20)}」`} → 已说清场景与多项功能重点，跳过澄清直接按「${analysisTitle(autoClearKind)}」编码`,
          'Emma · 产品经理',
        );
      } else {
        // 命中固定模板：沿用澄清流程（场景 → 功能 → 方案确认；场景回答已带功能时会自动跳过第 2 步）
        const q = refineSceneQuestion(analysis.kind as TemplateKind, input);
        yield step(
          `AI 判断：${analysis.understanding || `「${truncatePrompt(input, 20)}」契合「${analysisTitle(analysis.kind)}」模板`} → 进入需求确认（可多选 / 可直接写想法）`,
          'Emma · 产品经理',
        );
        yield { event: 'reply', data: { text: q.text, choices: q.choices, flow: q.flow } };
        return;
      }
      }
    }
  }

  // 附件（CSV/Markdown 种子、图片主色）走确定性模板：保证种子注入、转义与主题色稳定可靠
  if (opts.attachment) {
    yield* generateMock(opts as Parameters<typeof generateMock>[0]);
    return;
  }

  // 2) 确定本轮要生成的需求规格：澄清确认 / 迭代修改 / 显式跳过
  if (flow && flow.kind !== 'custom' && flow.step === 'plan') {
    const extra = isDefaultOption(input) || isConfirmOption(input) ? '' : truncatePrompt(input, 200);
    const parsed = extractSpec(flow.kind, [flow.scene ?? '', flow.feature ?? '', extra].join(' '));
    const features = uniq(flow.features ?? [], parsed.features);
    const addons = uniq(flow.addons ?? [], parsed.addons);
    intent = applyFlowToIntent(
      flow.kind,
      flow.scene,
      flow.feature,
      [flow.scene ?? '', flow.feature ?? '', extra].filter(Boolean).join(' ') || input,
      extra,
      { features, addons },
    );
    const active = specLabels(flow.kind, [...features, ...addons]);
    yield step(
      `需求澄清（${flow.feature ? '3/3' : '2/2'}）：方案确认 → 场景「${flow.scene ?? '默认'}」+ 功能「${flow.feature || '模板默认'}」${extra ? ` + 增强「${extra}」` : ''}` +
        `${active.length ? `；将实现：${active.join('、')}` : ''}，进入编码`,
      'Emma · 产品经理',
    );
  } else if (customExisting && existing) {
    customBrief = {
      title: existing.title || freeTitle(input),
      brief: input,
      addons: [],
      autoFill: [],
    };
    yield step(
      `理解修改反馈「${truncatePrompt(input, 40)}」→ 基于 v${existing.index ?? 1} 的自由创作代码直接修改，其余功能保留`,
      'Alex · 工程师',
    );
  } else if (isIteration && existing) {
    const exKind = existing.kind as TemplateKind;
    const parsed = extractSpec(exKind, input);
    const addF = parsed.features.filter((id) => !(existing.features ?? []).includes(id));
    const addA = parsed.addons.filter((id) => !(existing.addons ?? []).includes(id));
    if (!addF.length && !addA.length) {
      if (route?.action === 'modify') {
        // 模型判定是修改意图、但没有落到可按模板开关增量新增的能力项：列出尚未启用项供点选，不盲目重生成
        const have = new Set([...(existing.features ?? []), ...(existing.addons ?? [])]);
        const remain = [...FEATURES[exKind], ...ADDONS[exKind]]
          .filter((d) => !have.has(d.id))
          .map((d) => d.label)
          .slice(0, 6);
        yield step(
          `收到修改需求「${truncatePrompt(input, 40)}」→ 当前 v${existing.index ?? 1}「${existing.title || analysisTitle(exKind)}」未识别到可直接新增的功能项`,
          'Alex · 工程师',
        );
        yield {
          event: 'reply',
          data: {
            text: [
              `收到你的修改需求「${truncatePrompt(input, 40)}」。当前 v${existing.index ?? 1} 是「${existing.title || analysisTitle(exKind)}」${analysisTitle(exKind)}应用，我暂时没有识别到能按模板能力开关直接新增的功能项。`,
              remain.length
                ? '可以点选下面还没启用的能力，我会基于当前版本增量加上并保留已有功能：'
                : '当前模板能力已全部启用；如果要做界面或交互层面的定制修改，可以换成自由创作方式重新描述需求。',
            ].join('\n'),
            ...(remain.length ? { choices: remain } : {}),
          },
        };
        return;
      }
      // 没识别到可新增能力 → 让 mock 给出针对性选项，不消耗生成调用
      const events: MockEvent[] = [];
      for await (const ev of generateMock(opts as Parameters<typeof generateMock>[0])) events.push(ev);
      for (const ev of events) yield ev;
      return;
    }
    const merged = mergeSpec(
      { scene: existing.scene, features: existing.features ?? [], addons: existing.addons ?? [] },
      parsed,
    );
    const base = buildIntent(exKind, input);
    const added = specLabels(exKind, [...addF, ...addA]);
    intent = {
      ...base,
      title: existing.title || base.title,
      ...(merged.scene ? { scene: merged.scene } : {}),
      ...(merged.features.length ? { features: merged.features } : {}),
      ...(merged.addons.length ? { addons: merged.addons } : {}),
    };
    yield step(
      `理解修改反馈「${truncatePrompt(input, 40)}」→ 基于 v${existing.index ?? 1} 增量新增：${added.join('、')}，其余功能保留`,
    );
  } else if (customBrief) {
    // 已由自由创作澄清流程汇总（含选择「直接按默认生成」/ 需求已足够具体的自适应跳过）
  } else if (autoClearKind) {
    // 需求已足够明确：跳过澄清，直接按已判定的模板 + 抽取到的功能规格编码
    const base = buildIntent(autoClearKind, input);
    intent = applySpec(base, extractSpec(autoClearKind, input));
  } else if (!flow && isExplicitSkip(input)) {
    const routeKind = route?.action === 'build' && route.kind && route.kind !== 'custom' ? route.kind : null;
    if (routeKind) {
      const base = buildIntent(routeKind, input);
      intent = applySpec(base, extractSpec(routeKind, input));
      yield step(
        `检测到「直接生成」指令 → 跳过澄清，按「${analysisTitle(routeKind)}」模板直接编码`,
        'Emma · 产品经理',
      );
    } else if (ruleMatched && !freeBuild) {
      const base = analyzeIntent(input);
      intent = applySpec(base, extractSpec(base.kind, input));
      yield step(
        `检测到「直接生成」指令 → 跳过澄清，按「${analysisTitle(intent.kind)}」模板直接编码`,
        'Emma · 产品经理',
      );
    } else {
      customBrief = { title: freeTitle(input), brief: input, addons: [], autoFill: [] };
      yield step(`检测到「直接生成」指令 → 未匹配固定模板，交给模型自由创作「${customBrief.title}」`, 'Emma · 产品经理');
    }
  } else {
    const base = analyzeIntent(input);
    intent = applySpec(base, extractSpec(base.kind, input));
  }

  const freeform = Boolean(customBrief);
  const specIntent = intent as Intent;
  const outTitle = freeform && customBrief ? customBrief.title : specIntent.title;
  const outKind: TemplateKind | 'custom' = freeform ? 'custom' : specIntent.kind;
  const storageKey = buildStorageKey(projectId, outKind);
  const activeLabels = freeform
    ? []
    : specLabels(specIntent.kind, [...(specIntent.features ?? []), ...(specIntent.addons ?? [])]);
  const specBlock = freeform && customBrief
    ? customSpecBlock(
        customBrief,
        existing?.kind === 'custom' && existing.code ? existing.code.slice(0, 18000) : undefined,
      )
    : [
        `应用类型：${specIntent.kind}（${analysisTitle(specIntent.kind)}）`,
        `标题：${specIntent.title}`,
        specIntent.scene ? `使用场景：${specIntent.scene}` : '',
        activeLabels.length
          ? `必须真实实现的功能/增强（不是写进文案，而是可交互）：${activeLabels.join('、')}`
          : '',
        `主题色：${specIntent.theme}`,
      ]
        .filter(Boolean)
        .join('\n');
  const userPrompt = `用户需求：${input}\n${specBlock}\nlocalStorage key 请使用：${storageKey}`;

  yield step('开始理解需求', 'Mike · Team Leader');
  yield step(
    freeform
      ? `已理解需求：自由创作「${outTitle}」，按你的描述由模型从零设计玩法与界面`
      : `已理解需求：这是一个「${analysisTitle(specIntent.kind)}」应用${activeLabels.length ? `，将实现：${activeLabels.join('、')}` : ''}`,
    'Emma · 产品经理',
  );
  yield step(
    `确定方案：单文件网页应用（${freeform ? '主题自由发挥' : `主题 ${specIntent.theme}`}），数据保存在浏览器本地，刷新不丢失`,
    'Bob · 架构师',
  );
  yield step('开始编写应用代码（流式输出）', 'Alex · 工程师');

  // 组合外部 abort 与空闲超时：连接/首包或任意两次数据间隔超过 45s 才中断，避免长代码生成被总时长误杀
  const timeout = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armIdle = (ms = 45_000) => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => timeout.abort(), ms);
  };
  armIdle();
  const onAbort = () => timeout.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  const fallback = async function* (reason: string): AsyncGenerator<MockEvent, void, unknown> {
    if (freeform) {
      yield {
        event: 'error',
        data: { stage: 'generate', message: `模型生成失败（${reason}），请稍后重试`, retryable: true },
      };
      return;
    }
    yield step('已切换为内置生成方式，继续完成应用');
    yield* generateMock(opts as Parameters<typeof generateMock>[0]);
  };

  try {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          stream: true,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: timeout.signal,
      });
    } catch (err) {
      if (signal?.aborted) throw abortError();
      yield* fallback(`请求失败：${(err as Error).message}`);
      return;
    }

    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      yield* fallback(`HTTP ${res.status} ${detail.slice(0, 80)}`.trim());
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const stripper = new FenceStripper();
    let raw = '';
    let rest = '';
    let seq = 0;
    let emitted = 0;

    for (;;) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw abortError();
      }
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (err) {
        if (signal?.aborted) throw abortError();
        yield* fallback(`流式读取中断：${(err as Error).message || 'timeout'}`);
        return;
      }
      const { value, done } = chunk;
      if (done) break;
      armIdle();
      rest += decoder.decode(value, { stream: true });

      let cut = rest.indexOf('\n');
      while (cut >= 0) {
        const line = rest.slice(0, cut).trim();
        rest = rest.slice(cut + 1);
        cut = rest.indexOf('\n');
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const content = json.choices?.[0]?.delta?.content ?? '';
          if (!content) continue;
          raw += content;
          const out = stripper.push(content);
          if (out) {
            seq += 1;
            emitted += out.length;
            yield { event: 'delta', data: { seq, text: out, total: Math.max(seq, Math.ceil(emitted / 80)) } };
          }
        } catch {
          /* 非 JSON 心跳/注释行，忽略 */
        }
      }
    }

    const tail = stripper.flush();
    if (tail) {
      seq += 1;
      emitted += tail.length;
      yield { event: 'delta', data: { seq, text: tail, total: seq } };
    }

    const html = stripFencesFinal(raw);
    if (html.length < 200) {
      yield* fallback('模型返回内容过短');
      return;
    }

    const check = selfCheck(html);
    if (!check.ok) {
      if (freeform) {
        yield {
          event: 'error',
          data: { stage: 'generate', message: '模型生成结果未通过自检，请重试', retryable: true },
        };
        return;
      }
      yield step('正在改用更稳妥的方式完成应用');
      yield* generateMock(opts as Parameters<typeof generateMock>[0]);
      return;
    }

    yield step('自检通过', 'QA · 自检');
    yield step('应用已生成完成：可预览、发布只读页、导出单文件 HTML，或切换历史版本', 'Mike · Team Leader');
    yield {
      event: 'done',
      data: {
        code: html,
        kind: outKind,
        title: freeform
          ? outTitle
          : specIntent.scene || specIntent.title !== analysisTitle(specIntent.kind)
            ? specIntent.title
            : `AI 生成 · ${analysisTitle(specIntent.kind)}`,
        chars: html.length,
        selfCheck: check,
        ...(freeform
          ? {}
          : specIntent.scene || specIntent.features?.length || specIntent.addons?.length
            ? {
                meta: {
                  ...(specIntent.scene ? { scene: specIntent.scene } : {}),
                  ...(specIntent.features?.length ? { features: specIntent.features } : {}),
                  ...(specIntent.addons?.length ? { addons: specIntent.addons } : {}),
                },
              }
            : {}),
      },
    };
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    signal?.removeEventListener('abort', onAbort);
  }
}
