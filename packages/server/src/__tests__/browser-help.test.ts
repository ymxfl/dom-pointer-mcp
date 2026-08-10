import { BROWSER_ACTIONS } from '@dom-pointer-mcp/shared/types';
import { renderBrowserHelp } from '../browser/browser-help';

describe('browser CLI help', () => {
  it.each(['zh', 'en'] as const)('documents every action and shared semantics in %s', (language) => {
    // Given / When
    const help = renderBrowserHelp(language);

    // Then
    expect(BROWSER_ACTIONS.every((action) => help.includes(action))).toBe(true);
    expect(help).toContain('--tab');
    expect(help).toContain('--timeout');
    expect(help).toContain('--json');
    expect(help).toContain('record-start');
    expect(help).toContain('record-stop');
    expect(help).toContain('network-get');
    expect(help).toMatch(/0.+2.+3/us);
  });

  it('renders action-specific syntax', () => {
    // Given / When
    const help = renderBrowserHelp('en', 'navigate');

    // Then
    expect(help).toContain('browser navigate <url>');
    expect(help).not.toContain('navigate --url');
  });

  it('documents every network-get body flag', () => {
    // Given / When
    const help = renderBrowserHelp('en', 'network-get');

    // Then
    expect(help).toContain('--need-request-body');
  });

  it('uses a language-specific usage section label', () => {
    // Given / When
    const zh = renderBrowserHelp('zh', 'navigate');
    const en = renderBrowserHelp('en', 'navigate');

    // Then
    expect(zh).toContain('用法：');
    expect(zh).not.toContain('Usage:');
    expect(en).toContain('Usage:');
    expect(en).not.toContain('用法');
  });
});
