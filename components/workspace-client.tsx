'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { injectGuard } from '@/lib/agent/guard';
import type { Attachment, AttachmentKind } from '@/lib/agent/attachment';
import type { FlowState } from '@/lib/agent/refine';
import { DEFAULT_OPTION, CONFIRM_OPTION, isDefaultOption, isConfirmOption } from '@/lib/agent/refine';
import { csvSeed, jsonSeed, parseCsv, textSeed } from '@/lib/attachment-parse';
import { filesOrSplit, splitProject } from '@/lib/project-files';
import type { ProjectFile } from '@/lib/project-files';
import type { Message, Project, Version } from '@/lib/store';

interface Props {
  project: Project;
  versions: Version[];
  messages: Message[];
  provider: string;
  autoRun: boolean;
}

interface LogItem {
  id: number;
  text: string;
  kind: 'step' | 'info' | 'error' | 'reply' | 'user';
  role?: string;
  /** 澄清选项卡（仅 reply） */
  choices?: string[];
}

interface Detail {
  project: Project;
  versions: Version[];
  messages: Message[];
}

const EMPTY_DOC = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /></head><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:system-ui;color:#94a3b8;font-size:14px">左侧输入需求后开始生成，右侧会实时预览</body></html>`;

const MAX_TEXT_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** 附件草稿：thumb 只用于界面预览，不上送后端 */
interface AttachmentDraft extends Attachment {
  thumb?: string;
}

function attachmentKind(name: string, mime: string): AttachmentKind | null {
  const n = name.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(n)) return 'image';
  if (n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.json')) return 'json';
  if (n.endsWith('.md') || n.endsWith('.markdown')) return 'md';
  if (n.endsWith('.txt') || n.endsWith('.log')) return 'text';
  return null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片无法解码'));
    img.src = url;
  });
}

// 缩到 24×24 采样平均色，跳过近白/近黑/透明像素：只取颜色，不做语义理解
function sampleColor(img: HTMLImageElement): string {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const pr = data[i];
    const pg = data[i + 1];
    const pb = data[i + 2];
    const pa = data[i + 3];
    if (pa < 128) continue;
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    if (min > 236) continue;
    if (max < 18) continue;
    r += pr;
    g += pg;
    b += pb;
    n += 1;
  }
  if (!n) return '';
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function makeThumb(img: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, 0, 0, 48, 48);
  return canvas.toDataURL('image/png');
}

async function readAttachment(file: File): Promise<AttachmentDraft> {
  const kind = attachmentKind(file.name, file.type);
  if (!kind) throw new Error('仅支持 txt / md / json / csv / 图片（png·jpg·webp）');

  if (kind === 'image') {
    if (file.size > MAX_IMAGE_BYTES) throw new Error('图片请小于 5MB');
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      const color = sampleColor(img);
      return {
        name: file.name,
        kind,
        chars: file.size,
        ...(color ? { color } : {}),
        thumb: makeThumb(img),
        summary: `${img.naturalWidth}×${img.naturalHeight} 图片 · 主色 ${color || '未采样到'}`,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (file.size > MAX_TEXT_BYTES) throw new Error('文本文件请小于 1MB');
  const text = await file.text();
  let seed: string[] = [];
  if (kind === 'csv') seed = csvSeed(parseCsv(text));
  else if (kind === 'json') {
    try {
      seed = jsonSeed(text);
    } catch {
      throw new Error('JSON 解析失败，请检查文件格式');
    }
  } else seed = textSeed(text);

  return {
    name: file.name,
    kind,
    chars: text.length,
    ...(seed.length ? { seed } : {}),
    summary: seed.length ? seed.slice(0, 3).join(' | ') : text.slice(0, 120),
  };
}

function parseFrame(raw: string): { event: string; data: unknown } | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (data.length === 0) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) as unknown };
  } catch {
    return null;
  }
}

// 展示层整理：协议事件保持稳定，界面只展示与业务结果相关的信息
function viewStepText(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  if (t.startsWith('解析需求：')) {
    const kind = t.match(/判定为「([^」]+)」/)?.[1];
    const spec = t.match(/已落规格（([^）]+)）/)?.[1];
    return `已理解需求：要做的是「${kind ?? '小应用'}」${spec ? `，会实现：${spec}` : ''}`;
  }
  if (t.startsWith('技术方案：')) return '确定方案：单文件网页应用，数据保存在浏览器本地，刷新不丢失';
  if (t.startsWith('连接大模型') || t.startsWith('开始编写应用代码') || t.startsWith('按已确认规格编码')) {
    return '正在生成应用代码…';
  }
  if (t.startsWith('代码已流式输出') || t.startsWith('应用已生成完成') || t.startsWith('交付完成')) {
    return '应用已生成，可预览、导出或切换历史版本';
  }
  if (t.startsWith('自检通过')) return '自检通过';
  if (t.startsWith('自检：')) return '正在检查生成结果…';
  if (t.includes('需求澄清（3/3）')) {
    return t.replace(/^需求澄清（3\/3）：方案确认 → /, '确认方案：').replace(/，进入编码$/, '，开始生成');
  }
  if (t.startsWith('AI 判断：')) {
    if (t.includes('内容/知识类请求')) return null;
    const title = t.match(/判定为「([^」]+)」/)?.[1];
    return title ? `已理解需求：要做的是「${title}」，先确认几个关键点` : '已理解需求，先确认几个关键点';
  }
  if (t.startsWith('检测到「直接生成」')) {
    const title = t.match(/类型「([^」]+)」/)?.[1];
    return `收到，直接开始生成「${title ?? '应用'}」`;
  }
  if (t.startsWith('需求澄清（1/3）')) {
    const scene = t.match(/场景确认为「([^」]+)」/)?.[1];
    return scene ? `已确认场景：「${scene}」` : '已确认使用场景';
  }
  if (t.startsWith('需求澄清（2/3）')) return '已确认功能重点';
  if (t.startsWith('需求澄清（2/2）')) return t.replace(/^需求澄清（2\/2）：/, '');
  if (t.startsWith('检查需求：')) return '需求还比较宽泛，先确认一下方向';
  if (t.startsWith('收到修改反馈')) return '收到修改要求，基于上一版继续调整';
  if (
    /^(收到需求，拆解|调用大模型|大模型|真实模型不可用|自检未通过|兜底模板重建完成|已切换为内置生成方式|正在改用更稳妥的方式|开始理解需求|收到消息：)/.test(
      t,
    )
  ) {
    return null;
  }
  if (t.startsWith('需求澄清（')) return t.replace(/^需求澄清（\d\/\d）：/, '');
  if (t.startsWith('Engineer Mode：')) {
    return t.replace(/^Engineer Mode：跳过团队编排，直接开工 — /, '');
  }
  return t;
}

function viewReplyText(text: string): string {
  return text
    .replace(/^【AI 研判】/gm, '思考：')
    .replace(/^【AI 判断】/gm, '')
    .replace(/^【已从需求提取】/gm, '已记录：')
    .replace(/^【已确认功能】/gm, '已选：')
    .replace(/^【发散建议】/gm, '')
    .replace(/^【主动补充】/gm, '')
    .replace(/^【AI 方案确认】/gm, '方案确认：')
    .replace(/^第 \d(?:\/\d)? 步：/gm, '')
    .trim();
}

export default function WorkspaceClient({ project, versions: initialVersions, messages, autoRun }: Props) {
  const [title, setTitle] = useState(project.title);
  const [versions, setVersions] = useState<Version[]>(initialVersions);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(project.currentVersionId);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [preview, setPreview] = useState<string>(() => {
    const cur =
      initialVersions.find((v) => v.id === project.currentVersionId) ??
      [...initialVersions].reverse().find((v) => v.ok);
    return cur?.code ?? '';
  });
  const [deltas, setDeltas] = useState(0);
  const [streamingReply, setStreamingReply] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [runtimeError, setRuntimeError] = useState<{ message: string; stack: string } | null>(null);
  const [mode, setMode] = useState<'team' | 'engineer'>('team');
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  /** 右栏视图：生成中自动切到源码看实时写入，完成后自动切回预览 */
  const [rightTab, setRightTab] = useState<'preview' | 'code' | 'files'>('preview');
  const [mobilePane, setMobilePane] = useState<'chat' | 'preview'>('chat');
  const [activeFile, setActiveFile] = useState('index.html');
  const [attachment, setAttachment] = useState<AttachmentDraft | null>(null);
  const [attachError, setAttachError] = useState('');
  const [attachBusy, setAttachBusy] = useState(false);
  /** 刷新后恢复上一轮澄清选项，便于直接接着点选 */
  const [restoredChoices, setRestoredChoices] = useState<string[]>([]);
  /** 澄清选项多选：已点选的选项（不含「直接生成 / 确认」这类即时动作项） */
  const [picked, setPicked] = useState<string[]>([]);
  /** 当前多选归属哪组选项（日志 id；-1 表示刷新恢复的选项） */
  const [pickedFor, setPickedFor] = useState<number | null>(null);
  /** 当前是否处于澄清流程中（用于输入框提示语） */
  const [flowStep, setFlowStep] = useState<FlowState['step'] | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const runningRef = useRef(false);
  const startedRef = useRef(false);
  const bufferRef = useRef('');
  const lastFlushRef = useRef(0);
  const logIdRef = useRef(0);
  /** 正在流式接收的大模型回复对应日志项 id（null 表示当前没有流式回复） */
  const streamReplyIdRef = useRef<number | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const codeBoxRef = useRef<HTMLPreElement | null>(null);
  const savedTitleRef = useRef(project.title);
  /** 进行中的需求澄清流程（后端无状态，由前端随下一次请求带回） */
  const flowRef = useRef<FlowState | null>(null);

  const initialPrompt = messages.find((m) => m.role === 'user')?.content ?? project.title;
  const lastPromptRef = useRef(initialPrompt);
  /** 最近一次请求的快照（prompt + 流程状态 + 附件），重试时原样重发以继续失败的那次生成 */
  const attemptRef = useRef<{ prompt: string; flow: FlowState | null; attachment: AttachmentDraft | null } | null>(
    null,
  );

  /** 更新澄清状态并落浏览器本地，刷新/重开页面后可接着上一轮继续 */
  function persistFlow(next: FlowState | null, choices?: string[]) {
    flowRef.current = next;
    setFlowStep(next?.step ?? null);
    try {
      const key = `ma:flow:${project.id}`;
      if (next) localStorage.setItem(key, JSON.stringify({ ...next, choices: choices ?? [] }));
      else localStorage.removeItem(key);
    } catch {
      /* 存储不可用时忽略，仅保留内存态 */
    }
  }

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`ma:flow:${project.id}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as FlowState & { choices?: unknown };
      if (parsed && parsed.kind && ['scene', 'features', 'plan'].includes(parsed.step)) {
        flowRef.current = parsed;
        setFlowStep(parsed.step);
        const choices = Array.isArray(parsed.choices)
          ? parsed.choices.filter((c): c is string => typeof c === 'string')
          : [];
        setRestoredChoices(choices);
      }
    } catch {
      /* 忽略损坏数据 */
    }
  }, [project.id]);

  function pushLog(text: string, kind: LogItem['kind'] = 'step', role?: string) {
    logIdRef.current += 1;
    const item: LogItem = { id: logIdRef.current, text, kind, role };
    setLogs((prev) => [...prev, item]);
  }

  function pushReply(text: string, choices?: string[]) {
    logIdRef.current += 1;
    setLogs((prev) => [
      ...prev,
      { id: logIdRef.current, text: viewReplyText(text), kind: 'reply', role: 'Alex · 工程师', ...(choices ? { choices } : {}) },
    ]);
  }

  /** 大模型回复流式片段：首片新建一条 reply 日志，后续片段追加到同一条 */
  function pushReplyDelta(text: string) {
    if (!text) return;
    if (streamReplyIdRef.current === null) {
      logIdRef.current += 1;
      streamReplyIdRef.current = logIdRef.current;
      setLogs((prev) => [...prev, { id: logIdRef.current, text, kind: 'reply', role: 'Alex · 工程师' }]);
    } else {
      const id = streamReplyIdRef.current;
      setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, text: l.text + text } : l)));
    }
    setStreamingReply((n) => n + text.length);
  }

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [logs]);

  // 源码面板跟随流式写入自动滚到底
  useEffect(() => {
    if (rightTab === 'code' && running && codeBoxRef.current) {
      codeBoxRef.current.scrollTop = codeBoxRef.current.scrollHeight;
    }
  }, [preview, deltas, rightTab, running]);

  // 预览 iframe 内的运行期错误（guard 注入的钩子上报）
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const d = e.data as { type?: string; projectId?: string; message?: string; stack?: string } | null;
      if (!d || d.type !== 'ma:error') return;
      if (d.projectId && d.projectId !== project.id) return;
      setRuntimeError({ message: d.message ?? '运行时错误', stack: d.stack ?? '' });
      pushLog(`运行错误：${d.message ?? '未知错误'}`, 'error');
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  useEffect(() => {
    setRuntimeError(null);
  }, [preview]);

  useEffect(() => {
    if (!autoRun || startedRef.current) return;
    startedRef.current = true;
    void start(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  async function refreshDetail(): Promise<Detail | null> {
    try {
      const res = await fetch(`/api/projects/${project.id}`, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as Detail;
      setVersions(data.versions);
      setCurrentVersionId(data.project.currentVersionId);
      return data;
    } catch {
      return null;
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttachBusy(true);
    setAttachError('');
    try {
      setAttachment(await readAttachment(file));
    } catch (err) {
      setAttachment(null);
      setAttachError((err as Error).message);
    } finally {
      setAttachBusy(false);
    }
  }

  async function start(text: string, fromRetry = false) {
    if (runningRef.current) return;
    const snap = fromRetry ? attemptRef.current : null;
    const p = (snap?.prompt ?? text).trim();
    if (!p) {
      setError('请输入消息或需求');
      return;
    }
    const flowForReq = snap ? snap.flow : flowRef.current;
    const attachForReq = snap ? snap.attachment : attachment;
    if (snap) {
      flowRef.current = snap.flow;
      try {
        const key = `ma:flow:${project.id}`;
        if (snap.flow) localStorage.setItem(key, JSON.stringify({ ...snap.flow, choices: [] }));
        else localStorage.removeItem(key);
      } catch {
        /* 存储不可用时仅用内存态 */
      }
      setAttachment(snap.attachment);
    } else {
      attemptRef.current = {
        prompt: p,
        flow: flowRef.current ? (JSON.parse(JSON.stringify(flowRef.current)) as FlowState) : null,
        attachment: attachment ? { ...attachment } : null,
      };
    }
    setRestoredChoices([]);
    setPicked([]);
    setPickedFor(null);
    lastPromptRef.current = p;

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    runningRef.current = true;
    setRunning(true);
    setError(null);
    // 保留上一轮对话记录，只禁用旧的澄清选项按钮，避免重复点击
    setLogs((prev) => prev.map((l) => (l.choices ? { ...l, choices: undefined } : l)));
    setDeltas(0);
    setStreamingReply(0);
    streamReplyIdRef.current = null;
    bufferRef.current = '';
    lastFlushRef.current = 0;
    setPrompt('');
    pushLog(p, 'user');
    let completed = false;

    try {
      const payload: Record<string, unknown> = { projectId: project.id, prompt: p, mode };
      if (flowForReq) payload.flow = flowForReq;
      if (attachForReq) {
        payload.attachment = {
          name: attachForReq.name,
          kind: attachForReq.kind,
          chars: attachForReq.chars,
          seed: attachForReq.seed,
          color: attachForReq.color,
          summary: attachForReq.summary,
        };
      }
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const detail = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(detail?.error ?? '连接中断，请点击重试');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let rest = '';

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        rest += decoder.decode(value, { stream: true });

        let cut = rest.indexOf('\n\n');
        while (cut >= 0) {
          const frame = parseFrame(rest.slice(0, cut));
          rest = rest.slice(cut + 2);
          cut = rest.indexOf('\n\n');
          if (!frame) continue;

          if (frame.event === 'step') {
            const d = frame.data as { text?: string; role?: string };
            const view = viewStepText(String(d.text ?? ''));
            if (view) pushLog(view, 'step', d.role);
          } else if (frame.event === 'delta') {
            const d = frame.data as { text?: string; seq?: number };
            bufferRef.current += d.text ?? '';
            setDeltas(Number(d.seq ?? 0));
            if (Number(d.seq ?? 0) <= 1) setRightTab('code');
            const now = Date.now();
            if (now - lastFlushRef.current > 180) {
              lastFlushRef.current = now;
              setPreview(bufferRef.current);
            }
          } else if (frame.event === 'done') {
            const d = frame.data as { code?: string; index?: number; versionId?: string; ok?: boolean };
            completed = true;
            persistFlow(null);
            if (d.code) {
              bufferRef.current = d.code;
              setPreview(d.code);
            }
            setRightTab('preview');
            if (window.matchMedia('(max-width: 767px)').matches) setMobilePane('preview');
            if (d.versionId) setCurrentVersionId(d.versionId);
            pushLog(`生成完成：v${d.index ?? '?'}${d.ok === false ? '（自检告警）' : ''}`, 'info');
          } else if (frame.event === 'reply_delta') {
            const d = frame.data as { text?: string };
            pushReplyDelta(String(d.text ?? ''));
          } else if (frame.event === 'reply') {
            const d = frame.data as { text?: string; choices?: string[]; flow?: FlowState | null };
            completed = true;
            const choices = Array.isArray(d.choices) ? d.choices : undefined;
            persistFlow(d.flow ?? null, choices);
            if (choices?.length && window.matchMedia('(max-width: 767px)').matches) setMobilePane('chat');
            const streamId = streamReplyIdRef.current;
            streamReplyIdRef.current = null;
            setStreamingReply(0);
            if (streamId !== null) {
              // 流式回复收尾：用完整文本覆盖同一条日志并补上选项
              const finalText = viewReplyText(String(d.text ?? ''));
              setLogs((prev) =>
                prev.map((l) =>
                  l.id === streamId ? { ...l, text: finalText, ...(choices ? { choices } : {}) } : l,
                ),
              );
            } else {
              pushReply(String(d.text ?? ''), choices);
            }
          } else if (frame.event === 'error') {
            const d = frame.data as { message?: string };
            completed = true;
            setError(String(d.message ?? '生成失败'));
            pushLog(`生成失败：${d.message ?? '未知错误'}`, 'error');
          }
        }
      }
      if (!completed && !ac.signal.aborted) setError('连接意外结束，未收到完成事件');
    } catch (err) {
      const e = err as Error;
      if (e.name === 'AbortError') {
        pushLog('已停止生成，未保存版本', 'info');
      } else {
        setError(e.message);
        pushLog(`生成失败：${e.message}`, 'error');
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      const detail = await refreshDetail();
      if (!completed) {
        const cur = detail?.versions.find((v) => v.id === detail.project.currentVersionId);
        setPreview(cur?.code ?? '');
      }
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function retry() {
    setError(null);
    void start(lastPromptRef.current, true);
  }

  async function selectVersion(versionId: string) {
    if (!versionId || runningRef.current) return;
    const target = versions.find((v) => v.id === versionId);
    if (!target) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const data = (await res.json()) as { versions?: Version[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? '切换版本失败');
      if (data.versions) setVersions(data.versions);
      setCurrentVersionId(versionId);
      setPreview(target.code);
      pushLog(`已切换到 v${target.index}`, 'info');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveTitle() {
    const next = title.trim().slice(0, 40);
    if (!next) {
      setTitle(savedTitleRef.current);
      return;
    }
    if (next === savedTitleRef.current) return;
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: next }),
      });
      if (!res.ok) throw new Error('保存标题失败');
      savedTitleRef.current = next;
      setNotice('标题已保存');
      setTimeout(() => setNotice(''), 2000);
    } catch (err) {
      setError((err as Error).message);
      setTitle(savedTitleRef.current);
    }
  }

  function exportHtml() {
    if (!preview) return;
    const fileName = `${(title || 'app').replace(/[\\/:*?"<>|]/g, '_')}.html`;
    const blob = new Blob([preview], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    setNotice(`已导出：${fileName}`);
    setTimeout(() => setNotice(''), 3000);
  }

  async function copyLink() {
    const url = `${window.location.origin}/p/${project.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('已发布：发布链接已复制（只读页，可发给他人）');
    } catch {
      setNotice(url);
    }
    setTimeout(() => setNotice(''), 3500);
  }

  async function downloadZip() {
    const v = currentVersion;
    if (!v) return;
    try {
      const res = await fetch(`/api/projects/${project.id}/versions/${v.id}/zip`, { cache: 'no-store' });
      if (!res.ok) throw new Error('项目打包失败');
      const blob = await res.blob();
      const fileName = `${(title || 'app').replace(/[\\/:*?"<>|\s]+/g, '_')}-v${v.index}.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      setNotice(`已打包：${fileName}`);
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function copyFileSource() {
    const f = selectedFile;
    if (!f) return;
    try {
      await navigator.clipboard.writeText(f.content);
      setNotice(`已复制：${f.path}`);
    } catch {
      setNotice(`复制失败，请手动选择 ${f.path} 源码`);
    }
    setTimeout(() => setNotice(''), 2500);
  }

  async function fixRuntimeError() {
    const cur = versions.find((v) => v.id === currentVersionId);
    const prev = [...versions].reverse().find((v) => v.ok && (!cur || v.index < cur.index));
    setRuntimeError(null);
    if (prev) {
      await selectVersion(prev.id);
      pushLog(`已回退到 v${prev.index}，修复运行错误`, 'info');
      return;
    }
    pushLog('没有更早的可用版本，重新生成兜底页面', 'info');
    await start(lastPromptRef.current);
  }

  // ===== 澄清选项交互：普通项可多选，动作项（直接生成 / 确认）点击即执行，随时可自由输入 =====
  const isInstantChoice = (c: string) =>
    c === DEFAULT_OPTION || c === CONFIRM_OPTION || isDefaultOption(c) || isConfirmOption(c);

  function togglePick(owner: number, c: string) {
    if (runningRef.current) return;
    if (pickedFor !== owner) {
      setPickedFor(owner);
      setPicked([c]);
      return;
    }
    setPicked((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }

  function composePrompt(typed: string) {
    const parts: string[] = [];
    if (picked.length > 0) parts.push(picked.join('、'));
    const t = typed.trim();
    if (t) parts.push(t);
    return parts.join('；');
  }

  function submitFromInput() {
    const text = composePrompt(prompt);
    const fallback = attachment ? `根据附件「${attachment.name}」生成应用` : '';
    void start(text || fallback);
  }

  function renderChoices(choices: string[], owner: number) {
    const selectables = choices.filter((c) => !isInstantChoice(c));
    const active = pickedFor === owner ? picked : [];
    return (
      <div className="mt-2 space-y-1.5">
        <div className="flex flex-wrap gap-2">
          {choices.map((c) => {
            const instant = isInstantChoice(c);
            const on = active.includes(c);
            return (
              <button
                className={
                  instant
                    ? 'rounded-full border border-brand-300 bg-white px-2.5 py-1 text-left text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40'
                    : on
                      ? 'rounded-full border border-brand-600 bg-brand-600 px-2.5 py-1 text-left text-xs text-white disabled:opacity-40'
                      : 'rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-left text-xs text-brand-700 hover:bg-brand-100 disabled:opacity-40'
                }
                disabled={running}
                key={c}
                onClick={() => (instant ? void start(c) : togglePick(owner, c))}
                type="button"
              >
                {on ? `✓ ${c}` : c}
              </button>
            );
          })}
        </div>
        {selectables.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span>可多选；也可以直接写自己的想法</span>
            {active.length > 0 && (
              <>
                <span className="rounded bg-brand-50 px-1.5 py-0.5 text-brand-700">已选 {active.length} 项</span>
                <button
                  className="rounded-md bg-brand-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-brand-700 disabled:opacity-40"
                  disabled={running}
                  onClick={() => {
                    const typed = prompt.trim();
                    const parts = [...active, ...(typed ? [typed] : [])];
                    void start(parts.join('；'));
                  }}
                  type="button"
                >
                  提交已选（{active.length}）
                </button>
                <button
                  className="text-slate-400 hover:text-slate-600 disabled:opacity-40"
                  disabled={running}
                  onClick={() => {
                    setPicked([]);
                    setPickedFor(null);
                  }}
                  type="button"
                >
                  清空
                </button>
              </>
            )}
            <button
              className="text-brand-600 hover:underline disabled:opacity-40"
              disabled={running}
              onClick={() => inputRef.current?.focus()}
              type="button"
            >
              ✎ 我自己写
            </button>
          </div>
        )}
      </div>
    );
  }

  const guardedPreview = useMemo(() => injectGuard(preview || EMPTY_DOC, project.id), [preview, project.id]);

  const currentVersion = versions.find((v) => v.id === currentVersionId);
  const projectFiles = useMemo<ProjectFile[]>(() => {
    if (currentVersion) return filesOrSplit(currentVersion, { id: project.id, title: title || project.title });
    if (!preview) return [];
    try {
      return splitProject(preview, { title: title || project.title, projectId: project.id });
    } catch {
      return [];
    }
  }, [currentVersion, preview, project.id, project.title, title]);
  const selectedFile = projectFiles.find((f) => f.path === activeFile) ?? projectFiles[0] ?? null;

  useEffect(() => {
    if (projectFiles.length > 0 && !projectFiles.some((f) => f.path === activeFile)) {
      setActiveFile(projectFiles[0].path);
    }
  }, [projectFiles, activeFile]);
  return (
    <div className="flex h-screen flex-col bg-slate-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <Link className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" href="/" title="返回首页">
          ←
        </Link>
        <input
          className="w-28 rounded-md border border-transparent px-2 py-1 text-sm font-semibold text-slate-900 outline-none hover:border-slate-200 focus:border-brand-300 sm:w-64"
          maxLength={40}
          onBlur={() => void saveTitle()}
          onChange={(e) => setTitle(e.target.value)}
          value={title}
        />
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
          {currentVersion ? `当前 v${currentVersion.index}` : '尚无版本'}
        </span>
        {notice && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">{notice}</span>}
        <div className="ml-auto flex max-w-full items-center gap-2 overflow-x-auto pb-0.5 [&>*]:shrink-0 md:flex-wrap md:overflow-visible md:pb-0">
          <Link
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
            href="/guide"
            rel="noreferrer"
            target="_blank"
          >
            使用说明
          </Link>
          <select
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
            disabled={running || versions.length === 0}
            onChange={(e) => void selectVersion(e.target.value)}
            value={currentVersionId ?? ''}
          >
            <option value="">切换版本…</option>
            {[...versions].reverse().map((v) => (
              <option key={v.id} value={v.id}>
                v{v.index} · {new Date(v.createdAt).toLocaleTimeString('zh-CN')}
                {v.ok ? '' : '（告警）'}
              </option>
            ))}
          </select>
          <button
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            disabled={!preview}
            onClick={exportHtml}
            type="button"
          >
            导出 HTML
          </button>
          <button
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            disabled={!currentVersion || running}
            onClick={() => void downloadZip()}
            title="把 index.html / styles.css / app.js / README.md 打包成 ZIP 下载"
            type="button"
          >
            下载项目 ZIP
          </button>
          <button
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
            onClick={() => void copyLink()}
            type="button"
          >
            复制发布链接
          </button>
          <Link
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
            href={`/p/${project.id}`}
            target="_blank"
          >
            打开发布页
          </Link>
        </div>
      </header>

      <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-3 py-1.5 md:hidden">
        {(
          [
            ['chat', '对话'],
            ['preview', '预览'],
          ] as const
        ).map(([k, label]) => (
          <button
            className={
              mobilePane === k
                ? 'rounded-full bg-brand-600 px-3 py-1 text-xs text-white'
                : 'rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600'
            }
            key={k}
            onClick={() => setMobilePane(k)}
            type="button"
          >
            {label}
            {k === 'preview' && currentVersion ? ` · v${currentVersion.index}` : ''}
          </button>
        ))}
        {running && <span className="ml-auto text-[11px] text-brand-600">生成中…</span>}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section
          className={`${
            mobilePane === 'chat' ? 'flex' : 'hidden'
          } min-h-0 flex-1 flex-col border-b border-slate-200 bg-white md:flex md:w-[400px] md:max-w-[440px] md:border-b-0 md:border-r`}
        >
          {logs.length > 0 && (
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-1.5 text-[11px] text-slate-400">
              <span className="font-medium text-slate-600">处理记录</span>
            </div>
          )}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
            {logs.length === 0 && messages.length > 0 && (
              <div className="space-y-2">
                {messages.slice(-6).map((m) => (
                  <div
                    className={
                      m.role === 'user'
                        ? 'rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900'
                        : 'rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600'
                    }
                    key={m.id}
                  >
                    {m.content}
                  </div>
                ))}
                {restoredChoices.length > 0 && renderChoices(restoredChoices, -1)}
              </div>
            )}
            {logs.map((l) => (
              <div
                className={
                  l.kind === 'user'
                    ? 'rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900'
                    : l.kind === 'error'
                      ? 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700'
                      : l.kind === 'info'
                        ? 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700'
                        : l.kind === 'reply'
                          ? 'rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm text-slate-700'
                          : 'rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700'
                }
                key={l.id}
              >
                {l.role && (
                  <span
                    className={
                      l.kind === 'reply'
                        ? 'mb-1 inline-block rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-medium text-brand-700'
                        : 'mb-1 inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600'
                    }
                  >
                    {l.role}
                  </span>
                )}
                <div className={`whitespace-pre-line break-words ${l.role ? 'text-[13px]' : ''}`}>{l.text}</div>
                {l.choices && l.choices.length > 0 && renderChoices(l.choices, l.id)}
              </div>
            ))}
            {running && (
              <div className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-brand-500" />
                {streamingReply > 0 ? '正在思考…' : '正在生成应用…'}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <p className="font-medium">生成失败</p>
                <p className="mt-1 break-all">{error}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    className="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={retry}
                    type="button"
                  >
                    重试
                  </button>
                  <button
                    className="rounded-md border border-red-200 bg-white px-2 py-1 text-xs text-red-600"
                    onClick={() => setError(null)}
                    type="button"
                  >
                    关闭
                  </button>
                </div>
              </div>
            )}
            <div ref={logEndRef} />
          </div>

          <form
            className="border-t border-slate-200 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              submitFromInput();
            }}
          >
            <div className="mb-2 flex flex-wrap items-center gap-1">
              <span className="text-xs text-slate-500">模式</span>
              {(
                [
                  ['team', 'Team · 多角色'],
                  ['engineer', 'Engineer · 单角色'],
                ] as const
              ).map(([k, label]) => (
                <button
                  className={
                    mode === k
                      ? 'rounded-full bg-brand-600 px-2 py-0.5 text-xs text-white'
                      : 'rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 hover:border-brand-300'
                  }
                  disabled={running}
                  key={k}
                  onClick={() => setMode(k)}
                  type="button"
                >
                  {label}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-slate-400">对下一次生成生效</span>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <input
                accept=".txt,.md,.markdown,.json,.csv,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void onPickFile(e)}
                ref={fileRef}
                type="file"
              />
              <button
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:border-brand-300 hover:text-brand-700 disabled:opacity-40"
                disabled={running || attachBusy}
                onClick={() => fileRef.current?.click()}
                type="button"
              >
                {attachBusy ? '解析中…' : '添加文件'}
              </button>
              <span className="text-[11px] text-slate-400">txt / md / json / csv / 图片 · 前端解析成本地种子数据</span>
            </div>
            {attachment && (
              <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600">
                {attachment.thumb ? (
                  <img alt="" className="h-6 w-6 rounded object-cover" src={attachment.thumb} />
                ) : (
                  <span className="rounded bg-white px-1 py-0.5 text-[10px] font-medium text-slate-500">
                    {attachment.kind.toUpperCase()}
                  </span>
                )}
                <span className="max-w-[150px] truncate">{attachment.name}</span>
                {attachment.color && (
                  <span className="flex items-center gap-1">
                    <span
                      className="inline-block h-3 w-3 rounded-full border border-slate-300"
                      style={{ background: attachment.color }}
                    />
                    {attachment.color}
                  </span>
                )}
                <span className="text-slate-400">
                  {attachment.seed?.length
                    ? `${attachment.seed.length} 条种子数据`
                    : `${attachment.chars} ${attachment.kind === 'image' ? 'B' : '字符'}`}
                </span>
                <button
                  className="ml-auto text-red-500 hover:underline"
                  disabled={running}
                  onClick={() => setAttachment(null)}
                  type="button"
                >
                  移除
                </button>
              </div>
            )}
            {attachError && <p className="mb-2 text-xs text-red-600">{attachError}</p>}
            <textarea
              className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm outline-none focus:border-brand-400 focus:bg-white focus:ring-2 focus:ring-brand-100"
              maxLength={500}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                flowStep
                  ? '点上面选项可多选，也能直接在这里写自己的想法；想跳过澄清可写「直接生成」'
                  : '直接说你想做什么；也可以点上方选项（可多选）'
              }
              ref={inputRef}
              rows={2}
              value={prompt}
            />
            {picked.length > 0 && (
              <p className="mt-1.5 text-[11px] text-brand-700">
                已选 {picked.length} 项：{picked.join('、')}（发送时会和输入框里的补充一起提交）
              </p>
            )}
            <div className="mt-2 flex items-center gap-2">
              <button
                className="rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                disabled={running || (!prompt.trim() && !attachment && picked.length === 0)}
                type="submit"
              >
                {picked.length > 0 ? `发送（已选 ${picked.length} 项）` : '发送'}
              </button>
              <button
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                disabled={!running}
                onClick={stop}
                type="button"
              >
                停止
              </button>
              <span className="ml-auto text-xs text-slate-400">{prompt.length}/500</span>
            </div>
          </form>
        </section>

        <section
          className={`${
            mobilePane === 'preview' ? 'flex' : 'hidden'
          } min-h-0 flex-1 flex-col bg-slate-200 p-3 md:flex`}
        >
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-1 rounded border border-slate-300 bg-white p-0.5">
              {(
                [
                  ['preview', '实时预览'],
                  ['code', '源码'],
                  ['files', '文件'],
                ] as const
              ).map(([k, label]) => (
                <button
                  className={
                    rightTab === k
                      ? 'rounded bg-brand-600 px-2 py-0.5 text-white'
                      : 'rounded px-2 py-0.5 text-slate-500 hover:bg-slate-50'
                  }
                  key={k}
                  onClick={() => setRightTab(k)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            {rightTab === 'preview' ? (
              <>
                <span className="rounded bg-white px-1.5 py-0.5">sandbox 隔离</span>
                {running && <span className="text-brand-600">生成中，预览随代码增量刷新</span>}
              </>
            ) : rightTab === 'files' ? (
              <span className="rounded bg-white px-1.5 py-0.5">
                多文件项目 · {projectFiles.length} 个文件 · 目录可预览 / 打包 / 按路径运行
              </span>
            ) : (
              <>
                <span className="rounded bg-white px-1.5 py-0.5">实时写入 · {preview.length} 字符</span>
                {running && <span className="text-brand-600">编码过程流式可见</span>}
              </>
            )}
            {rightTab === 'preview' && (
              <div className="flex items-center gap-1 rounded border border-slate-300 bg-white p-0.5">
                {(
                  [
                    ['desktop', '桌面'],
                    ['tablet', '平板'],
                    ['mobile', '手机'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    className={
                      device === k
                        ? 'rounded bg-brand-600 px-2 py-0.5 text-white'
                        : 'rounded px-2 py-0.5 text-slate-500 hover:bg-slate-50'
                    }
                    key={k}
                    onClick={() => setDevice(k)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button
              className="ml-auto rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
              disabled={rightTab !== 'preview'}
              onClick={() =>
                document
                  .querySelector<HTMLIFrameElement>('iframe[title="应用预览"]')
                  ?.contentWindow?.postMessage({ type: 'ma:selftest' }, '*')
              }
              title="注入一个测试错误，验证错误捕获与一键修复"
              type="button"
            >
              演示错误捕获
            </button>
            <button
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              disabled={rightTab !== 'preview'}
              onClick={() => setReloadKey((k) => k + 1)}
              type="button"
            >
              刷新预览
            </button>
            {currentVersion && !running && (
              <Link
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-600 hover:bg-slate-50"
                href={`/preview/${currentVersion.id}/index.html`}
                target="_blank"
                title="在新标签页按真实多文件目录运行当前项目"
              >
                新标签预览
              </Link>
            )}
          </div>
          <div className="relative min-h-0 flex-1">
            <div
              className={
                (device === 'mobile'
                  ? 'mx-auto h-full w-[390px] max-w-full transition-all'
                  : device === 'tablet'
                    ? 'mx-auto h-full w-[768px] max-w-full transition-all'
                    : 'h-full w-full transition-all') + (rightTab !== 'preview' ? ' hidden' : '')
              }
            >
              <iframe
                className="h-full w-full rounded-xl border border-slate-300 bg-white shadow-sm"
                key={reloadKey}
                sandbox="allow-scripts allow-same-origin"
                srcDoc={guardedPreview}
                title="应用预览"
              />
            </div>
            {rightTab === 'code' && (
              <pre
                className="absolute inset-0 h-full w-full overflow-auto whitespace-pre-wrap break-all rounded-xl border border-slate-300 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100 shadow-sm"
                ref={codeBoxRef}
              >
                {preview || '（尚无代码：完成需求澄清并确认方案后，编码过程会实时写在这里）'}
              </pre>
            )}
            {rightTab === 'files' && (
              <div className="absolute inset-0 flex overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                <aside className="flex w-36 shrink-0 flex-col border-r border-slate-200 bg-slate-50 sm:w-44">
                  <div className="border-b border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-500">
                    空间目录
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto p-1">
                    {projectFiles.map((f) => (
                      <button
                        className={
                          selectedFile?.path === f.path
                            ? 'flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-brand-700 bg-brand-50'
                            : 'flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-slate-600 hover:bg-white'
                        }
                        key={f.path}
                        onClick={() => setActiveFile(f.path)}
                        title={`${f.path} · ${f.content.length} 字符`}
                        type="button"
                      >
                        <span className="shrink-0 rounded bg-slate-200 px-1 text-[9px] font-medium uppercase text-slate-500">
                          {f.language === 'markdown' ? 'md' : f.language}
                        </span>
                        <span className="truncate">{f.path}</span>
                      </button>
                    ))}
                    {projectFiles.length === 0 && (
                      <p className="p-2 text-[11px] leading-relaxed text-slate-400">
                        生成应用后，这里显示项目的文件目录与逐个文件源码。
                      </p>
                    )}
                  </div>
                </aside>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
                    <span className="font-mono text-slate-700">{selectedFile?.path ?? '—'}</span>
                    {selectedFile && <span>{selectedFile.content.length} 字符</span>}
                    {selectedFile && (
                      <button
                        className="ml-auto rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                        onClick={() => void copyFileSource()}
                        type="button"
                      >
                        复制源码
                      </button>
                    )}
                  </div>
                  <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-all bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                    {selectedFile?.content ?? '（尚无文件）'}
                  </pre>
                </div>
              </div>
            )}
            {runtimeError && rightTab === 'preview' && (
              <div className="absolute inset-x-2 top-2 z-10 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 shadow">
                <p className="font-medium">应用运行出错</p>
                <p className="mt-1 break-all text-xs text-red-600">{runtimeError.message}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    className="rounded-md bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700"
                    onClick={() => void fixRuntimeError()}
                    type="button"
                  >
                    一键修复（回退上一可用版本）
                  </button>
                  <button
                    className="rounded-md border border-red-200 bg-white px-2 py-1 text-xs text-red-600"
                    onClick={() => setRuntimeError(null)}
                    type="button"
                  >
                    关闭
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
