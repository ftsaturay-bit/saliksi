'use client';

import { useState, useRef, useEffect } from 'react';
import type { VaultSource, CitationFormat, CopilotMessage } from '@/lib/writer.types';
import { parseEdit } from './editorDom';
import { ArrowUp, Globe, Lock, RotateCcw, Check } from 'lucide-react';

/** What happened when an edit was placed: where the Co-pilot asked, or at the end because its target wasn't found. */
export type ApplyResult = 'placed' | 'appended' | 'failed';

interface Props {
  vaultSources: VaultSource[];
  folderName: string;
  citationFormat: CitationFormat;
  selectedText: string;
  getDocumentText?: () => string;
  onApplyEdit: (text: string) => ApplyResult;
  onInsertCitation: (citation: string) => void;
}

type Message = CopilotMessage & { label?: string; applied?: ApplyResult; prompt?: string };

const QUICK_ACTIONS = [
  { label: 'Find a supporting source', prompt: 'Find a vault source that supports the selected claim or sentence.' },
  { label: 'Add an inline citation', prompt: 'Add an inline citation for the selected text using the most relevant vault source.' },
  { label: 'Rephrase this paragraph', prompt: 'Rephrase the selected paragraph to improve clarity. Preserve meaning and keep its citations.' },
  { label: 'Expand this section', prompt: 'Expand the selected section using evidence from the vault sources.' },
  { label: 'Check claim for support', prompt: 'Check whether the selected claim is supported or contradicted by vault sources.' },
  { label: 'Summarize this section', prompt: 'Summarize the selected section concisely with source attribution.' },
];

export default function VaultCopilot({
  vaultSources,
  folderName,
  citationFormat,
  selectedText,
  getDocumentText,
  onApplyEdit,
  onInsertCitation,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [vaultOnly, setVaultOnly] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const hasVault = vaultSources.length > 0;
  const locked = hasVault && vaultOnly;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const send = async (text?: string, label?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    if (!text) setInput('');

    const userMsg: Message = { role: 'user', content: msg, label, timestamp: Date.now() };
    setMessages((p) => [...p, userMsg]);
    setLoading(true);

    try {
      const history = messages.filter((m) => !m.isError).map((m) => ({ role: m.role, content: m.content }));
      const res = await fetch('/api/writer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: selectedText ? `[Selected text]: "${selectedText}"\n\n${msg}` : msg,
          history,
          context: {
            vaultSources: locked ? vaultSources : [],
            folderName,
            citationFormat,
            documentContent: getDocumentText ? getDocumentText() : '',
          },
          action: 'chat',
        }),
      });
      if (!res.ok) throw new Error(String(res.status));

      const data = await res.json();
      const raw: string = data.response || '';
      const documentEdit = raw.match(/<DOCUMENT_EDIT>([\s\S]*?)<\/DOCUMENT_EDIT>/)?.[1]?.trim() ?? null;
      // A citation inside the edit travels with the edit; only a stand-alone one gets its own Insert button.
      const outside = raw.replace(/<DOCUMENT_EDIT>[\s\S]*?<\/DOCUMENT_EDIT>/g, '');
      const inlineCitation = outside.match(/<INLINE_CITATION>([\s\S]*?)<\/INLINE_CITATION>/)?.[1]?.trim() ?? null;
      const content = raw
        .replace(/<DOCUMENT_EDIT>[\s\S]*?<\/DOCUMENT_EDIT>/g, '')
        .replace(/<INLINE_CITATION>[\s\S]*?<\/INLINE_CITATION>/g, '')
        .trim();

      setMessages((p) => [...p, {
        role: 'assistant',
        content: content || (documentEdit ? 'Here’s a suggested edit. Review it below, then add it to your document.' : 'I don’t have anything to add for that.'),
        documentEdit,
        inlineCitation,
        timestamp: Date.now(),
      }]);
    } catch {
      setMessages((p) => [...p, {
        role: 'assistant',
        content: 'The Co-pilot couldn’t answer just now. Check your connection, then try again.',
        isError: true,
        prompt: msg,
        label,
        timestamp: Date.now(),
      }]);
    } finally {
      setLoading(false);
    }
  };

  const retry = (i: number) => {
    const m = messages[i];
    if (!m.prompt) return;
    setMessages((p) => p.filter((_, j) => j !== i && j !== i - 1));
    send(m.prompt, m.label);
  };

  const apply = (i: number) => {
    const m = messages[i];
    if (!m.documentEdit) return;
    const result = onApplyEdit(m.documentEdit);
    setMessages((p) => p.map((x, j) => (j === i ? { ...x, applied: result } : x)));
  };

  const timeStr = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="flex h-full flex-col">
      {/* Mode */}
      <div className="shrink-0 border-b border-[#2b090d]/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className={`flex min-w-0 flex-1 items-center gap-2 text-[13px] font-semibold ${locked ? 'text-[#521118]' : 'text-[#2b090d]/75'}`}>
            {locked ? <Lock size={14} aria-hidden="true" className="shrink-0" /> : <Globe size={14} aria-hidden="true" className="shrink-0" />}
            <span className="truncate">
              {locked ? `Cites only the ${vaultSources.length} Vault source${vaultSources.length === 1 ? '' : 's'}` : 'General knowledge'}
            </span>
          </div>
          {hasVault && (
            <button
              type="button"
              role="switch"
              aria-checked={vaultOnly}
              onClick={() => setVaultOnly((v) => !v)}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-[12px] font-semibold text-[#2b090d]/75 hover:bg-[#2b090d]/5"
            >
              Vault only
              <span aria-hidden="true" className={`relative h-[18px] w-[32px] rounded-full transition-colors ${vaultOnly ? 'bg-[#521118]' : 'bg-[#2b090d]/20'}`}>
                <span className={`absolute left-[2px] top-[2px] size-[14px] rounded-full bg-white shadow-sm transition-transform ${vaultOnly ? 'translate-x-[14px]' : ''}`} />
              </span>
            </button>
          )}
        </div>
        {!hasVault && (
          <p className="mt-2 text-[12px] leading-relaxed text-[#2b090d]/70">
            This folder’s Vault is empty, so answers come from general knowledge. Add sources to the Vault in the Library to keep the Co-pilot to them.
          </p>
        )}
        {selectedText && (
          <p className="mt-2 truncate rounded-lg bg-[#2b090d]/5 px-2.5 py-1.5 text-[12px] text-[#2b090d]/75">
            Selected: “{selectedText.slice(0, 70)}{selectedText.length > 70 ? '…' : ''}”
          </p>
        )}
      </div>

      {/* Conversation */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="px-1 pt-2">
            <p className="font-serif text-[16px] font-bold text-[#2b090d]">Ask about your draft</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#2b090d]/70">
              {locked
                ? <>Answers and edits use only the sources in the <strong className="font-semibold text-[#521118]">{folderName}</strong> Vault. Select text in your draft first to work on just that part.</>
                : <>Select text in your draft first to work on just that part. Edits appear in the document for you to accept or reject.</>}
            </p>
            <p className="mb-2 mt-5 text-[12px] font-semibold text-[#2b090d]/65">Try</p>
            <div className="flex flex-col gap-1.5">
              {QUICK_ACTIONS.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => send(a.prompt, a.label)}
                  className="rounded-xl border border-[#2b090d]/10 bg-white px-3 py-2 text-left text-[13px] font-medium text-[#2b090d]/80 transition-colors hover:border-[#521118]/30 hover:text-[#521118]"
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          const edit = m.documentEdit ? parseEdit(m.documentEdit) : null;
          return (
            <div
              key={i}
              className={`rounded-2xl p-3.5 ${m.role === 'user' ? 'ml-8 rounded-tr-sm bg-[#521118] text-white' : `mr-4 rounded-tl-sm border bg-white ${m.isError ? 'border-red-200' : 'border-[#2b090d]/10'}`}`}
            >
              {m.role === 'assistant' && <p className="mb-1.5 text-[12px] font-semibold text-[#521118]">Co-pilot</p>}
              <p className={`whitespace-pre-wrap text-[13px] leading-relaxed ${m.role === 'user' ? 'text-white' : m.isError ? 'text-red-800' : 'text-[#2b090d]/85'}`}>
                {m.role === 'user' ? (m.label ?? m.content) : m.content}
              </p>

              {m.isError && m.prompt && (
                <button type="button" onClick={() => retry(i)} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#2b090d]/15 px-3 text-[12px] font-semibold text-[#2b090d]/80 hover:bg-[#2b090d]/5">
                  <RotateCcw size={13} aria-hidden="true" /> Try again
                </button>
              )}

              {edit && edit.newText && (
                <div className="mt-3 overflow-hidden rounded-xl border border-[#2b090d]/10">
                  {edit.replaceText && (
                    <div className="border-b border-[#2b090d]/10 bg-[#2b090d]/[0.03] px-3 py-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2b090d]/60">Replaces</p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[#2b090d]/65 line-through decoration-[#2b090d]/30">{edit.replaceText}</p>
                    </div>
                  )}
                  <div className="px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#521118]/80">{edit.replaceText ? 'With' : 'Adds'}</p>
                    <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-relaxed text-[#2b090d]">{edit.newText}</p>
                  </div>
                  <div className="border-t border-[#2b090d]/10 bg-[#fdfcfa] p-2">
                    {m.applied && m.applied !== 'failed' ? (
                      <p className="flex items-start gap-1.5 px-1 text-[12px] leading-relaxed text-[#2b090d]/75">
                        <Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-[#521118]" />
                        {m.applied === 'placed'
                          ? 'Added to your document as a suggestion. Accept or reject it there.'
                          : 'Couldn’t find the passage it refers to, so it was added at the end of this section as a suggestion.'}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => apply(i)}
                        className="h-9 w-full rounded-lg bg-[#521118] text-[13px] font-semibold text-white hover:bg-[#2b090d]"
                      >
                        {m.applied === 'failed' ? 'Try adding it again' : 'Add to document for review'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {m.inlineCitation && (
                <button
                  type="button"
                  onClick={() => onInsertCitation(m.inlineCitation!)}
                  className="mt-2 h-9 w-full rounded-lg border border-[#2b090d]/15 text-[13px] font-semibold text-[#2b090d]/80 hover:bg-[#2b090d]/5"
                >
                  Insert {m.inlineCitation} at cursor
                </button>
              )}
              <p className={`mt-1.5 text-right text-[11px] ${m.role === 'user' ? 'text-white/70' : 'text-[#2b090d]/55'}`}>{timeStr(m.timestamp)}</p>
            </div>
          );
        })}

        {loading && (
          <div className="mr-4 rounded-2xl rounded-tl-sm border border-[#2b090d]/10 bg-white p-3.5">
            <p className="mb-2 text-[12px] font-semibold text-[#521118]">Co-pilot</p>
            <div className="flex items-center gap-1.5 pl-0.5" role="status" aria-label="Co-pilot is writing">
              {[0, 200, 400].map((delay) => (
                <span key={delay} className="size-1.5 animate-pulse rounded-full bg-[#521118]/60" style={{ animationDelay: `${delay}ms` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-[#2b090d]/10 p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-[#2b090d]/15 bg-white p-1.5 transition-colors focus-within:border-[#521118]/45">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Ask the Co-pilot…"
            aria-label="Message the Co-pilot"
            rows={1}
            disabled={loading}
            className="max-h-[120px] min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] text-[#2b090d] outline-none placeholder:text-[#2b090d]/60"
          />
          <button
            type="button"
            onClick={() => send()}
            disabled={loading || !input.trim()}
            aria-label="Send"
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#521118] text-white transition-colors hover:bg-[#2b090d] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowUp size={17} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-center text-[12px] text-[#2b090d]/65">
          {locked ? 'Vault sources only' : 'General knowledge'} · Shift+Enter for a new line
        </p>
      </div>
    </div>
  );
}
