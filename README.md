# mini-Atoms

自然语言 → 智能体生成可运行的小应用：对话式收敛需求、流式生成并自动拆分为多文件静态项目（空间目录 / ZIP 打包 / 按路径预览）、实时预览、版本回滚、错误捕获与一键修复、只读分享页。

零准备运行：不买 API Key、不注册云账号、不配数据库，克隆后 `npm install && npm run dev` 即可。

## 快速开始

```bash
npm install
npm run dev        # http://localhost:3000
npm run health     # 环境自检
npm run smoke      # 基线回归（默认全量；也支持 --agent / --attach / --templates / --api）
```

可选环境变量（不填则使用本地模板引擎）：

```bash
# .env.local
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=sk-xxx
LLM_MODEL=gpt-4o-mini
```

## 一、实现思路

**一句话**：把「理解需求 → 收敛方案 → 生成代码 → 自检交付」做成一条可观测的流水线；前端只负责交互与渲染，后端无状态处理 SSE，所有判断与模板渲染集中在 `lib/agent/` 与 `lib/templates/`，可整体切换到真模型。

1. **对话式需求收敛**
   - 用户说出想法后，Agent 会主动把模糊点问清（应用场景、必备能力、可选增强），确认后开始生成；也可以直接说「直接生成」跳过问答，或中途改主意换一种应用。
   - 对话方式灵活：点选和自由文本都会被解析并累积进需求规格（`lib/agent/spec.ts` 统一编码为 `scene / features / addons`），最终真实落到生成代码。
   - 与生成无关的提问（问答/咨询）走对话分流，不会误建版本。
2. **规格贯穿生成与迭代**
   - `Intent` 携带 `scene/features/addons` 进入模板；6 个模板按能力开关注入真实交互（如待办的截止日期、优先级、标签筛选、搜索、排序、导出、批量勾选；看板的优先级/负责人/列内排序；表单的手机号校验/去重/导出等）。
   - 版本落库时保存 `Version.meta`（类型/标题/场景/功能/增强）。对已有应用的追问（如「不对呀，没有时间呀」）会被识别为增量修改：读取上一版规格 → 合并新增能力 → 生成 v2，而不是当成通用问答。
3. **智能体式生成过程可视化**
   - SSE 事件协议：`step`（阶段日志）/ `delta`（流式代码帧）/ `reply_delta`（流式问答片段）/ `reply`（澄清或问答完整文本）/ `error` / `done`。
   - 多角色模式（Team：Team Leader / 产品 / 架构 / 工程师 / QA）与单角色模式（Engineer）；日志展示真实决策内容，不写空话。
4. **双重持久化与交付闭环**
   - 平台侧：项目、版本、回滚、改名、删除（`data/` 本地 JSON 存储，接口封装在 `lib/store.ts`）。
   - 应用内：模板使用 `localStorage`（key `ma:{projectId}:{kind}`），刷新不丢；预览 iframe `sandbox="allow-scripts allow-same-origin"`。
   - 交付：**多文件静态项目**（`index.html` / `styles.css` / `app.js` / `README.md`，由单文件 HTML 保语义拆分得到，见 `lib/project-files.ts`）：工作台「文件」页签查看空间目录与逐文件源码、`下载项目 ZIP`（零依赖标准 ZIP）、`新标签预览` 按 `/preview/{versionId}/{path}` 真实加载多文件；另有只读分享页 `/p/{id}`、导出单文件 HTML、历史版本切换/回滚；预览内注入错误守卫（`<!--MA_GUARD-->`），页面报错可回传并触发一键修复。
5. **AI 判断层可切换**
   - 决策层同时服务于两种 provider：未配置模型时走确定性模板引擎（mock）；配置 `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL` 后自动切 `llm`（`lib/agent/llm.ts`）。
   - llm 模式下：通用问答/咨询（含时间日期类问题）走问答通路（`/chat/completions`，逐片回传 `reply_delta`，提示词注入当前 Asia/Shanghai 时间；时间/日期类问题直接用本机时钟确定性作答不走模型）；应用生成走模型流式输出 HTML + 围栏/说明文字剥离 + 自检（doctype / 闭合标签 / localStorage / 无外链 / 错误钩子），并沿用同一套角色步骤日志；附件类需求（CSV/Markdown 种子、图片取色）仍走确定性模板，保证种子注入、转义与主题色稳定；需求确认由本地决策层驱动（可追加模型研判文案），确认后的规格拼进生成提示词；**未命中 6 类模板但明确要做游戏/小工具等交互应用时，不回落默认模板，直接交给模型自由创作**（`kind:'custom'`，不受模板规格约束，后续修改基于上一版代码迭代，接口见 `app/api/generate/route.ts` / `lib/agent/llm.ts`）；识别时先剥离否定语义（如「不是数据概览，不需要图表」不会误判为数据概览）；模板类需求模型不可用/超时/自检不通过时自动回落本地引擎，日志给出明确 `step` 提示，自由创作类则返回可重试错误而不降级成无关模板。
   - 纯问候/感谢/确认等寒暄保留本地快速回复（不耗模型调用），其余问题才进模型。

### 架构与目录

```
app/
  page.tsx                  首页（创建需求）
  workspace/[id]/page.tsx   工作台（对话、日志、预览、版本、导出）
  library/page.tsx          项目库
  p/[id]/page.tsx           只读分享页
  preview/[vid]/...         多文件项目按路径预览（index.html / styles.css / app.js）
  api/generate/route.ts     SSE 生成接口（无状态 flow 回传）
  api/projects/...          项目与版本 CRUD / 回滚 / 版本 ZIP 打包下载
lib/
  agent/                    intent / spec / refine / mock / llm / converse / selfcheck / guard
  templates/                6 个模板 + 统一外壳 shell.ts
  project-files.ts          单文件 HTML → 多文件项目拆分 + 零依赖 ZIP
  store.ts                  平台侧持久化
components/                 首页、工作台、项目库客户端
scripts/
  preflight.mjs             环境自检
  smoke.mjs                 基线回归（--agent / --attach / --templates / --api）
docs/evidence/              关键页面与交互截图
```

## 二、关键取舍

| 取舍 | 选择 | 理由 |
|---|---|---|
| 生成物形态 | 单文件 HTML 为源，落库时自动拆分为多文件静态项目（index.html / styles.css / app.js / README.md） | 单文件便于流式生成、自检、实时预览与兼容冻结基线；拆分后得到真实目录结构，可查看/打包/按路径运行，离线可用 |
| 默认生成引擎 | 确定性模板引擎（mock） | 满足「零准备」硬约束：不填 Key 也能完整跑通对话→生成→迭代→回滚；同一输入可复现，便于自动化验收 |
| 同时保留真模型通路 | OpenAI 兼容流式接口，配置即切 | 不把演示绑死在单一供给上；密钥缺失时自动回落；提示词内注入已确认规格与存储 key |
| 需求收敛 | 多轮对话 + 规格解析（场景 / 功能 / 增强） | 把关键点问清并真实落码；点选与自由文本都能累积，支持跳过对话直接生成；llm 模式下模型只做研判增强，不改协议 |
| 迭代修改 | 基于版本 meta 合并规格 | 无需重新对话，直接读取上一版能力集做增量；解决「选了没落码 / 追问补功能」的核心体验问题 |
| 预览隔离 | iframe sandbox（allow-scripts + allow-same-origin） | 隔离生成代码样式与脚本，同时允许 localStorage；模板内因此避免 `alert/confirm`（用页内面板/二次确认替代） |
| 持久化 | 本地 JSON 文件（`lib/store.ts`） | 零准备；接口集中，后续换云数据库只需替换一个文件 |
| 测试策略 | 冻结 `scripts/smoke.mjs` 基线 + 独立探针 | 基线不改，每次改动跑四组回归；新能力用仓库外临时探针验证，避免「改测试让自己通过」 |

## 三、完成度

### 已交付能力

- 对话式需求收敛：场景 / 功能 / 增强逐轮确认（支持点选与自由文本、可跳过、可中途换应用、问答分流）
- 澄清选择真实落码：6 个模板按规格条件渲染对应交互（以 todo 为例：截止日期、优先级、标签筛选、搜索、清空已完成、按截止日期排序、文本导出、批量操作）
- 多轮迭代：对已有应用追问自动走增量修改生成 v2
- 流式生成 + 实时预览 + 阶段日志（Team / Engineer 两种模式）
- 平台侧版本历史、回滚、重命名、删除；应用内 localStorage 持久化
- 只读分享页 `/p/{id}`、导出单文件 HTML、作品库
- 多文件静态项目：工作台「文件」页签（空间目录 + 逐文件源码 + 复制源码）、`下载项目 ZIP`、`新标签预览`（`/preview/{vid}/index.html` 真实加载 styles.css / app.js），版本落库 `Version.files`
- 错误守卫注入、预览报错回传与一键修复入口
- 工作台展示层只呈现与业务结果相关的提示（内部模板命中、模型名称/地址、步骤编号等不出现在界面）
- 附件种子数据（txt / md / json / csv / 图片取色）
- LLM provider（OpenAI 兼容）通路 + 自动回落
- 自动化回归：`scripts/preflight.mjs`、`scripts/smoke.mjs` 四组模式全过

### 已知限制

- **模型通路为可选增强**：未配置 `LLM_*` 环境变量或模型不可用时，问答/模板生成自动回落本地规则与模板，日志有明确 `step` 提示，不影响可用性；未命中模板的自由创作依赖模型，失败时返回可重试错误而非套用无关模板。接入任意 OpenAI 兼容端点只需配置三个环境变量。
- **问答无多轮上下文**：单次咨询仅带当前输入 + 系统提示（注入当前时间）；需求收敛的多轮交互由 flow 状态机承载，不依赖模型记忆。
- 除 todo 外的 5 个模板已通过 API 级需求澄清点选 + Chrome 运行期渲染校验，但未在浏览器 UI 中逐个点击芯片走完整界面流程（前端点选交互为同一套通用组件，todo 已在真实浏览器验过）。
- 平台侧数据存本地 `data/`（已 gitignore），无多用户鉴权与并发控制，仅面向单机演示。
- 多文件项目为**静态网页项目**（index.html / styles.css / app.js / README.md），不生成 Next/Vite 等需安装构建的框架工程，也不能在线编辑文件源码；ZIP 为无压缩 STORE 包。

## 四、扩展优先级

按成本从低到高：

1. **接真模型**：配置 OpenAI 兼容端点环境变量即可切换 provider；后续可补失败回落压测、问答多轮上下文与提示词调优。
2. **换云数据库**：只替换 `lib/store.ts`（保持项目/版本 CRUD 接口不变），实现多实例部署与并发安全。
3. **Vercel 部署**：`npx vercel --prod` + 环境变量，获得稳定公网访问地址。
4. **增强迭代粒度**：自由创作版本已支持基于上一版源码修改；模板类目前为规格增量，可继续支持局部代码修改与版本 diff 对比。
5. **更多模板与能力市场**：模板注册表化、用户可保存/分享模板。
6. **加分项**：生成即部署、分享协作、生成物内 AI 助手。

## License

MIT
