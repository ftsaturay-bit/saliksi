'use client';

import { useState } from 'react';
import type { VaultSource, CitationFormat } from '@/lib/writer.types';
import { generateInlineCitation } from '@/lib/groqService';
import { Check, Copy, Lock, RotateCcw } from 'lucide-react';

interface Props {
  /** Everything citable from this folder: Vault sources first, then other saved articles. */
  sources: VaultSource[];
  vaultIds: string[];
  /** Plain text of the document, used to show which sources are already cited. */
  documentText: string;
  citationFormat: CitationFormat;
  onFormatChange: (f: CitationFormat) => void;
  onInsertInlineCitation: (citation: string) => void;
  onInsertBibliography: (entries: string[]) => void;
}

const FORMATS: CitationFormat[] = ['APA', 'MLA', 'Chicago'];

const firstAuthor = (s: VaultSource) => {
  const a = Array.isArray(s.authors) ? s.authors[0] : null;
  if (!a) return 'Unknown author';
  if (typeof a === 'object') return a.lastName || a.firstName || 'Unknown author';
  return String(a).split(',')[0]?.trim() || 'Unknown author';
};

export default function CitationsPanel({
  sources,
  vaultIds,
  documentText,
  citationFormat,
  onFormatChange,
  onInsertInlineCitation,
  onInsertBibliography,
}: Props) {
  const [bibliography, setBibliography] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  // A source counts as cited when its in-text citation is in the document, so Undo keeps this honest.
  const text = documentText.replace(/\s+/g, ' ');
  const isCited = (s: VaultSource) => text.includes(generateInlineCitation(s, citationFormat).replace(/\s+/g, ' '));
  const cited = sources.filter(isCited);

  const generate = async () => {
    const list = cited.length ? cited : sources;
    if (!list.length) return;
    setGenerating(true);
    setError('');
    try {
      const res = await fetch('/api/bibliography', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sources: list, format: citationFormat }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setBibliography((data.entries as string[]).filter(Boolean));
      setCopied(false);
    } catch {
      setError('Couldn’t build the reference list just now. Check your connection, then try again.');
    } finally {
      setGenerating(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(bibliography.join('\n\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Couldn’t copy. Select the references and copy them by hand.');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[#2b090d]/10 px-4 py-3">
        <div role="radiogroup" aria-label="Citation style" className="inline-flex rounded-lg bg-[#2b090d]/5 p-0.5">
          {FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={citationFormat === f}
              onClick={() => { onFormatChange(f); setBibliography([]); }}
              className={`h-8 rounded-md px-3 text-[12px] font-semibold transition-colors ${citationFormat === f ? 'bg-white text-[#521118] shadow-sm' : 'text-[#2b090d]/70 hover:text-[#2b090d]'}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {sources.length === 0 ? (
          <div className="px-2 pt-8 text-center">
            <p className="font-serif text-[16px] font-bold text-[#2b090d]">No sources in this folder yet</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#2b090d]/70">
              Save articles to this folder from Search, or add them to its Vault in the Library, to cite them here.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-[12px] leading-relaxed text-[#2b090d]/70">
              Place your cursor in the draft, then choose <strong className="font-semibold">Cite</strong> to add an in-text citation there.
            </p>
            <ul className="flex flex-col gap-2">
              {sources.map((s) => {
                const done = isCited(s);
                const inVault = vaultIds.includes(s.id);
                return (
                  <li key={s.id || s.title} className={`rounded-xl border bg-white p-3 ${done ? 'border-[#521118]/30' : 'border-[#2b090d]/10'}`}>
                    <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-[#2b090d]">{s.title || 'Untitled'}</p>
                    <p className="mt-1 text-[12px] text-[#2b090d]/70">
                      {firstAuthor(s)} · {s.year || 'n.d.'}{s.journal ? ` · ${s.journal}` : ''}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      {inVault && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#521118]/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-[#521118]">
                          <Lock size={11} aria-hidden="true" /> Vault
                        </span>
                      )}
                      {done && (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#521118]">
                          <Check size={13} aria-hidden="true" /> Cited
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onInsertInlineCitation(generateInlineCitation(s, citationFormat))}
                        aria-label={`Cite “${s.title}”`}
                        className="ml-auto h-8 rounded-lg bg-[#521118] px-3 text-[12px] font-semibold text-white hover:bg-[#2b090d]"
                      >
                        Cite
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <section aria-labelledby="refs-heading" className="mt-6 border-t border-[#2b090d]/10 pt-4">
              <h3 id="refs-heading" className="font-serif text-[15px] font-bold text-[#2b090d]">Reference list</h3>
              <p className="mt-1 text-[12px] leading-relaxed text-[#2b090d]/70">
                {cited.length
                  ? `Built from the ${cited.length} source${cited.length === 1 ? '' : 's'} cited in your draft, in ${citationFormat}.`
                  : `Nothing cited yet, so it will list every source above, in ${citationFormat}.`}
              </p>

              {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-800">{error}</p>}

              {bibliography.length === 0 ? (
                <button
                  type="button"
                  onClick={generate}
                  disabled={generating}
                  className="mt-3 h-10 w-full rounded-xl border border-[#521118]/25 text-[13px] font-semibold text-[#521118] hover:bg-[#521118]/5 disabled:opacity-50"
                >
                  {generating ? 'Building reference list…' : 'Build reference list'}
                </button>
              ) : (
                <>
                  <ol className="mt-3 flex flex-col gap-2">
                    {bibliography.map((entry, i) => (
                      <li key={i} className="rounded-lg bg-white px-3 py-2 pl-7 -indent-4 text-[12px] leading-relaxed text-[#2b090d]/85 ring-1 ring-[#2b090d]/10">{entry}</li>
                    ))}
                  </ol>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => onInsertBibliography(bibliography)} className="h-9 flex-1 rounded-lg bg-[#521118] text-[13px] font-semibold text-white hover:bg-[#2b090d]">
                      Insert at cursor
                    </button>
                    <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#2b090d]/15 px-3 text-[13px] font-semibold text-[#2b090d]/80 hover:bg-[#2b090d]/5">
                      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button type="button" onClick={generate} disabled={generating} aria-label="Rebuild reference list" title="Rebuild" className="grid size-9 place-items-center rounded-lg border border-[#2b090d]/15 text-[#2b090d]/75 hover:bg-[#2b090d]/5 disabled:opacity-50">
                      <RotateCcw size={14} aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
