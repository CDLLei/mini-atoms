/**
 * 后端项目生成器：识别「运维巡检平台 / 漏洞巡检平台」类需求，
 * 产出可导出运行的 Node + Express + SQLite 多文件项目（前端 + 后端 + 脚本 + README）。
 * 在线预览仍用自包含 HTML（离线演示模式）；导出后在本地 npm install && npm start 即连接真实后端。
 */
import type { AgentEvent, GenerateOptions } from './index.ts';
import type { BackendRecipe } from './backend-recipe.ts';
import { RECIPE_OPS, RECIPE_VULN } from './backend-recipe.ts';
import { buildBackendCss, buildBackendHtml } from './backend-client-css.ts';
import { buildBackendJs } from './backend-client-js.ts';
import { buildBackendReadme, buildDbJs, buildPackageJson, buildServerJs } from './backend-server.ts';
import { splitProject } from '../project-files.ts';
import type { ProjectFile } from '../project-files.ts';
import { selfCheck } from './selfcheck.ts';
import { classifyChat, classifyQuestion } from './converse.ts';
import { looksLikeModification } from './spec.ts';

const RECIPES: BackendRecipe[] = [RECIPE_OPS, RECIPE_VULN];

const VULN_RE = /(漏洞|漏扫|安全扫描|漏洞扫描|弱口令|渗透测试|风险评估|安全巡检|安全基线|主机安全)/;
const OPS_RE = /(运维|巡检|主机监控|服务器监控|服务巡检|主机巡检|服务器.{0,6}巡检|巡检.{0,6}服务器)/;
const BUILD_RE = /(做|创建|生成|搭建|开发|实现|写|弄|搞|建|来一?个)/;

const ROLE_LEAD = 'Mike · Team Leader';
const ROLE_PM = 'Emma · 产品经理';
const ROLE_ARCH = 'Bob · 架构师';
const ROLE_ENG = 'Alex · 工程师';
const ROLE_QA = 'QA · 自检';

function recipeById(id: string | undefined): BackendRecipe | null {
  if (!id) return null;
  return RECIPES.find((r) => r.id === id) ?? null;
}

/** 仅按关键词判定后端场景：漏洞类优先于通用运维巡检（「漏洞巡检平台」含「巡检」二字） */
export function detectBackendRecipe(raw: string): BackendRecipe | null {
  const t = raw.trim();
  if (t.length < 3) return null;
  if (!BUILD_RE.test(t)) return null;
  if (VULN_RE.test(t)) return RECIPE_VULN;
  if (OPS_RE.test(t)) return RECIPE_OPS;
  return null;
}

/** generate() 入口拦截判定：返回命中的 recipe 才走后端生成器 */
export function shouldUseBackend(opts: GenerateOptions): BackendRecipe | null {
  if (opts.attachment || opts.flow) return null;
  const input = opts.prompt.trim();
  if (input.length < 3) return null;
  const ex = opts.existing;
  if (ex && ex.kind === 'backend') {
    return recipeById(ex.recipe) ?? RECIPE_OPS;
  }
  if (ex && looksLikeModification(input)) return null;
  if (classifyChat(input) || classifyQuestion(input)) return null;
  return detectBackendRecipe(input);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function assertAlive(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
}

/** 生成完整后端项目：自包含预览 HTML + 多文件（前端三件套 + 后端 recipe/db/server + package.json + README） */
export function buildBackendProject(recipe: BackendRecipe): { html: string; files: ProjectFile[]; title: string } {
  const css = buildBackendCss();
  const js = buildBackendJs(recipe);
  const html = buildBackendHtml(recipe, css, js);
  const base = splitProject(html, { title: recipe.appTitle, kind: 'backend' });
  const front = base.filter((f) => f.path !== 'README.md');
  const recipeJs: ProjectFile = {
    path: 'recipe.js',
    content:
      '// 业务配置（由 mini-Atoms 生成，可直接修改字段 / 规则 / 种子数据）\nconst RECIPE = ' +
      JSON.stringify(recipe, null, 2) +
      ';\n\nmodule.exports = RECIPE;\n',
    language: 'js',
  };
  const files: ProjectFile[] = [
    ...front,
    recipeJs,
    { path: 'db.js', content: buildDbJs(), language: 'js' },
    { path: 'server.js', content: buildServerJs(), language: 'js' },
    { path: 'package.json', content: buildPackageJson(recipe), language: 'json' },
    { path: 'README.md', content: buildBackendReadme(recipe), language: 'markdown' },
  ];
  return { html, files, title: recipe.appTitle };
}

export async function* generateBackend(
  opts: GenerateOptions,
  recipe: BackendRecipe,
  override?: { rebuild?: boolean; recipe?: string; requirement?: string },
): AsyncGenerator<AgentEvent, void, unknown> {
  const { signal, prompt } = opts;
  const mode = opts.mode === 'engineer' ? 'engineer' : 'team';
  const PM = mode === 'team' ? ROLE_PM : ROLE_ENG;
  const ARCH = mode === 'team' ? ROLE_ARCH : ROLE_ENG;
  const QA = mode === 'team' ? ROLE_QA : ROLE_ENG;
  const LEAD = mode === 'team' ? ROLE_LEAD : ROLE_ENG;
  const delay = 140;
  let stepNo = 0;
  const step = (text: string, role?: string): AgentEvent => ({
    event: 'step',
    data: { id: `s${++stepNo}`, text, ts: Date.now(), role },
  });

  const ex = opts.existing;
  let modificationNote = '';
  if (ex && ex.kind === 'backend') {
    // 已有后端版本的后续消息：默认按修改意见重新生成新版本（保留既有 recipe 并可切换）
    const fresh = detectBackendRecipe(prompt);
    const rebuild =
      override?.rebuild !== undefined
        ? override.rebuild
        : !classifyChat(prompt) && !classifyQuestion(prompt);
    if (!rebuild) {
      const title = ex.title || (recipeById(ex.recipe) ?? RECIPE_OPS).appTitle;
      assertAlive(signal);
      yield step(`收到消息：当前项目是「${title}」后端项目，这条消息更像咨询而不是修改需求`, LEAD);
      await sleep(delay, signal);
      assertAlive(signal);
      yield {
        event: 'reply',
        data: {
          text:
            `当前项目是「${title}」（Node + Express + SQLite 多文件后端项目）。` +
            '如果要调整其中的业务对象、采集方式或页面功能，直接说「把…改成…」即可按修改意见重新生成一个新版本。',
          choices: ['把巡检对象改成服务器主机', '把扫描方式改成 SSH 连接服务器执行命令'],
        },
      };
      return;
    }
    const baseRecipe = recipeById(override?.recipe) ?? fresh ?? recipe;
    const note = (override?.requirement ?? prompt).trim();
    modificationNote = note;
    if (note && !/^做一个|^帮我做|^新建|^重新生成/.test(note)) {
      recipe = { ...baseRecipe, changeNotes: [...(baseRecipe.changeNotes ?? []), note].slice(-8) };
    } else {
      recipe = baseRecipe;
    }
  }

  const built = buildBackendProject(recipe);

  assertAlive(signal);
  if (modificationNote) {
    yield step(`按修改意见调整后端方案：${modificationNote}`, LEAD);
    await sleep(delay, signal);
    assertAlive(signal);
  }
  yield step(
    `检测到后端项目需求：${recipe.appTitle}（Node + Express + SQLite 多文件${recipe.remote ? '，支持 SSH 连接服务器执行采集命令' : ''}）`,
    LEAD,
  );
  await sleep(delay, signal);
  assertAlive(signal);
  const taskHow = recipe.remote ? `${recipe.taskVerb}时 SSH 连接服务器执行采集命令，未配凭证自动降级模拟` : `${recipe.taskVerb}任务执行`;
  yield step(
    `需求拆解：${recipe.itemPlural}（CRUD）+ ${recipe.taskLabel}（发起/${taskHow}）+ ${recipe.riskPlural}（等级与状态流转）`,
    PM,
  );
  await sleep(delay, signal);
  assertAlive(signal);
  yield step(
    `后端方案：Express 4 提供 ${'/api/health /api/meta /api/overview /api/items /api/tasks /api/risks'}；SQLite（node:sqlite）落盘 data/app.db，空库自动写入种子数据`,
    ARCH,
  );
  await sleep(delay, signal);
  assertAlive(signal);
  yield step(
    '生成项目文件：server.js、db.js、recipe.js、package.json、index.html、styles.css、app.js、README.md',
    ARCH,
  );
  await sleep(delay, signal);
  assertAlive(signal);
  yield step(
    '前端联动：同源调用 /api/*；检测到 backend:true 即进入真实后端模式，否则自动降级为离线演示模式并提示导出运行',
    PM,
  );
  await sleep(delay, signal);
  assertAlive(signal);
  const check = selfCheck(built.html);
  const passed = check.checks.filter((c) => c.ok).length;
  yield step(
    `自检通过：${passed}/${check.checks.length} 项（HTML 结构 + 多文件项目 server.js/db.js/recipe.js/package.json 完整）· 导出运行：npm install && npm start → http://localhost:4000`,
    QA,
  );
  await sleep(delay, signal);
  assertAlive(signal);

  yield {
    event: 'done',
    data: {
      code: built.html,
      kind: 'backend',
      title: built.title,
      chars: built.html.length,
      selfCheck: check,
      meta: { recipe: recipe.id },
      files: built.files,
    },
  };
}

export { RECIPE_OPS, RECIPE_VULN };
export type { BackendRecipe } from './backend-recipe.ts';
