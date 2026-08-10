import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixedFiles = [
  'package.json',
  'packages/server/package.json',
  'packages/chrome-extension/package.json',
  'packages/shared/package.json',
  '.github/workflows/ci.yml',
  '.github/workflows/release.yml',
  'README.md',
  'README.en.md',
  'USAGE.md',
  'CONTRIBUTING.md',
  'CONTRIBUTING.zh-CN.md',
  'RELEASING.md',
  'PRIVACY_POLICY.md',
  'docs/index.html',
  'reinstall-local.sh',
  'scripts/release.sh',
];
const compatibilityAllowlist = Object.freeze({
  packageNames: new Set([
    '@dom-pointer-mcp/server',
    '@dom-pointer-mcp/chrome-extension',
    '@dom-pointer-mcp/shared',
  ]),
  binNames: new Set(['dom-pointer-mcp']),
  repositoryUrls: new Set(['https://github.com/ymxfl/dom-pointer-mcp.git']),
  zipFiles: new Set(['dom-pointer-mcp-chrome-extension.zip']),
  migrationIdentifiers: new Set(['MCP_POINTER_PORT']),
  historicalAttributionFiles: new Set(['LICENSE', 'README.md', 'README.en.md']),
});
const forbiddenPatterns = [
  { label: 'MCP SDK', expression: /@modelcontextprotocol\/sdk/gu },
  { label: 'MCP stdio API', expression: /\b(?:McpServer|StdioServerTransport|StdioClientTransport)\b/gu },
  { label: '@jd package', expression: /@jd\//gu },
  { label: 'JD-only name', expression: /\bJD[A-Z][A-Za-z0-9_-]*/gu },
  { label: 'JoyCode', expression: /\bjoycode\b/giu },
  { label: 'visible legacy brand', expression: /DOM Pointer MCP/gu },
];

function isCompatibilityIdentifier(value) {
  return Object.values(compatibilityAllowlist).some((entries) => entries instanceof Set
    && entries.has(value));
}

function isAllowedLegacyBrand(relativePath, line) {
  return compatibilityAllowlist.historicalAttributionFiles.has(relativePath)
    || (relativePath.startsWith('packages/server/src/integrations/legacy-')
      && compatibilityAllowlist.migrationIdentifiers.size > 0
      && line.includes('DOM Pointer MCP'));
}

async function collectRuntimeFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') return [];
      return collectRuntimeFiles(relativePath);
    }
    return /\.(?:ts|html|json|css)$/u.test(entry.name) ? [relativePath] : [];
  }));
  return files.flat();
}

async function main() {
  const serverSourceDirectory = path.join(rootDirectory, 'packages/server/src');
  const extensionSourceDirectory = path.join(rootDirectory, 'packages/chrome-extension/src');
  const runtimeFiles = [
    ...await collectRuntimeFiles(serverSourceDirectory),
    ...await collectRuntimeFiles(extensionSourceDirectory),
  ];
  const relativeFiles = [
    ...fixedFiles,
    ...runtimeFiles.map((filePath) => path.relative(rootDirectory, filePath)),
  ];
  const failures = [];

  for (const relativePath of relativeFiles) {
    const content = await readFile(path.join(rootDirectory, relativePath), 'utf8');
    for (const [index, line] of content.split('\n').entries()) {
      for (const { label, expression } of forbiddenPatterns) {
        expression.lastIndex = 0;
        for (const match of line.matchAll(expression)) {
          const value = match[0];
          if (isCompatibilityIdentifier(value)) continue;
          if (label === 'visible legacy brand' && isAllowedLegacyBrand(relativePath, line)) continue;
          failures.push(`${relativePath}:${index + 1} disallowed ${label}: ${value}`);
        }
      }
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`${failures.join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Branding architecture check passed.\n');
}

await main();
