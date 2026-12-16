import { generateMock } from './mock.ts';
import type { AgentMode, MockEvent } from './mock.ts';
import type { Attachment } from './attachment.ts';
import type { FlowState } from './refine.ts';
import { generateLlm } from './llm.ts';
import type { TemplateKind } from './intent.ts';
import { generateBackend, shouldUseBackend } from './backend.ts';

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
}

// 只有同时给了 Key 与 BaseURL 才认为接了大模型，否则回落 mock
export function getProviderName(): AgentProvider {
  return process.env.LLM_API_KEY && process.env.LLM_BASE_URL ? 'llm' : 'mock';
}

// 配了 LLM_API_KEY + LLM_BASE_URL 走真实模型（可再给 LLM_MODEL），否则走内置 mock
export function generate(opts: GenerateOptions): AsyncGenerator<AgentEvent, void, unknown> {
  // 运维巡检 / 漏洞巡检类需求优先交给后端生成器（产出可导出运行的 Express + SQLite 项目）
  const backendRecipe = shouldUseBackend(opts);
  if (backendRecipe) return generateBackend(opts, backendRecipe);
  return getProviderName() === 'llm'
    ? generateLlm(opts as Parameters<typeof generateLlm>[0])
    : generateMock(opts as Parameters<typeof generateMock>[0]);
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
