import { parseBrowserArgv } from '../browser/browser-argv';
import { BrowserArgsError } from '../browser/browser-args-error';

describe('browser argv parser', () => {
  it.each([
    [['attach', '--tab', '7'], { action: 'attach', tabId: 7 }],
    [['navigate', 'https://example.com'], { action: 'navigate', args: { url: 'https://example.com' } }],
    [['content', '--html'], { action: 'content', args: { html: true } }],
    [['click', '#save'], { action: 'click', args: { selector: '#save' } }],
    [['click', '--x', '12', '--y', '34'], { action: 'click', args: { x: 12, y: 34 } }],
    [['type', '#name', 'Ada'], { action: 'type', args: { selector: '#name', text: 'Ada' } }],
    [['emulate', '--w', '390', '--h', '844', '--mobile'], {
      action: 'emulate', args: { width: 390, height: 844, mobile: true },
    }],
    [['network-get', 'req-1', '--body', '--request-body', 'payload'], {
      action: 'network-get',
      args: { reqId: 'req-1', body: true, requestBody: 'payload' },
    }],
  ])('parses %j into a shared browser command', (argv, expected) => {
    // Given / When
    const invocation = parseBrowserArgv(argv);

    // Then
    expect(invocation.command).toMatchObject(expected);
  });

  it('parses common timeout, tab, JSON and file helper options', () => {
    // Given / When
    const invocation = parseBrowserArgv([
      'record-stop', '--tab', '4', '--timeout', '2.5', '--file', 'case.json', '--raw', '--json',
    ]);

    // Then
    expect(invocation).toMatchObject({
      json: true,
      file: 'case.json',
      raw: true,
      command: {
        action: 'record-stop',
        tabId: 4,
        timeoutMs: 2500,
        args: { raw: true },
      },
    });
  });

  it.each([
    [[], 'missing-action'],
    [['navigate'], 'invalid-arity'],
    [['click', '--x', '1'], 'paired-options'],
    [['emulate', '--w', '390'], 'paired-options'],
    [['tabs', '--tab', 'nope'], 'invalid-integer'],
  ])('rejects invalid boundary input %j', (argv, code) => {
    // Given / When
    let thrown: unknown;
    try {
      parseBrowserArgv(argv);
    } catch (error) {
      thrown = error;
    }

    // Then
    expect(thrown).toBeInstanceOf(BrowserArgsError);
    expect(thrown).toMatchObject({ code });
  });

  it.each([
    [['tabs', '--tab', '0'], 'out-of-range'],
    [['tabs', '--tab', 'Infinity'], 'invalid-integer'],
    [['tabs', '--timeout', '0'], 'out-of-range'],
    [['tabs', '--timeout', '121'], 'out-of-range'],
    [['emulate', '--w', '0', '--h', '800'], 'out-of-range'],
    [['emulate', '--w', '400', '--h', '800', '--dsf', '0'], 'out-of-range'],
    [['network', '--limit', '501'], 'out-of-range'],
    [['press', 'Enter', '--modifiers', '-1'], 'out-of-range'],
    [['press', 'Enter', '--modifiers', '1.5'], 'invalid-integer'],
    [['dialog', 'maybe'], 'invalid-choice'],
    [['click', '--x', '1'], 'paired-options'],
    [['closetab', '-2'], 'out-of-range'],
    [['navigate', 'https://example.com', 'extra'], 'invalid-arity'],
    [['attach', 'extra'], 'invalid-arity'],
    [['content', '--raw'], 'unsupported-option'],
    [['navigate', '--url', 'https://example.com'], 'unknown-option'],
  ])('rejects strict invalid input %j with %s', (argv, code) => {
    // Given / When
    let thrown: unknown;
    try {
      parseBrowserArgv(argv);
    } catch (error) {
      thrown = error;
    }

    // Then
    expect(thrown).toBeInstanceOf(BrowserArgsError);
    expect(thrown).toMatchObject({ code });
  });
});
