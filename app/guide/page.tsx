import Link from 'next/link';

export const metadata = {
  title: '使用说明 · mini-Atoms',
  description: 'mini-Atoms 使用说明：从描述想法到生成、预览、修改与交付。',
};

const STEPS = [
  {
    title: '说出想法',
    desc: '在首页输入一句需求，例如「做一个待办清单」「做一个任务看板」，也可以用模板按钮快速填入。',
  },
  {
    title: '对话确认，或直接生成',
    desc: 'Agent 会问你几个关键问题（用在什么场景、需要哪些能力、要不要增强项），点选或直接打字都可以；想省事就回复「直接生成」，想换一种应用也可以随时改口。',
  },
  {
    title: '预览与修改',
    desc: '右侧实时预览生成的应用，左侧继续用自然语言提修改，例如「加个截止日期」「不对呀，没有时间呀」，会在上一版基础上生成新版本。',
  },
  {
    title: '交付与分享',
    desc: '满意后可以查看源码、按文件查看目录、下载项目 ZIP、在新标签页打开多文件项目、导出单文件 HTML，或生成只读分享页发给别人。',
  },
];

const FEATURES = [
  {
    title: '对话页签',
    desc: '用自然语言描述需求或提出修改；生成过程中可随时中断，失败或报错时可一键修复（回退上一个可用版本）。',
  },
  {
    title: '实时预览',
    desc: '直接显示当前版本生成的应用，可交互使用；页面脚本报错会被捕获并提示你一键修复。',
  },
  {
    title: '代码页签',
    desc: '查看当前版本的完整源码并复制，方便检查或二次开发。',
  },
  {
    title: '文件页签',
    desc: '查看拆分后的多文件项目（index.html / styles.css / app.js / README.md），支持逐文件查看与复制、下载项目 ZIP、新标签预览。',
  },
  {
    title: '版本管理',
    desc: '每次生成保存一个版本，可随时切换、回滚到历史版本；应用内数据保存在浏览器本地，刷新不丢。',
  },
  {
    title: '作品库',
    desc: '集中查看全部作品，支持打开、只读分享页与删除。',
  },
];

const FAQ = [
  {
    q: '为什么有时候会先问我几句？',
    a: '问题越清楚，生成的应用越贴近你的需要。Agent 只会问缺少的关键信息，不会强制走流程；你也可以随时说「直接生成」跳过提问。',
  },
  {
    q: '刷新页面后数据还在吗？',
    a: '在。应用内的数据保存在你当前浏览器的本地存储中；平台侧同时保存每个版本的历史记录与对话。换浏览器或清理浏览器数据后，应用内数据不会带过去。',
  },
  {
    q: '可以离线使用吗？',
    a: '生成出来的应用是纯静态网页，不依赖外部资源，下载 ZIP 解压后直接打开或部署到任意静态服务器都能运行。平台本身需要本地启动服务。',
  },
  {
    q: '如何接入自己的模型？',
    a: '在项目根目录的 .env.local 中配置 LLM_BASE_URL、LLM_API_KEY、LLM_MODEL（OpenAI 兼容接口），重启服务即可切换；未配置时自动使用内置模板引擎。',
  },
];

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <Link className="text-lg font-semibold text-slate-900" href="/">
            mini-Atoms
          </Link>
          <span className="text-sm text-slate-400">/ 使用说明</span>
          <nav className="ml-auto flex items-center gap-4 text-sm">
            <Link className="text-slate-600 hover:text-brand-600" href="/">
              首页
            </Link>
            <Link className="text-slate-600 hover:text-brand-600" href="/library">
              作品库
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-16 pt-10">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">使用说明</h1>
        <p className="mt-2 text-sm text-slate-600">
          mini-Atoms 用自然语言把你的想法变成可以直接使用的应用：能预览、能修改、能导出、能分享。下面是完整的使用步骤与常见问题。
        </p>

        <section className="mt-8">
          <h2 className="text-base font-semibold text-slate-900">四步上手</h2>
          <ol className="mt-4 space-y-3">
            {STEPS.map((s, i) => (
              <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={s.title}>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-xs text-brand-700">
                    {i + 1}
                  </span>
                  {s.title}
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{s.desc}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-10">
          <h2 className="text-base font-semibold text-slate-900">工作台功能</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={f.title}>
                <div className="text-sm font-semibold text-slate-900">{f.title}</div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-base font-semibold text-slate-900">常见问题</h2>
          <div className="mt-4 space-y-3">
            {FAQ.map((item) => (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={item.q}>
                <div className="text-sm font-semibold text-slate-900">{item.q}</div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="mt-10">
          <Link
            className="inline-flex items-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            href="/"
          >
            开始使用 →
          </Link>
        </div>

        <footer className="mt-12 text-xs text-slate-400">mini-Atoms · 自然语言生成可运行的小应用</footer>
      </main>
    </div>
  );
}
