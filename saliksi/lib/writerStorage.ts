// lib/writerStorage.ts
// NOTE: This now reads/writes from the SAME key as libraryStore (dunong_library_v2)
// so Library and Writer share one unified data store.

import type { Folder, Notebook, SavedArticle } from './libraryStore';
import type { VaultSource, Author } from './writer.types';

// Keeps its original "dunong" name on purpose: renaming it would hide data students already saved.
const STORAGE_KEY = 'dunong_library_v2';

// ─── Low-level helpers ────────────────────────────────────────────────────────

function readFolders(): Folder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeFolders(folders: Folder[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
}

// ─── Folder Operations ────────────────────────────────────────────────────────

export function getFolders(): Folder[] {
  return readFolders();
}

export function getFolderById(folderId: string): Folder | null {
  return readFolders().find((f) => f.id === folderId) ?? null;
}

// ─── Notebook Operations ──────────────────────────────────────────────────────

export function getNotebookById(notebookId: string): { notebook: Notebook; folder: Folder } | null {
  const folders = readFolders();
  for (const folder of folders) {
    const nb = folder.notebooks.find((n) => n.id === notebookId);
    if (nb) return { notebook: nb, folder };
  }
  return null;
}

export function saveNotebook(notebookId: string, updates: Partial<Notebook>): Notebook | null {
  const folders = readFolders();
  for (const folder of folders) {
    const idx = folder.notebooks.findIndex((n) => n.id === notebookId);
    if (idx !== -1) {
      folder.notebooks[idx] = {
        ...folder.notebooks[idx],
        ...updates,
        updatedAt: Date.now(),
      };
      writeFolders(folders);
      return folder.notebooks[idx];
    }
  }
  return null;
}

export function renameNotebook(notebookId: string, newName: string): void {
  saveNotebook(notebookId, { name: newName.trim() });
}

export function deleteNotebook(notebookId: string): boolean {
  const folders = readFolders();
  for (const folder of folders) {
    const idx = folder.notebooks.findIndex((n) => n.id === notebookId);
    if (idx !== -1) {
      folder.notebooks.splice(idx, 1);
      writeFolders(folders);
      return true;
    }
  }
  return false;
}

// ─── Vault Operations ─────────────────────────────────────────────────────────

// Helper to ensure authors is always an array of Author objects
function ensureAuthors(authors: any): Author[] {
  if (Array.isArray(authors)) {
    return authors.map((a: any) => {
      if (typeof a === 'object' && a !== null) return a;
      const parts = String(a).split(/\s+/);
      if (parts.length === 1) return { firstName: "", lastName: parts[0] };
      return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
    });
  }
  if (!authors) return [{ firstName: "", lastName: "Unknown" }];
  const parts = String(authors).split(/\s+/);
  if (parts.length === 1) return [{ firstName: "", lastName: parts[0] }];
  return [{ firstName: parts[0], lastName: parts.slice(1).join(" ") }];
}

function articleToSource(article: SavedArticle, addedAt?: number | string): VaultSource {
  return {
    id: article.id,
    title: article.title,
    authors: ensureAuthors(article.authors),
    year: article.year,
    journal: article.journal,
    abstract: article.abstract,
    url: article.url,
    addedAt: new Date(addedAt ?? article.savedAt ?? Date.now()).toISOString(),
  };
}

/**
 * The folder's Vault, resolved into sources the Co-pilot can cite.
 * Only what the student ticked into the Vault counts: when it is empty the
 * Co-pilot answers from general knowledge, as the Library tells them.
 */
export function getVaultSources(folderId: string): VaultSource[] {
  const folder = getFolderById(folderId);
  if (!folder) return [];

  const sources: VaultSource[] = [];
  for (const vf of folder.vault ?? []) {
    const linkedFolder = vf.linkedFolderId ? getFolderById(vf.linkedFolderId) : null;
    if (vf.type === 'article' && vf.linkedArticleId) {
      const article = linkedFolder?.articles.find((a) => a.id === vf.linkedArticleId);
      if (article) sources.push(articleToSource(article, vf.addedAt));
    } else if (vf.type === 'notebook' && vf.linkedNotebookId) {
      const nb = linkedFolder?.notebooks.find((n) => n.id === vf.linkedNotebookId);
      if (nb) {
        const html = nb.pages?.length ? nb.pages.map((p) => p.content).join(' ') : nb.content ?? '';
        const plainContent = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        sources.push({
          id: nb.id,
          title: nb.name,
          authors: [{ firstName: '(Notebook)', lastName: '' }],
          year: new Date(nb.updatedAt).getFullYear().toString(),
          abstract: plainContent.slice(0, 500),
          addedAt: new Date(nb.updatedAt).toISOString(),
        });
      }
    } else if (vf.dataUrl) {
      sources.push({
        id: vf.id,
        title: vf.name,
        authors: [{ firstName: '(Uploaded file)', lastName: '' }],
        year: new Date(vf.addedAt ?? Date.now()).getFullYear().toString(),
        abstract: `Uploaded file: ${vf.name} (${vf.type})`,
        addedAt: new Date(vf.addedAt ?? Date.now()).toISOString(),
      });
    }
  }
  return sources;
}

/**
 * Everything the student can cite by hand from this folder: the Vault first,
 * then the folder's other saved articles.
 */
export function getCitableSources(folderId: string): VaultSource[] {
  const folder = getFolderById(folderId);
  if (!folder) return [];
  const vault = getVaultSources(folderId);
  const seen = new Set(vault.map((s) => s.id));
  const rest = (folder.articles ?? []).filter((a) => !seen.has(a.id)).map((a) => articleToSource(a));
  return [...vault, ...rest];
}

// ─── Utilities ────────────────────────────────────────────────────────────────

export function countWords(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return 0;
  return text.split(' ').filter((w) => w.length > 0).length;
}

export function formatLastSaved(ts: number | string): string {
  if (!ts) return 'Not saved';
  const date = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return 'Saved just now';
  if (diffSec < 60) return `Saved ${diffSec}s ago`;
  if (diffSec < 3600) return `Saved ${Math.floor(diffSec / 60)}m ago`;
  return `Saved at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatDate(ts: number | string): string {
  if (!ts) return '';
  const date = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}
