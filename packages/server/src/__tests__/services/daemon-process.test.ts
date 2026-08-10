import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  resolveDaemonScript,
  rotateDaemonLog,
} from '../../services/daemon-process';

describe('daemon process resources', () => {
  it('resolves packaged and monorepo daemon layouts', async () => {
    // Given
    const existing = new Set([
      path.join('/package/dist', 'daemon.cjs'),
      path.join('/repo/packages/server/dist', 'daemon.cjs'),
    ]);

    // When
    const packaged = await resolveDaemonScript('/package/dist', async (candidate) => (
      existing.has(candidate)
    ));
    const development = await resolveDaemonScript(
      '/repo/packages/server/src/services',
      async (candidate) => existing.has(candidate),
    );

    // Then
    expect(packaged).toBe(path.join('/package/dist', 'daemon.cjs'));
    expect(development).toBe(path.join('/repo/packages/server/dist', 'daemon.cjs'));
  });

  it('rotates three append-only backups at the size boundary', async () => {
    // Given
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'daemon-log-'));
    const logPath = path.join(directory, 'daemon.log');
    await fs.writeFile(logPath, 'current');
    await fs.writeFile(`${logPath}.1`, 'first');
    await fs.writeFile(`${logPath}.2`, 'second');
    await fs.writeFile(`${logPath}.3`, 'third');

    // When
    await rotateDaemonLog(logPath, 7, 3);

    // Then
    await expect(fs.readFile(`${logPath}.1`, 'utf8')).resolves.toBe('current');
    await expect(fs.readFile(`${logPath}.2`, 'utf8')).resolves.toBe('first');
    await expect(fs.readFile(`${logPath}.3`, 'utf8')).resolves.toBe('second');
    await expect(fs.stat(logPath)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
