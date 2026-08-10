import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedActions = Object.freeze({
  'actions/checkout': Object.freeze({
    sha: '11d5960a326750d5838078e36cf38b85af677262',
    version: 'v4',
  }),
  'actions/setup-node': Object.freeze({
    sha: '49933ea5288caeca8642d1e84afbd3f7d6820020',
    version: 'v4',
  }),
  'pnpm/action-setup': Object.freeze({
    sha: 'b906affcce14559ad1aafd4ab0e942779e9f58b1',
    version: 'v4',
  }),
  'actions/attest-build-provenance': Object.freeze({
    sha: '977bb373ede98d70efdf65b84cb5f73e068dcc2a',
    version: 'v3.0.0',
  }),
  'changesets/action': Object.freeze({
    sha: 'a45c4d594aa4e2c509dc14a9f2b3b67ba3780d0d',
    version: 'v1',
  }),
  'softprops/action-gh-release': Object.freeze({
    sha: 'de2c0eb89ae2a093876385947365aca7b0e5f844',
    version: 'v1',
  }),
});
const immutableSha = /^[a-f0-9]{40}$/u;

function checkActionReference({ relativePath, lineNumber, line, seenActions, failures }) {
  const match = line.match(/^\s*uses:\s+([^\s]+)(?:\s+#\s*(.+))?\s*$/u);
  if (match === null) return;

  const [reference, comment] = match.slice(1);
  if (reference.startsWith('./') || reference.startsWith('docker://')) return;

  const separator = reference.lastIndexOf('@');
  if (separator === -1) {
    failures.push(`${relativePath}:${lineNumber} action reference must be SHA-pinned`);
    return;
  }

  const action = reference.slice(0, separator);
  const sha = reference.slice(separator + 1);
  if (!immutableSha.test(sha)) {
    failures.push(`${relativePath}:${lineNumber} ${action} must use a full immutable SHA`);
  }
  if (comment === undefined || comment === '') {
    failures.push(`${relativePath}:${lineNumber} ${action} must include a version comment`);
  }

  const expected = expectedActions[action];
  if (expected === undefined) return;
  seenActions.add(action);
  if (sha !== expected.sha) {
    failures.push(`${relativePath}:${lineNumber} ${action} must use ${expected.sha}`);
  }
  if (comment !== expected.version) {
    failures.push(`${relativePath}:${lineNumber} ${action} must use version comment ${expected.version}`);
  }
}

async function main() {
  const workflowDirectory = path.join(rootDirectory, '.github', 'workflows');
  const workflowEntries = await readdir(workflowDirectory, { withFileTypes: true });
  const workflowFiles = workflowEntries
    .filter((entry) => entry.isFile() && /\.ya?ml$/u.test(entry.name))
    .map((entry) => path.join(workflowDirectory, entry.name));
  const failures = [];
  const seenActions = new Set();

  for (const workflowPath of workflowFiles) {
    const relativePath = path.relative(rootDirectory, workflowPath);
    const content = await readFile(workflowPath, 'utf8');
    for (const [index, line] of content.split('\n').entries()) {
      if (!line.trimStart().startsWith('#')) {
        checkActionReference({
          relativePath,
          lineNumber: index + 1,
          line,
          seenActions,
          failures,
        });
      }
    }
  }

  for (const action of Object.keys(expectedActions)) {
    if (!seenActions.has(action)) failures.push(`${action} is missing from active workflows`);
  }

  if (failures.length > 0) {
    process.stderr.write(`${failures.join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Supply-chain check passed.\n');
}

await main();
