import { NextResponse } from 'next/server';
import { buildStorageKey, classifyChat, classifyQuestion, generate, getProviderName, isContinueOption, normalizeAttachment, normalizeFlow, selfCheck } from '@/lib/agent';
import { addMessage, addVersion, getProject } from '@/lib/store';
import type { VersionMeta } from '@/lib/store';
import { encodeSSE, SSE_HEADERS } from '@/lib/sse';
import { splitProject } from '@/lib/project-files';
import { FEATURES } from '@/lib/agent/spec';
import type { TemplateKind } from '@/lib/agent';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface Body {
  projectId?: unknown;
  prompt?: unknown;
  mode?: unknown;
  attachment?: unknown;
  flow?: unknown;
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: '请求体不是合法 JSON' }, { status: 400 });
  }

  const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const mode = body.mode === 'engineer' ? 'engineer' : 'team';
  const attachment = normalizeAttachment(body.attachment);
  if (!projectId) return NextResponse.json({ error: '缺少 projectId' }, { status: 400 });
  if (!prompt) return NextResponse.json({ error: '请输入消息或需求' }, { status: 400 });

  const detail = await getProject(projectId);
  if (!detail) return NextResponse.json({ error: '项目不存在' }, { status: 404 });

  const lastUser = [...detail.messages].reverse().find((m) => m.role === 'user');
  if (lastUser?.content !== prompt) await addMessage(projectId, 'user', prompt);

  const reqFlow = normalizeFlow(body.flow);
  const provider = getProviderName();
  // 最近对话（供 AI 意图路由理解上下文）；不含本次刚写入的这条
  const history = detail.messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content }));

  // 没有澄清流程状态时只发来「继续 / 好的」：回退到本项目最近一条实质需求，避免被当成无上下文问答
  // 接了 AI 路由后交给模型结合对话上下文判断意图，规则回退仅用于非 llm 场景
  let effectivePrompt = prompt;
  if (provider !== 'llm' && !reqFlow && isContinueOption(prompt)) {
    const PROGRESS_CHECK_RE = /^.{0,10}(了吗|了没|好了没|好没好|完了没)[?？]?$/;
    const isSubstantive = (s: string) => {
      const t = s.trim();
      if (t.length < 3) return false;
      if (isContinueOption(t) || PROGRESS_CHECK_RE.test(t)) return false;
      if (classifyChat(t) || classifyQuestion(t)) return false;
      return true;
    };
    const hist = detail.messages.filter((m) => m.role === 'user' && isSubstantive(m.content));
    const prev = hist[hist.length - 1]?.content.trim();
    const title = detail.project.title.trim();
    if (prev) effectivePrompt = prev;
    else if (title && isSubstantive(title)) effectivePrompt = title;
  }

  // 当前版本的规格上下文：有已生成版本且不是澄清流程时，允许用户用「不对呀，没有时间呀」直接迭代修改
  const current =
    detail.versions.find((v) => v.id === detail.project.currentVersionId) ??
    detail.versions[detail.versions.length - 1];
  const curKind = (current?.meta?.kind ?? '') as TemplateKind | 'custom' | 'backend';
  const isCustom = curKind === 'custom';
  const isBackend = curKind === 'backend';
  const existing =
    current && !body.flow && (curKind in FEATURES || (isCustom && provider === 'llm') || isBackend)
      ? {
          kind: curKind,
          index: current.index,
          title: current.meta?.title,
          scene: current.meta?.scene,
          features: current.meta?.features,
          addons: current.meta?.addons,
          ...(isCustom ? { code: current.code } : {}),
          ...(isBackend && current.meta?.recipe ? { recipe: current.meta.recipe } : {}),
        }
      : undefined;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      // 心跳注释帧：长时间生成/隧道代理下保持连接活跃，避免被中间层按空闲超时切断
      const ping = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          closed = true;
        }
      }, 10_000);
      const send = (event: 'step' | 'delta' | 'done' | 'error' | 'reply' | 'reply_delta', data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeSSE({ event, data })));
        } catch {
          closed = true;
        }
      };

      try {
        for await (const ev of generate({
          projectId,
          prompt: effectivePrompt,
          signal: request.signal,
          mode,
          attachment: attachment ?? undefined,
          flow: reqFlow,
          existing,
          history,
        })) {
          // 大模型流式回复片段：直接透传，不落库；完整文本随最终 reply 事件落一条 assistant 消息
          if (ev.event === 'reply_delta') {
            send('reply_delta', ev.data);
            continue;
          }
          // 对话回复（问候 / 澄清选项）：只落一条 assistant 消息，不产生版本
          if (ev.event === 'reply') {
            await addMessage(projectId, 'assistant', ev.data.text);
            send('reply', ev.data);
            continue;
          }
          if (ev.event !== 'done') {
            send(ev.event, ev.data);
            continue;
          }
          // 落库：以最终代码重新自检一次，兜底模板本身是合法的
          const finalCheck = selfCheck(ev.data.code);
          const meta: VersionMeta = {
            kind: ev.data.kind,
            title: ev.data.title,
            ...(ev.data.meta?.scene ? { scene: ev.data.meta.scene } : {}),
            ...(ev.data.meta?.features?.length ? { features: ev.data.meta.features } : {}),
            ...(ev.data.meta?.addons?.length ? { addons: ev.data.meta.addons } : {}),
            ...(ev.data.meta?.recipe ? { recipe: ev.data.meta.recipe } : {}),
          };
          const saved = await addVersion(projectId, {
            code: ev.data.code,
            prompt: effectivePrompt,
            engine: provider,
            ok: finalCheck.ok,
            meta,
            // 后端项目由生成器直接给出完整多文件；其他项目仍从单文件 HTML 保语义拆分
            files: ev.data.files?.length
              ? ev.data.files
              : splitProject(ev.data.code, {
                  title: ev.data.title,
                  projectId,
                  kind: ev.data.kind,
                  storageKey: buildStorageKey(projectId, ev.data.kind),
                }),
          });
          if (!saved) throw new Error('项目不存在，版本写入失败');
          await addMessage(
            projectId,
            'assistant',
            `已生成 v${saved.index}（${ev.data.title} · ${ev.data.chars} 字符）`,
          );
          send('done', {
            versionId: saved.id,
            index: saved.index,
            ok: saved.ok,
            code: saved.code,
            title: ev.data.title,
            kind: ev.data.kind,
            ...(ev.data.meta ? { meta: ev.data.meta } : {}),
          });
        }
      } catch (err) {
        const e = err as Error;
        if (e.name !== 'AbortError') {
          send('error', { stage: 'generate', message: e.message || '生成失败', retryable: true });
        }
      } finally {
        clearInterval(ping);
        closed = true;
        try {
          controller.close();
        } catch {
          /* 客户端已断开 */
        }
      }
    },
    cancel() {
      /* 客户端断开后由 request.signal 触发上游 abort，不落未完成版本 */
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
