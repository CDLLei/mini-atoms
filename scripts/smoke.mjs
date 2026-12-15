// M2 存储层冒烟：node scripts/smoke.mjs --store  →  --verify（另一个进程读回，证明落盘）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const store = await import('../lib/store.ts');

const mode = process.argv[2] ?? '--store';
const probeFile = path.join(process.cwd(), 'data', '.smoke-probe');

if (mode === '--store') {
  for (const round of [1, 2]) {
    const p = await store.createProject('做一个待办清单');
    assert.ok(p.id.startsWith('p_'), '项目 id 前缀错误');
    assert.equal(p.currentVersionId, null);

    await store.addMessage(p.id, 'user', '做一个待办清单');
    const v1 = await store.addVersion(p.id, {
      code: '<!doctype html><h1>v1</h1>',
      prompt: '第一版',
      engine: 'mock',
      ok: true,
    });
    const v2 = await store.addVersion(p.id, {
      code: '<!doctype html><h1>v2</h1>',
      prompt: '第二版',
      engine: 'mock',
      ok: true,
    });
    assert.equal(v1.index, 1, 'v1.index 应为 1');
    assert.equal(v2.index, 2, 'v2.index 应为 2');
    assert.equal(p.currentVersionId, null, '返回的 project 是快照，不应被就地修改');

    const rolled = await store.setCurrentVersion(p.id, v1.id);
    assert.equal(rolled.currentVersionId, v1.id, '回滚未生效');

    const renamed = await store.updateProjectTitle(p.id, '改名测试');
    assert.equal(renamed.title, '改名测试');

    const detail = await store.getProject(p.id);
    assert.equal(detail.versions.length, 2);
    assert.equal(detail.versions[0].id, v1.id, '版本应按 index 升序');
    assert.equal(detail.messages.length, 1);
    assert.equal(detail.project.currentVersionId, v1.id);

    const listed = await store.listProjects();
    assert.ok(
      listed.some((x) => x.id === p.id && x.versionCount === 2),
      '列表缺少项目或 versionCount 错误',
    );

    assert.equal(await store.deleteProject(p.id), true);
    assert.equal(await store.getProject(p.id), null, '级联删除失败');
    assert.equal(await store.deleteProject(p.id), false, '重复删除应返回 false');

    console.log(`PASS round ${round}`);
  }

  // 并发写：10 个同时创建，验证串行锁没有互相覆盖
  const created = await Promise.all(
    Array.from({ length: 10 }, (_, i) => store.createProject(`并发-${i}`)),
  );
  const listed = await store.listProjects();
  const hit = created.filter((c) => listed.some((x) => x.id === c.id));
  assert.equal(hit.length, 10, `并发写丢失：只保留 ${hit.length}/10`);

  // 文件必须是完整合法 JSON
  JSON.parse(fs.readFileSync(store.STORE_FILE, 'utf8'));

  for (const c of created) await store.deleteProject(c.id);

  const probe = await store.createProject('持久化探针');
  fs.writeFileSync(probeFile, probe.id, 'utf8');
  console.log('PASS store（两轮幂等 + 并发10写 + JSON完整）');
  console.log(`PROBE=${probe.id}`);
}

if (mode === '--verify') {
  const id = fs.readFileSync(probeFile, 'utf8').trim();
  const detail = await store.getProject(id);
  assert.ok(detail, `跨进程读取失败：探针 ${id} 不存在`);
  assert.equal(detail.project.title, '持久化探针');
  await store.deleteProject(id);
  fs.unlinkSync(probeFile);
  console.log('PASS persist（新进程读回探针 OK，已清理）');
}

if (mode === '--agent') {
  const agent = await import('../lib/agent/index.ts');
  const { selfCheck } = agent;

  // 1) selfCheck 负样本：残缺 HTML 必须被拦下
  const bad = selfCheck('<html><body><h1>hi</h1><script>alert(1)</script></body></html>');
  assert.equal(bad.ok, false, 'selfCheck 未拦下残缺 HTML');
  assert.ok(bad.reasons.length >= 3, `selfCheck 理由过少：${bad.reasons.join(' / ')}`);

  // 2) 六个模板各跑一遍（显式「直接生成」跳过澄清），全部通过自检 + 流式契约
  const cases = [
    ['做一个待办清单，可以勾选完成和筛选，直接生成', 'todo'],
    ['帮我做个笔记应用，能自动保存，直接生成', 'notes'],
    ['做一个任务看板，卡片可以拖拽换列，直接生成', 'kanban'],
    ['做一个报名表单，手机号要校验，直接生成', 'form'],
    ['做一个数据统计仪表盘，带柱状图，直接生成', 'dashboard'],
    ['帮我生成ppt，整理基础镜像升级通知，直接生成', 'slides'],
  ];

  async function run(prompt, opts = {}) {
    const events = [];
    for await (const ev of agent.generate({ projectId: 'p_smoke', prompt, frameDelayMs: 0, ...opts })) {
      events.push(ev);
    }
    return events;
  }

  for (const [prompt, expectKind] of cases) {
    const events = await run(prompt);
    const steps = events.filter((e) => e.event === 'step');
    const deltas = events.filter((e) => e.event === 'delta');
    const done = events.find((e) => e.event === 'done');

    assert.ok(steps.length >= 4, `${expectKind}: 步骤事件太少 ${steps.length}`);
    assert.ok(done, `${expectKind}: 缺少 done 事件`);
    assert.equal(done.data.kind, expectKind, `${expectKind}: 意图识别错误，实际 ${done.data.kind}`);
    assert.equal(done.data.selfCheck.ok, true, `${expectKind}: 自检失败 ${done.data.selfCheck.reasons}`);
    assert.ok(deltas.length >= 20, `${expectKind}: 流式帧数不足 ${deltas.length}`);
    assert.equal(deltas[0].data.seq, 1, `${expectKind}: seq 未从 1 开始`);
    deltas.forEach((d, i) => assert.equal(d.data.seq, i + 1, `${expectKind}: seq 不连续 @${i}`));
    assert.equal(deltas.at(-1).data.seq, deltas.length, `${expectKind}: seq 与帧数不一致`);

    const rebuilt = deltas.map((d) => d.data.text).join('');
    assert.equal(rebuilt, done.data.code, `${expectKind}: 分片拼接与最终代码不一致`);
    assert.ok(rebuilt.includes('localStorage'), `${expectKind}: 缺少 localStorage`);
    assert.ok(rebuilt.includes(`ma:p_smoke:${expectKind}`), `${expectKind}: storageKey 命名空间错误`);

    // 3) 确定性：同 prompt 两次生成结果一致
    const again = await run(prompt);
    assert.equal(
      again.find((e) => e.event === 'done').data.code,
      done.data.code,
      `${expectKind}: 输出不确定`,
    );

    console.log(`PASS ${expectKind}（${deltas.length} 帧 / ${done.data.chars} 字符）`);
  }

  // 4) 中断：abort 后必须抛 AbortError，且不产出 done
  const ac = new AbortController();
  const collected = [];
  let aborted = false;
  try {
    for await (const ev of agent.generate({
      projectId: 'p_smoke',
      prompt: '做一个待办清单，可以勾选完成和筛选，直接生成',
      frameDelayMs: 2,
      signal: ac.signal,
    })) {
      collected.push(ev);
      if (ev.event === 'delta' && ev.data.seq === 3) ac.abort();
    }
  } catch (err) {
    aborted = err.name === 'AbortError';
    if (!aborted) throw err;
  }
  assert.equal(aborted, true, '中断未抛 AbortError');
  assert.ok(!collected.some((e) => e.event === 'done'), '中断后仍产出 done');

  // 5) 输入过短（且不是问候/闲聊）：走 error 事件而不是崩溃
  const tooShort = await run('呃');
  assert.equal(tooShort.length, 1, '过短输入应只产出一条事件');
  assert.equal(tooShort[0].event, 'error');
  assert.equal(tooShort[0].data.retryable, true);

  // 5.5) 对话路由：问候直接自然语言回复不构建；宽泛需求给澄清选项；选项可驱动生成
  const greet = await run('你好');
  assert.ok(greet.some((e) => e.event === 'reply'), '问候未走对话回复');
  assert.ok(!greet.some((e) => e.event === 'done'), '问候不应产出 done');
  assert.ok(!greet.some((e) => e.event === 'delta'), '问候不应流式生成代码');
  assert.ok(
    String(greet.find((e) => e.event === 'reply').data.text).includes('Alex'),
    '问候回复缺少自我介绍',
  );

  const broad = await run('帮我做个网页项目');
  const clarify = broad.find((e) => e.event === 'reply');
  assert.ok(clarify, '宽泛需求未走澄清');
  assert.ok(!broad.some((e) => e.event === 'done'), '宽泛需求不应直接生成');
  const choices = clarify.data.choices;
  assert.ok(Array.isArray(choices) && choices.length >= 3, `澄清选项不足：${choices?.length}`);

  const picked = await run(choices[0]);
  const pickedReply = picked.find((e) => e.event === 'reply');
  assert.ok(pickedReply, '宽泛澄清选项后未进入 3 步需求澄清');
  assert.ok(!picked.some((e) => e.event === 'done'), '澄清首步不应直接生成');
  assert.equal(pickedReply.data.flow?.kind, 'todo', '澄清选项 0 未命中待办模板');
  assert.equal(pickedReply.data.flow?.step, 'scene', '澄清选项 0 首步应为场景确认');

  assert.equal(agent.classifyChat('早上好！'), 'greeting', 'classifyChat 未识别问候');
  assert.equal(agent.classifyChat('谢谢'), 'thanks', 'classifyChat 未识别致谢');
  assert.equal(agent.classifyChat('做一个待办清单'), null, '正常需求被误判为闲聊');
  assert.equal(agent.isBroadRequest('帮我做个网站'), true, '宽泛请求未识别');

  // 5.6) 需求未明确 / 提问咨询：按问答回复，不静默生成、也不硬塞生成结果
  const unmatched = await run('帮我生成播客节目');
  const unmatchedReply = unmatched.find((e) => e.event === 'reply');
  assert.ok(unmatchedReply, '未匹配需求未走问答回复');
  assert.ok(!unmatched.some((e) => e.event === 'done'), '未匹配需求不应静默生成');
  assert.ok(
    String(unmatchedReply.data.text).includes('先按问答回你'),
    '未匹配回复未按问答方式',
  );
  assert.ok(
    String(unmatchedReply.data.text).includes('待办清单') && String(unmatchedReply.data.text).includes('想给谁用'),
    '问答回复未说明能力或未追问目标',
  );

  // 提问 / 咨询即使包含模板关键词也不触发构建
  assert.equal(agent.classifyQuestion('什么是看板？'), true, 'classifyQuestion 未识别提问');
  assert.equal(agent.classifyQuestion('怎么用这个工具'), true, 'classifyQuestion 未识别咨询');
  assert.equal(agent.classifyQuestion('帮我做一个待办清单'), false, '明确指令被误判为提问');
  assert.equal(agent.classifyQuestion('做一个待办清单，可以吗？'), false, '指令式请求被误判为提问');
  const qaEvents = await run('什么是看板？');
  const qaReplyEv = qaEvents.find((e) => e.event === 'reply');
  assert.ok(qaReplyEv, '提问未走问答回复');
  assert.ok(!qaEvents.some((e) => e.event === 'done'), '提问不应触发构建');
  assert.ok(!qaEvents.some((e) => e.event === 'delta'), '问答回复不应流式输出代码');
  const qaCap = await run('怎么用这个工具');
  const qaCapReply = qaCap.find((e) => e.event === 'reply');
  assert.ok(
    qaCapReply && String(qaCapReply.data.text).includes('待办清单') && String(qaCapReply.data.text).includes('演示文稿'),
    '能力咨询未返回能力说明',
  );

  // 5.7) 「生成ppt」信息不足：先 3 步澄清（AI 判断/场景 → 功能发散 → 方案确认），确认后命中演示文稿模板
  const pptStep1 = await run('生成ppt');
  const pptReply1 = pptStep1.find((e) => e.event === 'reply');
  assert.ok(pptReply1, '生成ppt 未先走澄清');
  assert.ok(!pptStep1.some((e) => e.event === 'done'), '信息不足时不应直接生成');
  const pptText1 = String(pptReply1.data.text);
  assert.ok(pptText1.includes('AI 判断'), '第 1 步缺少 AI 判断说明');
  assert.ok(pptText1.includes('第 1/3 步'), '第 1 步缺少进度标识');
  assert.ok(pptText1.includes('你还没提供'), '第 1 步未指出未提供的信息');
  assert.equal(pptReply1.data.flow?.kind, 'slides', `澄清 flow.kind 错误：${pptReply1.data.flow?.kind}`);
  assert.equal(pptReply1.data.flow?.step, 'scene', '首步应为场景确认');
  assert.ok(
    Array.isArray(pptReply1.data.choices) && pptReply1.data.choices.length >= 4,
    `场景选项不足：${pptReply1.data.choices?.length}`,
  );
  assert.ok(pptReply1.data.choices.includes(agent.DEFAULT_OPTION), '场景选项缺少「直接按默认生成」');
  assert.ok(
    pptStep1.some((e) => e.event === 'step' && String(e.data.text).includes('AI 判断')),
    '决策轨迹缺少 AI 判断步骤',
  );

  const scenePick = pptReply1.data.choices[0];
  const pptStep2 = await run(scenePick, { flow: pptReply1.data.flow });
  const pptReply2 = pptStep2.find((e) => e.event === 'reply');
  assert.ok(pptReply2, '场景确认后未继续问功能要素');
  assert.ok(!pptStep2.some((e) => e.event === 'done'), '要素确认前不应生成');
  assert.equal(pptReply2.data.flow?.step, 'features', '第 2 步应为功能要素确认');
  assert.equal(pptReply2.data.flow?.scene, scenePick, 'flow.scene 未带上已确认场景');
  const pptText2 = String(pptReply2.data.text);
  assert.ok(pptText2.includes('第 2/3 步'), '第 2 步缺少进度标识');
  assert.ok(pptText2.includes('主动补充'), '第 2 步缺少 AI 主动补充说明');
  assert.ok(pptText2.includes(scenePick), '功能问题未复述已确认场景');
  assert.ok(
    Array.isArray(pptReply2.data.choices) && pptReply2.data.choices.length >= 4,
    `功能要素选项不足：${pptReply2.data.choices?.length}`,
  );

  const featurePick = pptReply2.data.choices[0];
  const pptStep3 = await run(featurePick, { flow: pptReply2.data.flow });
  const pptPlan = pptStep3.find((e) => e.event === 'reply');
  assert.ok(pptPlan, '要素确认后未输出方案确认卡');
  assert.ok(!pptStep3.some((e) => e.event === 'done'), '方案确认前不应生成');
  assert.equal(pptPlan.data.flow?.step, 'plan', '第 3 步应为方案确认');
  assert.equal(pptPlan.data.flow?.scene, scenePick, '方案卡 flow.scene 丢失');
  assert.equal(pptPlan.data.flow?.feature, featurePick, '方案卡 flow.feature 丢失');
  const planText = String(pptPlan.data.text);
  assert.ok(planText.includes('方案确认'), '方案卡缺少方案确认标题');
  assert.ok(planText.includes('主动补全'), '方案卡缺少 AI 主动补全项');
  assert.ok(planText.includes(featurePick), '方案卡未列出重点功能');
  assert.equal(pptPlan.data.choices?.[0], agent.CONFIRM_OPTION, '方案卡首选项应为确认生成');
  assert.ok(pptPlan.data.choices.length >= 2, '方案卡缺少可选增强项');

  const pptFinal = await run(pptPlan.data.choices[0], { flow: pptPlan.data.flow });
  const pptDone = pptFinal.find((e) => e.event === 'done');
  assert.ok(pptDone, '确认方案后未生成');
  assert.equal(pptDone.data.kind, 'slides', '生成ppt 未命中演示文稿模板');
  assert.equal(pptDone.data.title, scenePick, `标题未采用确认场景：${pptDone.data.title}`);
  assert.ok(
    pptFinal.some((e) => e.event === 'step' && String(e.data.text).includes('需求澄清（3/3）')),
    '生成轨迹缺少方案确认步骤',
  );
  assert.ok(
    pptFinal.some((e) => e.event === 'step' && String(e.data.text).includes('发布')),
    '交付轨迹缺少发布说明',
  );

  // 方案卡上点一个可选增强：并入需求后生成，且不被误判成换模板
  const addonPick = pptPlan.data.choices[1];
  const pptAddon = await run(addonPick, { flow: pptPlan.data.flow });
  assert.equal(
    pptAddon.find((e) => e.event === 'done')?.data.kind,
    'slides',
    '方案卡增强项未按原模板生成',
  );
  assert.ok(
    pptAddon.some((e) => e.event === 'step' && String(e.data.text).includes('增强')),
    '增强项未并入需求',
  );

  // 5.8) 澄清流程边界：默认跳过 / 详细描述也先澄清 / 显式「直接生成」才跳过 / 中途改口换模板 / 流程中提问回问答
  const skipDefault = await run('直接按默认生成', { flow: { kind: 'slides', step: 'scene' } });
  assert.equal(
    skipDefault.find((e) => e.event === 'done')?.data.kind,
    'slides',
    '默认选项未按原模板生成',
  );

  const skipMid = await run('直接按默认生成', {
    flow: { kind: 'todo', step: 'features', scene: '个人每日待办' },
  });
  const skipMidDone = skipMid.find((e) => e.event === 'done');
  assert.equal(skipMidDone?.data.kind, 'todo', '第 2 步默认跳过未按原模板生成');
  assert.equal(skipMidDone?.data.title, '个人每日待办', '第 2 步默认跳过丢失已确认场景');

  const detailed = await run('做一个报名表单，手机号要校验');
  const detailedReply = detailed.find((e) => e.event === 'reply');
  assert.ok(detailedReply, '详细需求也应先进入 3 步澄清');
  assert.equal(detailedReply.data.flow?.kind, 'form', '详细需求澄清 flow.kind 错误');
  assert.equal(detailedReply.data.flow?.step, 'scene', '详细需求澄清首步应为 scene');
  assert.ok(!detailed.some((e) => e.event === 'done'), '详细需求未说「直接生成」不应直接生成');

  const explicit = await run('做一个报名表单，手机号要校验，直接生成');
  assert.ok(!explicit.some((e) => e.event === 'reply'), '显式「直接生成」不应再追问');
  assert.equal(explicit.find((e) => e.event === 'done')?.data.kind, 'form');
  assert.ok(
    explicit.some((e) => e.event === 'step' && String(e.data.text).includes('直接生成')),
    '显式跳过缺少轨迹说明',
  );

  const switched = await run('做一个任务看板', { flow: { kind: 'todo', step: 'scene' } });
  const swReply = switched.find((e) => e.event === 'reply');
  assert.equal(swReply?.data.flow?.kind, 'kanban', '中途改口换模板后未切到新模板澄清');
  assert.equal(swReply?.data.flow?.step, 'scene');
  assert.ok(!switched.some((e) => e.event === 'done'), '换模板澄清阶段不应生成');

  const todoClarify = await run('做一个待办清单');
  const tcReply = todoClarify.find((e) => e.event === 'reply');
  assert.equal(tcReply?.data.flow?.kind, 'todo', '简短待办需求未进入澄清');
  assert.ok(!todoClarify.some((e) => e.event === 'done'), '简短需求不应直接生成');

  const qaInFlow = await run('什么是看板？', { flow: { kind: 'todo', step: 'scene' } });
  assert.ok(
    qaInFlow.some((e) => e.event === 'reply' && !e.data.flow),
    '流程中提问应回到问答并清除 flow',
  );
  assert.ok(!qaInFlow.some((e) => e.event === 'done'), '流程中提问不应触发构建');

  // 6) 双模式：team 多角色接力 / engineer 单角色直出，产物代码一致
  const kanbanPrompt = '做一个任务看板，卡片可以拖拽换列，直接生成';
  const teamEvents = await run(kanbanPrompt, { mode: 'team' });
  const teamSteps = teamEvents.filter((e) => e.event === 'step');
  const teamRoles = new Set(teamSteps.map((e) => e.data.role).filter(Boolean));
  assert.ok(teamSteps.length >= 6, `team 模式步骤太少 ${teamSteps.length}`);
  assert.ok(teamRoles.size >= 4, `team 模式角色不足 ${teamRoles.size}`);
  assert.ok(teamSteps.some((e) => String(e.data.text).includes('技术方案')), 'team 模式缺少方案决策说明');

  const engEvents = await run(kanbanPrompt, { mode: 'engineer' });
  const engSteps = engEvents.filter((e) => e.event === 'step');
  assert.ok(engSteps.length < teamSteps.length, `engineer 模式步骤未减少 ${engSteps.length} vs ${teamSteps.length}`);
  assert.ok(
    engSteps.every((e) => !e.data.role || e.data.role.includes('Alex') || e.data.role.includes('QA')),
    'engineer 模式出现了团队角色',
  );
  assert.ok(
    engSteps.some((e) => String(e.data.text).includes('Engineer Mode')),
    'engineer 模式缺少模式声明',
  );
  assert.equal(
    engEvents.find((e) => e.event === 'done')?.data.code,
    teamEvents.find((e) => e.event === 'done')?.data.code,
    '两种模式产物代码应一致',
  );

  // 7) 自检必须返回逐项结果，供决策轨迹展示
  const checks = teamEvents.find((e) => e.event === 'done').data.selfCheck.checks;
  assert.ok(Array.isArray(checks) && checks.length >= 6, `自检逐项缺失 ${checks?.length}`);
  assert.ok(
    checks.every((c) => typeof c.name === 'string' && typeof c.ok === 'boolean'),
    '自检项结构错误',
  );

  // 8) 附件：种子数据写入产物 + 轨迹出现「读取附件」+ 图片主色成为主题色
  const seedEvents = [];
  for await (const ev of agent.generate({
    projectId: 'p_smoke',
    prompt: '做一个任务看板',
    frameDelayMs: 0,
    attachment: {
      name: 'tasks.csv',
      kind: 'csv',
      chars: 120,
      seed: ['设计稿评审', '接口联调'],
      summary: '设计稿评审 | 接口联调',
    },
  })) {
    seedEvents.push(ev);
  }
  const seedCode = seedEvents.find((e) => e.event === 'done').data.code;
  assert.ok(seedCode.includes('设计稿评审'), '附件种子未写入产物');
  assert.ok(
    seedEvents.some((e) => e.event === 'step' && String(e.data.text).includes('读取附件')),
    '轨迹缺少读取附件步骤',
  );

  const imgEvents = [];
  for await (const ev of agent.generate({
    projectId: 'p_smoke',
    prompt: '做一个待办清单',
    frameDelayMs: 0,
    attachment: { name: 'logo.png', kind: 'image', chars: 2048, color: '#ff8800' },
  })) {
    imgEvents.push(ev);
  }
  assert.ok(imgEvents.find((e) => e.event === 'done').data.code.includes('#ff8800'), '图片主色未成为主题色');

  // 9) 服务端字段裁剪：非法/超限输入被丢弃或截断
  const dirty = agent.normalizeAttachment({
    name: '  x.csv  ',
    kind: 'csv',
    chars: -5,
    seed: ['  a  ', 1, 'b'.repeat(200)],
    color: 'red',
    summary: ' s ',
  });
  assert.equal(dirty.name, 'x.csv', '文件名未裁剪');
  assert.equal(dirty.chars, 0, '非法字符数未归零');
  assert.deepEqual(dirty.seed, ['a', 'b'.repeat(80)], '种子数据未裁剪');
  assert.equal(dirty.color, undefined, '非法主色未被丢弃');
  assert.equal(agent.normalizeAttachment({ kind: 'csv' }), null, '缺文件名应丢弃');
  assert.equal(agent.normalizeAttachment({ name: 'a.exe', kind: 'exe' }), null, '未知类型应丢弃');
  assert.equal(agent.normalizeAttachment(null), null, 'null 应丢弃');

  console.log('PASS agent（6 模板自检 + 流式拼接 + 确定性 + 中断 + 短输入 + 对话路由/问答咨询/3 步需求澄清含 AI 判断与方案卡/增强项/默认跳过/详细需求也澄清/显式直接生成/换模板 + 发布说明 + 双模式 + 逐项自检 + 附件）');
}

if (mode === '--api') {
  const base = process.env.BASE_URL ?? 'http://localhost:3000';
  const json = { 'Content-Type': 'application/json' };

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true, 'health 未就绪');

  const created = await (
    await fetch(`${base}/api/projects`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ prompt: '做一个待办清单，可以勾选完成，直接生成' }),
    })
  ).json();
  const pid = created.project.id;
  assert.ok(pid.startsWith('p_'), '项目 id 前缀错误');

  async function sse(prompt, extra = {}) {
    const res = await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ projectId: pid, prompt, ...extra }),
    });
    assert.equal(res.status, 200, `generate 状态码 ${res.status}`);
    assert.ok((res.headers.get('content-type') ?? '').includes('text/event-stream'), '不是 SSE 响应');
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const events = [];
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += dec.decode(value, { stream: true });
      let cut = rest.indexOf('\n\n');
      while (cut >= 0) {
        const frame = rest.slice(0, cut);
        rest = rest.slice(cut + 2);
        cut = rest.indexOf('\n\n');
        const ev = {};
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) ev.event = line.slice(6).trim();
          else if (line.startsWith('data:')) ev.data = JSON.parse(line.slice(5));
        }
        if (ev.event) events.push(ev);
      }
    }
    return events;
  }

  // 走完 3 步澄清流程（scene → features → plan → 确认生成），返回最后一步事件集
  async function throughFlow(prompt, projectId) {
    let input = prompt;
    let flow;
    for (let i = 0; i < 3; i += 1) {
      const events = await sse(input, { projectId, ...(flow ? { flow } : {}) });
      assert.ok(!events.some((e) => e.event === 'done'), `澄清第 ${i + 1} 步不应生成版本`);
      const reply = events.find((e) => e.event === 'reply');
      assert.ok(reply && reply.data.flow, `澄清第 ${i + 1} 步缺少 reply/flow`);
      flow = reply.data.flow;
      const choices = reply.data.choices ?? [];
      assert.ok(choices.length >= 2, `澄清第 ${i + 1} 步选项不足`);
      input = choices[0];
    }
    const events = await sse(input, { projectId, flow });
    assert.ok(events.some((e) => e.event === 'done'), '确认方案后缺少 done');
    return events;
  }

  const ev1 = await sse('做一个待办清单，可以勾选完成，直接生成');
  const done1 = ev1.find((e) => e.event === 'done');
  assert.ok(done1, '第一版缺少 done');
  assert.ok(done1.data.versionId?.startsWith('v_'), 'done 未返回 versionId');
  assert.ok(ev1.filter((e) => e.event === 'step').length >= 4, 'step 事件过少');
  assert.ok(ev1.filter((e) => e.event === 'delta').length >= 20, 'delta 帧数过少');
  assert.ok(done1.data.code.includes('localStorage'), '代码缺少 localStorage');

  let detail = await (await fetch(`${base}/api/projects/${pid}`)).json();
  assert.equal(detail.versions.length, 1, '版本未落库');
  assert.equal(detail.project.currentVersionId, done1.data.versionId, 'currentVersionId 未更新');
  assert.equal(detail.messages.length, 2, `消息数应为 2（用户+助手），实际 ${detail.messages.length}`);

  const ev2 = await sse('做一个任务看板，卡片可以拖拽，直接生成');
  const done2 = ev2.find((e) => e.event === 'done');
  assert.ok(done2 && done2.data.versionId !== done1.data.versionId, '第二版未生成新版本');

  const rb = await fetch(`${base}/api/projects/${pid}/versions`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ versionId: done1.data.versionId }),
  });
  assert.equal(rb.status, 200, '回滚接口失败');
  detail = await (await fetch(`${base}/api/projects/${pid}`)).json();
  assert.equal(detail.versions.length, 2, '版本数应为 2');
  assert.equal(detail.project.currentVersionId, done1.data.versionId, '回滚未生效');

  // 客户端中断：不应落版本
  const ac = new AbortController();
  const pending = fetch(`${base}/api/generate`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ projectId: pid, prompt: '做一个数据统计仪表盘，带柱状图，直接生成' }),
    signal: ac.signal,
  });
  setTimeout(() => ac.abort(), 500);
  try {
    const res = await pending;
    const reader = res.body.getReader();
    for (;;) {
      const { done } = await reader.read();
      if (done) break;
    }
  } catch {
    /* 预期 AbortError */
  }
  await new Promise((r) => setTimeout(r, 3200));
  const afterAbort = await (await fetch(`${base}/api/projects/${pid}`)).json();
  assert.equal(afterAbort.versions.length, 2, `中断后版本数变成了 ${afterAbort.versions.length}`);

  const patch = await (
    await fetch(`${base}/api/projects/${pid}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ title: '改名后的作品' }),
    })
  ).json();
  assert.equal(patch.project.title, '改名后的作品', '改名失败');

  for (const path of ['/', '/library', `/workspace/${pid}`, `/p/${pid}`]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, `${path} 返回 ${res.status}`);
  }
  const roHtml = await (await fetch(`${base}/p/${pid}`)).text();
  assert.ok(roHtml.includes('改名后的作品'), '只读页未渲染标题');

  const del = await fetch(`${base}/api/projects/${pid}`, { method: 'DELETE' });
  assert.equal(del.status, 200, '删除失败');
  assert.equal((await fetch(`${base}/api/projects/${pid}`)).status, 404, '删除后仍可访问');
  const list = await (await fetch(`${base}/api/projects`)).json();
  assert.ok(!list.projects.some((p) => p.id === pid), '列表仍包含已删除项目');

  // 附件 E2E：CSV 种子数据 + 图片主色走真实 HTTP 链路
  const p2 = (
    await (
      await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ prompt: '做一个任务看板' }),
      })
    ).json()
  ).project.id;
  const evAtt = await sse('做一个任务看板，按我的 CSV 生成卡片', {
    projectId: p2,
    attachment: {
      name: 'tasks.csv',
      kind: 'csv',
      chars: 96,
      seed: ['需求评审', '接口联调'],
      summary: '需求评审 | 接口联调',
    },
  });
  const attDone = evAtt.find((e) => e.event === 'done');
  assert.ok(attDone.data.code.includes('需求评审'), 'CSV 种子数据未写入产物');
  assert.ok(attDone.data.code.includes('接口联调'), 'CSV 种子数据不完整');
  assert.ok(
    evAtt.some((e) => e.event === 'step' && String(e.data.text).includes('读取附件')),
    '决策轨迹缺少读取附件步骤',
  );

  const evImg = await sse('做一个待办清单', {
    projectId: p2,
    attachment: { name: 'logo.png', kind: 'image', chars: 2048, color: '#ff8800' },
  });
  assert.ok(evImg.find((e) => e.event === 'done').data.code.includes('#ff8800'), '图片主色未作为主题色');

  await fetch(`${base}/api/projects/${p2}`, { method: 'DELETE' });

  // 对话 E2E：问候只回消息不落版本；宽泛需求回澄清选项；点选项后正常生成
  const p3 = (
    await (
      await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ prompt: '你好' }),
      })
    ).json()
  ).project.id;
  const evGreet = await sse('你好', { projectId: p3 });
  assert.ok(evGreet.some((e) => e.event === 'reply'), '问候未收到 reply 事件');
  assert.ok(!evGreet.some((e) => e.event === 'done'), '问候不应生成版本');

  const evBroad = await sse('帮我做个网站', { projectId: p3 });
  const clarifyEv = evBroad.find((e) => e.event === 'reply');
  assert.ok(
    clarifyEv && Array.isArray(clarifyEv.data.choices) && clarifyEv.data.choices.length >= 3,
    '宽泛需求未返回澄清选项',
  );

  const evPick = await throughFlow(clarifyEv.data.choices[0], p3);
  assert.equal(evPick.find((e) => e.event === 'done')?.data.kind, 'todo', '澄清选项未驱动生成');

  const d3 = await (await fetch(`${base}/api/projects/${p3}`)).json();
  assert.equal(d3.versions.length, 1, `对话后版本数异常：${d3.versions.length}`);
  const assistantMsgs = d3.messages.filter((m) => m.role === 'assistant');
  assert.ok(assistantMsgs.length >= 4, `assistant 回复未落库：${assistantMsgs.length}`);
  await fetch(`${base}/api/projects/${p3}`, { method: 'DELETE' });

  // PPT E2E：上传 markdown 附件 + 说「生成ppt」→ 演示文稿模板，不得落到待办
  const p4 = (
    await (
      await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ prompt: '生成ppt' }),
      })
    ).json()
  ).project.id;
  const evPpt = await sse('生成ppt', {
    projectId: p4,
    attachment: {
      name: '基础镜像升级通知.md',
      kind: 'md',
      chars: 873,
      seed: ['# 基础镜像升级通知', '## 升级范围', '- 所有生产集群节点', '</script><script>alert(1)</script>'],
      summary: '基础镜像升级通知 升级范围 所有生产集群节点',
    },
  });
  const pptDone = evPpt.find((e) => e.event === 'done');
  assert.ok(pptDone, 'PPT 生成缺少 done');
  assert.equal(pptDone.data.kind, 'slides', `生成ppt 未命中演示文稿模板：${pptDone.data.kind}`);
  assert.ok(pptDone.data.code.includes('基础镜像升级通知'), 'markdown 标题未进入幻灯片');
  assert.ok(pptDone.data.code.includes('所有生产集群节点'), 'markdown 要点未进入幻灯片');
  assert.ok(pptDone.data.code.includes('\\u003c/script\\u003e'), 'markdown 种子未转义');
  assert.ok(!pptDone.data.code.includes('</script><script>alert(1)'), '存在 script 提前闭合风险');
  assert.ok(
    evPpt.some((e) => e.event === 'step' && String(e.data.text).includes('读取附件')),
    'PPT 轨迹缺少读取附件步骤',
  );
  await fetch(`${base}/api/projects/${p4}`, { method: 'DELETE' });

  // 未明确需求 E2E：按问答回复、不落版本，不得静默套默认模板
  const p5 = (
    await (
      await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ prompt: '帮我生成播客节目' }),
      })
    ).json()
  ).project.id;
  const evUns = await sse('帮我生成播客节目', { projectId: p5 });
  const unsReply = evUns.find((e) => e.event === 'reply');
  assert.ok(unsReply, '未明确需求未返回问答回复');
  assert.ok(String(unsReply.data.text).includes('先按问答回你'), '未明确需求回复未按问答方式');
  assert.ok(!evUns.some((e) => e.event === 'done'), '未明确需求不应直接生成版本');
  const d5 = await (await fetch(`${base}/api/projects/${p5}`)).json();
  assert.equal(d5.versions.length, 0, `未明确需求不应落版本，实际 ${d5.versions.length}`);
  await fetch(`${base}/api/projects/${p5}`, { method: 'DELETE' });

  // 需求澄清 E2E：3 步 flow（场景 → 功能 → 方案确认）→ 落版本；flow 经 SSE 回传并由客户端带回
  const p6 = (
    await (
      await fetch(`${base}/api/projects`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ prompt: '做一个待办清单' }),
      })
    ).json()
  ).project.id;
  const evC1 = await sse('做一个待办清单', { projectId: p6 });
  const c1 = evC1.find((e) => e.event === 'reply');
  assert.ok(c1, '简短需求未返回澄清问题');
  assert.ok(String(c1.data.text).includes('AI 判断'), '第 1 步缺少 AI 判断说明');
  assert.equal(c1.data.flow?.kind, 'todo', `澄清 flow.kind 错误：${c1.data.flow?.kind}`);
  assert.equal(c1.data.flow?.step, 'scene', '澄清首步应为场景确认');
  assert.ok(!evC1.some((e) => e.event === 'done'), '澄清阶段不应生成版本');

  const cScene = c1.data.choices[0];
  const evC2 = await sse(cScene, { projectId: p6, flow: c1.data.flow });
  const c2 = evC2.find((e) => e.event === 'reply');
  assert.ok(c2, '场景确认后未返回第 2 步问题');
  assert.equal(c2.data.flow?.step, 'features', '第 2 步应为功能要素确认');
  assert.equal(c2.data.flow?.scene, cScene, 'flow.scene 未保留场景');
  assert.ok(String(c2.data.text).includes(cScene), '第 2 步未复述已确认场景');
  assert.ok(!evC2.some((e) => e.event === 'done'), '要素确认前不应生成版本');

  const cFeature = c2.data.choices[0];
  const evC3 = await sse(cFeature, { projectId: p6, flow: c2.data.flow });
  const c3 = evC3.find((e) => e.event === 'reply');
  assert.ok(c3, '功能确认后未输出方案确认卡');
  assert.equal(c3.data.flow?.step, 'plan', '第 3 步应为方案确认');
  assert.equal(c3.data.flow?.scene, cScene, '方案卡 flow.scene 丢失');
  assert.equal(c3.data.flow?.feature, cFeature, '方案卡 flow.feature 丢失');
  assert.equal(c3.data.choices?.[0], '确认需求，开始生成', '方案卡首选项应为确认生成');
  const c3Text = String(c3.data.text);
  assert.ok(c3Text.includes('方案确认') && c3Text.includes('主动补全'), '方案卡缺少方案/补全信息');
  assert.ok(!evC3.some((e) => e.event === 'done'), '方案确认前不应生成版本');

  const evC4 = await sse(c3.data.choices[0], { projectId: p6, flow: c3.data.flow });
  const c4Done = evC4.find((e) => e.event === 'done');
  assert.ok(c4Done, '确认方案后缺少 done');
  assert.equal(c4Done.data.kind, 'todo', `澄清后模板错误：${c4Done.data.kind}`);
  assert.equal(c4Done.data.title, cScene, `生成标题未采用确认场景：${c4Done.data.title}`);
  assert.ok(
    evC4.some((e) => e.event === 'step' && String(e.data.text).includes('需求澄清（3/3）')),
    '生成轨迹缺少方案确认步骤',
  );
  assert.ok(
    evC4.some((e) => e.event === 'step' && String(e.data.text).includes('发布')),
    '生成轨迹缺少发布说明',
  );
  const d6 = await (await fetch(`${base}/api/projects/${p6}`)).json();
  assert.equal(d6.versions.length, 1, `澄清流程版本数异常：${d6.versions.length}`);
  assert.ok(
    d6.messages.filter((m) => m.role === 'assistant').length >= 4,
    '澄清问答未写入对话记录',
  );

  // 详细描述也默认先澄清，不直接落版本
  const evC5 = await sse('做一个数据统计仪表盘，带柱状图', { projectId: p6 });
  const c5 = evC5.find((e) => e.event === 'reply');
  assert.ok(c5, '详细需求未返回澄清问题');
  assert.equal(c5.data.flow?.kind, 'dashboard', `详细需求澄清 flow.kind 错误：${c5.data.flow?.kind}`);
  assert.equal(c5.data.flow?.step, 'scene', '详细需求澄清首步应为 scene');
  assert.ok(!evC5.some((e) => e.event === 'done'), '详细需求未说「直接生成」不应直接生成');
  const d6b = await (await fetch(`${base}/api/projects/${p6}`)).json();
  assert.equal(d6b.versions.length, 1, `详细需求澄清后版本数异常：${d6b.versions.length}`);
  await fetch(`${base}/api/projects/${p6}`, { method: 'DELETE' });

  console.log('PASS api（health/创建/SSE/落库/二版/回滚/中断/改名/四页面/删除/附件种子/对话澄清/PPT成稿/问答不建版本/3步澄清E2E含方案卡与详细需求默认澄清）');
}

if (mode === '--attach') {
  const { parseCsv, csvSeed, textSeed, jsonSeed } = await import('../lib/attachment-parse.ts');

  // CSV：表头映射 + 引号字段内逗号 + "" 转义 + 尾行空行
  const rows = parseCsv('任务,负责人\n"写方案,含评审",张三\n接口联调,李四\n');
  assert.deepEqual(rows, [['任务', '负责人'], ['写方案,含评审', '张三'], ['接口联调', '李四']]);
  assert.deepEqual(csvSeed(rows), ['任务: 写方案,含评审 · 负责人: 张三', '任务: 接口联调 · 负责人: 李四']);
  assert.deepEqual(parseCsv('a,"say ""hi""",c'), [['a', 'say "hi"', 'c']]);

  // 条数与单条长度上限
  const many = ['列'];
  for (let i = 0; i < 30; i += 1) many.push(`第 ${i} 行`);
  const capped = csvSeed([['列'], ...many.slice(1).map((x) => [x])]);
  assert.equal(capped.length, 20, `CSV 种子未截断到 20 条：${capped.length}`);
  assert.ok(capped.every((x) => x.length <= 80), 'CSV 单条未截断到 80 字');

  // 纯文本 / JSON
  assert.deepEqual(textSeed('第一行\n\n  \n第二行\n'), ['第一行', '第二行']);
  assert.equal(textSeed('x'.repeat(200))[0].length, 80, '文本单条未截断');
  assert.deepEqual(jsonSeed('[{"name":"A","n":1},{"name":"B","n":2}]'), ['name: A · n: 1', 'name: B · n: 2']);
  assert.deepEqual(jsonSeed('"纯字符串"'), ['纯字符串']);
  assert.throws(() => jsonSeed('{坏'), '非法 JSON 应抛错');

  console.log('PASS attach（CSV 引号/转义/表头映射 + 20×80 截断 + 文本/JSON 解析）');
}

if (mode === '--templates') {
  const { analyzeIntent, renderTemplate } = await import('../lib/agent/index.ts');
  const guard = await import('../lib/agent/guard.ts');

  const cases = [
    ['做一个待办清单', 'todo', ['data-act', 'empty']],
    ['做一个笔记应用', 'notes', ['scheduleSave', 'data-id']],
    ['做一个任务看板', 'kanban', ['data-drop', 'draggable']],
    ['做一个报名表单', 'form', ['data-del', '1[3-9]']],
    ['做一个数据统计仪表盘', 'dashboard', ['data-r', '<svg']],
    ['生成ppt', 'slides', ['data-act="prev"', 'data-act="next"', 'ArrowRight', 'progress']],
  ];

  for (const [prompt, kind, markers] of cases) {
    const intent = analyzeIntent(prompt);
    assert.equal(intent.kind, kind, `${prompt}: 意图识别为 ${intent.kind}`);
    const html = renderTemplate(intent, `ma:p_tpl:${kind}`);
    assert.ok(html.startsWith('<!doctype html>'), `${kind}: 缺少 doctype`);
    assert.ok(html.includes('localStorage'), `${kind}: 缺少 localStorage`);
    assert.ok(html.includes('@media'), `${kind}: 缺少响应式媒体查询`);
    for (const m of markers) assert.ok(html.includes(m), `${kind}: 缺少交互标记 ${m}`);
    // 防回归：模板内不得再用 function save/load，否则会覆盖外壳的同名助手导致无限递归
    assert.ok(!html.includes('function save('), `${kind}: 覆盖了外壳 save 助手`);
    assert.ok(!html.includes('function load('), `${kind}: 覆盖了外壳 load 助手`);

    const guarded = guard.injectGuard(html, 'p_tpl');
    assert.ok(guarded.includes('ma:error'), `${kind}: guard 未注入上报类型`);
    assert.ok(guarded.includes('window.onerror'), `${kind}: guard 未注入 onerror`);
    assert.ok(!guarded.includes('<!--MA_GUARD-->'), `${kind}: 占位符未替换`);

    console.log(`PASS template ${kind}（${html.length} 字符，交互标记 ${markers.length}/${markers.length}）`);
  }

  const bare = guard.injectGuard('<html><body>hi</body></html>', 'p_tpl');
  assert.ok(bare.includes('ma:error'), '无占位符时 guard 未追加');

  // 附件种子数据：列表/幻灯片类模板写入初始内容，且必须转义 </script> 防止提前闭合
  const seed = ['周报：整理 Q4 预算', '验收：登录页改版', '</script><script>alert(1)</script>'];
  for (const kind of ['todo', 'notes', 'kanban', 'slides']) {
    const hint = kind === 'notes' ? '笔记' : kind === 'kanban' ? '看板' : kind === 'slides' ? 'ppt' : '待办';
    const intent = analyzeIntent('做一个应用', hint);
    assert.equal(intent.kind, kind, `种子用例意图错误：${intent.kind}`);
    const html = renderTemplate(intent, `ma:p_seed:${kind}`, seed);
    assert.ok(html.includes('周报：整理 Q4 预算'), `${kind}: 未注入种子数据`);
    assert.ok(html.includes('验收：登录页改版'), `${kind}: 种子数据不完整`);
    assert.ok(html.includes('\\u003c/script\\u003e'), `${kind}: 种子数据未转义`);
    assert.ok(!html.includes('</script><script>alert(1)'), `${kind}: 存在提前闭合 script 风险`);
    assert.ok(
      html.includes(kind === 'slides' ? 'var DECK' : 'var SEED'),
      `${kind}: 缺少种子数据变量`,
    );
  }

  // markdown 种子生成幻灯片：标题分节 + 要点拆分（一条 markdown 标题成为封面标题）
  const mdIntent = analyzeIntent('生成ppt');
  const mdHtml = renderTemplate(mdIntent, 'ma:p_seed:slides', [
    '# 基础镜像升级通知',
    '## 升级范围',
    '- 所有生产集群节点',
    '- 测试与预发环境',
    '## 注意事项',
    '- 先灰度再全量',
  ]);
  assert.ok(mdHtml.includes('基础镜像升级通知'), 'markdown 标题未成为封面标题');
  assert.ok(mdHtml.includes('升级范围') && mdHtml.includes('所有生产集群节点'), 'markdown 分节与要点未进入幻灯片');

  // 正文没命中关键词时，仅靠附件线索也能判定意图
  assert.equal(analyzeIntent('帮我把这个整理成应用', 'tasks.csv 待办 清单').kind, 'todo', '附件线索未参与意图判断');

  console.log('PASS templates（6 模板结构 + 响应式 + guard 注入 + 附件种子转义 + markdown 成稿）');
}
