'use client';

import { useEffect, useRef, useState } from 'react';
import Dropdown from "@/components/ui/Dropdown";
import { THESIS_OUTLINE, chapterLabel, type OutlineChapter } from './thesisOutline';
import { ChevronDown, Plus, Trash2, X, Check, CornerDownRight } from 'lucide-react';

interface Heading {
  id: string;
  title: string;
  level: 1 | 2 | 3;
  element: HTMLElement;
}

interface Props {
  open: boolean;
  onClose: () => void;
  editorRef: React.RefObject<HTMLElement | null>;
  pages: { id: string; title: string; content: string }[];
  activePageIndex: number;
  onPageChange: (index: number) => void;
  onHeadingClick: (el: HTMLElement) => void;
  onDeletePage: (index: number) => void;
  onRenamePage: (index: number, newTitle: string) => void;
  paperSize: string;
  setPaperSize: (size: string) => void;
  onAddPage: () => void;
  onOpenChapter: (chapter: OutlineChapter, heading?: string) => void;
  onAddAllChapters: () => void;
}

const sectionLabel = 'text-[12px] font-semibold text-[#2b090d]/70';

export default function DocumentNavigator({
  open, onClose, editorRef, pages, activePageIndex, onPageChange, onHeadingClick, onDeletePage, onRenamePage,
  paperSize, setPaperSize, onAddPage, onOpenChapter, onAddAllChapters,
}: Props) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [openChapters, setOpenChapters] = useState<Set<number>>(new Set());
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);

  // Headings of the section being worked on, refreshed as the student writes.
  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    let timeout: ReturnType<typeof setTimeout>;
    const parse = () => {
      const editor = document.getElementById(`page-editor-${activePageIndex}`);
      const nodes = Array.from(editor?.querySelectorAll<HTMLElement>('h1, h2, h3') ?? []);
      setHeadings(nodes
        .filter((n) => n.textContent?.trim())
        .map((n, i) => ({ id: `h-${i}`, title: n.textContent!.trim(), level: Number(n.tagName[1]) as 1 | 2 | 3, element: n })));
    };
    const observer = new MutationObserver(() => { clearTimeout(timeout); timeout = setTimeout(parse, 500); });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    timeout = setTimeout(parse, 50);
    return () => { observer.disconnect(); clearTimeout(timeout); };
  }, [editorRef, activePageIndex, pages.length]);

  // Move focus into the drawer when it opens on smaller screens.
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);

  const have = new Set(pages.map((p) => chapterLabel(p.title)));
  const missing = THESIS_OUTLINE.filter((c) => !have.has(chapterLabel(c.title)));

  const toggleChapter = (idx: number) => setOpenChapters((prev) => {
    const next = new Set(prev);
    if (next.has(idx)) next.delete(idx); else next.add(idx);
    return next;
  });

  const finishRename = (idx: number, value: string, title: string) => {
    onRenamePage(idx, value || title);
    setEditingPageId(null);
  };

  return (
    <nav
      ref={panelRef}
      aria-label="Document outline"
      className={`${open ? 'flex' : 'hidden'} absolute inset-y-0 left-0 z-50 w-[min(20rem,calc(100%-4.5rem))] md:w-80 flex-col border-r border-[#2b090d]/10 bg-[#fdfcfa] shadow-[12px_0_40px_rgba(43,9,13,0.12)] 2xl:static 2xl:z-auto 2xl:flex 2xl:w-72 2xl:shadow-none`}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-[#2b090d]/10 px-4 py-3">
        <h2 className="font-serif text-[15px] font-bold text-[#2b090d]">Outline</h2>
        <button type="button" onClick={onClose} aria-label="Close outline" className="grid size-9 place-items-center rounded-lg text-[#2b090d]/65 hover:bg-[#2b090d]/5 2xl:hidden">
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="editor-scrollbar flex-1 overflow-y-auto">
        {/* Sections */}
        <div className="px-3 pb-3 pt-3">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <h3 className={sectionLabel}>Sections</h3>
            <button type="button" onClick={onAddPage} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-[#521118] hover:bg-[#521118]/5">
              <Plus size={14} aria-hidden="true" /> Add section
            </button>
          </div>
          <ol className="flex flex-col gap-0.5">
            {pages.map((page, idx) => {
              const active = activePageIndex === idx;
              return (
                <li key={page.id} className="group flex items-center gap-0.5">
                  {editingPageId === page.id ? (
                    <input
                      autoFocus
                      defaultValue={page.title}
                      aria-label="Section name"
                      className="h-9 flex-1 rounded-lg border border-[#521118]/30 bg-white px-2.5 text-[13px] text-[#2b090d] outline-none"
                      onBlur={(e) => finishRename(idx, e.target.value, page.title)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') finishRename(idx, e.currentTarget.value, page.title);
                        else if (e.key === 'Escape') setEditingPageId(null);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPageChange(idx)}
                      onDoubleClick={() => setEditingPageId(page.id)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] transition-colors ${active ? 'bg-[#521118]/10 font-semibold text-[#521118]' : 'text-[#2b090d]/80 hover:bg-[#2b090d]/5'}`}
                    >
                      <span className={`w-4 shrink-0 text-[12px] tabular-nums ${active ? 'text-[#521118]' : 'text-[#2b090d]/60'}`}>{idx + 1}</span>
                      <span className="truncate">{page.title}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingPageId(page.id)}
                    aria-label={`Rename “${page.title}”`}
                    title="Rename"
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[#2b090d]/60 opacity-0 hover:bg-[#2b090d]/5 hover:text-[#2b090d] focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeletePage(idx)}
                      aria-label={`Delete “${page.title}”`}
                      title="Delete section"
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[#2b090d]/60 opacity-0 hover:bg-red-50 hover:text-red-700 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Headings in the current section */}
        {headings.length > 0 && (
          <div className="border-t border-[#2b090d]/10 px-3 py-3">
            <h3 className={`${sectionLabel} mb-1.5 px-2`}>In this section</h3>
            <ul className="flex flex-col">
              {headings.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onHeadingClick(item.element)}
                    title={item.title}
                    className={`w-full truncate rounded-lg py-1.5 pr-2 text-left text-[13px] hover:bg-[#2b090d]/5 ${item.level === 1 ? 'pl-2 font-semibold text-[#2b090d]' : item.level === 2 ? 'pl-5 text-[#2b090d]/85' : 'pl-8 text-[#2b090d]/75'}`}
                  >
                    {item.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Thesis outline: jump to a chapter, or add it if it isn't in the draft yet */}
        <div className="border-t border-[#2b090d]/10 px-3 py-3">
          <div className="mb-1 flex items-center justify-between px-2">
            <h3 className={sectionLabel}>Thesis outline</h3>
            {missing.length > 1 && (
              <button type="button" onClick={onAddAllChapters} className="inline-flex h-8 items-center rounded-lg px-2 text-[12px] font-semibold text-[#521118] hover:bg-[#521118]/5">
                Add all {missing.length}
              </button>
            )}
          </div>
          <p className="mb-2 px-2 text-[12px] leading-relaxed text-[#2b090d]/65">Choose a chapter to go to it, or to add it if your draft doesn’t have it yet.</p>
          <ul className="flex flex-col gap-0.5">
            {THESIS_OUTLINE.map((chapter, chIdx) => {
              const present = have.has(chapterLabel(chapter.title));
              const expanded = openChapters.has(chIdx);
              return (
                <li key={chapter.key}>
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => onOpenChapter(chapter)}
                      className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[#2b090d]/85 hover:bg-[#2b090d]/5"
                    >
                      {present
                        ? <Check size={14} aria-hidden="true" className="shrink-0 text-[#521118]" />
                        : <Plus size={14} aria-hidden="true" className="shrink-0 text-[#2b090d]/55" />}
                      <span className="min-w-0 flex-1 leading-snug">{chapter.title}</span>
                      <span className="sr-only">{present ? '(go to chapter)' : '(add chapter)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleChapter(chIdx)}
                      aria-expanded={expanded}
                      aria-label={`${expanded ? 'Hide' : 'Show'} parts of ${chapter.title}`}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-[#2b090d]/60 hover:bg-[#2b090d]/5"
                    >
                      <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                  {expanded && (
                    <ul className="mb-1 ml-4 flex flex-col border-l border-[#2b090d]/10 pl-2">
                      {chapter.items.map((item) => (
                        <li key={item}>
                          <button
                            type="button"
                            onClick={() => onOpenChapter(chapter, item)}
                            className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[12px] text-[#2b090d]/75 hover:bg-[#2b090d]/5 hover:text-[#2b090d]"
                          >
                            <CornerDownRight size={12} aria-hidden="true" className="shrink-0 text-[#2b090d]/40" />
                            {item}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {/* Page setup */}
        <div className="border-t border-[#2b090d]/10 px-5 py-3">
          <div className="flex items-center justify-between">
            <span className={sectionLabel}>Paper size</span>
            <Dropdown
              ariaLabel="Paper size"
              value={paperSize}
              onChange={setPaperSize}
              options={[{ value: "Letter", label: "Letter" }, { value: "Legal", label: "Legal" }, { value: "A4", label: "A4" }]}
              size="sm"
              align="end"
              menuMinWidth={120}
              className="min-h-8 rounded-lg px-2 text-[12px] font-semibold text-[#521118] hover:bg-[#521118]/5"
            />
          </div>
        </div>
      </div>
    </nav>
  );
}
