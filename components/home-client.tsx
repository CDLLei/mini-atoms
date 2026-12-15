'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ProjectSummary } from '@/lib/store';

interface TemplateChip {
  kind: string;
  title: string;
  theme: string;
  hint: string;
}

interface Props {
  recent: ProjectSummary[];
  templates: TemplateChip[];
  storageError?: string;
}

// 入口只给简短需求：类型判断、发散建议与 3 步澄清交给工作台的 Agent 来做
const EXAMPLE_BY_KIND: Record<string, string> = {
  todo: '做一个待办清单',
  notes: '做一个笔记应用',
  kanban: '做一个任务看板',
  form: '做一个报名表单',
  dashboard: '做一个数据统计仪表盘',
  slides: '生成一份 PPT',
};

const EXAMPLES = [
  EXAMPLE_BY_KIND.todo,
  EXAMPLE_BY_KIND.kanban,
  EXAMPLE_BY_KIND.form,
];

export default function HomeClient({ recent, templates, storageError }: Props) {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(text?: string) {
    const p = (text ?? prompt).trim();
    if (busy) return;
    if (!p) {
      setError('输入一句想法，或者先跟 Agent 打个招呼');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: p }),
      });
      const data = (await res.json()) as { project?: { id: string }; error?: string };
      if (!res.ok || !data.project) throw new Error(data.error ?? `创建失败（HTTP ${res.status}）`);
      router.push(`/workspace/${data.project.id}?run=1`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <span className="text-lg font-semibold text-slate-900">mini-Atoms</span>
          <span className="hidden rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700 sm:inline">
            让灵感变成能用的作品
          </span>
          <nav className="ml-auto flex items-center gap-4 text-sm">
            <Link className="text-slate-600 hover:text-brand-600" href="/guide">
              使用说明
            </Link>
            <Link className="text-slate-600 hover:text-brand-600" href="/library">
              作品库
            </Link>
            <a className="text-slate-600 hover:text-brand-600" href="/api/health" target="_blank" rel="noreferrer">
              健康检查
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-16 pt-10">
        {storageError && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            本地数据读取异常，已按空数据继续展示：{storageError}。可打开{' '}
            <a className="underline" href="/api/health" rel="noreferrer" target="_blank">
              健康检查
            </a>{' '}
            查看诊断。
          </div>
        )}
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          描述你想要的工具，立刻得到能用的应用
        </h1>
        <p className="mt-2 text-slate-600">
          直接说出你的想法，Agent 会先弄清需求，再生成能直接使用、随时可改的应用：右侧实时预览与源码，版本可随时回退，数据保存在浏览器本地。
        </p>

        <form
          className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-[15px] outline-none focus:border-brand-400 focus:bg-white focus:ring-2 focus:ring-brand-100"
            maxLength={500}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="描述你想要做的应用，例如：做一个待办清单"
            rows={4}
            value={prompt}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {templates.map((t) => (
              <button
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-brand-300 hover:text-brand-700"
                key={t.kind}
                onClick={() => setPrompt(EXAMPLE_BY_KIND[t.kind] ?? t.title)}
                type="button"
              >
                <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: t.theme }} />
                {t.title}
              </button>
            ))}
            <span className="ml-auto text-xs text-slate-400">{prompt.length}/500</span>
          </div>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          <div className="mt-3 flex items-center gap-3">
            <button
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={busy || !prompt.trim()}
              type="submit"
            >
              {busy ? '正在创建…' : '开始'}
            </button>
            <span className="text-xs text-slate-400">需要补充时我会先问你；想直接出成品，也可以在对话里说「直接生成」</span>
          </div>
        </form>

        <section className="mt-8">
          <h2 className="text-sm font-medium text-slate-500">试试这些需求</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {EXAMPLES.map((ex, i) => (
              <button
                className="rounded-xl border border-slate-200 bg-white p-3 text-left text-sm text-slate-700 shadow-sm hover:border-brand-300 hover:shadow"
                key={ex}
                onClick={() => void submit(ex)}
                type="button"
              >
                <span className="mb-1 block text-xs text-brand-600">示例 {i + 1}</span>
                {ex}
              </button>
            ))}
          </div>
        </section>

        {recent.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-500">最近作品</h2>
              <Link className="text-xs text-brand-600 hover:underline" href="/library">
                全部作品 →
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {recent.map((p) => (
                <Link
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-brand-300"
                  href={`/workspace/${p.id}`}
                  key={p.id}
                >
                  <div className="truncate text-sm font-medium text-slate-800">{p.title}</div>
                  <div className="mt-1 text-xs text-slate-400">
                    {p.versionCount} 个版本 · {new Date(p.createdAt).toLocaleString('zh-CN')}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-12 text-xs text-slate-400">
          mini-Atoms · 支持实时预览、导出与版本回退 · 数据保存在浏览器本地
        </footer>
      </main>
    </div>
  );
}
