import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFragments = Object.freeze([
  ['README.md', 'dom-pointer browser navigate https://example.com'],
  ['README.en.md', 'dom-pointer browser navigate https://example.com'],
  ['README.md', '~/.dom-pointer-mcp'],
  ['README.en.md', '~/.dom-pointer-mcp'],
  ['PRIVACY_POLICY.md', '`debugger`'],
  ['PRIVACY_POLICY.md', '`tabs`'],
  ['PRIVACY_POLICY.md', '`alarms`'],
   ['PRIVACY_POLICY.md', 'local WebSocket'],
   ['PRIVACY_POLICY.md', 'request bodies'],
   ['PRIVACY_POLICY.md', 'optional response bodies'],
   ['PRIVACY_POLICY.md', 'chrome.storage.sync'],
   ['PRIVACY_POLICY.md', 'Chrome Sync account and browser infrastructure'],
   ['PRIVACY_POLICY.md', 'does not place selection payloads, screenshots, reference images, or network-capture buffers in `chrome.storage.sync`'],
  ['RELEASING.md', 'pnpm release:prepare --package extension --type patch --summary'],
  ['RELEASING.md', '默认目标是 server'],
]);
const documentationFiles = Object.freeze([
  'README.md',
  'README.en.md',
  'USAGE.md',
  'RELEASING.md',
  'PRIVACY_POLICY.md',
  'CONTRIBUTING.md',
  'CONTRIBUTING.zh-CN.md',
  'packages/server/README.md',
]);
const forbiddenFragments = Object.freeze([
  'browser navigate --url',
  'CLI and extension repair an unavailable daemon automatically',
  'CLI 和扩展会自动修复不可用的守护进程',
]);

async function main() {
  const contents = new Map(await Promise.all(documentationFiles.map(async (relativePath) => [
    relativePath,
    await readFile(path.join(rootDirectory, relativePath), 'utf8'),
  ])));
  const failures = [];

  for (const [relativePath, fragment] of requiredFragments) {
    if (!contents.get(relativePath)?.includes(fragment)) {
      failures.push(`${relativePath} is missing required contract fragment: ${fragment}`);
    }
  }

  for (const [relativePath, content] of contents) {
    for (const fragment of forbiddenFragments) {
      if (content.includes(fragment)) {
        failures.push(`${relativePath} contains forbidden contract fragment: ${fragment}`);
      }
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`${failures.join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Documentation contract check passed.\n');
}

await main();
