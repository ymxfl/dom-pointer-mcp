import {
  RECORDER_START_EXPRESSION,
  RECORDER_STOP_EXPRESSION,
} from '../../services/browser-recorder-script';
import { recordedStepsMacro } from '../../services/browser-recording';

type RecordedResult = {
  readonly steps: readonly {
    readonly action: string;
    readonly args: Readonly<Record<string, unknown>>;
  }[];
};

function recordedResult(value: unknown): RecordedResult {
  if (typeof value !== 'object' || value === null || !('steps' in value)
    || !Array.isArray(value.steps)) {
    throw new Error('invalid recorder result');
  }
  const steps = value.steps.map((step) => {
    if (typeof step !== 'object' || step === null || !('action' in step)
      || typeof step.action !== 'string' || !('args' in step)
      || typeof step.args !== 'object' || step.args === null || Array.isArray(step.args)) {
      throw new Error('invalid recorder step');
    }
    return { action: step.action, args: step.args };
  });
  return { steps };
}

describe('portable browser recorder', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.useFakeTimers();
    jest.setSystemTime(0);
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'elementFromPoint');
    jest.useRealTimers();
  });

  it('captures capped delays, portable click data, values, and Enter in order', () => {
    // Given
    const button = document.createElement('button');
    button.textContent = '  Save   now  ';
    button.getBoundingClientRect = () => new DOMRect(10, 20, 40, 60);
    const input = document.createElement('input');
    document.body.append(button, input);
    window.eval(RECORDER_START_EXPRESSION);

    // When
    jest.setSystemTime(350);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 1, clientY: 2 }));
    jest.setSystemTime(6_350);
    input.value = 'portable';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    const result = recordedResult(window.eval(RECORDER_STOP_EXPRESSION));

    // Then
    expect(result.steps.map((step) => step.action)).toEqual([
      'sleep', 'click', 'sleep', 'evaluate', 'press',
    ]);
    expect(result.steps[0]?.args).toEqual({ ms: 350 });
    expect(result.steps[1]?.args).toEqual({
      selector: 'button', x: 30, y: 50, text: 'Save now',
    });
    expect(result.steps[2]?.args).toEqual({ ms: 5000 });
    expect(result.steps[3]?.args.expression).toEqual(expect.stringContaining('portable'));
    expect(result.steps[4]?.args).toEqual({ key: 'Enter' });
  });

  it('replays sleeps, selector-first clicks, coordinate fallback, values, and Enter', async () => {
    // Given
    const events: string[] = [];
    const button = document.createElement('button');
    button.id = 'save';
    const fallback = document.createElement('button');
    const input = document.createElement('input');
    input.id = 'name';
    button.addEventListener('click', () => { events.push('click'); input.focus(); });
    fallback.addEventListener('click', () => { events.push('fallback'); });
    input.addEventListener('input', () => { events.push('input'); });
    input.addEventListener('change', () => { events.push('change'); });
    ['keydown', 'keypress', 'keyup'].forEach((type) => {
      input.addEventListener(type, () => { events.push(type); });
    });
    document.body.append(button, fallback, input);
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: jest.fn(() => fallback),
    });
    const expression = recordedStepsMacro([
      { action: 'sleep', args: { ms: 400 } },
      { action: 'click', args: { selector: '#save', x: 10, y: 20 } },
      { action: 'click', args: { selector: '#missing', x: 30, y: 40 } },
      { action: 'evaluate', args: { selector: '#name', value: 'Ada', expression: '' } },
      { action: 'press', args: { key: 'Enter' } },
    ]);

    // When
    const pending = Promise.resolve(window.eval(expression));
    await jest.advanceTimersByTimeAsync(400);
    await pending;

    // Then
    expect(input.value).toBe('Ada');
    expect(events).toEqual([
      'click', 'fallback', 'input', 'change', 'keydown', 'keypress', 'keyup',
    ]);
    expect(document.elementFromPoint).toHaveBeenCalledWith(30, 40);
  });

  it('focuses the value target before replaying Enter', async () => {
    // Given
    const previous = document.createElement('button');
    const input = document.createElement('input');
    input.id = 'name';
    const keyboardTargets: EventTarget[] = [];
    const eventOrder: string[] = [];
    input.addEventListener('focus', () => { eventOrder.push('focus'); });
    input.addEventListener('input', () => { eventOrder.push('input'); });
    input.addEventListener('change', () => { eventOrder.push('change'); });
    input.addEventListener('keydown', (event) => {
      eventOrder.push('keydown');
      if (event.target !== null) keyboardTargets.push(event.target);
    });
    document.body.append(previous, input);
    previous.focus();
    const expression = recordedStepsMacro([
      { action: 'evaluate', args: { selector: '#name', value: 'Ada' } },
      { action: 'press', args: { key: 'Enter' } },
    ]);

    // When
    await Promise.resolve(window.eval(expression));

    // Then
    expect(document.activeElement).toBe(input);
    expect(eventOrder).toEqual(['focus', 'input', 'change', 'keydown']);
    expect(keyboardTargets).toEqual([input]);
  });
});
