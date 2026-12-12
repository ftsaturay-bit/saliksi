'use client';

import { useState, useEffect, Suspense, useMemo, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import type { Notebook } from '@/lib/libraryStore';
import { useLibrary } from '@/lib/libraryContext';
import { formatDate } from '@/lib/writerStorage';
import PageHeader from '@/components/PageHeader';
import {
  Plus,
  Search,
  Folder as FolderIcon,
  FolderOpen,
  FileText,
  Trash2,
  Shield,
  ArrowRight,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import dynamic from 'next/dynamic';

// The editor (Tiptap plus Word/PDF export) is only needed once a notebook is opened,
// so it loads then instead of with the notebook list.
const WriterEditor = dynamic(() => import('./WriterEditor'), { ssr: false });
import { useEscapeKey } from "@/lib/useEscapeKey";
import { useDialogFocus } from "@/lib/useDialogFocus";
import UndoToast, { useUndoToast } from "@/components/ui/UndoToast";

type View = 'select' | 'editor';

function WriterPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { folders, addNotebook, removeNotebook, restoreNotebook, addFolder, activeFolderId, setActiveFolderId } = useLibrary();

  // Start in the editor when the link names a notebook, so the studio doesn't flash first.
  const linked = Boolean(searchParams.get('folderId') && searchParams.get('notebookId'));
  const [view, setView] = useState<View>(linked ? 'editor' : 'select');
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(linked ? searchParams.get('notebookId') : null);
  const [search, setSearch] = useState('');
  // One name dialog for both new notebooks and new collections.
  const [dialog, setDialog] = useState<null | 'notebook' | 'collection'>(null);
  const [nameDraft, setNameDraft] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  useEscapeKey(dialog !== null, () => setDialog(null));
  useDialogFocus(dialogRef, dialog !== null);
  const { toast, show: showToast, dismiss: dismissToast } = useUndoToast();

  // Handle deep links, including a new link while the Writer is already open.
  const fid = searchParams.get('folderId');
  const nid = searchParams.get('notebookId');
  const [seenLink, setSeenLink] = useState(`${fid}|${nid}`);
  if (seenLink !== `${fid}|${nid}`) {
    setSeenLink(`${fid}|${nid}`);
    if (fid && nid) {
      setActiveNotebookId(nid);
      setView('editor');
    }
  }
  useEffect(() => {
    if (fid && nid) setActiveFolderId(fid);
  }, [fid, nid, setActiveFolderId]);

  const openNotebook = (nb: Notebook, folderId: string) => {
    setActiveNotebookId(nb.id);
    setActiveFolderId(folderId);
    setView('editor');
  };

  const openDialog = (kind: 'notebook' | 'collection') => {
    setNameDraft('');
    setDialog(kind);
  };

  const submitDialog = () => {
    const name = nameDraft.trim();
    if (!name) return;
    if (dialog === 'collection') {
      const id = addFolder(name);
      setActiveFolderId(id);
      setDialog(null);
      return;
    }
    if (!activeFolderId) return;
    const id = addNotebook(activeFolderId, name);
    setActiveNotebookId(id);
    setView('editor');
    setDialog(null);
  };

  const handleDelete = (folderId: string, nb: Notebook) => {
    const folder = folders.find((f) => f.id === folderId);
    const index = folder?.notebooks.findIndex((n) => n.id === nb.id) ?? 0;
    removeNotebook(folderId, nb.id);
    showToast(`Deleted “${nb.name}”`, () => restoreNotebook(folderId, nb, index));
  };

  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null;
  const activeNotebook = activeFolder?.notebooks.find((n) => n.id === activeNotebookId) ?? null;

  const currentFolderNbCount = activeFolder?.notebooks.length || 0;

  const filteredNotebooks = useMemo(() => {
    if (!activeFolder) return [];
    let nbs = activeFolder.notebooks;
    if (search.trim()) {
      const q = search.toLowerCase();
      nbs = nbs.filter((n) => n.name.toLowerCase().includes(q));
    }
    return [...nbs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [activeFolder, search]);

  // A deep link is still resolving its folder: show nothing for that moment rather than the studio.
  if (view === 'editor' && !activeNotebook && linked && activeFolderId !== searchParams.get('folderId')) return null;

  if (view === 'editor' && activeNotebook && activeFolder) {
    return (
      <WriterEditor
        key={activeNotebook.id}
        notebook={activeNotebook}
        folder={activeFolder}
        onBack={() => { setView('select'); setActiveNotebookId(null); router.replace('/writer'); }}
      />
    );
  }

  return (
    <div className="flex h-screen w-full bg-[#fcfaf7] overflow-hidden font-sans text-[#1a1a1a]">
      
      {/* ── Studio Sidebar ── */}
      {/* Hidden on phones, where the collection chips above the title take its place. */}
      <aside className="relative hidden md:flex flex-col bg-white border-r border-[#2b090d]/5 w-80 shrink-0 z-20">
        <div className="flex-1 overflow-y-auto px-4 space-y-2 pt-24 pb-4">
          <div className="mb-4">
           <h2 className="text-xs font-bold uppercase tracking-wider text-[#521118]/70 ml-3 mb-2">Collections</h2>
            {folders.map(f => (
              <button
                key={f.id}
                onClick={() => setActiveFolderId(f.id)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all group ${activeFolderId === f.id ? 'bg-[#521118] text-[#f5f2ed]' : 'hover:bg-[#521118]/5 text-[#521118]/70'}`}
              >
                <div className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${activeFolderId === f.id ? 'bg-white/10' : 'bg-[#521118]/5'}`}>
                  {activeFolderId === f.id ? <FolderOpen size={18} /> : <FolderIcon size={18} />}
                </div>
                <div className="flex-1 text-left overflow-hidden">
                  <p className="text-sm font-bold truncate">{f.name}</p>
                  <p className={`text-[11px] font-medium opacity-60 ${activeFolderId === f.id ? 'text-white' : 'text-[#521118]'}`}>{f.notebooks.length} {f.notebooks.length === 1 ? "notebook" : "notebooks"}</p>
                </div>
              </button>
            ))}
          </div>
          
          <button
            type="button"
            onClick={() => openDialog('collection')}
            className="w-full flex items-center gap-3 p-3 rounded-2xl border-2 border-dashed border-[#521118]/15 text-[#521118]/80 hover:border-[#521118]/35 hover:text-[#521118] transition"
          >
            <Plus size={20} aria-hidden="true" />
            <span className="text-sm font-bold">New collection</span>
          </button>
        </div>

        {/* saLiksi has no accounts, so instead of a user card, say where the writing lives. */}
        <div className="p-6 border-t border-[#2b090d]/5">
          <div className="flex items-start gap-3">
             <Shield size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[#521118]" />
             <p className="text-xs leading-relaxed text-stone-600">
               Your drafts are saved in this browser only. Export a notebook from the editor to keep a copy.
             </p>
          </div>
        </div>
      </aside>

      {/* ── Main Canvas ── */}
      <main className="flex-1 overflow-y-auto relative bg-[#fcfaf7]">
        {/* Background Decorative Pattern */}
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#521118 1px, transparent 1px)', backgroundSize: '32px 32px' }} />
        
        <div className="page-container-wide relative z-10 pb-12 md:pb-16">

          <PageHeader
            icon={<FileText />}
            title="Writer"
            description={activeFolder
              ? `${activeFolder.name}: ${currentFolderNbCount} ${currentFolderNbCount === 1 ? 'notebook' : 'notebooks'}, one for each chapter or paper.`
              : "Draft your chapters and papers, one notebook each."}
          />

          {/* Phone-only collection picker (the side panel is hidden on small screens). */}
          <nav aria-label="Collections" className="md:hidden -mx-5 px-5 mb-8 flex gap-2 overflow-x-auto pb-2">
            {folders.map(f => (
              <button
                key={f.id}
                onClick={() => setActiveFolderId(f.id)}
                aria-pressed={activeFolderId === f.id}
                className={`shrink-0 inline-flex items-center gap-2 min-h-11 px-4 rounded-xl text-sm font-semibold border transition ${activeFolderId === f.id ? 'bg-[#521118] text-[#f5f2ed] border-[#521118]' : 'bg-white text-[#521118] border-[#521118]/15'}`}
              >
                {activeFolderId === f.id ? <FolderOpen size={16} aria-hidden="true" /> : <FolderIcon size={16} aria-hidden="true" />}
                {f.name}
              </button>
            ))}
            <button
              onClick={() => openDialog('collection')}
              className="shrink-0 inline-flex items-center gap-2 min-h-11 px-4 rounded-xl text-sm font-semibold border-2 border-dashed border-[#521118]/25 text-[#521118]"
            >
              <Plus size={16} aria-hidden="true" /> New collection
            </button>
          </nav>

          {!activeFolder ? (
            <div className="flex items-center justify-center min-h-[400px]">
               <div className="text-center space-y-6">
                 <div className="space-y-2">
                   <h2 className="text-2xl font-bold text-[#2b090d] font-serif">Welcome to your studio</h2>
                   <p className="text-stone-500 max-w-xs mx-auto text-sm leading-relaxed">Pick a collection to start drafting. Collections hold your notebooks, one for each chapter or paper.</p>
                 </div>
               </div>
            </div>
          ) : (
            <section>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10">
                <div className="relative group">
                   <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#521118]/70 group-focus-within:text-[#521118] transition-colors" />
                   <input 
                     value={search}
                     onChange={(e) => setSearch(e.target.value)}
                     placeholder="Search notebooks..."
                     aria-label="Search notebooks"
                     className="pl-12 pr-6 py-3.5 bg-white border border-[#2b090d]/10 rounded-xl w-full sm:w-64 md:w-80 outline-none focus:ring-4 focus:ring-[#521118]/5 transition-all font-semibold text-sm text-[#2b090d] placeholder:text-[#2b090d]/65"
                   />
                </div>
                <button 
                  type="button"
                  onClick={() => openDialog('notebook')}
                  className="bg-[#521118] text-[#f5f2ed] px-6 py-3.5 rounded-xl font-semibold text-sm hover:bg-[#2b090d] transition flex items-center justify-center gap-2"
                >
                  <Plus size={18} aria-hidden="true" /> New notebook
                </button>
              </div>

              <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-8">
                <AnimatePresence mode="popLayout">
                  {filteredNotebooks.map(nb => (
                    <StudioNotebookCard 
                      key={nb.id} 
                      notebook={nb} 
                      onOpen={() => openNotebook(nb, activeFolder.id)}
                      onDelete={() => handleDelete(activeFolder.id, nb)}
                    />
                  ))}
                  {filteredNotebooks.length === 0 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="col-span-full py-16 px-6 text-center rounded-[2rem] border-2 border-dashed border-[#521118]/15 bg-white/40">
                      {search.trim() ? (
                        <>
                          <p className="font-serif text-xl font-bold text-[#2b090d]">No notebooks match “{search.trim()}”</p>
                          <button type="button" onClick={() => setSearch('')} className="mt-4 text-sm font-semibold text-[#521118] underline underline-offset-4">Clear search</button>
                        </>
                      ) : (
                        <>
                          <p className="font-serif text-xl font-bold text-[#2b090d]">No notebooks here yet</p>
                          <p className="mt-2 text-sm text-stone-600">Start one for a chapter or paper. It&apos;s saved as you write.</p>
                          <button type="button" onClick={() => openDialog('notebook')} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#521118] px-5 py-3 text-sm font-semibold text-[#f5f2ed] hover:bg-[#2b090d]">
                            <Plus size={16} aria-hidden="true" /> New notebook
                          </button>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>
          )}

        </div>
      </main>

      {/* ── Name dialog (new notebook / new collection) ── */}
      <AnimatePresence>
        {dialog && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDialog(null)}
              className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm"
            />
            <motion.div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="name-dialog-title"
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-md rounded-[2rem] border border-[#2b090d]/10 bg-[#fcfaf7] p-8 shadow-2xl"
            >
              <h2 id="name-dialog-title" className="font-serif text-2xl font-bold text-[#2b090d]">
                {dialog === 'collection' ? 'New collection' : 'New notebook'}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                {dialog === 'collection' ? 'A collection holds the notebooks for one paper or thesis.' : `In ${activeFolder?.name}`}
              </p>
              <form onSubmit={(e) => { e.preventDefault(); submitDialog(); }} className="mt-6">
                <label htmlFor="name-dialog-input" className="text-sm font-semibold text-[#2b090d]">Name</label>
                <input
                  id="name-dialog-input"
                  data-autofocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#2b090d]/15 bg-white px-4 py-3 font-semibold text-[#2b090d] outline-none transition focus:border-[#521118]/40 focus:ring-4 focus:ring-[#521118]/5"
                  placeholder={dialog === 'collection' ? 'e.g. Thesis: student mental health' : 'e.g. Chapter 2 draft'}
                />
                <div className="mt-8 flex justify-end gap-3">
                  <button type="button" onClick={() => setDialog(null)} className="rounded-xl px-5 py-3 text-sm font-semibold text-stone-600 hover:bg-stone-100">
                    Cancel
                  </button>
                  <button type="submit" disabled={!nameDraft.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#521118] px-5 py-3 text-sm font-semibold text-[#f5f2ed] hover:bg-[#2b090d] disabled:opacity-40">
                    <Check size={16} aria-hidden="true" /> {dialog === 'collection' ? 'Create collection' : 'Create and open'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <UndoToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

function StudioNotebookCard({ notebook, onOpen, onDelete }: { notebook: Notebook; onOpen: () => void; onDelete: () => void }) {
  const words = notebook.wordCount || 0;

  // The card is one big button to open the notebook; Delete sits beside it, not inside it.
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileHover={{ y: -6 }}
      className="group relative w-full"
    >
      <div className="relative flex min-h-[19rem] w-full flex-col overflow-hidden rounded-l-md rounded-r-[2rem] border border-[#2b090d]/5 bg-white shadow-lg transition-all group-hover:border-[#521118]/20 group-hover:shadow-2xl group-focus-within:border-[#521118]/30">
        {/* Spine */}
        <div aria-hidden="true" className="absolute bottom-0 left-0 top-0 w-4 border-r border-black/5 bg-[#521118]/10" />
        <div aria-hidden="true" className="absolute left-1 top-4 flex flex-col gap-4 opacity-40">
          {[...Array(6)].map((_, i) => <div key={i} className="h-0.5 w-2 rounded-full bg-[#521118]" />)}
        </div>

        <div className="flex flex-1 flex-col p-8 pl-11">
          <div className="mb-5 flex h-12 items-start">
            <div aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl bg-[#521118]/5 text-[#521118]/70 transition-colors group-hover:bg-[#521118]/10 group-hover:text-[#521118]">
              <FileText size={20} />
            </div>
          </div>

          <h2 className="mb-4 font-serif text-2xl font-bold leading-tight text-[#2b090d] transition-colors group-hover:text-[#521118]">
            <button type="button" onClick={onOpen} className="text-left outline-none after:absolute after:inset-0 after:rounded-l-md after:rounded-r-[2rem] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-[#521118]/40">
              {notebook.name}
            </button>
          </h2>

          <div className="mt-auto space-y-3">
            <div className="flex items-center gap-3">
              <div aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-stone-100">
                <div className="h-full rounded-full bg-[#521118]/60" style={{ width: `${Math.min(100, (words / 1000) * 100)}%` }} />
              </div>
              <span className="text-xs font-semibold text-stone-600">{words.toLocaleString()} {words === 1 ? 'word' : 'words'}</span>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
              <span>Edited {formatDate(notebook.updatedAt)}</span>
              <span className="rounded-md bg-[#521118]/[0.06] px-2 py-0.5 text-[#521118]">{notebook.citationFormat || 'APA'}</span>
            </div>
            <p aria-hidden="true" className="flex items-center gap-1.5 text-xs font-semibold text-[#521118] opacity-0 transition-opacity group-hover:opacity-100">
              Continue writing <ArrowRight size={14} />
            </p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete “${notebook.name}”`}
        title="Delete notebook"
        className="absolute right-5 top-7 z-10 grid size-10 place-items-center rounded-xl text-stone-500 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </motion.div>
  );
}

/** What the server sends while the page waits for the link's query string: the same frame and title, so the page shows at once. */
function WriterShell() {
  return (
    <div className="flex h-screen w-full bg-[#fcfaf7] overflow-hidden font-sans text-[#1a1a1a]">
      <aside aria-hidden="true" className="relative hidden md:flex flex-col bg-white border-r border-[#2b090d]/5 w-80 shrink-0 z-20" />
      <main className="flex-1 overflow-y-auto relative bg-[#fcfaf7]">
        <div className="page-container-wide relative z-10 pb-12 md:pb-16">
          <PageHeader
            icon={<FileText />}
            title="Writer"
            description="Draft your chapters and papers, one notebook each."
          />
        </div>
      </main>
    </div>
  );
}

export default function WriterPage() {
  return (
    <Suspense fallback={<WriterShell />}>
      <WriterPageInner />
    </Suspense>
  );
}