export const RECORDER_START_EXPRESSION = `(() => {
  const previous = globalThis.__domPointerRecorder;
  if (previous && typeof previous.stop === 'function') previous.stop();
  const state = { steps: [], lastTimestamp: Date.now() };
  const cssPath = (element) => {
    if (!(element instanceof Element)) return '';
    if (element.id) return '#' + CSS.escape(element.id);
    const parts = [];
    let current = element;
    while (current && current !== document.body && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      const classes = [...current.classList].slice(0, 2);
      if (classes.length > 0) part += '.' + classes.map(CSS.escape).join('.');
      const parent = current.parentElement;
      if (parent) {
        const siblings = [...parent.children].filter((item) => item.tagName === current.tagName);
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(current) + 1) + ')';
      }
      parts.unshift(part);
      current = parent;
    }
    return parts.join(' > ');
  };
  const textOf = (element) => (element && (element.innerText || element.textContent) || '')
    .trim().replace(/\\s+/g, ' ').slice(0, 80);
  const add = (step) => {
    const now = Date.now();
    const delay = now - state.lastTimestamp;
    if (delay > 300) state.steps.push({ action: 'sleep', args: { ms: Math.min(delay, 5000) } });
    state.lastTimestamp = now;
    state.steps.push(step);
  };
  const onClick = (event) => {
    const element = event.target;
    if (!(element instanceof Element)) return;
    const rect = element.getBoundingClientRect();
    add({
      action: 'click',
      args: {
        selector: cssPath(element),
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        text: textOf(element),
      },
    });
  };
  const onChange = (event) => {
    const element = event.target;
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) return;
    const selector = cssPath(element);
    const value = element.value;
    const expression = \`(() => {
      const element = document.querySelector(\${JSON.stringify(selector)});
      if (!element) return { ok: false, reason: 'element-not-found' };
      const value = \${JSON.stringify(value)};
      const prototype = Object.getPrototypeOf(element);
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
      if (descriptor && descriptor.set) descriptor.set.call(element, value);
      else element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    })()\`;
    add({ action: 'evaluate', timeoutMs: 30000, args: { expression, selector, value } });
  };
  const onKeydown = (event) => {
    if (event.key === 'Enter') add({ action: 'press', args: { key: 'Enter' } });
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onChange, true);
  document.addEventListener('keydown', onKeydown, true);
  globalThis.__domPointerRecorder = {
    stop() {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('change', onChange, true);
      document.removeEventListener('keydown', onKeydown, true);
      return { name: document.title, url: location.href, steps: state.steps };
    },
  };
  return { recording: true };
})()`;

export const RECORDER_STOP_EXPRESSION = `(() => {
  const recorder = globalThis.__domPointerRecorder;
  if (!recorder || typeof recorder.stop !== 'function') return { recording: false, steps: [] };
  const result = recorder.stop();
  delete globalThis.__domPointerRecorder;
  return result;
})()`;
