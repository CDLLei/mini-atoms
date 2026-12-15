import { injectGuard } from '@/lib/agent/guard';
import { contentTypeFor, filesOrSplit, findFile } from '@/lib/project-files';
import { getVersion } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ vid: string; path: string[] }> };

const NO_STORE = { 'Cache-Control': 'no-store' };

// 按文件路径预览某版本的多文件项目：/preview/{versionId}/index.html、/styles.css、/app.js ...
export async function GET(_request: Request, { params }: Ctx) {
  const { vid, path } = await params;
  const found = await getVersion(vid);
  if (!found) return new Response('版本不存在', { status: 404, headers: NO_STORE });

  const rel = (path ?? []).join('/');
  if (!rel || rel.includes('..')) return new Response('非法路径', { status: 400, headers: NO_STORE });

  const files = filesOrSplit(found.version, found.project);
  const file = findFile(files, rel);
  if (!file) return new Response('文件不存在', { status: 404, headers: NO_STORE });

  let body = file.content;
  if (file.path === 'index.html') body = injectGuard(body, found.project.id);

  return new Response(body, {
    headers: {
      ...NO_STORE,
      'Content-Type': contentTypeFor(file.path),
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
