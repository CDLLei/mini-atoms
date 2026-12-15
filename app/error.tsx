'use client';

import Link from 'next/link';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-lg font-semibold text-slate-900">页面出了点问题</h1>
      <p className="max-w-md break-all text-sm text-slate-500">{error.message || '未知错误'}</p>
      <div className="flex gap-2">
        <button
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700"
          onClick={reset}
          type="button"
        >
          重试
        </button>
        <Link className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600" href="/">
          回首页
        </Link>
      </div>
    </div>
  );
}
