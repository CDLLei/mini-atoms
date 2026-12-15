import { NextResponse } from 'next/server';
import { getProject, setCurrentVersion } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let body: { versionId?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: '请求体不是合法 JSON' }, { status: 400 });
  }
  const versionId = typeof body.versionId === 'string' ? body.versionId.trim() : '';
  if (!versionId) return NextResponse.json({ error: '缺少 versionId' }, { status: 400 });

  const project = await setCurrentVersion(id, versionId);
  if (!project) return NextResponse.json({ error: '项目或版本不存在' }, { status: 404 });

  const detail = await getProject(id);
  return NextResponse.json({ project, versions: detail?.versions ?? [] }, { headers: NO_STORE });
}
