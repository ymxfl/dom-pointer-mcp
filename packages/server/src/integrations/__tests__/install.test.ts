import fs from 'fs/promises';
import os from 'os';
import path from 'path';

import { AGENT_SKILL_TARGETS } from '../agents';
import { installPointedSkills } from '../install';
import {
  POINTED_SKILL_COMMANDS,
  POINTED_SKILL_LANGUAGES,
  buildPointedSkillContent,
} from '../../skills/pointed';

describe('portable pointed Skill installation', () => {
  let homeDirectory: string;

  beforeEach(async () => {
    homeDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'dom-pointer-home-'));
  });

  afterEach(async () => {
    await fs.rm(homeDirectory, { recursive: true, force: true });
  });

  it('installs the same generated Skill at all approved user destinations', async () => {
    // Given an isolated empty home directory
    const expectedContent = buildPointedSkillContent();

    // When portable Skill installation runs twice
    const first = await installPointedSkills({ homeDirectory });
    const second = await installPointedSkills({ homeDirectory });

    // Then all six destinations contain the generated content and remain stable
    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
    expect(first.files).toHaveLength(6);
    await Promise.all(AGENT_SKILL_TARGETS.map(async (target) => {
      const filePath = path.join(homeDirectory, ...target.skillPath);
      await expect(fs.readFile(filePath, 'utf8')).resolves.toBe(expectedContent);
    }));
  });

  it('publishes the complete machine-consumed command and language contract', () => {
    // Given the generated Skill contract
    const content = buildPointedSkillContent();

    // When its structural tokens are inspected
    const invocations = content.match(/dom-pointer pointed [^`\n]+/g) ?? [];
    const modes = [...new Set(invocations.map((invocation) => invocation.split(' ')[2]))];

    // Then every approved mode uses JSON output and both languages are declared
    expect(POINTED_SKILL_LANGUAGES).toEqual(['zh', 'en']);
    expect(POINTED_SKILL_COMMANDS).toEqual(['execute', 'get', 'list', 'use', 'clear']);
    expect(modes).toEqual(POINTED_SKILL_COMMANDS);
    expect(invocations).toHaveLength(
      POINTED_SKILL_COMMANDS.length * POINTED_SKILL_LANGUAGES.length,
    );
    expect(invocations.every((invocation) => invocation.endsWith('--json'))).toBe(true);
  });

  it('installs only explicitly selected agents', async () => {
    // Given an isolated empty home directory

    // When
    const result = await installPointedSkills({ homeDirectory, agents: ['codex', 'opencode'] });

    // Then
    expect(result.files.map((file) => file.agent)).toEqual(['opencode', 'codex']);
  });
});
