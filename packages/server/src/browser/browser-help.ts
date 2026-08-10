import { BROWSER_ACTIONS, type BrowserAction } from '@dom-pointer-mcp/shared/types';
import type { Language } from '../runtime/config-store';

const SYNTAX: Readonly<Record<BrowserAction, string>> = {
  attach: 'attach',
  detach: 'detach',
  status: 'status',
  navigate: 'navigate <url>',
  reload: 'reload',
  back: 'back',
  forward: 'forward',
  content: 'content [--html]',
  snapshot: 'snapshot',
  screenshot: 'screenshot [--path <file>]',
  evaluate: 'evaluate <expression>',
  run: 'run <code> | --code <code> | --file <file>',
  play: 'play --file <case.json>',
  'record-start': 'record-start',
  'record-stop': 'record-stop [--file <case.json>] [--raw]',
  click: 'click <selector> | --x <number> --y <number>',
  hover: 'hover <selector> | --x <number> --y <number>',
  type: 'type <selector> <text>',
  insert: 'insert <text>',
  paste: 'paste',
  press: 'press <key> [--modifiers <mask>]',
  scroll: 'scroll [--dx <n>] [--dy <n>]',
  waitfor: 'waitfor <selector>',
  upload: 'upload <selector> <file>',
  emulate: 'emulate --w <px> --h <px> [--dsf <n>] [--mobile] | --reset',
  tabs: 'tabs',
  newtab: 'newtab [url]',
  closetab: 'closetab [positive-tab-id]',
  dialog: 'dialog <accept|dismiss> [--text <value>]',
  network: 'network [--filter <text>] [--type <type>] [--limit <1..500>]',
  'network-get': 'network-get <reqId> [--body] [--request-body <text>] [--need-request-body]',
};

const EN_DESCRIPTION: Readonly<Record<BrowserAction, string>> = {
  attach: 'Attach automation to a tab',
  detach: 'Detach the active automation session',
  status: 'Show automation session status',
  navigate: 'Navigate to a positional URL',
  reload: 'Reload the active tab',
  back: 'Go back in history',
  forward: 'Go forward in history',
  content: 'Read page text or HTML',
  snapshot: 'Capture an accessibility snapshot',
  screenshot: 'Capture a screenshot',
  evaluate: 'Evaluate a page expression',
  run: 'Run JavaScript from one source',
  play: 'Play a recorded JSON case',
  'record-start': 'Start recording browser actions',
  'record-stop': 'Stop and emit macro or raw steps',
  click: 'Click a selector or coordinate pair',
  hover: 'Hover a selector or coordinate pair',
  type: 'Replace text in a selected field',
  insert: 'Insert text at the current focus',
  paste: 'Paste using the platform shortcut',
  press: 'Press a key with an optional modifier mask',
  scroll: 'Scroll by horizontal or vertical deltas',
  waitfor: 'Wait for a selector',
  upload: 'Set a file input',
  emulate: 'Set or reset viewport emulation',
  tabs: 'List tabs',
  newtab: 'Open a tab',
  closetab: 'Close a tab',
  dialog: 'Accept or dismiss a JavaScript dialog',
  network: 'List captured network requests',
  'network-get': 'Read one captured request and optional bodies',
};

const ZH_DESCRIPTION: Readonly<Record<BrowserAction, string>> = {
  attach: '连接标签页自动化会话',
  detach: '断开当前自动化会话',
  status: '显示自动化会话状态',
  navigate: '跳转到位置参数指定的 URL',
  reload: '刷新当前标签页',
  back: '后退',
  forward: '前进',
  content: '读取页面文本或 HTML',
  snapshot: '获取无障碍快照',
  screenshot: '截取页面截图',
  evaluate: '执行页面表达式',
  run: '从唯一来源执行 JavaScript',
  play: '回放 JSON 用例',
  'record-start': '开始录制浏览器动作',
  'record-stop': '停止录制并输出宏步骤或原始步骤',
  click: '点击 selector 或成对坐标',
  hover: '悬停 selector 或成对坐标',
  type: '替换输入框文本',
  insert: '在当前焦点插入文本',
  paste: '使用系统快捷键粘贴',
  press: '按键并可指定修饰键掩码',
  scroll: '按水平或垂直增量滚动',
  waitfor: '等待 selector',
  upload: '设置文件输入框',
  emulate: '设置或重置视口模拟',
  tabs: '列出标签页',
  newtab: '打开标签页',
  closetab: '关闭标签页',
  dialog: '接受或拒绝 JavaScript 对话框',
  network: '列出已捕获的网络请求',
  'network-get': '读取指定请求及可选请求体/响应体',
};

function actionLine(action: BrowserAction, language: Language): string {
  const description = language === 'zh' ? ZH_DESCRIPTION[action] : EN_DESCRIPTION[action];
  return `  ${SYNTAX[action]}\n      ${description}`;
}

export function renderBrowserHelp(language: Language, action?: BrowserAction): string {
  const title = language === 'zh' ? 'DOM Pointer 浏览器命令' : 'DOM Pointer browser commands';
  const actions = action === undefined
    ? BROWSER_ACTIONS.map((candidate) => actionLine(candidate, language)).join('\n')
    : actionLine(action, language);
  const common = language === 'zh'
    ? '通用参数：--tab <正整数>、--timeout <1..120 秒>、--json。会话由 attach/detach/status 管理；record-stop 默认输出可回放宏，--raw 保留原始步骤；network/network-get 读取当前会话捕获结果。'
    : 'Common flags: --tab <positive-id>, --timeout <1..120 seconds>, --json. attach/detach/status manage sessions; record-stop emits a replayable macro by default while --raw keeps raw steps; network/network-get read captures from the current session.';
  const exits = language === 'zh'
    ? '退出码：0 成功，2 参数错误，3 守护进程、扩展或浏览器执行失败。'
    : 'Exit codes: 0 success, 2 argument error, 3 daemon, extension, or browser failure.';
  const usage = language === 'zh' ? '用法：' : 'Usage:';
  return `${title}\n\n${usage} dom-pointer browser ${action === undefined ? '<action> [options]' : SYNTAX[action]}\n\n${actions}\n\n${common}\n${exits}`;
}
