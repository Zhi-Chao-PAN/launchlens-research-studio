// ReviewPage — inspect reports and resume worksheets without uploading files.
'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { ReviewDesk, buttonStyle } from '@/components/review/ReviewDesk';
import { reviewCopy } from '@/components/review/copy';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import { sampleWorksheet } from '@/lib/review/example';
import { MAX_FILE_BYTES, readWorksheet, ReviewError } from '@/lib/review/worksheet';

export default function ReviewPage() {
  const { locale } = useLocale();
  const copy = reviewCopy(locale);
  const [loaded, setLoaded] = useState<{ sheet: ReturnType<typeof readWorksheet>; key: number }>();
  const [error, setError] = useState<ReviewError['reason']>();
  const [reading, setReading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const example = sampleWorksheet(locale === 'zh-CN');

  async function open(file?: File) {
    setError(undefined);
    setReading(true);
    try {
      if (file && file.size > MAX_FILE_BYTES) throw new ReviewError('large');
      const sheet = file ? readWorksheet(JSON.parse(await file.text())) : example;
      if (dirty && !window.confirm(copy.replace)) return;
      setLoaded({ sheet, key: (loaded?.key ?? 0) + 1 });
      setDirty(false);
    } catch (cause) {
      setError(cause instanceof ReviewError ? cause.reason : 'unsupported');
    } finally {
      setReading(false);
    }
  }

  return (
    <main id="main-content" className="review-workspace mx-auto w-full max-w-6xl px-4 pb-12 text-foreground sm:px-8">
      <nav className="flex flex-wrap items-center justify-between gap-2 border-b py-4">
        <Link href="/" prefetch={false} onNavigate={event => {
          if (dirty && !window.confirm(copy.replace)) event.preventDefault();
        }} className="text-sm font-medium hover:underline">← {copy.back}</Link>
        <div className="flex items-center gap-3"><LanguageSwitcher /><ThemeToggle /></div>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4 py-6">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight">{copy.heading}</h1>
          <p className="mt-2">{copy.guide}</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">{copy.local}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" ref={input} hidden aria-label={copy.open} accept=".json,application/json"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void open(file);
            }} />
          <button disabled={reading} className={buttonStyle} onClick={() => input.current?.click()}>
            {reading ? copy.loading : copy.open}
          </button>
          {loaded ? <button disabled={reading} className={buttonStyle} onClick={() => open()}>{copy.sample}</button>
            : <span className="text-sm font-medium">{copy.sampleLabel}</span>}
        </div>
      </div>
      {error && <p role="alert" className="mb-4 rounded-lg bg-amber-100 p-3 text-sm text-amber-950">{copy[error]}</p>}
      <fieldset className="min-w-0" disabled={reading}>
        <ReviewDesk key={loaded?.key ?? 'sample'} initial={loaded?.sheet ?? example} onDirty={setDirty} />
      </fieldset>
    </main>
  );
}
