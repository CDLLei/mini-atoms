import { NextResponse } from 'next/server';
import { MAX_PROMPT } from '@/lib/agent';
import { addMessage, createProject, listProjects } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  return NextResponse.json({ projects: await listProjects() }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  let body: { prompt?: unknown; title?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: '请求体不是合法 JSON' }, { status: 400 });
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT) : '';
  if (!prompt) {
    return NextResponse.json({ error: '请输入消息或需求' }, { status: 400 });
  }
  const title = typeof body.title === 'string' ? body.title : undefined;

  const project = await createProject(prompt, title);
  await addMessage(project.id, 'user', prompt);
  return NextResponse.json({ project }, { status: 201, headers: NO_STORE });
}
