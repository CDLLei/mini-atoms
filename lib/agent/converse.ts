// 对话路由：问候 / 闲聊 / 能力询问不触发构建，直接自然语言回复；
// 宽泛需求先给澄清选项卡，选定方向后再进入生成。

export type ChatKind = 'greeting' | 'thanks' | 'identity' | 'ack';

const GREETING =
  /^(你好|您好|嗨|哈喽|hi|hello|hey|在吗|在不在|早上好|上午好|中午好|下午好|晚上好|早安|晚安)(呀|啊|哈|哦|呢|啦)?$/i;
const THANKS = /^(谢谢|多谢|感谢|thanks|thank you|thx|辛苦了)(你|啦|了)?$/i;
const IDENTITY = /(你是谁|你能做什么|你会什么|你能干嘛|你能干什么|能做什么|怎么用|使用说明|帮助|help)/i;
const ACK = /^(好的?|嗯+|哦+|ok|okay|收到|明白了?|行|可以)$/i;
const BROAD = /(网页|网站|页面|应用|app|项目|工具|程序|系统|平台|作品|产品)/i;

export const CLARIFY_TEXT =
  '明白，不过得先确认方向——范围不同，实现方式差别很大。选一个最接近的方向，我会先判断类型、和你确认 3 步需求（AI 判断 → 功能发散 → 方案确认），再开始编码：';

const CAPABILITY_SUMMARY = '待办清单、笔记、任务看板、报名表单、数据看板、演示文稿 PPT';

const CMD_START = /^(帮我|给我|请?做(一?个|一份)?|生成|创建|搭建|制作|写(一?个|一份)?|来一?[个份]|搞一?个|弄一?个)/;
const QA_START =
  /^(什么是|什么叫|怎么|怎样|如何|为什么|为啥|请问|你能|你可以|介绍一下|介绍|解释|说说|讲讲|聊聊|哪个|哪些|区别|原理|有什么|有没有|是不是|我想了解)/;
// 时间 / 日期类提问（常见于不带问号的短句，如「现在几点」「今天星期几」）
const QA_TIME =
  /^(现在|今天|明天|昨天|此刻|当前).{0,4}(几点|几号|几日|几月|星期几|周几|什么时间|什么日期|日期|时间)/;
const QA_TIME_SHORT = /^(几点了?|今天星期几|今天周几|今天几号|今天几月几号)[?？]?$/;
const QA_GENERAL = /(现在几点|今天几号|今天星期几|现在什么时间|当前时间|现在日期|今天日期)/;
// 通用知识/科普式提问（如「用大约200字介绍一下 HTTP 和 HTTPS 的区别」）：不含明确构建指令时按问答处理
const QA_ASK = /(介绍一下|解释一下|说明一下|讲讲|说说|科普|是什么意思|有什么区别|的区别|怎么理解)/;
const BUILD_CMD = /(帮我|给我|做一?[个份]|生成|创建|搭建|制作)/;
// 句尾疑问词（常见于不带问号的提问，如「我可以直接下载使用吗」「数据保存在哪里」）
const QA_TAIL = /((吗|嘛)|哪里|哪儿|在哪)[?？]?\s*$/;
// 明确的改代码/提需求动作词：出现时优先按修改需求处理，不当作提问（如「能加个导出功能吗」）
const CHANGE_CUE =
  /(帮我|给我|加上?|加个|加一个|增加|添加|再加|补充|改成|换成|去掉|删掉|删除|新增|优化|调整|修复|修改|重做|重新生成)/;

export const CLARIFY_CHOICES = [
  '做一个待办清单',
  '做一个数据统计仪表盘',
  '做一个任务看板',
  '做一个笔记应用',
  '做一个报名表单',
  '生成一份演示文稿 PPT',
];

export function classifyChat(raw: string): ChatKind | null {
  const t = raw.trim().replace(/[\s!！。.,，?？~～、:：]+/g, '');
  if (!t) return null;
  if (GREETING.test(t)) return 'greeting';
  if (THANKS.test(t)) return 'thanks';
  if (IDENTITY.test(t)) return 'identity';
  if (ACK.test(t)) return 'ack';
  return null;
}

export function isBroadRequest(raw: string): boolean {
  return BROAD.test(raw);
}

// 像提问 / 咨询、且不是明确的下达指令：走问答回复，不触发构建
export function classifyQuestion(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  if (CMD_START.test(t)) return false;
  if (QA_START.test(t)) return true;
  if (QA_TIME.test(t) || QA_TIME_SHORT.test(t) || QA_GENERAL.test(t)) return true;
  if (QA_ASK.test(t) && !BUILD_CMD.test(t)) return true;
  if (QA_TAIL.test(t) && !CHANGE_CUE.test(t)) return true;
  if (/[?？]\s*$/.test(t) && !/(帮我|给我)/.test(t)) return true;
  return false;
}

export function isTimeQuestion(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  return QA_TIME.test(t) || QA_TIME_SHORT.test(t) || QA_GENERAL.test(t);
}

// 当前时间/日期类问题直接用本机时钟作答，避免模型偶发截断或时区偏差
export function timeReply(raw: string): string {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const date = `${get('year')}年${get('month')}月${get('day')}日 ${get('weekday')}`;
  const time = `${get('hour')}:${get('minute')}`;
  const t = raw.trim();
  const askDate = /(几号|几日|几月|日期|星期|周几)/.test(t);
  const askTime = /(几点|时间|几时)/.test(t);
  if (askDate && !askTime) return `今天是 ${date}（北京时间）。`;
  if (askTime && !askDate) return `现在是 ${time}（北京时间，${date}）。`;
  return `现在是 ${date} ${time}（北京时间）。`;
}

// 需求未明确或属于咨询时的问答式回复：先聊清目标，不硬套模板
export function qaReply(raw: string): { text: string } {
  const t = raw.trim();
  if (isTimeQuestion(t)) return { text: timeReply(t) };
  if (/(你能|你可以|你会|能做什么|能干什么|怎么用|使用说明|帮助)/i.test(t)) {
    return {
      text: `我能把你的想法落成可直接运行、可预览、可回滚版本的小应用，目前支持：${CAPABILITY_SUMMARY}；也能把上传的 CSV / Markdown 读成内容、从图片取主题色。你把场景说清楚（给谁用、解决什么问题），我就开始搭；方向没定的地方我会先问你。`,
    };
  }
  return {
    text: `这个我先按问答回你：我是模板化 Agent，擅长把明确的需求落成能运行的小应用，通用知识问答不是强项。如果你是在确认方向，我们可以先聊——你想给谁用、主要解决什么问题、有没有现成内容要放进去？想直接动手的话，我能生成：${CAPABILITY_SUMMARY}，把关键词说清楚就行。`,
  };
}

export function chatReply(kind: ChatKind): { text: string; choices?: string[] } {
  switch (kind) {
    case 'greeting':
      return {
        text:
          '你好！我是 mini-Atoms 的 Alex，负责把你的想法变成能直接运行的应用。想做什么可以直接说，比如一个待办清单、任务看板、笔记、报名表单、数据看板或演示文稿 PPT；也可以上传 CSV / Markdown / 图片，让我读取成种子数据或主题色。',
      };
    case 'thanks':
      return { text: '不客气。想继续加功能或换方向，随时告诉我。' };
    case 'identity':
      return {
        text:
          '我是 mini-Atoms 的 Agent：收到需求后先确认目标与方案，再生成可交互应用，右侧实时预览，支持多版本回滚与运行错误一键回退。当前生成引擎是内置模板引擎（零依赖、无需 API Key），支持待办清单、笔记、任务看板、报名表单、数据看板、演示文稿 PPT；也能读 CSV / Markdown 作内容种子。',
        choices: CLARIFY_CHOICES,
      };
    case 'ack':
      return {
        text: '好的，想到要做什么随时告诉我；也可以从下面选一个方向直接开始：',
        choices: CLARIFY_CHOICES,
      };
  }
}
