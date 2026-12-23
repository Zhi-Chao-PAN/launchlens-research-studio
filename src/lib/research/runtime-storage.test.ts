// Runtime storage — the runtime data directory remains usable outside the build.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

it('persists and reloads an isolated share after a module restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-storage-'));
  const storage = join(root, 'isolated');
  try {
    vi.stubEnv('LAUNCHLENS_STORAGE_DIR', storage);
    vi.resetModules();
    const { createShareToken } = await import('./share-tokens');
    const share = createShareToken('offline-fixture', { maxViews: 3 });
    const saved = JSON.parse(readFileSync(join(storage, 'share-tokens.json'), 'utf8'));
    expect(saved).toEqual([share]);
    vi.resetModules();
    const { getShareToken } = await import('./share-tokens');
    expect(getShareToken(share.token)).toEqual(share);
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
    rmSync(root, { recursive: true, force: true });
  }
});

it('reads schedules from runtime storage after the in-memory store resets', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-schedules-'));
  vi.stubEnv('LAUNCHLENS_STORAGE_DIR', root);
  vi.resetModules();
  const scheduler = await import('./scheduler');
  try {
    const schedule = scheduler.createSchedule({ name: 'Fixture', query: 'Tool library', interval: 'weekly' });
    scheduler._resetScheduler();
    expect(scheduler.listSchedules()).toEqual([schedule]);
  } finally {
    scheduler._resetScheduler();
    vi.unstubAllEnvs();
    vi.resetModules();
    rmSync(root, { recursive: true, force: true });
  }
});
