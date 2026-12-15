import { notFound } from 'next/navigation';
import { getProviderName } from '@/lib/agent';
import { getProject } from '@/lib/store';
import WorkspaceClient from '@/components/workspace-client';

export const dynamic = 'force-dynamic';

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ run?: string }>;
}) {
  const { id } = await params;
  const { run } = await searchParams;
  const detail = await getProject(id);
  if (!detail) notFound();

  return (
    <WorkspaceClient
      autoRun={run === '1' && !detail.messages.some((m) => m.role === 'assistant')}
      messages={detail.messages}
      project={detail.project}
      provider={getProviderName()}
      versions={detail.versions}
    />
  );
}
