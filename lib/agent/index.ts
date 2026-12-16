import { generateMock } from './mock.ts';
import type { AgentMode, MockEvent } from './mock.ts';
import type { Attachment } from './attachment.ts';
import type { FlowState } from './refine.ts';
import { generateLlm } from './llm.ts';
import { truncatePrompt } from './intent.ts';
import type { TemplateKind } from './intent.ts';
import { generateBackend, shouldUseBackend, RECIPE_OPS, RECIPE_VULN } from './backend.ts';
import type { BackendRecipe } from './backend.ts';
import { routeIntent } from './router.ts';
import type { RouteDecision } from './router.ts';

export type AgentEvent = MockEvent;
export type AgentProvider = 'mock' | 'llm';

/** 已有版本上下文：用于多轮迭代（基于当前版本的功能规格增量修改） */
export interface ExistingApp {
  kind: TemplateKind | 'custom' | 'backend';
  index?: number;
  title?: string;
  scene?: string;
  features?: string[];
  addons?: string[];
  /** 后端项目模板标识（ops / vuln） */
  recipe?: string;
  /** 自由创作版本的上一版代码（仅 llm provider 迭代使用） */
  code?: string;
}

export interface GenerateOptions {
  projectId: string;
  prompt: string;
  signal?: AbortSignal;
  /** team：多角色接力（默认）；engineer：单角色直出 */
  mode?: AgentMode;
  /** 附件解析结果：种子数据 / 图片主色 */
  attachment?: Attachment;
  /** 需求澄清流程状态（前端随下一次请求带回） */
  flow?: FlowState;
  /** 当前/最新版本上下文（用于迭代修改） */
  existing?: ExistingApp;
  /** 最近对话（供 AI 理解上下文意图） */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

// 只有同时给了 Key 与 BaseURL 才认为接了大模型，否则回落 mock
export function getProviderName(): AgentProvider {
  return process.env.LLM_API_KEY && process.env.LLM_BASE_URL ? 'llm' : 'mock';
}

const ACTION_LABEL: Record<RouteDecision['action'], string> = {
  chat: '对话回复',
  question: '问答咨询（由模型回答）',
  flow_answer: '澄清流程作答（推进需求确认）',
  build: '新建应用',
  modify: '迭代修改现有应用',
  backend: '生成后端项目',
};

function recipeOf(id: string | undefined): BackendRecipe {
  return id === 'vuln' ? RECIPE_VULN : RECIPE_OPS;
}

// 配了 LLM_API_KEY + LLM_BASE_URL 时，每条用户输入都先由大模型理解意图再分发处理链路；
// 模型不可用 / 只有 mock provider / 带附件（确定性种子解析）时才走规则兜底
export async function* generate(opts: GenerateOptions): AsyncGenerator<AgentEvent, void, unknown> {
  const provider = getProviderName();
  if (provider === 'llm' && !opts.attachment) {
    const decision = await routeIntent({
      prompt: opts.prompt,
      existing: opts.existing
        ? {
            kind: opts.existing.kind,
            index: opts.existing.index,
            title: opts.existing.title,
            scene: opts.existing.scene,
            features: opts.existing.features,
            addons: opts.existing.addons,
            recipe: opts.existing.recipe,
            hasCode: Boolean(opts.existing.code),
          }
        : undefined,
      flow: opts.flow,
      history: opts.history,
      signal: opts.signal,
    });
    if (decision) {
      const understood = decision.understanding || truncatePrompt(opts.prompt, 40);
      yield {
        event: 'step',
        data: {
          id: 'ai-route',
          text: `AI 理解意图：${understood} → ${ACTION_LABEL[decision.action]}`,
          ts: Date.now(),
          role: 'Alex · 工程师',
        },
      };
      const backendExisting = opts.existing?.kind === 'backend';
      // 已有后端项目上的修改 / 纠偏 / 重新描述（modify、backend，乃至模型误判的 build）一律留在后端链路重建，不降级成纯前端
      if (backendExisting && (decision.action === 'modify' || decision.action === 'backend' || decision.action === 'build')) {
        const recipe = recipeOf(decision.recipe || opts.existing?.recipe);
        return yield* generateBackend(opts, recipe, {
          rebuild: true,
          recipe: recipe.id,
          requirement: opts.prompt,
        });
      }
      if (decision.action === 'backend') {
        const recipe = recipeOf(decision.recipe);
        return yield* generateBackend(opts, recipe, {
          rebuild: true,
          recipe: recipe.id,
          requirement: opts.prompt,
        });
      }
      return yield* generateLlm({ ...opts, route: decision });
    }
  }

  // 兜底：模型路由不可用 / mock provider / 附件 → 沿用既有规则路径
  // 运维巡检 / 漏洞巡检类需求优先交给后端生成器（产出可导出运行的 Express + SQLite 项目）
  const backendRecipe = shouldUseBackend(opts);
  if (backendRecipe) return yield* generateBackend(opts, backendRecipe);
  return provider === 'llm'
    ? yield* generateLlm(opts as Parameters<typeof generateLlm>[0])
    : yield* generateMock(opts as Parameters<typeof generateMock>[0]);
}

export { analyzeIntent, truncatePrompt, TEMPLATE_LIST, MAX_PROMPT } from './intent.ts';
export type { Intent, TemplateKind } from './intent.ts';
export { selfCheck } from './selfcheck.ts';
export type { SelfCheckResult, SelfCheckItem } from './selfcheck.ts';
export type { AgentMode } from './mock.ts';
export { normalizeAttachment, describeAttachment } from './attachment.ts';
export type { Attachment, AttachmentKind } from './attachment.ts';
export {
  classifyChat,
  classifyQuestion,
  isBroadRequest,
  chatReply,
  qaReply,
  CLARIFY_CHOICES,
  CLARIFY_TEXT,
} from './converse.ts';
export type { ChatKind } from './converse.ts';
export {
  DEFAULT_OPTION,
  CONFIRM_OPTION,
  normalizeFlow,
  isDefaultOption,
  isConfirmOption,
  isContinueOption,
  isExplicitSkip,
  refineSceneQuestion,
  refineFeatureQuestion,
  refinePlanQuestion,
  applyFlowToIntent,
} from './refine.ts';
export type { FlowState, RefineSpec } from './refine.ts';
export { buildStorageKey, renderTemplate, fallbackTemplate } from '../templates/index.ts';
export {
  extractSpec,
  mergeSpec,
  applySpec,
  specSummary,
  specLabels,
  hasCap,
  cleanSpecIds,
  looksLikeModification,
  FEATURES,
  ADDONS,
  SCENE_ALIASES,
} from './spec.ts';
export type { ParsedSpec, CapabilityDef } from './spec.ts';
