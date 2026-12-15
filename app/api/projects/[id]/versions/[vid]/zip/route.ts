import { filesOrSplit, buildZip } from '@/lib/project-files';
import { getProject } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string; vid: string }> };

// 下载某版本的多文件项目压缩包（标准 ZIP，UTF-8 文件名）
export async function GET(_request: Request, { params }: Ctx) {
  const { id, vid } = await params;
  const detail = await getProject(id);
  if (!detail) return new Response('项目不存在', { status: 404 });
  const version = detail.versions.find((v) => v.id === vid);
  if (!version) return new Response('版本不存在', { status: 404 });

  const files = filesOrSplit(version, detail.project);
  const zip = buildZip(files);
  const base = (detail.project.title || 'app').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30) || 'app';
  const fileName = `${base}-v${version.index}.zip`;

  return new Response(Buffer.from(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="app-v${version.index}.zip"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'Content-Length': String(zip.length),
      'Cache-Control': 'no-store',
    },
  });
}
