// ReviewDesk — browse recorded excerpts and keep a private, resumable decision list.
'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import {
  hasGap, MAX_NOTE, ReviewError, serializeWorksheet,
  type ReviewRow, type ReviewStatus, type Worksheet,
} from '@/lib/review/worksheet';
import { reviewCopy } from './copy';

export const buttonStyle = 'cursor-pointer rounded-lg border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
const inputStyle = 'min-w-0 w-full rounded-lg border bg-card px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring';
const statuses = ['pending', 'followUp', 'checked'] as const;
const filters = ['all', 'gaps', ...statuses] as const;
type Filter = typeof filters[number];
const categories = { 'market-sizer': 'market', 'competitor-analyst': 'competitor', 'pain-detective': 'pain' } as const;
type Copy = ReturnType<typeof reviewCopy>;

function displayTitle(row: ReviewRow, locale: string) {
  if (row.agent !== 'market-sizer' || locale !== 'zh-CN') return row.title;
  return row.title.replace(/ users\b/g, ' 人').replace(/ businesses\b/g, ' 家企业').replace(/Growth /g, '增长率 ');
}

function reason(row: ReviewRow, copy: Copy) {
  if (!row.references) return copy.unknown;
  if (!row.references.length) return copy.uncited;
  return row.references.filter(ref => ref.status !== 'recorded')
    .map(ref => ref.id + ' — ' + copy[ref.status]).join('\n');
}

function taskList(sheet: Worksheet, copy: Copy) {
  return [copy.tasksTitle, sheet.query, sheet.illustrative && copy.mock, copy.scope,
    ...sheet.rows.filter(row => row.status !== 'checked').map(row => [
      '[' + copy[row.status] + '] ' + row.title, row.agent + row.path, row.detail,
      reason(row, copy), row.note,
    ].filter(Boolean).join('\n')),
  ].filter(Boolean).join('\n\n');
}

function download(content: string, json: boolean) {
  const blob = new Blob([content], { type: json ? 'application/json' : 'text/plain;charset=utf-8' });
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    anchor.href = url;
    anchor.download = json ? 'launchlens-review.json' : 'launchlens-tasks.txt';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function matches(row: ReviewRow, filter: Filter, search: string) {
  if (filter === 'gaps' ? !hasGap(row) : filter !== 'all' && filter !== row.status) return false;
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return [row.title, row.detail, row.note, row.path, row.agent,
    ...row.references?.flatMap(ref => [ref.id, ref.title, ref.snippet, ref.url ?? '']) ?? [],
  ].some(field => field.toLowerCase().includes(query));
}

function Sources({ row, copy }: { row: ReviewRow; copy: Copy }) {
  return (
    <section aria-label={copy.source} className="space-y-4">
      {!row.references?.length && <p className="rounded-lg bg-muted p-4">{reason(row, copy)}</p>}
      {row.references?.map(ref => (
        <div key={ref.id} className="space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{ref.id}</code>
            {(ref.title || ref.url) && <strong>{ref.title || copy.unnamed}</strong>}
            {ref.url && <a className="underline underline-offset-4" target="_blank"
              rel="noreferrer noopener" href={ref.url}>{new URL(ref.url).hostname} ↗</a>}
          </div>
          {ref.status === 'recorded'
            ? <blockquote className="whitespace-pre-wrap border-l-[3px] bg-muted px-4 py-3 text-base leading-7">{ref.snippet}</blockquote>
            : <p className="text-sm">{copy[ref.status]}</p>}
        </div>
      ))}
    </section>
  );
}

/** The parent keys this view to the loaded report, preserving progress across modal toggles. */
export function ReviewDesk({ initial, onDirty }: { initial: Worksheet; onDirty?: (dirty: boolean) => void }) {
  const { locale } = useLocale();
  const copy = reviewCopy(locale);
  const [edited, setSheet] = useState<Worksheet>();
  const sheet = edited ?? initial;
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<'saved' | 'downloaded' | 'large' | 'failed'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const visible = sheet.rows.filter(row => matches(row, filter, search));
  const current = visible.find(row => row.path === selected) ?? visible[0];
  const checked = sheet.rows.filter(row => row.status === 'checked').length;
  const gaps = sheet.rows.filter(hasGap).length;
  const position = sheet.rows.indexOf(current);
  const next = [...sheet.rows.slice(position + 1), ...sheet.rows.slice(0, position)]
    .find(row => row.status !== 'checked');

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function reset() {
    setFilter('all');
    setSearch('');
  }

  function edit(patch: Partial<Pick<ReviewRow, 'status' | 'note'>>) {
    const changed = { ...current, ...patch };
    setSheet({ ...sheet, rows: sheet.rows.map(row => row === current ? changed : row) });
    setDirty(true);
    onDirty?.(true);
    setMessage(undefined);
    // Keep focus and the active item stable even when an edit stops matching.
    setSelected(changed.path);
    if (!matches(changed, filter, search)) reset();
  }

  function save(json: boolean) {
    try {
      download(json ? serializeWorksheet(sheet) : taskList(sheet, copy), json);
      if (json) {
        setDirty(false);
        onDirty?.(false);
      }
      setMessage(json ? 'saved' : 'downloaded');
    } catch (error) {
      setMessage(error instanceof ReviewError ? 'large' : 'failed');
    }
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card text-sm leading-6 text-foreground [overflow-wrap:anywhere]">
      <div className="border-b px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="max-w-2xl text-xl font-semibold tracking-tight">{sheet.query}</h2>
          <div className="flex flex-wrap gap-2">
            <button className={buttonStyle} disabled={checked === sheet.rows.length} onClick={() => save(false)}>{copy.tasks}</button>
            <button className="cursor-pointer rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:ring-2 focus-visible:ring-ring" onClick={() => save(true)}>{copy.save}</button>
          </div>
        </div>
        <p className="mt-2 text-slate-600">{sheet.illustrative && <strong className="mr-2 text-foreground">{copy.mock}</strong>}{copy.scope}</p>
        <p className="text-slate-600">{copy.privacy}</p>
        <p role="status" className="font-medium">{dirty && copy.changed} {message && copy[message]}</p>
      </div>
      <div className="grid min-w-0 md:grid-cols-[minmax(16rem,32%)_1fr]">
        <div className="min-w-0 border-b p-4 md:border-r md:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-x-3 pb-1.5 font-medium" aria-live="polite">
            <span>{checked}/{sheet.rows.length} {copy.progress}</span>
            <span>{copy.gaps} ({gaps})</span>
          </div>
          <progress className="mb-2 h-1.5 w-full accent-indigo-600" aria-label={copy.progress} max={sheet.rows.length} value={checked} />
          <div className="space-y-2">
            <input className={inputStyle} type="search" value={search} placeholder={copy.search}
              autoComplete="off" aria-label={copy.search} onChange={e => setSearch(e.target.value)} />
            <select className={inputStyle} aria-label={copy.filter} value={filter}
              onChange={e => setFilter(e.target.value as Filter)}>
              {filters.map(value => <option key={value} value={value}>{copy[value]} ({sheet.rows.filter(row => matches(row, value, '')).length})</option>)}
            </select>
            <p className="sr-only" role="status">{copy.results} {visible.length}</p>
            {current && <select className={inputStyle + ' md:hidden'} aria-label={copy.select} value={current.path}
              onChange={e => setSelected(e.target.value)}>
              {visible.map(row => <option key={row.path} value={row.path}>{copy[row.status]} — {displayTitle(row, locale)}</option>)}
            </select>}
          </div>
          <ul aria-label={copy.results} className="mt-3 hidden max-h-[32rem] space-y-1 overflow-y-auto p-1 md:block">
            {visible.map(row => (
              <li key={row.path}>
                <button className="w-full cursor-pointer rounded-lg border-l-[3px] border-transparent p-3 text-left hover:bg-muted aria-current:bg-muted"
                  aria-current={current === row ? 'true' : undefined} onClick={() => setSelected(row.path)}>
                  <span className="block text-xs text-slate-600">{copy[categories[row.agent]]} / {copy[row.status]}</span>
                  <span className="my-1 line-clamp-2 font-medium">{displayTitle(row, locale)}</span>
                  {hasGap(row) && <span className="inline-block rounded bg-amber-100 px-1.5 text-xs font-medium leading-5 text-amber-950">{copy.gaps}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
        {current ? <article className="min-w-0 space-y-5 p-4 sm:p-6">
          <div>
            <p className="text-sm text-slate-600">{copy[categories[current.agent]]} <code className="ml-1 text-xs">{current.path}</code></p>
            <h3 ref={heading} tabIndex={-1} className="my-1 scroll-mt-5 text-xl leading-7 font-semibold">{displayTitle(current, locale)}</h3>
            {current.detail && <p>{current.detail}</p>}
          </div>
          <Sources row={current} copy={copy} />
          <div className="space-y-3 border-t pt-4">
            <label className="block font-medium">{copy.note}
              <textarea className={inputStyle + ' mt-1 block font-normal'} rows={3} maxLength={MAX_NOTE}
                autoComplete="off" spellCheck={false} value={current.note} onChange={event => edit({ note: event.target.value })} />
            </label>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="font-medium">{copy.decision}
                <select className={inputStyle + ' mt-1 block font-normal'} value={current.status}
                  onChange={event => edit({ status: event.target.value as ReviewStatus })}>
                  {statuses.map(status => <option key={status} value={status}>{copy[status]}</option>)}
                </select>
              </label>
              {next && <button className={buttonStyle} onClick={() => {
                reset();
                setSelected(next.path);
                heading.current?.focus();
              }}>{copy.next}</button>}
              {checked === sheet.rows.length && <p role="status">{copy.noTasks}</p>}
            </div>
          </div>
        </article> : <div className="space-y-2 p-6"><p>{copy.none}</p>
          <button className={buttonStyle} onClick={reset}>{copy.clear}</button>
        </div>}
      </div>
    </div>
  );
}
