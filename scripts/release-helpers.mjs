import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const releasePackages = Object.freeze({
  server: '@dom-pointer-mcp/server',
  extension: '@dom-pointer-mcp/chrome-extension',
});
const bumpTypes = new Set(['patch', 'minor', 'major']);
const slugAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function createChangesetSlug() {
  let suffix = '';
  while (suffix.length < 8) {
    for (const byte of randomBytes(12)) {
      if (byte < 252) suffix += slugAlphabet[byte % slugAlphabet.length];
      if (suffix.length === 8) break;
    }
  }
  return `release-${suffix}`;
}

function optionValue(argumentsList, index, option) {
  const value = argumentsList[index + 1];
  if (value === undefined) throw new Error(`${option} requires a value`);
  return value;
}

function releasePackage(packageName) {
  const packageNameForChangeset = releasePackages[packageName];
  if (packageNameForChangeset === undefined) {
    throw new Error(`--package must be server | extension (got: ${packageName})`);
  }
  return packageNameForChangeset;
}

export function parseReleaseArguments(argumentsList) {
  let packageName = 'server';
  let bumpType = '';
  let summary = '';

  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    switch (argument) {
      case '--package':
        packageName = optionValue(argumentsList, index, argument);
        releasePackage(packageName);
        index += 1;
        break;
      case '--type':
        bumpType = optionValue(argumentsList, index, argument);
        index += 1;
        break;
      case '--summary':
        summary = optionValue(argumentsList, index, argument);
        index += 1;
        break;
      default:
        throw new Error(`Unknown arg: ${argument}`);
    }
  }

  if (bumpType !== '' || summary !== '') {
    if (bumpType === '') throw new Error('--summary requires --type');
    if (summary === '') throw new Error('--type requires --summary');
    if (!bumpTypes.has(bumpType)) {
      throw new Error(`--type must be patch | minor | major (got: ${bumpType})`);
    }
  }

  return Object.freeze({
    packageName,
    bumpType,
    summary,
  });
}

export function buildChangesetContent(release) {
  const packageName = releasePackage(release.packageName);
  if (!bumpTypes.has(release.bumpType)) {
    throw new Error(`--type must be patch | minor | major (got: ${release.bumpType})`);
  }
  if (release.summary === '') throw new Error('--type requires --summary');
  return `---\n"${packageName}": ${release.bumpType}\n---\n\n${release.summary}\n`;
}

function main() {
  const [command, ...argumentsList] = process.argv.slice(2);
  if (command === 'slug') {
    process.stdout.write(`${createChangesetSlug()}\n`);
    return;
  }
  if (command !== 'changeset') throw new Error('Expected changeset or slug command');
  const release = parseReleaseArguments(argumentsList);
  process.stdout.write(buildChangesetContent(release));
}

if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) main();
