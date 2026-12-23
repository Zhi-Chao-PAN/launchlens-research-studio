// Worksheet — project local reports into a bounded, portable human review.
import type { SourceCitation } from '@/lib/schema/research-schema';
import { createReferenceResolver, type ItemReference } from '@/lib/export/citation-index';
import { parseSafeExternalUrl } from '@/lib/security/safe-external-url';

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_NOTE = 1000;
const AGENTS = ['market-sizer', 'competitor-analyst', 'pain-detective'] as const;
type Agent = typeof AGENTS[number];
type Source = Pick<SourceCitation, 'id' | 'title' | 'url' | 'snippet'>;
type Reference = Source & { status: ItemReference['status'] };
export type ReviewStatus = 'pending' | 'followUp' | 'checked';

/** A human decision applies only to the values and passages in this snapshot. */
export interface ReviewRow {
  agent: Agent;
  path: string;
  title: string;
  detail: string;
  references: Reference[] | null;
  status: ReviewStatus;
  note: string;
}

/** Explicit allowlist. Session IDs, personal notes and raw agent output stay out. */
export interface Worksheet {
  source: 'launchlens-review';
  version: 1;
  query: string;
  illustrative: boolean;
  rows: ReviewRow[];
}

export class ReviewError extends Error {
  constructor(readonly reason: 'unsupported' | 'empty' | 'large') {
    super(reason);
  }
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new ReviewError('unsupported');
}

function record(input: unknown): Record<string, unknown> {
  check(input && typeof input === 'object' && !Array.isArray(input));
  return input as Record<string, unknown>;
}

function text(value: unknown, limit = 4096): string {
  check(typeof value === 'string');
  if (value.length > limit) throw new ReviewError('large');
  return value;
}

function list(input: unknown, limit: number): unknown[] {
  check(Array.isArray(input));
  if (input.length > limit) throw new ReviewError('large');
  return input;
}

function readSource(input: unknown): Source {
  const source = record(input);
  const id = text(source.id, 256);
  check(id.trim());
  return {
    id, title: text(source.title ?? ''), snippet: text(source.snippet ?? '', 16000),
    url: source.url == null ? undefined : text(source.url),
  };
}

function safeSource(source: Source): Source {
  const url = parseSafeExternalUrl(source.url);
  if (url && source.url) url.hash = new URL(source.url).hash;
  return { ...source, url: url?.href };
}

function references(resolve: ReturnType<typeof createReferenceResolver>, catalog: Source[], ids: unknown): ReviewRow['references'] {
  if (ids == null) return null;
  const unique = new Set(list(ids, 32).map(id => text(id, 256)));
  for (const id of unique) check(id.trim());
  // Resolve before cleaning URLs. Removing tracking parameters or rejecting
  // private links must never turn conflicting citations into a single match.
  return [...unique].map(resolve).map(({ citationId, status }) => {
    const source = status === 'recorded' || status === 'missing_excerpt'
      ? catalog.find(entry => entry.id === citationId) : undefined;
    return { ...safeSource(source ?? { id: citationId, title: '', snippet: '' }), status };
  });
}

function marketValues(row: Record<string, unknown>): string {
  const unit = row.unit === 'revenue' ? row.currency : row.unit;
  const values: string[] = [];
  for (const field of ['tam', 'sam', 'som', 'growthRate']) {
    if (row[field] == null) continue;
    const amount = row[field];
    check(typeof amount === 'number' && Number.isFinite(amount));
    const formatted = Number.isSafeInteger(amount) ? amount.toLocaleString('en-US') : String(amount);
    values.push(field === 'growthRate' ? 'Growth ' + formatted + '%' :
      field.toUpperCase() + ' ' + formatted + (unit ? ' ' + text(unit, 32) : ''));
  }
  check(values.length);
  return values.join('   /   ');
}

function project(agent: Agent, input: unknown): ReviewRow[] {
  const output = record(input);
  check(output.agent === agent);
  const catalog = list(output.citations ?? [], 512).map(readSource);
  const resolve = createReferenceResolver(agent, catalog);
  const group = agent === 'market-sizer' ? 'marketSize' :
    agent === 'competitor-analyst' ? 'competitors' : 'painPoints';
  const market = group === 'marketSize';
  const rows = market ? [output[group]] : list(output[group], 100);
  return rows.map((value, index) => {
    const row = record(value);
    const title = market ? marketValues(row) : text(group === 'competitors' ? row.name : row.pain);
    check(title.trim());
    const detail = group === 'competitors' ? text(row.differentiation || row.tagline || '') : '';
    return {
      agent, path: '/' + group + (market ? '' : '/' + index), title, detail,
      references: references(resolve, catalog, market ? row.sources : row.citations),
      status: 'pending', note: '',
    };
  });
}

function restoreRow(input: unknown): ReviewRow {
  const row = record(input);
  const { agent, status } = row;
  check(agent === 'market-sizer' || agent === 'competitor-analyst' || agent === 'pain-detective');
  check(status === 'checked' || status === 'pending' || status === 'followUp');
  const path = text(row.path, 40);
  check(agent === 'market-sizer' ? path === '/marketSize' :
    agent === 'competitor-analyst' ? /^\/competitors\/\d+$/.test(path) : /^\/painPoints\/\d+$/.test(path));
  const title = text(row.title);
  check(title.trim());
  const refs = row.references === null ? null : list(row.references, 32).map((entry): Reference => {
    const source = safeSource(readSource(entry));
    const state = record(entry).status;
    check(state === 'recorded' || state === 'ambiguous' || state === 'unresolved' || state === 'missing_excerpt');
    check((state === 'recorded') === Boolean(source.snippet.trim()));
    check((state !== 'unresolved' && state !== 'ambiguous') || (!source.title && !source.url));
    return { ...source, status: state };
  });
  if (refs) check(new Set(refs.map(ref => ref.id)).size === refs.length);
  return { agent, path, title, detail: text(row.detail), references: refs, status, note: text(row.note, MAX_NOTE) };
}

/** Read saved values only. Never trust an imported citation index, URL or review as a verdict. */
export function readWorksheet(input: unknown): Worksheet {
  const doc = record(input);
  const base = { source: 'launchlens-review', version: 1 } as const;
  if (doc.source === base.source) {
    check(doc.version === 1 && typeof doc.illustrative === 'boolean');
    const rows = list(doc.rows, 201).map(restoreRow);
    check(rows.length && new Set(rows.map(row => row.path)).size === rows.length);
    return { ...base, query: text(doc.query, 16000), illustrative: doc.illustrative, rows };
  }

  const studio = doc.source === 'launchlens-research-studio';
  if (studio) check(['1.0.0', '1.1.0', '1.2.0'].includes(text(doc.schemaVersion)));
  else check(record(doc.historyExport).version === 1);
  if (!studio && doc.dossier == null) throw new ReviewError('empty');
  const archive = studio ? doc : record(doc.dossier);
  if (!studio) check(archive.version === 1);
  const session = studio ? record(doc.session) : doc;
  const outputs = record(studio ? doc.outputs : archive.agents);
  const provenance = record(record(archive.validation ?? {}).provenance ?? {});
  const degraded = (value: unknown) => Array.isArray(value) && value.length > 0;
  let illustrative = doc.provider === 'mock' || archive.degraded === true ||
    degraded(provenance.mockAgents) || degraded(provenance.degradedAgents);
  const rows: ReviewRow[] = [];
  for (const agent of AGENTS) {
    if (outputs[agent] == null) continue;
    const entry = record(outputs[agent]);
    const state = studio ? record(record(session.agentStatuses ?? {})[agent] ?? {}) : entry;
    illustrative ||= state.degraded === true || state.resolvedProviderId === 'mock';
    const output = studio ? entry : entry.output;
    if (output != null) rows.push(...project(agent, output));
  }
  if (!rows.length) throw new ReviewError('empty');
  const result = { ...base, query: text(session.query, 16000), illustrative, rows };
  // Bound expansion from repeated passages before allocating the whole file.
  const encoder = new TextEncoder();
  let remaining = MAX_FILE_BYTES - encoder.encode(JSON.stringify({ ...result, rows: [] })).length;
  for (const row of rows) {
    remaining -= encoder.encode(JSON.stringify(row)).length + 1;
    if (remaining < 0) throw new ReviewError('large');
  }
  return result;
}

/** Files above the reader limit must never be offered as resumable downloads. */
export function serializeWorksheet(document: Worksheet): string {
  const serialized = JSON.stringify(document);
  if (new TextEncoder().encode(serialized).length > MAX_FILE_BYTES) throw new ReviewError('large');
  return serialized;
}

/** Missing or uncertain references stay gaps regardless of human review status. */
export function hasGap(row: ReviewRow): boolean {
  return !row.references?.length || row.references.some(ref => ref.status !== 'recorded');
}
