import { NextResponse } from 'next/server';
import { deleteProject, getProject, updateProjectTitle } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const detail = await getProject(id);
  if (!detail) return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  return NextResponse.json(detail, { headers: NO_STORE });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const ok = await deleteProject(id);
  if (!ok) return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  let body: { title?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: '请求体不是合法 JSON' }, { status: 400 });
  }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) return NextResponse.json({ error: '标题不能为空' }, { status: 400 });

  const project = await updateProjectTitle(id, title);
  if (!project) return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  return NextResponse.json({ project }, { headers: NO_STORE });
}
