// Worksheet tests — keep saved links and decisions separate from verified facts.
import { expect, it } from 'vitest';
import { buildResearchExport } from '@/lib/export/json-formatter';
import { buildHistoricalJsonExport } from '@/lib/export/history-json';
import { researchRunFromSession } from '@/lib/research/run-store';
import { passageFixture } from '@/test/citation-passages.fixture';
import { sampleWorksheet } from './example';
import { hasGap, MAX_NOTE, readWorksheet, serializeWorksheet } from './worksheet';

it('rebuilds per-agent links from both export surfaces and discards unrelated fields', () => {
  const { session, inventory, feedback } = passageFixture();
  const json = buildResearchExport(session);
  const archive = buildHistoricalJsonExport(researchRunFromSession(session), null);
  for (const report of [archive, json, { ...json, schemaVersion: '1.0.0' }, { ...json, schemaVersion: '1.1.0' }]) {
    const sheet = readWorksheet({ ...report, notes: { personalNote: 'private note' }, citationIndex: { items: [] } });
    expect(sheet.rows[0].references?.[0].snippet).toBe(inventory);
    expect(sheet.rows.at(-1)?.references?.[0].snippet).toBe(feedback);
    expect(serializeWorksheet(sheet)).not.toContain('private note');
    expect(serializeWorksheet(sheet)).not.toContain(session.id);
  }
});

it('reports ambiguity before URL cleanup and distinguishes absent and empty lists', () => {
  const sheet = readWorksheet({
    historyExport: { version: 1 }, query: 'Example',
    dossier: { version: 1, agents: { 'pain-detective': { output: {
      agent: 'pain-detective',
      painPoints: [{ pain: 'a' }, { pain: 'b', citations: [] }, { pain: 'c', citations: ['id', 'gone', 'empty', 'bad', 'safe'] }],
      citations: [
        { id: 'id', snippet: 'Conflict', url: 'https://example.org/' },
        { id: 'id', snippet: 'Conflict', url: 'https://example.org/?utm_source=agent' },
        { id: 'empty' }, { id: 'bad', url: 'http://localhost/private', snippet: 'Text' },
        { id: 'safe', url: 'https://example.org/?utm_source=agent#proof', snippet: 'Text' },
      ],
    } } } },
  });
  expect(sheet.rows.map(hasGap)).toEqual([true, true, true]);
  expect(sheet.rows[0].references).toBeNull();
  expect(sheet.rows[1].references).toEqual([]);
  const refs = sheet.rows[2].references!;
  expect(refs.map(ref => ref.status)).toEqual(['ambiguous', 'unresolved', 'missing_excerpt', 'recorded', 'recorded']);
  expect(refs[3].url).toBeUndefined();
  expect(refs[4].url).toBe('https://example.org/#proof');
  expect(serializeWorksheet(sheet)).not.toContain('private');
});

it.each([true, false])('round-trips notes and preserves gaps in the sample (%s)', zh => {
  const sheet = sampleWorksheet(zh);
  expect(sheet.rows[0].title).toContain('2,400');
  sheet.rows[2].status = 'checked';
  sheet.rows[2].note = '周末 interview';
  const restored = readWorksheet(JSON.parse(serializeWorksheet(sheet)));
  expect(restored).toEqual(sheet);
  expect(restored.illustrative).toBe(true);
  expect(restored.rows.filter(hasGap)).toHaveLength(3);
});

it('strips invalid URLs and unknown attributes from worksheets', () => {
  const sheet = sampleWorksheet(false);
  const ref = sheet.rows[0].references![0];
  Object.assign(ref, { url: 'javascript:alert(1)', token: 'private' });
  expect(serializeWorksheet(readWorksheet(sheet))).not.toMatch(/javascript|private/);
});

it('rejects invalid decisions, oversized notes, forged references and duplicate paths', () => {
  const sheet = sampleWorksheet(false);
  const row = sheet.rows[0];
  for (const patch of [
    { status: 'verified' }, { note: 'n'.repeat(MAX_NOTE + 1) }, { path: '/competitors/1' },
    { references: [{ id: 'a', status: 'recorded' }] },
    { references: [row.references![0], row.references![0]] },
  ]) expect(() => readWorksheet({ ...sheet, rows: [{ ...row, ...patch }] })).toThrow();
  expect(() => readWorksheet({ ...sheet, rows: [row, row] })).toThrow();
});

it.each([null, [], {}, { source: 'launchlens-review', version: 2 },
  { source: 'launchlens-research-studio', schemaVersion: '2.0.0' },
  { historyExport: { version: 1 }, dossier: { version: 3 } },
])('rejects unsupported inputs', input => {
  expect(() => readWorksheet(input)).toThrow('unsupported');
});

it('gives actionable errors for summary-only history and excessive content', () => {
  expect(() => readWorksheet({ historyExport: { version: 1 } })).toThrow('empty');
  expect(() => readWorksheet({ ...sampleWorksheet(true), rows: Array(202) })).toThrow('large');
});
