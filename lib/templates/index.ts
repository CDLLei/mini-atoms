import type { Intent } from '../agent/intent.ts';
import { htmlShell } from './shell.ts';
import { escapeHtml } from './shell.ts';
import { todoTemplate } from './todo.ts';
import { notesTemplate } from './notes.ts';
import { kanbanTemplate } from './kanban.ts';
import { formTemplate } from './form.ts';
import { dashboardTemplate } from './dashboard.ts';
import { slidesTemplate } from './slides.ts';

export function buildStorageKey(projectId: string, kind: string): string {
  return `ma:${projectId}:${kind}`;
}

/** seed：附件解析出的种子数据，只有列表类模板会用到，其余模板忽略 */
export function renderTemplate(intent: Intent, storageKey: string, seed: string[] = []): string {
  switch (intent.kind) {
    case 'notes':
      return notesTemplate(intent, storageKey, seed);
    case 'kanban':
      return kanbanTemplate(intent, storageKey, seed);
    case 'form':
      return formTemplate(intent, storageKey);
    case 'dashboard':
      return dashboardTemplate(intent, storageKey);
    case 'slides':
      return slidesTemplate(intent, storageKey, seed);
    case 'todo':
    default:
      return todoTemplate(intent, storageKey, seed);
  }
}

// 兜底：任何异常都退回到最简单的可用页面，避免预览白屏
export function fallbackTemplate(storageKey: string, message: string): string {
  return htmlShell({
    title: '应用（兜底）',
    theme: '#6b7280',
    storageKey,
    body: `<h1>应用</h1><p class="sub">${escapeHtml(message)}</p>
<div class="card"><p style="margin:0">生成过程出现异常，已切换到最小可用页面。可在对话里重新描述需求。</p></div>`,
    script: `var el = document.createElement('div'); el.className = 'muted'; el.textContent = '兜底页面已加载'; document.body.appendChild(el);`,
  });
}
