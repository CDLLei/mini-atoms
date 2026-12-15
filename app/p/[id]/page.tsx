import Link from 'next/link';
import { notFound } from 'next/navigation';
import { injectGuard } from '@/lib/agent/guard';
import { getProject } from '@/lib/store';

export const dynamic = 'force-dynamic';

const EMPTY_DOC = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /></head><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:system-ui;color:#94a3b8;font-size:14px">该作品还没有可用版本</body></html>`;

export default async function ReadOnlyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getProject(id);
  if (!detail) notFound();

  const current =
    detail.versions.find((v) => v.id === detail.project.currentVersionId) ??
    [...detail.versions].reverse().find((v) => v.ok);
  const code = injectGuard(current?.code ?? EMPTY_DOC, detail.project.id);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <span className="text-sm font-semibold text-slate-900">{detail.project.title}</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
          {current ? `只读预览 · v${current.index}` : '只读预览'}
        </span>
        <div className="ml-auto flex items-center gap-2 text-xs">
          <Link className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50" href="/">
            首页
          </Link>
          <Link
            className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50"
            href={`/workspace/${detail.project.id}`}
          >
            打开工作台
          </Link>
        </div>
      </header>
      <iframe
        className="min-h-0 w-full flex-1 border-0 bg-white"
        sandbox="allow-scripts allow-same-origin"
        srcDoc={code}
        title="只读应用预览"
      />
    </div>
  );
}
