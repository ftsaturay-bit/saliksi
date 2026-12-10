'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { Folder, Notebook } from '@/lib/libraryStore';
import type { CitationFormat } from '@/lib/writer.types';
import {
  saveNotebook, getVaultSources, getCitableSources, countWords, formatLastSaved,
} from '@/lib/writerStorage';
import { useLibrary } from '@/lib/libraryContext';
import { exportToDocxFormat, exportToPDF } from '@/lib/exportDocx';
import { useEscapeKey } from '@/lib/useEscapeKey';
import VaultCopilot, { type ApplyResult } from './VaultCopilot';
import CitationsPanel from './CitationsPanel';
import DocumentNavigator from './DocumentNavigator';
import { THESIS_OUTLINE, chapterLabel, type OutlineChapter } from './thesisOutline';
import {
  cleanHtml, removeGhosts, stripGhostHtml, findTextRange, makeProposal, fragmentHtml, htmlToFragment, parseEdit,
} from './editorDom';
import Dropdown from "@/components/ui/Dropdown";
import UndoToast, { useUndoToast } from "@/components/ui/UndoToast";
import {
  ArrowLeft, ChevronDown, Download, ListTree, MessageSquareText, Quote, Check, X, Undo2, Redo2, Table2, Sparkles,
} from 'lucide-react';

interface Props {
  notebook: Notebook;
  folder: Folder;
  onBack: () => void;
}

interface Page { id: string; title: string; content: string }
interface Proposal { id: string; top: number; left: number; pageId: string }
type Panel = 'copilot' | 'cite' | null;

const FONT_FAMILIES = ['Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Courier New', 'Verdana'];
const FONT_SIZES = ['10', '11', '12', '14', '16', '18', '20', '24', '28', '32'];
const PAPER_SIZES: Record<string, { label: string; width: number; height: number }> = {
  Letter: { label: 'Letter (8.5" x 11")', width: 816, height: 1056 },
  Legal: { label: 'Legal (8.5" x 14")', width: 816, height: 1344 },
  A4: { label: 'A4 (210 x 297mm)', width: 816, height: 1123 },
};
const PARA_STYLES = [
  { label: 'Normal text', tag: 'p' },
  { label: 'Heading 1', tag: 'h1' },
  { label: 'Heading 2', tag: 'h2' },
  { label: 'Heading 3', tag: 'h3' },
  { label: 'Heading 4', tag: 'h4' },
];
const PROPOSAL_CARD_W = 256;
const AUTOCOMPLETE_KEY = 'saliksi_autocomplete';

const editorId = (idx: number) => `page-editor-${idx}`;
const editorIndex = (el: Element | null) => {
  const ed = el?.closest('[id^="page-editor-"]');
  return ed ? Number(ed.id.replace('page-editor-', '')) : -1;
};
const nodeElement = (n: Node) => (n.nodeType === 1 ? (n as Element) : n.parentElement);

const Btn = ({ children, onPress, label, active }: { children: React.ReactNode; onPress: () => void; label: string; active?: boolean }) => (
  <button
    type="button"
    onMouseDown={(e) => e.preventDefault()}
    onClick={onPress}
    title={label}
    aria-label={label}
    aria-pressed={active === undefined ? undefined : active}
    className={`grid h-8 min-w-8 shrink-0 place-items-center rounded-lg px-1.5 transition-colors ${active ? 'bg-[#521118]/10 text-[#521118]' : 'text-[#2b090d]/70 hover:bg-[#2b090d]/5 hover:text-[#2b090d]'}`}
  >
    {children}
  </button>
);

const Divider = () => <div aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-[#2b090d]/10" />;

// One sheet of the document. Its text lives in the DOM (contentEditable), so React only sets it when the sheet mounts.
const PageSheet = ({
  page, idx, total, isActive, proposals, acceptProposal, rejectProposal,
  onPageFocus, onInput, onKeyDown, onBlur, currentFont, currentSize,
  paperSize, headerContent, footerContent, onHeaderChange, onFooterChange,
}: {
  page: Page; idx: number; total: number; isActive: boolean; proposals: Proposal[];
  acceptProposal: (id: string) => void; rejectProposal: (id: string) => void;
  onPageFocus: () => void; onInput: () => void; onKeyDown: (e: React.KeyboardEvent, idx: number) => void; onBlur: () => void;
  currentFont: string; currentSize: string; paperSize: string;
  headerContent: string; footerContent: string; onHeaderChange: (v: string) => void; onFooterChange: (v: string) => void;
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const size = PAPER_SIZES[paperSize] || PAPER_SIZES.Letter;

  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = stripGhostHtml(page.content || '<p><br></p>');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  useEffect(() => {
    if (headerRef.current && document.activeElement !== headerRef.current) headerRef.current.innerHTML = headerContent;
    if (footerRef.current && document.activeElement !== footerRef.current) footerRef.current.innerHTML = footerContent;
  }, [headerContent, footerContent]);

  const pad = { paddingInline: 'clamp(1.25rem, 9%, 96px)' };

  return (
    <section
      id={`page-sheet-${idx}`}
      aria-label={`Section ${idx + 1} of ${total}: ${page.title}`}
      className={`@container relative flex w-full shrink-0 flex-col border bg-white shadow-[0_20px_60px_rgba(43,9,13,0.08)] transition-shadow ${isActive ? 'border-[#521118]/15' : 'border-[#2b090d]/5'}`}
      style={{ maxWidth: `${size.width}px`, minHeight: `${size.height}px` }}
      onMouseDown={onPageFocus}
    >
      <div
        ref={headerRef}
        contentEditable
        suppressContentEditableWarning
        aria-label="Running header (shown on every section)"
        data-placeholder="Header"
        onInput={(e) => onHeaderChange((e.target as HTMLElement).innerHTML)}
        className="writer-hf min-h-16 border-b border-transparent pb-2 pt-8 text-[12px] text-[#2b090d] outline-none focus:border-[#521118]/20"
        style={pad}
      />

      {proposals.map((p) => (
        <div
          key={p.id}
          role="group"
          aria-label="Suggested edit"
          className="absolute z-30 flex items-center gap-1.5 rounded-xl border border-[#521118]/20 bg-white p-1.5 shadow-[0_12px_32px_rgba(43,9,13,0.16)]"
          style={{ top: p.top, left: p.left, width: PROPOSAL_CARD_W }}
        >
          <span className="whitespace-nowrap pl-1.5 pr-1 text-[12px] font-semibold text-[#521118]">Suggested edit</span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => acceptProposal(p.id)}
            className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-[#521118] px-2.5 text-[12px] font-semibold text-white hover:bg-[#2b090d]"
          >
            <Check size={14} aria-hidden="true" /> Accept
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => rejectProposal(p.id)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2b090d]/15 px-2.5 text-[12px] font-semibold text-[#2b090d]/80 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <X size={14} aria-hidden="true" /> Reject
          </button>
        </div>
      ))}

      <div
        id={editorId(idx)}
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={`${page.title} text`}
        onInput={onInput}
        onKeyDown={(e) => { onPageFocus(); onKeyDown(e, idx); }}
        onFocus={onPageFocus}
        onBlur={onBlur}
        data-placeholder="Start writing here…"
        className="writer-body relative z-10 flex-1 py-6 text-[#2b090d] outline-none"
        style={{ ...pad, fontFamily: `${currentFont}, serif`, fontSize: `${currentSize}pt`, lineHeight: '1.8' }}
      />

      <div className="relative">
        <div
          ref={footerRef}
          contentEditable
          suppressContentEditableWarning
          aria-label="Running footer (shown on every section)"
          data-placeholder="Footer"
          onInput={(e) => onFooterChange((e.target as HTMLElement).innerHTML)}
          className="writer-hf min-h-16 border-t border-transparent pb-8 pt-2 text-[12px] text-[#2b090d] outline-none focus:border-[#521118]/20"
          style={pad}
        />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-8 right-6 text-[12px] font-semibold text-[#2b090d]/60">
          {idx + 1} / {total}
        </span>
      </div>
    </section>
  );
};

function initialPages(notebook: Notebook): Page[] {
  if (notebook.pages && notebook.pages.length > 0) return notebook.pages as Page[];
  // A notebook saved from elsewhere (e.g. a topic from the Topic Generator) keeps its text as one section.
  // New notebooks start blank: the thesis outline is offered, never added without asking.
  const text = notebook.content?.trim();
  return [{ id: 'p0', title: text ? 'Notes' : 'Draft', content: text ? notebook.content : '<p><br></p>' }];
}

const isBlank = (p: Page) => !p.content.replace(/<[^>]*>/g, '').replace(/&nbsp;|\s/g, '');

export default function WriterEditor({ notebook, folder, onBack }: Props) {
  const { editNotebook } = useLibrary();
  const viewportRef = useRef<HTMLDivElement>(null);
  const autoSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autocompleteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRangeRef = useRef<Range | null>(null);
  const navLockRef = useRef(0);
  const tabEscapeRef = useRef(false);
  const copilotBtnRef = useRef<HTMLButtonElement>(null);
  const citeBtnRef = useRef<HTMLButtonElement>(null);
  const { toast, show: showToast, dismiss: dismissToast } = useUndoToast();

  const [docName, setDocName] = useState(notebook.name);
  const [editingName, setEditingName] = useState(false);
  const [pages, setPages] = useState<Page[]>(() => initialPages(notebook));
  const pagesRef = useRef(pages);
  const [wordCount, setWordCount] = useState(() => countWords(initialPages(notebook).map((p) => p.content).join(' ')));
  const [docText, setDocText] = useState('');
  const [savedTs, setSavedTs] = useState(notebook.updatedAt);
  const [tick, setTick] = useState(0);
  const [citationFormat, setCitationFormat] = useState<CitationFormat>(notebook.citationFormat ?? 'APA');
  const [vaultSources, setVaultSources] = useState(() => getVaultSources(folder.id));
  const [citableSources, setCitableSources] = useState(() => getCitableSources(folder.id));
  const [selectedText, setSelectedText] = useState('');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [announce, setAnnounce] = useState('');

  const [panel, setPanel] = useState<Panel>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [autocompleteOn, setAutocompleteOn] = useState(false);
  const [ghostVisible, setGhostVisible] = useState(false);

  const [fmt, setFmt] = useState({ bold: false, italic: false, underline: false, strike: false });
  const [currentFont, setCurrentFont] = useState('Georgia');
  const [currentSize, setCurrentSize] = useState('12');
  const [currentBlock, setCurrentBlock] = useState('p');
  const [textColor, setTextColor] = useState('#000000');
  const [hlColor, setHlColor] = useState('#FFFF00');
  const [tableOpen, setTableOpen] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });

  const [paperSize, setPaperSize] = useState<'Letter' | 'Legal' | 'A4'>(notebook.paperSize || 'Letter');
  const [headerContent, setHeaderContent] = useState(notebook.header || '');
  const [footerContent, setFooterContent] = useState(notebook.footer || '');
  const [showExportMenu, setShowExportMenu] = useState(false);

  useEffect(() => { pagesRef.current = pages; }, [pages]);
  useEscapeKey(showExportMenu, () => setShowExportMenu(false));
  useEscapeKey(tableOpen, () => setTableOpen(false));
  useEscapeKey(outlineOpen, () => setOutlineOpen(false));

  // Open the side panel by default only where there's room for it beside the page.
  useEffect(() => {
    if (window.matchMedia('(min-width: 1440px)').matches) setPanel('copilot');
    setAutocompleteOn(localStorage.getItem(AUTOCOMPLETE_KEY) === 'on');
  }, []);

  useEffect(() => {
    setVaultSources(getVaultSources(folder.id));
    setCitableSources(getCitableSources(folder.id));
  }, [folder.id, folder.vault, folder.articles]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  // ── Reading and saving the document ─────────────────────────────────────
  const collectPages = useCallback((): Page[] => pagesRef.current.map((p, i) => {
    const el = document.getElementById(editorId(i));
    return { ...p, content: el ? cleanHtml(el) : p.content };
  }), []);

  const documentText = useCallback(() => pagesRef.current.map((_, i) => {
    const el = document.getElementById(editorId(i));
    if (!el) return '';
    const copy = el.cloneNode(true) as HTMLElement;
    removeGhosts(copy);
    return copy.textContent ?? '';
  }).join('\n\n'), []);

  const persist = useCallback((nextPages: Page[], extra: Partial<Notebook> = {}) => {
    const wc = countWords(nextPages.map((p) => p.content).join(' '));
    const data = { pages: nextPages, wordCount: wc, citationFormat, paperSize, header: headerContent, footer: footerContent, ...extra };
    editNotebook(folder.id, notebook.id, data);
    saveNotebook(notebook.id, data);
    setWordCount(wc);
    setDocText(documentText());
    setSavedTs(Date.now());
  }, [citationFormat, paperSize, headerContent, footerContent, editNotebook, folder.id, notebook.id, documentText]);

  const save = useCallback((now = false) => {
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    const run = () => persist(collectPages());
    if (now) run();
    else autoSaveRef.current = setTimeout(run, 800);
  }, [persist, collectPages]);

  // Structure changes (add, delete, rename) go through here so no section's text is lost.
  const commitPages = useCallback((next: Page[]) => {
    pagesRef.current = next;
    setPages(next);
    persist(next);
  }, [persist]);

  useEffect(() => {
    setDocText(documentText());
    return () => {
      if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
      if (autocompleteTimeoutRef.current) clearTimeout(autocompleteTimeoutRef.current);
    };
  }, [documentText]);

  // ── Selection tracking ──────────────────────────────────────────────────
  const onSelectionChange = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const element = nodeElement(range.commonAncestorContainer);
    if (editorIndex(element) < 0) return;

    lastRangeRef.current = range.cloneRange();
    setSelectedText(sel.toString().trim());

    if (element) {
      const style = window.getComputedStyle(element);
      const font = style.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
      if (FONT_FAMILIES.includes(font)) setCurrentFont(font);
      const pt = Math.round(parseFloat(style.fontSize) * 0.75).toString();
      if (FONT_SIZES.includes(pt)) setCurrentSize(pt);
      const block = element.closest('p, h1, h2, h3, h4');
      if (block) setCurrentBlock(block.tagName.toLowerCase());
    }
    setFmt((prev) => {
      const next = {
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strike: document.queryCommandState('strikeThrough'),
      };
      return prev.bold === next.bold && prev.italic === next.italic && prev.underline === next.underline && prev.strike === next.strike ? prev : next;
    });
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', onSelectionChange);
    document.execCommand('styleWithCSS', false, 'true');
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [onSelectionChange]);

  /** Puts the caret back where the student left it (clicking a toolbar or panel button moves focus away). */
  const restoreCaret = useCallback(() => {
    const range = lastRangeRef.current;
    const idx = range ? editorIndex(nodeElement(range.commonAncestorContainer)) : -1;
    const editor = document.getElementById(editorId(idx >= 0 ? idx : activePageIndex));
    if (!editor) return null;
    if (document.activeElement === editor) return editor;
    editor.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return editor;
    if (range && idx >= 0 && document.contains(range.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      sel.selectAllChildren(editor);
      sel.collapseToEnd();
    }
    return editor;
  }, [activePageIndex]);

  const exec = useCallback((cmd: string, value?: string) => {
    restoreCaret();
    document.execCommand(cmd, false, value);
    save();
  }, [restoreCaret, save]);

  // ── Scroll sync and navigation ──────────────────────────────────────────
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;
    const observer = new IntersectionObserver((entries) => {
      if (Date.now() < navLockRef.current) return;
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible.length) setActivePageIndex(Number(visible[0].target.id.split('-').pop() || 0));
    }, { root: container, threshold: [0.1, 0.5, 0.9], rootMargin: '-20% 0px -20% 0px' });
    pagesRef.current.forEach((_, idx) => {
      const el = document.getElementById(`page-sheet-${idx}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [pages.length]);

  const scrollToElement = useCallback((el: HTMLElement, offset = 24) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const top = el.getBoundingClientRect().top - vp.getBoundingClientRect().top + vp.scrollTop - offset;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    vp.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  }, []);

  const goToPage = useCallback((idx: number) => {
    navLockRef.current = Date.now() + 1000;
    setActivePageIndex(idx);
    const sheet = document.getElementById(`page-sheet-${idx}`);
    if (sheet) scrollToElement(sheet);
    setOutlineOpen(false);
  }, [scrollToElement]);

  const goToHeading = useCallback((el: HTMLElement) => {
    const idx = editorIndex(el);
    navLockRef.current = Date.now() + 1000;
    if (idx >= 0) setActivePageIndex(idx);
    scrollToElement(el, 96);
    setOutlineOpen(false);
  }, [scrollToElement]);

  // ── Proposals (Co-pilot edits waiting for Accept / Reject) ──────────────
  const updateProposals = useCallback(() => {
    const next: Proposal[] = [];
    pagesRef.current.forEach((page, idx) => {
      const sheetEl = document.getElementById(`page-sheet-${idx}`);
      const editorEl = document.getElementById(editorId(idx));
      if (!sheetEl || !editorEl) return;
      const sheetRect = sheetEl.getBoundingClientRect();
      editorEl.querySelectorAll<HTMLElement>('.ai-proposal').forEach((el) => {
        const rects = el.getClientRects();
        const last = rects[rects.length - 1] ?? el.getBoundingClientRect();
        const left = Math.max(12, Math.min(last.right - sheetRect.left - PROPOSAL_CARD_W, sheetRect.width - PROPOSAL_CARD_W - 12));
        next.push({ id: el.dataset.proposalId || '', top: last.bottom - sheetRect.top + 8, left, pageId: page.id });
      });
    });
    setProposals((prev) => {
      const same = prev.length === next.length && prev.every((p, i) =>
        p.id === next[i].id && p.pageId === next[i].pageId && Math.abs(p.top - next[i].top) < 2 && Math.abs(p.left - next[i].left) < 2);
      return same ? prev : next;
    });
  }, []);

  useEffect(() => {
    const observer = new MutationObserver(() => updateProposals());
    pagesRef.current.forEach((_, idx) => {
      const el = document.getElementById(editorId(idx));
      if (el) observer.observe(el, { childList: true, subtree: true, characterData: true });
    });
    const resize = new ResizeObserver(() => updateProposals());
    if (viewportRef.current) resize.observe(viewportRef.current);
    updateProposals();
    return () => { observer.disconnect(); resize.disconnect(); };
  }, [updateProposals, pages.length]);

  const findProposal = (id: string) => document.querySelector<HTMLElement>(`.ai-proposal[data-proposal-id="${CSS.escape(id)}"]`);

  const acceptProposal = useCallback((id: string) => {
    const span = findProposal(id);
    if (!span) return;
    span.parentElement?.removeAttribute('data-proposal-block');
    span.replaceWith(...Array.from(span.childNodes));
    save(true);
    setAnnounce('Edit accepted.');
  }, [save]);

  const rejectProposal = useCallback((id: string) => {
    const span = findProposal(id);
    if (!span) return;
    const original = span.dataset.originalHtml;
    if (original !== undefined) {
      span.replaceWith(htmlToFragment(decodeURIComponent(original)));
    } else {
      // An insertion: take it out, with the space put before it.
      const prev = span.previousSibling;
      if (prev?.nodeType === Node.TEXT_NODE && prev.textContent === ' ') prev.remove();
      const parent = span.parentElement;
      span.remove();
      if (parent?.dataset.proposalBlock) parent.remove();
    }
    save(true);
    setAnnounce('Edit rejected. Your original text is back.');
  }, [save]);

  /**
   * Places a Co-pilot edit in the document as a proposal. The student's original text is kept on
   * the proposal, so Reject puts it back exactly.
   */
  const handleApplyEdit = useCallback((raw: string): ApplyResult => {
    const edit = parseEdit(raw);
    if (!edit.newText) return 'failed';
    removeGhosts();
    const id = `prop-${Date.now()}`;
    const editors = pagesRef.current.map((_, i) => document.getElementById(editorId(i))).filter(Boolean) as HTMLElement[];
    const findAnywhere = (needle: string) => {
      for (const ed of editors) {
        const r = findTextRange(ed, needle);
        if (r) return r;
      }
      return null;
    };

    let span: HTMLSpanElement;
    let result: ApplyResult = 'placed';
    const sel = lastRangeRef.current;
    const selection = sel && !sel.collapsed && document.contains(sel.startContainer) && editorIndex(nodeElement(sel.commonAncestorContainer)) >= 0 ? sel : null;
    const target = (edit.replaceText ? findAnywhere(edit.replaceText) : null) ?? (edit.replaceText ? selection : null);

    if (target) {
      const original = fragmentHtml(target.extractContents());
      span = makeProposal(id, edit.newText, original);
      target.insertNode(span);
    } else {
      span = makeProposal(id, edit.newText, null);
      const after = edit.insertAfter && edit.insertAfter !== 'START' ? findAnywhere(edit.insertAfter) : null;
      if (after) {
        after.collapse(false);
        after.insertNode(span);
        after.insertNode(document.createTextNode(' '));
      } else {
        const editor = edit.insertAfter === 'START' ? editors[0] : document.getElementById(editorId(activePageIndex));
        if (!editor) return 'failed';
        const p = document.createElement('p');
        p.dataset.proposalBlock = '1';
        p.append(span);
        if (edit.insertAfter === 'START') editor.prepend(p);
        else editor.append(p);
        if (edit.replaceText || (edit.insertAfter && edit.insertAfter !== 'START')) result = 'appended';
      }
    }

    scrollToElement(span, 160);
    save(true);
    updateProposals();
    setAnnounce('Suggested edit added to the document. Accept or reject it there.');
    return result;
  }, [activePageIndex, save, scrollToElement, updateProposals]);

  // ── Autocomplete (opt-in ghost text, limited to Vault sources) ──────────
  const clearGhost = useCallback(() => {
    if (autocompleteTimeoutRef.current) clearTimeout(autocompleteTimeoutRef.current);
    removeGhosts(viewportRef.current ?? document);
    setGhostVisible(false);
  }, []);

  const requestAutocomplete = useCallback(async () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const editor = document.getElementById(editorId(editorIndex(nodeElement(range.startContainer))));
    if (!editor || document.activeElement !== editor) return;

    const pre = range.cloneRange();
    pre.selectNodeContents(editor);
    pre.setEnd(range.endContainer, range.endOffset);
    const textBefore = pre.toString();
    const context = textBefore.slice(-800);
    if (context.trim().length < 20) return;

    try {
      const res = await fetch('/api/writer/autocomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: context, sources: vaultSources.map((s) => ({ title: s.title, authors: s.authors, year: s.year })) }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.suggestion) return;

      // Only show it if the caret hasn't moved and is still in the same page.
      const now = window.getSelection();
      if (!now || now.rangeCount === 0 || document.activeElement !== editor) return;
      const current = now.getRangeAt(0);
      if (current.startContainer !== range.startContainer || current.startOffset !== range.startOffset) return;

      clearGhost();
      let suggestion: string = data.suggestion;
      if (textBefore && !/\s$/.test(textBefore) && !suggestion.startsWith(' ')) suggestion = ' ' + suggestion;
      const ghost = document.createElement('span');
      ghost.dataset.ghost = '1';
      ghost.className = 'writer-ghost';
      ghost.contentEditable = 'false';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = suggestion;
      current.insertNode(ghost);
      current.setStartBefore(ghost);
      current.collapse(true);
      now.removeAllRanges();
      now.addRange(current);
      setGhostVisible(true);
      setAnnounce(`Suggestion: ${suggestion.trim()} Press Tab to accept or Escape to dismiss.`);
    } catch {
      // Autocomplete is a nicety; failing quietly is fine.
    }
  }, [vaultSources, clearGhost]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const editor = document.getElementById(editorId(idx));
    if (!editor) return;
    const ghost = editor.querySelector<HTMLElement>('[data-ghost]');

    if (e.key === 'Escape') {
      if (ghost) { e.preventDefault(); e.stopPropagation(); clearGhost(); return; }
      // Esc then Tab leaves the page, so keyboard users are never trapped in the editor.
      tabEscapeRef.current = true;
      return;
    }
    if (e.key === 'Tab') {
      if (ghost) {
        e.preventDefault();
        const text = ghost.textContent || '';
        clearGhost();
        document.execCommand('insertText', false, text);
        save();
        return;
      }
      if (tabEscapeRef.current) { tabEscapeRef.current = false; return; }
      e.preventDefault();
      document.execCommand(e.shiftKey ? 'outdent' : 'indent');
      save();
      return;
    }
    tabEscapeRef.current = false;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save(true);
      return;
    }

    clearGhost();
    if (autocompleteOn && !e.ctrlKey && !e.metaKey && e.key.length === 1) {
      autocompleteTimeoutRef.current = setTimeout(requestAutocomplete, 1800);
    }
  };

  const toggleAutocomplete = () => {
    const next = !autocompleteOn;
    setAutocompleteOn(next);
    localStorage.setItem(AUTOCOMPLETE_KEY, next ? 'on' : 'off');
    if (!next) clearGhost();
  };

  // ── Citations ───────────────────────────────────────────────────────────
  /** Inserts an in-text citation at the caret as plain text, with exactly one space before it. */
  const insertCitation = useCallback((citation: string) => {
    removeGhosts();
    const editor = restoreCaret();
    if (!editor) return;
    const sel = window.getSelection();
    let needsSpace = true;
    if (sel && sel.rangeCount) {
      const r = sel.getRangeAt(0);
      const before = document.createRange();
      before.selectNodeContents(editor);
      before.setEnd(r.startContainer, r.startOffset);
      const prev = before.toString().slice(-1);
      needsSpace = prev !== '' && !/[\s (]/.test(prev);
    }
    document.execCommand('insertText', false, `${needsSpace ? ' ' : ''}${citation.trim()}`);
    save(true);
  }, [restoreCaret, save]);

  const handleInsertBibliography = (entries: string[]) => {
    const html = `<h2>References</h2>${entries.map((e) => `<p class="writer-ref">${e.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('')}`;
    exec('insertHTML', html);
  };

  // ── Sections ────────────────────────────────────────────────────────────
  const handleAddPage = () => {
    const current = collectPages();
    const next = [...current, { id: `p-${Date.now()}`, title: `Section ${current.length + 1}`, content: '<p><br></p>' }];
    commitPages(next);
    setTimeout(() => goToPage(next.length - 1), 50);
  };

  const handleDeletePage = (idx: number) => {
    const current = collectPages();
    if (current.length <= 1) return;
    const removed = current[idx];
    commitPages(current.filter((_, i) => i !== idx));
    setActivePageIndex((a) => Math.min(a, current.length - 2));
    showToast(`Deleted “${removed.title}”`, () => {
      const now = collectPages();
      now.splice(Math.min(idx, now.length), 0, removed);
      commitPages(now);
      setTimeout(() => goToPage(idx), 50);
    });
  };

  const handleRenamePage = (idx: number, newTitle: string) => {
    const current = collectPages();
    current[idx] = { ...current[idx], title: newTitle.trim() || `Section ${idx + 1}` };
    commitPages(current);
  };

  /** Adds outline chapters as sections (skipping ones already there). A lone blank section is replaced. */
  const addChapters = useCallback((chapters: OutlineChapter[]) => {
    let current = collectPages();
    const have = new Set(current.map((p) => chapterLabel(p.title)));
    const add = chapters.filter((c) => !have.has(chapterLabel(c.title)));
    if (!add.length) return;
    if (current.length === 1 && isBlank(current[0])) current = [];
    const stamp = Date.now();
    const order = THESIS_OUTLINE.map((c) => chapterLabel(c.title));
    const next = [...current, ...add.map((c, i) => ({ id: `p-${stamp}-${i}`, title: c.title, content: c.html }))];
    // Keep outline chapters in thesis order; the student's own sections stay where they were.
    const rank = (p: Page) => order.indexOf(chapterLabel(p.title));
    const outlined = next.filter((p) => rank(p) >= 0).sort((a, b) => rank(a) - rank(b));
    let k = 0;
    const merged = next.map((p) => (rank(p) >= 0 ? outlined[k++] : p));
    commitPages(merged);
    const firstNew = merged.findIndex((p) => p.title === add[0].title);
    setTimeout(() => goToPage(Math.max(0, firstNew)), 60);
  }, [collectPages, commitPages, goToPage]);

  const openChapter = useCallback((chapter: OutlineChapter, heading?: string) => {
    const idx = pagesRef.current.findIndex((p) => chapterLabel(p.title) === chapterLabel(chapter.title));
    if (idx < 0) { addChapters([chapter]); return; }
    if (heading) {
      const editor = document.getElementById(editorId(idx));
      const match = Array.from(editor?.querySelectorAll<HTMLElement>('h1, h2, h3, h4') ?? []).find((h) => h.textContent?.trim().toLowerCase() === heading.toLowerCase());
      if (match) { goToHeading(match); return; }
    }
    goToPage(idx);
  }, [addChapters, goToHeading, goToPage]);

  const handleRename = (name: string) => {
    setEditingName(false);
    if (!name.trim() || name.trim() === docName) return;
    setDocName(name.trim());
    editNotebook(folder.id, notebook.id, { name: name.trim() });
    saveNotebook(notebook.id, { name: name.trim() });
  };

  const insertTable = () => {
    const rows = Math.max(1, Math.min(20, tableSize.rows || 1));
    const cols = Math.max(1, Math.min(10, tableSize.cols || 1));
    let html = '<table><tbody>';
    for (let r = 0; r < rows; r++) html += `<tr>${'<td><br></td>'.repeat(cols)}</tr>`;
    html += '</tbody></table><p><br></p>';
    setTableOpen(false);
    exec('insertHTML', html);
  };

  const togglePanel = (next: Exclude<Panel, null>) => setPanel((p) => (p === next ? null : next));
  const closePanel = () => {
    const btn = panel === 'cite' ? citeBtnRef.current : copilotBtnRef.current;
    setPanel(null);
    btn?.focus();
  };

  const showOutlinePrompt = pages.length === 1 && isBlank(pages[0]) && wordCount === 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lastSaved = useMemo(() => formatLastSaved(savedTs), [savedTs, tick]);

  return (
    <div className="absolute inset-0 flex overflow-hidden bg-[#f4f1ec] font-sans">

      {/* Outline: docked on wide screens, a drawer otherwise */}
      {outlineOpen && <div className="absolute inset-0 z-40 bg-[#2b090d]/25 2xl:hidden" onClick={() => setOutlineOpen(false)} aria-hidden="true" />}
      <DocumentNavigator
        open={outlineOpen}
        onClose={() => setOutlineOpen(false)}
        editorRef={viewportRef}
        pages={pages}
        activePageIndex={activePageIndex}
        onPageChange={goToPage}
        onHeadingClick={goToHeading}
        paperSize={paperSize}
        setPaperSize={(size) => { setPaperSize(size as 'Letter' | 'Legal' | 'A4'); persist(collectPages(), { paperSize: size as 'Letter' | 'Legal' | 'A4' }); }}
        onAddPage={handleAddPage}
        onDeletePage={handleDeletePage}
        onRenamePage={handleRenamePage}
        onOpenChapter={openChapter}
        onAddAllChapters={() => addChapters(THESIS_OUTLINE)}
      />

      {/* Main column */}
      <div className="relative flex h-full min-w-0 flex-1 flex-col">

        {/* Title bar */}
        <header className="relative z-30 flex shrink-0 items-center gap-1.5 border-b border-[#2b090d]/10 bg-white/85 px-2 py-2 backdrop-blur-sm sm:pl-4 pr-16 md:pr-4">
          <button
            type="button"
            onClick={onBack}
            className="grid size-10 shrink-0 place-items-center rounded-xl text-[#521118]/80 hover:bg-[#521118]/5 hover:text-[#521118]"
            aria-label="Back to notebooks"
            title="Back to notebooks"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setOutlineOpen(true)}
            className="grid size-10 shrink-0 place-items-center rounded-xl text-[#2b090d]/70 hover:bg-[#2b090d]/5 2xl:hidden"
            aria-label="Show outline"
            title="Outline"
          >
            <ListTree size={18} aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            {editingName ? (
              <input
                autoFocus
                defaultValue={docName}
                aria-label="Notebook name"
                className="w-full rounded-md bg-white px-1 font-serif text-[16px] font-bold text-[#2b090d] outline-none ring-2 ring-[#521118]/20"
                onBlur={(e) => handleRename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename((e.target as HTMLInputElement).value);
                  if (e.key === 'Escape') setEditingName(false);
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="block max-w-full truncate rounded-md px-1 text-left font-serif text-[16px] font-bold text-[#2b090d] hover:bg-[#2b090d]/5"
                title="Rename notebook"
              >
                {docName}
              </button>
            )}
            <p
              className="truncate px-1 text-[12px] text-[#2b090d]/70"
              title="Your writing is saved in this browser only. Clearing your browser data or switching devices loses it. Use Export to keep a copy."
            >
              {lastSaved} · this device only<span className="hidden sm:inline"> · {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'}</span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              ref={copilotBtnRef}
              type="button"
              onClick={() => togglePanel('copilot')}
              aria-pressed={panel === 'copilot'}
              aria-label="Co-pilot"
              className={`inline-flex h-10 items-center gap-2 rounded-xl px-2.5 text-[13px] font-semibold transition-colors md:px-3 ${panel === 'copilot' ? 'bg-[#521118]/10 text-[#521118]' : 'text-[#2b090d]/75 hover:bg-[#2b090d]/5'}`}
              title="Co-pilot"
            >
              <MessageSquareText size={17} aria-hidden="true" /><span aria-hidden="true" className="hidden md:inline">Co-pilot</span>
            </button>
            <button
              ref={citeBtnRef}
              type="button"
              onClick={() => togglePanel('cite')}
              aria-pressed={panel === 'cite'}
              aria-label="Sources and citations"
              className={`inline-flex h-10 items-center gap-2 rounded-xl px-2.5 text-[13px] font-semibold transition-colors md:px-3 ${panel === 'cite' ? 'bg-[#521118]/10 text-[#521118]' : 'text-[#2b090d]/75 hover:bg-[#2b090d]/5'}`}
              title="Sources and citations"
            >
              <Quote size={17} aria-hidden="true" /><span aria-hidden="true" className="hidden md:inline">Cite</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowExportMenu((v) => !v)}
                aria-expanded={showExportMenu}
                aria-haspopup="menu"
                aria-label="Export"
                className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#521118] px-2.5 text-[13px] font-semibold text-white hover:bg-[#2b090d] sm:px-3"
              >
                <Download size={16} aria-hidden="true" className="sm:hidden" />
                <span aria-hidden="true" className="hidden sm:inline">Export</span>
                <ChevronDown size={14} aria-hidden="true" className={`hidden transition-transform sm:block ${showExportMenu ? 'rotate-180' : ''}`} />
              </button>
              {showExportMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowExportMenu(false)} aria-hidden="true" />
                  <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-50 w-44 overflow-hidden rounded-xl border border-[#2b090d]/10 bg-white py-1 shadow-[0_12px_40px_rgba(43,9,13,0.15)]">
                    {[
                      { label: 'PDF', run: () => exportToPDF(collectPages(), docName, currentFont, parseInt(currentSize)) },
                      { label: 'Word (.docx)', run: () => exportToDocxFormat(collectPages(), docName, currentFont, parseInt(currentSize)) },
                    ].map((o, i) => (
                      <button
                        key={o.label}
                        type="button"
                        role="menuitem"
                        autoFocus={i === 0}
                        onClick={() => { o.run(); setShowExportMenu(false); }}
                        className="block w-full px-4 py-2.5 text-left text-[13px] font-semibold text-[#2b090d]/85 hover:bg-[#521118]/5 hover:text-[#521118] focus-visible:bg-[#521118]/5 focus-visible:outline-none"
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Formatting toolbar */}
        <div className="relative z-20 shrink-0 border-b border-[#2b090d]/5 bg-white/60 px-2 py-1.5">
          <div role="toolbar" aria-label="Formatting" className="no-scrollbar mx-auto flex max-w-[960px] items-center gap-0.5 overflow-x-auto sm:flex-wrap sm:justify-center sm:overflow-visible">
            <Btn onPress={() => exec('undo')} label="Undo (Ctrl+Z)"><Undo2 size={15} aria-hidden="true" /></Btn>
            <Btn onPress={() => exec('redo')} label="Redo (Ctrl+Y)"><Redo2 size={15} aria-hidden="true" /></Btn>
            <Divider />
            <Dropdown
              keepFocus
              size="sm"
              ariaLabel="Paragraph style"
              title="Paragraph style"
              value={currentBlock}
              onChange={(v) => { setCurrentBlock(v); exec('formatBlock', v); }}
              options={PARA_STYLES.map((s) => ({ value: s.tag, label: s.label }))}
              menuMinWidth={150}
              className="h-8 shrink-0 rounded-lg px-1.5 text-[13px] font-semibold text-[#2b090d] hover:bg-black/5"
            />
            <Dropdown
              keepFocus
              size="sm"
              ariaLabel="Font"
              title="Font"
              value={currentFont}
              onChange={(v) => { setCurrentFont(v); exec('fontName', v); }}
              options={FONT_FAMILIES.map((f) => ({ value: f, label: f, style: { fontFamily: f } }))}
              menuMinWidth={170}
              className="h-8 w-28 shrink-0 rounded-lg px-1.5 text-[13px] font-semibold text-[#2b090d] hover:bg-black/5"
            />
            <Dropdown
              keepFocus
              size="sm"
              ariaLabel="Font size"
              title="Font size"
              value={currentSize}
              onChange={(v) => {
                setCurrentSize(v);
                exec('fontSize', '7');
                document.getElementById(editorId(activePageIndex))?.querySelectorAll('font[size="7"]').forEach((el) => {
                  (el as HTMLElement).removeAttribute('size');
                  (el as HTMLElement).style.fontSize = `${v}pt`;
                });
              }}
              options={FONT_SIZES.map((s) => ({ value: s, label: s }))}
              menuMinWidth={72}
              className="h-8 shrink-0 rounded-lg px-1.5 text-[13px] font-semibold text-[#2b090d] hover:bg-black/5"
            />
            <Divider />
            <Btn active={fmt.bold} onPress={() => exec('bold')} label="Bold (Ctrl+B)"><b className="font-serif text-[14px]">B</b></Btn>
            <Btn active={fmt.italic} onPress={() => exec('italic')} label="Italic (Ctrl+I)"><i className="font-serif text-[14px]">I</i></Btn>
            <Btn active={fmt.underline} onPress={() => exec('underline')} label="Underline (Ctrl+U)"><u className="font-serif text-[14px]">U</u></Btn>
            <Btn active={fmt.strike} onPress={() => exec('strikeThrough')} label="Strikethrough"><s className="font-serif text-[14px]">S</s></Btn>
            <Divider />
            <label className="relative grid h-8 min-w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[#2b090d]/70 hover:bg-[#2b090d]/5" title="Text colour">
              <span className="font-serif text-[14px] font-black" style={{ color: textColor }} aria-hidden="true">A</span>
              <input type="color" aria-label="Text colour" value={textColor} onChange={(e) => { setTextColor(e.target.value); exec('foreColor', e.target.value); }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
            <label className="relative grid h-8 min-w-8 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-[#2b090d]/5" title="Highlight colour">
              <span className="size-3.5 rounded-full border border-black/10" style={{ backgroundColor: hlColor }} aria-hidden="true" />
              <input type="color" aria-label="Highlight colour" value={hlColor} onChange={(e) => { setHlColor(e.target.value); exec('hiliteColor', e.target.value); }} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            </label>
            <Btn onPress={() => exec('hiliteColor', 'transparent')} label="Remove highlight"><span className="text-[12px] font-bold text-[#2b090d]/60 line-through">H</span></Btn>
            <Divider />
            <Btn onPress={() => exec('justifyLeft')} label="Align left">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="0" y="1" width="14" height="1.5" rx="0.5" /><rect x="0" y="4.5" width="10" height="1.5" rx="0.5" /><rect x="0" y="8" width="14" height="1.5" rx="0.5" /><rect x="0" y="11.5" width="8" height="1.5" rx="0.5" /></svg>
            </Btn>
            <Btn onPress={() => exec('justifyCenter')} label="Centre">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="0" y="1" width="14" height="1.5" rx="0.5" /><rect x="2" y="4.5" width="10" height="1.5" rx="0.5" /><rect x="0" y="8" width="14" height="1.5" rx="0.5" /><rect x="3" y="11.5" width="8" height="1.5" rx="0.5" /></svg>
            </Btn>
            <Btn onPress={() => exec('justifyRight')} label="Align right">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="0" y="1" width="14" height="1.5" rx="0.5" /><rect x="4" y="4.5" width="10" height="1.5" rx="0.5" /><rect x="0" y="8" width="14" height="1.5" rx="0.5" /><rect x="6" y="11.5" width="8" height="1.5" rx="0.5" /></svg>
            </Btn>
            <Btn onPress={() => exec('justifyFull')} label="Justify">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><rect x="0" y="1" width="14" height="1.5" rx="0.5" /><rect x="0" y="4.5" width="14" height="1.5" rx="0.5" /><rect x="0" y="8" width="14" height="1.5" rx="0.5" /><rect x="0" y="11.5" width="14" height="1.5" rx="0.5" /></svg>
            </Btn>
            <Divider />
            <Btn onPress={() => exec('insertUnorderedList')} label="Bulleted list">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><circle cx="1.5" cy="2" r="1.5" /><rect x="4" y="1" width="10" height="1.5" rx="0.5" /><circle cx="1.5" cy="7" r="1.5" /><rect x="4" y="6" width="10" height="1.5" rx="0.5" /><circle cx="1.5" cy="12" r="1.5" /><rect x="4" y="11" width="10" height="1.5" rx="0.5" /></svg>
            </Btn>
            <Btn onPress={() => exec('insertOrderedList')} label="Numbered list">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><text x="0" y="4" fontSize="4.5" fontWeight="bold">1.</text><rect x="4" y="1" width="10" height="1.5" rx="0.5" /><text x="0" y="9" fontSize="4.5" fontWeight="bold">2.</text><rect x="4" y="6" width="10" height="1.5" rx="0.5" /></svg>
            </Btn>
            <div className="relative shrink-0">
              <Btn onPress={() => setTableOpen((v) => !v)} label="Insert table" active={tableOpen}><Table2 size={15} aria-hidden="true" /></Btn>
              {tableOpen && (
                <div role="dialog" aria-label="Insert table" className="fixed left-1/2 top-28 z-50 w-52 -translate-x-1/2 rounded-xl border border-[#2b090d]/10 bg-white p-3 shadow-[0_12px_40px_rgba(43,9,13,0.15)] sm:absolute sm:top-[calc(100%+6px)]">
                  <div className="grid grid-cols-2 gap-2">
                    {(['rows', 'cols'] as const).map((k) => (
                      <label key={k} className="text-[12px] font-semibold text-[#2b090d]/75">
                        {k === 'rows' ? 'Rows' : 'Columns'}
                        <input
                          type="number"
                          min={1}
                          max={k === 'rows' ? 20 : 10}
                          value={tableSize[k]}
                          autoFocus={k === 'rows'}
                          onChange={(e) => setTableSize((s) => ({ ...s, [k]: Number(e.target.value) }))}
                          onKeyDown={(e) => e.key === 'Enter' && insertTable()}
                          className="mt-1 h-9 w-full rounded-lg border border-[#2b090d]/15 px-2 text-[14px] text-[#2b090d] outline-none focus:border-[#521118]/50"
                        />
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={insertTable} className="mt-3 h-9 w-full rounded-lg bg-[#521118] text-[13px] font-semibold text-white hover:bg-[#2b090d]">Insert table</button>
                </div>
              )}
            </div>
            <Divider />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleAutocomplete}
              aria-pressed={autocompleteOn}
              title={autocompleteOn ? 'Autocomplete is on: pause while typing for a suggestion' : 'Turn on autocomplete suggestions'}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold transition-colors ${autocompleteOn ? 'bg-[#521118]/10 text-[#521118]' : 'text-[#2b090d]/70 hover:bg-[#2b090d]/5'}`}
            >
              <Sparkles size={14} aria-hidden="true" /> Autocomplete {autocompleteOn ? 'on' : 'off'}
            </button>
          </div>
        </div>

        {/* Document */}
        <div
          ref={viewportRef}
          id="editor-viewport"
          className="editor-scrollbar relative z-0 flex flex-1 select-text flex-col items-center gap-10 overflow-y-auto overflow-x-hidden px-2 pb-24 pt-6 sm:px-6"
        >
          {showOutlinePrompt && (
            <div className="flex w-full max-w-[816px] shrink-0 flex-col gap-3 rounded-2xl border border-[#521118]/15 bg-white/70 p-4 sm:flex-row sm:items-center">
              <p className="flex-1 text-[14px] leading-relaxed text-[#2b090d]/80">
                <strong className="font-semibold text-[#2b090d]">Writing a thesis?</strong> Start from the standard outline: preliminary pages, Chapters 1 to 5, and references. You can also add chapters one at a time from the outline.
              </p>
              <button
                type="button"
                onClick={() => addChapters(THESIS_OUTLINE)}
                className="h-10 shrink-0 rounded-xl bg-[#521118] px-4 text-[13px] font-semibold text-white hover:bg-[#2b090d]"
              >
                Add thesis outline
              </button>
            </div>
          )}
          {pages.map((page, idx) => (
            <PageSheet
              key={page.id}
              page={page}
              idx={idx}
              total={pages.length}
              isActive={activePageIndex === idx}
              proposals={proposals.filter((p) => p.pageId === page.id)}
              acceptProposal={acceptProposal}
              rejectProposal={rejectProposal}
              onPageFocus={() => { if (activePageIndex !== idx) setActivePageIndex(idx); }}
              onInput={() => save()}
              onKeyDown={handleKeyDown}
              onBlur={clearGhost}
              currentFont={currentFont}
              currentSize={currentSize}
              paperSize={paperSize}
              headerContent={headerContent}
              footerContent={footerContent}
              onHeaderChange={(val) => { setHeaderContent(val); save(); }}
              onFooterChange={(val) => { setFooterContent(val); save(); }}
            />
          ))}
        </div>

        {ghostVisible && (
          <div aria-hidden="true" className="pointer-events-none absolute bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[#2b090d] px-4 py-1.5 text-[12px] font-semibold text-[#f5f2ed] shadow-lg">
            Tab to accept · Esc to dismiss
          </div>
        )}
      </div>

      {/* Writing tools: one panel with tabs. Docked beside the page on wide screens, a drawer otherwise. */}
      {panel && <div className="absolute inset-0 z-40 bg-[#2b090d]/25 xl:hidden" onClick={() => setPanel(null)} aria-hidden="true" />}
      <aside
        aria-label="Writing tools"
        onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); closePanel(); } }}
        className={`${panel ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-50 w-full flex-col border-l border-[#2b090d]/10 bg-[#fdfcfa] shadow-[-12px_0_40px_rgba(43,9,13,0.12)] sm:w-[380px] xl:static xl:z-auto xl:w-[360px] xl:shadow-none`}
      >
        <div className="flex shrink-0 items-center gap-1 border-b border-[#2b090d]/10 pl-2 pr-16 pt-2 md:pr-2">
          <div role="tablist" aria-label="Writing tools" className="flex flex-1 gap-1">
            {([['copilot', 'Co-pilot'], ['cite', 'Sources and citations']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`tool-tab-${key}`}
                aria-selected={panel === key}
                aria-controls={`tool-panel-${key}`}
                onClick={() => setPanel(key)}
                className={`-mb-px border-b-2 px-3 py-2.5 text-[13px] font-semibold transition-colors ${panel === key ? 'border-[#521118] text-[#521118]' : 'border-transparent text-[#2b090d]/65 hover:text-[#2b090d]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={closePanel} aria-label="Close writing tools" className="mb-1 grid size-9 place-items-center rounded-lg text-[#2b090d]/65 hover:bg-[#2b090d]/5 hover:text-[#2b090d]">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div id="tool-panel-copilot" role="tabpanel" aria-labelledby="tool-tab-copilot" hidden={panel !== 'copilot'} className="min-h-0 flex-1">
          <VaultCopilot
            vaultSources={vaultSources}
            folderName={folder.name}
            citationFormat={citationFormat}
            selectedText={selectedText}
            getDocumentText={documentText}
            onApplyEdit={handleApplyEdit}
            onInsertCitation={insertCitation}
          />
        </div>
        <div id="tool-panel-cite" role="tabpanel" aria-labelledby="tool-tab-cite" hidden={panel !== 'cite'} className="min-h-0 flex-1">
          <CitationsPanel
            sources={citableSources}
            vaultIds={vaultSources.map((s) => s.id)}
            documentText={docText}
            citationFormat={citationFormat}
            onFormatChange={(f) => { setCitationFormat(f); persist(collectPages(), { citationFormat: f }); }}
            onInsertInlineCitation={insertCitation}
            onInsertBibliography={handleInsertBibliography}
          />
        </div>
      </aside>

      <p aria-live="polite" className="sr-only">{announce}</p>
      <UndoToast toast={toast} onDismiss={dismissToast} />

      <style>{`
        [contenteditable][data-placeholder]:empty::before { content: attr(data-placeholder); color: #8a817c; pointer-events: none; font-style: italic; }
        .writer-hf:empty::before { opacity: 0; }
        .writer-hf:focus:empty::before, section:hover > .writer-hf:empty::before, section:hover .writer-hf:empty::before { opacity: 1; }
        .ai-proposal { background: rgba(82,17,24,0.08); border-bottom: 2px dashed rgba(82,17,24,0.45); border-radius: 3px; padding: 0 2px; }
        .writer-ghost { color: #8a817c; user-select: none; pointer-events: none; }
        .writer-ref { padding-left: 2.5em; text-indent: -2.5em; text-align: left !important; }
        .writer-body h1 { font-size: 2em; font-weight: 800; margin: .8em 0 .5em; line-height: 1.2; letter-spacing: -0.01em; }
        .writer-body h2 { font-size: 1.5em; font-weight: 700; margin: .8em 0 .4em; line-height: 1.3; }
        .writer-body h3 { font-size: 1.2em; font-weight: 700; margin: .9em 0 .3em; line-height: 1.4; color: #521118; }
        .writer-body h4 { font-size: 1.05em; font-weight: 700; margin: 1em 0 .3em; line-height: 1.5; }
        .writer-body p  { margin: 0 0 .8em; text-align: justify; hyphens: auto; }
        .writer-body ul { list-style-type: disc; padding-left: 2em; margin: .8em 0; }
        .writer-body ol { list-style-type: decimal; padding-left: 2em; margin: .8em 0; }
        .writer-body table { border-collapse: collapse; margin: 1.2em 0; width: 100%; }
        .writer-body td, .writer-body th { border: 1px solid #d6d3d1; padding: 8px 10px; min-width: 48px; text-align: left; vertical-align: top; }
        .writer-body th { background-color: #f5f5f4; font-weight: 600; }
        /* Justified text on a narrow page leaves rivers of space; go ragged-right instead. */
        @container (max-width: 560px) { .writer-body p { text-align: left; } }
        .editor-scrollbar::-webkit-scrollbar { width: 8px; }
        .editor-scrollbar::-webkit-scrollbar-thumb { background-color: rgba(43,9,13,0.12); border-radius: 4px; }
      `}</style>
    </div>
  );
}
