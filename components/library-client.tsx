'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ProjectSummary } from '@/lib/store';

interface Props {
  initialProjects: ProjectSummary[];
}

export default function LibraryClient({ initialProjects }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  async function remove(id: string, title: string) {
    if (!window.confirm(`删除「${title}」？会同时删除全部版本与对话记录，不可撤销。`)) return;
    setBusyId(id);
    setError('');
    try {
      const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`删除失败（HTTP ${res.status}）`);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <Link className="text-lg font-semibold text-slate-900" href="/">
            mini-Atoms
          </Link>
          <span className="text-sm text-slate-400">/ 作品库</span>
          <Link className="text-sm text-slate-600 hover:text-brand-600" href="/guide">
            使用说明
          </Link>
          <Link className="ml-auto rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700" href="/">
            新建应用
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-8">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold text-slate-900">全部作品</h1>
          <span className="text-sm text-slate-500">共 {projects.length} 个</span>
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        {projects.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-slate-500">还没有作品</p>
            <Link className="mt-3 inline-block text-sm text-brand-600 hover:underline" href="/">
              去生成第一个应用 →
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={p.id}>
                <div className="truncate text-sm font-semibold text-slate-900">{p.title}</div>
                <div className="mt-1 text-xs text-slate-400">
                  {p.versionCount} 个版本 · {new Date(p.createdAt).toLocaleString('zh-CN')}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <Link
                    className="rounded-md bg-brand-600 px-2.5 py-1 text-xs text-white hover:bg-brand-700"
                    href={`/workspace/${p.id}`}
                  >
                    打开
                  </Link>
                  <Link
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    href={`/p/${p.id}`}
                    target="_blank"
                  >
                    只读页
                  </Link>
                  <button
                    className="ml-auto rounded-md border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                    disabled={busyId === p.id}
                    onClick={() => void remove(p.id, p.title)}
                    type="button"
                  >
                    {busyId === p.id ? '删除中…' : '删除'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
