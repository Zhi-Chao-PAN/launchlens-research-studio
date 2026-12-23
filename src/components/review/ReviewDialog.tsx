// ReviewDialog — keep a report open while reviewing a snapshot in the same tab.
'use client';

import { useRef, useState } from 'react';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import { readWorksheet, ReviewError, type Worksheet } from '@/lib/review/worksheet';
import { ReviewDesk, buttonStyle } from './ReviewDesk';
import { reviewCopy } from './copy';

/** Only project the report on demand. Keep the mounted review when closed. */
export function ReviewDialog({ report }: { report: () => unknown }) {
  const { locale } = useLocale();
  const copy = reviewCopy(locale);
  const dialog = useRef<HTMLDialogElement>(null);
  const [sheet, setSheet] = useState<Worksheet>();
  const [error, setError] = useState<ReviewError['reason']>();
  return (
    <div className="mb-3 print:hidden">
      <button className={buttonStyle} aria-haspopup="dialog" onClick={() => {
        try {
          if (!sheet) setSheet(readWorksheet(report()));
          setError(undefined);
          dialog.current?.showModal();
        } catch (cause) {
          setError(cause instanceof ReviewError ? cause.reason : 'unsupported');
        }
      }}>{copy.heading}</button>
      {error && <p role="alert" className="mt-2 text-sm">{copy[error]}</p>}
      <dialog ref={dialog} aria-label={copy.heading} onKeyDown={event => event.stopPropagation()}
        className="review-workspace m-auto max-h-[94dvh] w-[96vw] max-w-6xl rounded-xl bg-background p-3 text-foreground shadow-xl backdrop:bg-black/50 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{copy.heading}</h2>
          <button className={buttonStyle} onClick={() => dialog.current?.close()}>{copy.close}</button>
        </div>
        {sheet && <ReviewDesk initial={sheet} />}
      </dialog>
    </div>
  );
}
