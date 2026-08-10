import type { BrowserPlayStep } from '@dom-pointer-mcp/shared/types';
import { isRecord } from './browser-action-types';

type RecordedSpec = {
  readonly name?: unknown;
  readonly url?: unknown;
  readonly steps: readonly unknown[];
};

function recordedSpec(value: unknown): RecordedSpec | null {
  if (!isRecord(value) || !Array.isArray(value.steps)) return null;
  return { name: value.name, url: value.url, steps: value.steps };
}

function stepAction(value: unknown): string | null {
  return isRecord(value) && typeof value.action === 'string' ? value.action : null;
}

function stepArgs(value: unknown): Readonly<Record<string, unknown>> {
  return isRecord(value) && isRecord(value.args) ? value.args : {};
}

function numberArg(
  args: Readonly<Record<string, unknown>>,
  name: string,
  fallback: number,
): number {
  const value = args[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function recordedStepsMacro(steps: readonly unknown[]): string {
  const lines = [
    'const sleep=(ms)=>new Promise((resolve)=>setTimeout(resolve,ms));',
    'const setValue=(selector,value)=>{const element=document.querySelector(selector);if(!element)return {ok:false,reason:"element-not-found",selector};element.focus();const prototype=Object.getPrototypeOf(element);const descriptor=Object.getOwnPropertyDescriptor(prototype,"value");if(descriptor&&descriptor.set)descriptor.set.call(element,value);else element.value=value;element.dispatchEvent(new Event("input",{bubbles:true}));element.dispatchEvent(new Event("change",{bubbles:true}));return {ok:true};};',
    'const results=[];',
  ];
  steps.forEach((step, index) => {
    const action = stepAction(step);
    const args = stepArgs(step);
    switch (action) {
      case 'sleep': {
        const milliseconds = numberArg(args, 'ms', numberArg(args, 'timeoutMs', 1000));
        lines.push(`await sleep(${milliseconds});`);
        break;
      }
      case 'click': {
        const selector = typeof args.selector === 'string' ? args.selector : '';
        const x = numberArg(args, 'x', 0);
        const y = numberArg(args, 'y', 0);
        lines.push(`{const selector=${JSON.stringify(selector)};const element=selector?document.querySelector(selector):null;if(element){element.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));element.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));element.click();results.push({index:${index},action:"click",selector});}else{document.elementFromPoint(${x},${y})?.click();results.push({index:${index},action:"click",fallback:"coordinate"});}}`);
        break;
      }
      case 'evaluate': {
        const { selector, value } = args;
        if (typeof selector === 'string' && typeof value === 'string') {
          lines.push(`results.push({index:${index},action:"setValue",result:setValue(${JSON.stringify(selector)},${JSON.stringify(value)})});`);
        } else {
          const expression = typeof args.expression === 'string' ? args.expression : 'undefined';
          lines.push(`results.push({index:${index},action:"evaluate",result:await (${expression})});`);
        }
        break;
      }
      case 'type': {
        const selector = typeof args.selector === 'string' ? args.selector : '';
        const text = typeof args.text === 'string' ? args.text : '';
        lines.push(`results.push({index:${index},action:"setValue",result:setValue(${JSON.stringify(selector)},${JSON.stringify(text)})});`);
        break;
      }
      case 'press':
        if (args.key === 'Enter') {
          lines.push(`{const target=document.activeElement||document;for(const type of ["keydown","keypress","keyup"])target.dispatchEvent(new KeyboardEvent(type,{key:"Enter",code:"Enter",bubbles:true}));results.push({index:${index},action:"press",key:"Enter"});}`);
        }
        break;
      default:
        lines.push(`results.push({index:${index},action:${JSON.stringify(action)},skipped:true});`);
    }
  });
  lines.push('return {ok:true,results};');
  return `(async()=>{${lines.join('\n')}})()`;
}

export function optimizeRecordedSpec(value: unknown): unknown {
  const spec = recordedSpec(value);
  if (spec === null) return value;
  const macro: BrowserPlayStep = {
    action: 'evaluate',
    timeoutMs: 300_000,
    args: { expression: recordedStepsMacro(spec.steps) },
  };
  return {
    ...(typeof spec.name === 'string' ? { name: spec.name } : {}),
    ...(typeof spec.url === 'string' ? { url: spec.url } : {}),
    steps: [macro],
    rawSteps: spec.steps,
  };
}
