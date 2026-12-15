import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-lg font-semibold text-slate-900">页面不存在</h1>
      <p className="text-sm text-slate-500">可能作品已被删除，或链接输错了。</p>
      <Link className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700" href="/">
        回首页
      </Link>
    </div>
  );
}
