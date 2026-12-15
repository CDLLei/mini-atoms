import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getProviderName } from '@/lib/agent';
import { checkStore } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const provider = getProviderName();
  const dataDir = path.join(process.cwd(), 'data');

  let writable = false;
  try {
    await fs.mkdir(dataDir, { recursive: true });
    const probe = path.join(dataDir, '.health-probe');
    await fs.writeFile(probe, String(Date.now()));
    await fs.unlink(probe);
    writable = true;
  } catch {
    writable = false;
  }

  const storeState = await checkStore();
  const ok = writable && storeState.ok;

  return NextResponse.json(
    {
      ok,
      provider,
      store: 'json',
      writable,
      storeReadable: storeState.ok,
      ...(storeState.error
        ? { storeError: storeState.error, hint: '可备份并删除 data/app.json 后重试以重置本地数据' }
        : {}),
      node: process.version,
      uptime: Math.round(process.uptime()),
    },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
