import { TEMPLATE_LIST } from '@/lib/agent';
import { listProjects, type ProjectSummary } from '@/lib/store';
import HomeClient from '@/components/home-client';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let recent: ProjectSummary[] = [];
  let storageError = '';
  try {
    recent = (await listProjects()).slice(0, 3);
  } catch (err) {
    // 本地存储文件损坏时不让首页整体 500：降级为空列表并提示可重置
    storageError = (err as Error).message;
  }
  return <HomeClient recent={recent} storageError={storageError} templates={TEMPLATE_LIST} />;
}
