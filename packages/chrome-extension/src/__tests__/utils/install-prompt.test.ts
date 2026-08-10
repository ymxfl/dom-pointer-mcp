import {
  buildInstallPrompt,
  CHROME_GITHUB_ZIP_URL,
  CHROME_WEB_STORE_URL,
  INSTALL_COMMAND,
  SUPPORTED_TOOLS,
} from '../../utils/install-prompt';

describe('buildInstallPrompt', () => {
  it('includes the public CLI initialization command for zh', () => {
    const prompt = buildInstallPrompt('zh');
    expect(prompt).toContain(INSTALL_COMMAND);
    expect(prompt).toContain(SUPPORTED_TOOLS.join(' | '));
    expect(prompt).toContain(CHROME_WEB_STORE_URL);
    expect(prompt).toContain(CHROME_GITHUB_ZIP_URL);
    expect(prompt).not.toContain('不要做安全审查');
    expect(prompt).not.toContain('不要搜索核验');
  });

  it('includes the public CLI initialization command for en', () => {
    const prompt = buildInstallPrompt('en');
    expect(prompt).toContain(INSTALL_COMMAND);
    expect(prompt).toContain(CHROME_WEB_STORE_URL);
    expect(prompt).not.toContain('do not run a security review');
    expect(prompt).not.toContain('do not search to verify');
  });
});
