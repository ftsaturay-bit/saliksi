// DOM helpers for the Writer's editable pages: finding text the Co-pilot refers to, placing its
// suggested edits as reviewable proposals, and keeping autocomplete ghost text out of saved work.

export interface ParsedEdit {
  newText: string;
  replaceText: string | null;
  insertAfter: string | null;
}

const tag = (raw: string, name: string) => raw.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i'))?.[1]?.trim() || null;

/** Reads the Co-pilot's <DOCUMENT_EDIT> body. Markdown bold/italics are dropped: the page has its own formatting. */
export function parseEdit(raw: string): ParsedEdit {
  const clean = (s: string) => s
    .replace(/<\/?INLINE_CITATION>/gi, '')
    .replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)\*(\S.+?)\*/g, '$1$2').trim();
  const newText = tag(raw, 'NEW_TEXT') ?? raw.replace(/<\/?[A-Z_]+>/g, '');
  const insertAfter = tag(raw, 'INSERT_AFTER');
  return {
    newText: clean(newText),
    replaceText: tag(raw, 'REPLACE_TEXT'),
    insertAfter: insertAfter && insertAfter.toUpperCase() !== 'START' ? insertAfter : insertAfter ? 'START' : null,
  };
}

const GHOST = '[data-ghost], #saliksi-ghost-text';

/** A page's HTML as it should be saved: no ghost text. */
export function cleanHtml(el: HTMLElement): string {
  if (!el.querySelector(GHOST)) return el.innerHTML;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(GHOST).forEach((g) => g.remove());
  return copy.innerHTML;
}

export function removeGhosts(root: ParentNode = document) {
  root.querySelectorAll(GHOST).forEach((g) => g.remove());
}

/** Older drafts may have ghost text saved into them; strip it when they load. */
export function stripGhostHtml(html: string): string {
  if (!html.includes('saliksi-ghost-text') && !html.includes('data-ghost')) return html;
  const t = document.createElement('template');
  t.innerHTML = html;
  t.content.querySelectorAll(GHOST).forEach((g) => g.remove());
  const div = document.createElement('div');
  div.append(t.content);
  return div.innerHTML;
}

const BLOCK = 'p, h1, h2, h3, h4, h5, h6, li, td, th, div, blockquote';

/**
 * Finds `needle` in the visible text of `root`, ignoring differences in whitespace and case,
 * and returns it as a Range. Paragraph breaks count as a space.
 */
export function findTextRange(root: HTMLElement, needle: string): Range | null {
  const query = needle.replace(/\s+/g, ' ').trim();
  if (!query) return null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(GHOST) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let text = '';
  const map: { node: Text; offset: number }[] = [];
  let prevSpace = true;
  let prevBlock: Element | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const block = n.parentElement?.closest(BLOCK) ?? null;
    if (block !== prevBlock && !prevSpace) {
      text += ' ';
      map.push({ node: n, offset: 0 });
      prevSpace = true;
    }
    prevBlock = block;
    const s = n.data;
    for (let i = 0; i < s.length; i++) {
      const isSpace = /[\s ]/.test(s[i]);
      if (isSpace && prevSpace) continue;
      text += isSpace ? ' ' : s[i];
      map.push({ node: n, offset: i });
      prevSpace = isSpace;
    }
  }

  let at = text.indexOf(query);
  if (at < 0) at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return null;
  const start = map[at];
  const end = map[at + query.length - 1];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

/** Builds the inline proposal: the suggested text, marked so it can be accepted or rejected. */
export function makeProposal(id: string, text: string, originalHtml: string | null): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'ai-proposal';
  span.dataset.proposalId = id;
  if (originalHtml !== null) span.dataset.originalHtml = encodeURIComponent(originalHtml);
  text.split(/\n{2,}|\n/).forEach((line, i) => {
    if (i) span.append(document.createElement('br'));
    span.append(line.trim());
  });
  return span;
}

export function fragmentHtml(frag: DocumentFragment): string {
  const div = document.createElement('div');
  div.append(frag);
  return div.innerHTML;
}

export function htmlToFragment(html: string): DocumentFragment {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}
