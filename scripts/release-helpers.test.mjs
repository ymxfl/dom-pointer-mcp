import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmod,
  cp,
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildChangesetContent,
  createChangesetSlug,
  parseReleaseArguments,
} from './release-helpers.mjs';

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const packageFrontmatter = Object.freeze({
  server: '@dom-pointer-mcp/server',
  extension: '@dom-pointer-mcp/chrome-extension',
});

async function writeExecutable(filePath, content) {
  await writeFile(filePath, content);
  await chmod(filePath, 0o755);
}

async function createReleaseFixture() {
  const repositoryPath = await mkdtemp(path.join(os.tmpdir(), 'dom-pointer-release-'));
  const scriptsPath = path.join(repositoryPath, 'scripts');
  const binPath = path.join(repositoryPath, 'bin');
  await mkdir(path.join(repositoryPath, '.changeset'), { recursive: true });
  await mkdir(binPath, { recursive: true });
  await cp(scriptsDirectory, scriptsPath, { recursive: true });
  const initialized = spawnSync('git', ['init', '--quiet'], {
    cwd: repositoryPath,
    encoding: 'utf8',
  });
  assert.equal(initialized.status, 0, initialized.stderr);
  await writeExecutable(path.join(binPath, 'pnpm'), '#!/usr/bin/env bash\nexit 0\n');
  await writeExecutable(path.join(binPath, 'git'), `#!/usr/bin/env bash
case "$1" in
  status|add|commit|push) exit 0 ;;
  rev-parse) printf '%s\\n' feature ;;
  *) exit 1 ;;
esac
`);
  return Object.freeze({ repositoryPath, binPath });
}

function executeNoninteractiveRelease(fixture, packageName) {
  return spawnSync(
    'bash',
    [
      'scripts/release.sh',
      '--package', packageName,
      '--type', 'patch',
      '--summary', `${packageName} fixture`,
    ],
    {
      cwd: fixture.repositoryPath,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${fixture.binPath}${path.delimiter}${process.env.PATH ?? ''}`,
      },
    },
  );
}

test('builds a server changeset when no package is supplied', () => {
  // Given
  const argumentsList = ['--type', 'patch', '--summary', 'Fix server release behavior'];

  // When
  const release = parseReleaseArguments(argumentsList);
  const changeset = buildChangesetContent(release);

  // Then
  assert.equal(release.packageName, 'server');
  assert.equal(changeset, '---\n"@dom-pointer-mcp/server": patch\n---\n\nFix server release behavior\n');
});

test('builds an extension changeset when extension is selected', () => {
  // Given
  const argumentsList = [
    '--package', 'extension', '--type', 'minor', '--summary', 'Add extension release behavior',
  ];

  // When
  const release = parseReleaseArguments(argumentsList);
  const changeset = buildChangesetContent(release);

  // Then
  assert.equal(release.packageName, 'extension');
  assert.equal(changeset, '---\n"@dom-pointer-mcp/chrome-extension": minor\n---\n\nAdd extension release behavior\n');
});

test('rejects an unknown package before release preparation', () => {
  // Given
  const argumentsList = ['--package', 'shared', '--type', 'patch', '--summary', 'Invalid release'];

  // When / Then
  assert.throws(
    () => parseReleaseArguments(argumentsList),
    /--package must be server \| extension/u,
  );
});

test('creates a cryptographically generated changeset slug with the expected shape', () => {
  // Given

  // When
  const slug = createChangesetSlug();

  // Then
  assert.match(slug, /^release-[a-z0-9]{8}$/u);
});

test('reaches changeset generation in isolated repositories for each package', async (context) => {
  for (const packageName of Object.keys(packageFrontmatter)) {
    await context.test(packageName, async () => {
      // Given
      const fixture = await createReleaseFixture();
      try {
        // When
        const result = executeNoninteractiveRelease(fixture, packageName);

        // Then
        assert.equal(result.status, 0, result.stderr);
        const changesetFiles = await readdir(path.join(fixture.repositoryPath, '.changeset'));
        assert.equal(changesetFiles.length, 1);
        assert.match(changesetFiles[0], /^release-[a-z0-9]{8}\.md$/u);
        const changeset = await readFile(
          path.join(fixture.repositoryPath, '.changeset', changesetFiles[0]),
          'utf8',
        );
        assert.equal(
          changeset,
          `---\n"${packageFrontmatter[packageName]}": patch\n---\n\n${packageName} fixture\n`,
        );
      } finally {
        await rm(fixture.repositoryPath, { recursive: true, force: true });
      }
    });
  }
});
