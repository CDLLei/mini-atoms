import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProjectFile } from './project-files.ts';

export type Role = 'user' | 'assistant';

export interface Project {
  id: string;
  title: string;
  createdAt: number;
  currentVersionId: string | null;
}

export interface VersionMeta {
  kind?: string;
  title?: string;
  scene?: string;
  features?: string[];
  addons?: string[];
  /** 后端项目模板标识（ops / vuln），前端据此显示对应业务界面 */
  recipe?: string;
}

export interface Version {
  id: string;
  projectId: string;
  index: number;
  code: string;
  prompt: string;
  engine: 'mock' | 'llm';
  ok: boolean;
  createdAt: number;
  /** 生成时的需求规格（场景/功能/增强），用于多轮迭代续接 */
  meta?: VersionMeta;
  /** 多文件静态项目（index.html / styles.css / app.js / README.md），由 code 保语义拆分得到 */
  files?: ProjectFile[];
}

export interface Message {
  id: string;
  projectId: string;
  role: Role;
  content: string;
  createdAt: number;
}

export interface Database {
  projects: Project[];
  versions: Version[];
  messages: Message[];
}

export interface ProjectSummary extends Project {
  versionCount: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'app.json');

function emptyDb(): Database {
  return { projects: [], versions: [], messages: [] };
}

// 进程内串行锁：所有写操作排成队列，杜绝并发读-改-写互相覆盖
let chain: Promise<unknown> = Promise.resolve();

export function withLock<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

// 没有显式标题时，从需求文本里取前 20 字作为项目名
function deriveTitle(prompt: string): string {
  const t = prompt.replace(/\s+/g, ' ').trim();
  return t.slice(0, 20) || '未命名应用';
}

async function readAll(): Promise<Database> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Database>;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      const fresh = emptyDb();
      await writeAll(fresh);
      return fresh;
    }
    throw new Error(`存储文件无法解析：${DATA_FILE}（${e.message}）。可备份并删除该文件后重试以重置本地数据`);
  }
}

/** 只读检查存储文件是否可解析（不创建、不写入），供 /api/health 诊断使用 */
export async function checkStore(): Promise<{ ok: boolean; error?: string }> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    JSON.parse(raw);
    return { ok: true };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') return { ok: true };
    return { ok: false, error: `存储文件无法解析：${DATA_FILE}（${e.message}）` };
  }
}

// 原子落盘：先写临时文件，再 rename 覆盖，避免半截 JSON
async function writeAll(db: Database): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tmp, DATA_FILE);
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await readAll();
  return db.projects
    .map((p) => ({
      ...p,
      versionCount: db.versions.filter((v) => v.projectId === p.id).length,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function createProject(prompt: string, title?: string): Promise<Project> {
  return withLock(async () => {
    const db = await readAll();
    const project: Project = {
      id: uid('p'),
      title: (title ?? '').trim().slice(0, 40) || deriveTitle(prompt),
      createdAt: Date.now(),
      currentVersionId: null,
    };
    db.projects.push(project);
    await writeAll(db);
    return project;
  });
}

export async function getProject(id: string): Promise<{
  project: Project;
  versions: Version[];
  messages: Message[];
} | null> {
  const db = await readAll();
  const project = db.projects.find((p) => p.id === id);
  if (!project) return null;
  return {
    project,
    versions: db.versions
      .filter((v) => v.projectId === id)
      .sort((a, b) => a.index - b.index),
    messages: db.messages
      .filter((m) => m.projectId === id)
      .sort((a, b) => a.createdAt - b.createdAt),
  };
}

export async function deleteProject(id: string): Promise<boolean> {
  return withLock(async () => {
    const db = await readAll();
    const before = db.projects.length;
    db.projects = db.projects.filter((p) => p.id !== id);
    if (db.projects.length === before) return false;
    db.versions = db.versions.filter((v) => v.projectId !== id);
    db.messages = db.messages.filter((m) => m.projectId !== id);
    await writeAll(db);
    return true;
  });
}

export async function addVersion(
  projectId: string,
  input: {
    code: string;
    prompt: string;
    engine: 'mock' | 'llm';
    ok: boolean;
    meta?: VersionMeta;
    files?: ProjectFile[];
  },
): Promise<Version | null> {
  return withLock(async () => {
    const db = await readAll();
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return null;
    const index =
      db.versions.filter((v) => v.projectId === projectId).reduce((max, v) => Math.max(max, v.index), 0) + 1;
    const version: Version = {
      id: uid('v'),
      projectId,
      index,
      code: input.code,
      prompt: input.prompt,
      engine: input.engine,
      ok: input.ok,
      createdAt: Date.now(),
      ...(input.meta ? { meta: input.meta } : {}),
      ...(input.files?.length ? { files: input.files } : {}),
    };
    db.versions.push(version);
    if (input.ok) project.currentVersionId = version.id;
    await writeAll(db);
    return version;
  });
}

export async function getVersion(
  versionId: string,
): Promise<{ project: Project; version: Version } | null> {
  const db = await readAll();
  const version = db.versions.find((v) => v.id === versionId);
  if (!version) return null;
  const project = db.projects.find((p) => p.id === version.projectId);
  if (!project) return null;
  return { project, version };
}

export async function setCurrentVersion(projectId: string, versionId: string): Promise<Project | null> {
  return withLock(async () => {
    const db = await readAll();
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return null;
    const version = db.versions.find((v) => v.id === versionId && v.projectId === projectId);
    if (!version) return null;
    project.currentVersionId = versionId;
    await writeAll(db);
    return project;
  });
}

export async function addMessage(projectId: string, role: Role, content: string): Promise<Message | null> {
  return withLock(async () => {
    const db = await readAll();
    if (!db.projects.some((p) => p.id === projectId)) return null;
    const message: Message = {
      id: uid('m'),
      projectId,
      role,
      content: content.slice(0, 4000),
      createdAt: Date.now(),
    };
    db.messages.push(message);
    await writeAll(db);
    return message;
  });
}

export async function updateProjectTitle(id: string, title: string): Promise<Project | null> {
  return withLock(async () => {
    const db = await readAll();
    const project = db.projects.find((p) => p.id === id);
    if (!project) return null;
    const next = title.trim().slice(0, 40);
    if (!next) return project;
    project.title = next;
    await writeAll(db);
    return project;
  });
}

export const STORE_FILE = DATA_FILE;
