import Link from 'next/link';
import LibraryClient from '@/components/library-client';
import { listProjects, type ProjectSummary } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function LibraryPage() {
  let projects: ProjectSummary[] = [];
  let storageError = '';
  try {
    projects = await listProjects();
  } catch (err) {
    storageError = (err as Error).message;
  }
  if (storageError) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-900">作品库暂时不可读</h1>
        <p className="break-all text-sm text-slate-500">{storageError}</p>
        <div className="flex gap-2">
          <a
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm text-white hover:bg-brand-700"
            href="/api/health"
            rel="noreferrer"
            target="_blank"
          >
            查看诊断
          </a>
          <Link className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600" href="/">
            回首页
          </Link>
        </div>
      </div>
    );
  }
  return <LibraryClient initialProjects={projects} />;
}
