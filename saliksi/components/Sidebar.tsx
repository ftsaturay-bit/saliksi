"use client";

import type { ReactNode } from 'react';
import {
  BookOpen, FileText, Search, Lightbulb, Code, Menu, X, Sparkles, BadgeCheck, Quote, Shield,
  ChevronLeft, ChevronRight,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import { useDevMode } from '@/lib/devModeContext';
import { useEscapeKey } from '@/lib/useEscapeKey';

const COLLAPSE_KEY = 'saliksi_sidebar_collapsed';

/** Grouped in the order a student works. Each page's header tile uses the same icon. */
const GROUPS: { label: string | null; items: { href: string; label: string; icon: ReactNode }[] }[] = [
  {
    label: 'Find',
    items: [
      { href: '/researcher', label: 'Search Engine', icon: <Search size={18} /> },
      { href: '/topic-generator', label: 'Topic Generator', icon: <Lightbulb size={18} /> },
    ],
  },
  {
    label: 'Check',
    items: [
      { href: '/credibility', label: 'Credibility Checker', icon: <BadgeCheck size={18} /> },
      { href: '/aitools', label: 'AI Tools', icon: <Sparkles size={18} /> },
    ],
  },
  {
    label: 'Write',
    items: [
      { href: '/writer', label: 'Writer', icon: <FileText size={18} /> },
      { href: '/citation', label: 'Citation Generator', icon: <Quote size={18} /> },
      { href: '/defenders', label: 'Thesis Defenders', icon: <Shield size={18} /> },
    ],
  },
  {
    // Everything above saves into the Library, so it sits on its own under a divider.
    label: null,
    items: [{ href: '/library', label: 'Library', icon: <BookOpen size={18} /> }],
  },
];

export default function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const { isDevModeEnabled, setDevModeEnabled, setPaneExpanded } = useDevMode();
  const [devDialog, setDevDialog] = useState<null | 'on' | 'off'>(null);
  // On phones the sidebar is an off-screen drawer; on desktop it is always visible.
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Remember whether the student collapsed the sidebar.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser storage after mount
    if (localStorage.getItem(COLLAPSE_KEY) === '1') setIsCollapsed(true);
  }, []);

  const toggleCollapsed = () => {
    setIsCollapsed((c) => {
      localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      return !c;
    });
  };

  // Ctrl+B (Cmd+B on Mac) collapses or expands the sidebar, unless the student is typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b' || e.shiftKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close the phone menu after navigating to another page (state adjusted during render, as React recommends).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setIsMobileMenuOpen(false);
  }

  useEscapeKey(isMobileMenuOpen, () => setIsMobileMenuOpen(false));
  useEscapeKey(devDialog !== null, () => setDevDialog(null));

  const drawerHidden = !isDesktop && !isMobileMenuOpen;
  // The phone drawer always shows labels.
  const collapsed = isCollapsed && isDesktop;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Mobile Toggle Button */}
      <button
        onClick={() => setIsMobileMenuOpen(true)}
        aria-label="Open menu"
        aria-expanded={isMobileMenuOpen}
        aria-controls="app-sidebar"
        className="md:hidden fixed top-4 right-4 z-[60] bg-[#e8e4df] p-2.5 rounded-xl border border-[#2b090d]/10 text-[#521118] hover:bg-white transition-colors"
      >
        <Menu size={24} aria-hidden="true" />
      </button>

      {/* Mobile Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 bg-[#2b090d]/40 z-[65]"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      <aside
        id="app-sidebar"
        aria-label="Main navigation"
        // While the phone drawer is closed it sits off-screen; inert keeps Tab and screen readers out of it.
        inert={drawerHidden}
        className={`${collapsed ? 'w-20' : 'w-64'}
        bg-[#e8e4df] border-r border-[#2b090d]/10
        flex flex-col h-screen shrink-0 z-[70] transition-[width,transform] duration-200 ease-out
        fixed md:sticky top-0 left-0
        ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>

        {/* The flap: a tab on the sidebar's edge, joined to it like a folder tab. Click to collapse or expand. */}
        <button
          onClick={toggleCollapsed}
          title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          aria-keyshortcuts="Control+B"
          className="group hidden md:flex absolute left-full top-1/2 -translate-y-1/2 -ml-px h-16 w-4 items-center justify-center rounded-r-lg border border-l-0 border-[#2b090d]/10 bg-[#e8e4df] text-[#521118]/50 hover:w-5 hover:text-[#521118] hover:bg-[#dfd9d2] transition-[width,color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-[#521118]"
        >
          {collapsed
            ? <ChevronRight size={14} strokeWidth={2.5} aria-hidden="true" />
            : <ChevronLeft size={14} strokeWidth={2.5} aria-hidden="true" />}
        </button>

        {/* Mobile Close Button */}
        <button
          onClick={() => setIsMobileMenuOpen(false)}
          aria-label="Close menu"
          className="md:hidden absolute top-4 right-4 z-50 p-2.5 text-[#521118]/70 hover:text-[#2b090d] transition-colors"
        >
          <X size={24} aria-hidden="true" />
        </button>

        <Link
          href="/researcher"
          aria-label="saLiksi home"
          className="px-5 py-6 border-b border-[#2b090d]/10 flex items-center hover:bg-[#2b090d]/5 transition-colors overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
          <img src="/logo.png" alt="" className="w-10 h-10 object-contain shrink-0" draggable="false" />
          {!collapsed && (
            <span className="ml-3 font-black text-xl tracking-tight text-[#521118] font-serif whitespace-nowrap">saLiksi</span>
          )}
        </Link>

        <nav className="flex-1 px-4 py-4 overflow-y-auto overflow-x-hidden">
          {GROUPS.map((group, gi) => (
            <div key={group.label ?? `group-${gi}`} className={gi > 0 ? 'mt-4' : ''}>
              {!collapsed && group.label ? (
                <h2 className="px-3 mb-1.5 text-xs font-bold uppercase tracking-wider text-[#521118]/70">{group.label}</h2>
              ) : (
                gi > 0 && <div className="mx-3 mb-4 border-t border-[#2b090d]/10" aria-hidden="true" />
              )}
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <NavItem {...item} active={isActive(item.href)} collapsed={collapsed} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-[#2b090d]/10 space-y-1 shrink-0">
          <button
            onClick={() => setDevDialog(isDevModeEnabled ? 'off' : 'on')}
            title={collapsed ? 'Developer panel' : undefined}
            aria-label={collapsed ? 'Developer panel' : undefined}
            aria-pressed={isDevModeEnabled}
            className={`${footerBtn} ${isDevModeEnabled ? '!text-[#521118] bg-[#521118]/10' : ''}`}
          >
            <span className="shrink-0 w-6 flex items-center justify-center" aria-hidden="true"><Code size={16} /></span>
            {!collapsed && <span className="truncate">{isDevModeEnabled ? 'Developer panel: on' : 'Developer panel'}</span>}
          </button>
        </div>
      </aside>

      {devDialog && (
        <div
          className="fixed inset-0 z-[200] bg-[#2b090d]/40 flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setDevDialog(null); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="dev-dialog-title" className="bg-[#FAF8F5] text-[#2b090d] p-7 rounded-2xl max-w-sm w-full border border-[#2b090d]/10 shadow-xl shadow-[#2b090d]/15">
            <h2 id="dev-dialog-title" className="text-xl font-semibold font-serif text-[#2b090d]">
              {devDialog === 'on' ? 'Show the developer panel?' : 'Hide the developer panel?'}
            </h2>
            <p className="mt-2 mb-7 text-sm text-stone-600 leading-relaxed">
              {devDialog === 'on'
                ? 'A panel opens at the edge of the screen showing what the AI is doing behind the scenes: its requests, scores and timing. It is meant for demos and debugging.'
                : 'The panel closes and the AI activity log stops showing. You can turn it back on any time.'}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setDevDialog(null)}
                autoFocus
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-[#521118] hover:bg-[#521118]/[0.06] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const on = devDialog === 'on';
                  setDevModeEnabled(on);
                  setPaneExpanded(on);
                  setDevDialog(null);
                }}
                className="min-h-11 px-5 rounded-xl text-sm font-semibold bg-[#521118] text-[#f5f2ed] hover:bg-[#2b090d] transition-colors"
              >
                {devDialog === 'on' ? 'Show panel' : 'Hide panel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const footerBtn =
  'w-full flex items-center gap-3 px-3 min-h-10 rounded-xl text-sm font-medium text-[#2b090d]/70 hover:bg-[#2b090d]/[0.06] hover:text-[#2b090d] transition-colors';

function NavItem({ href, icon, label, active, collapsed }: { href: string; icon: ReactNode; label: string; active: boolean; collapsed: boolean }) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? 'page' : undefined}
      className={`w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-semibold transition-colors ${active
        ? 'bg-[#521118] text-[#f5f2ed]'
        : 'text-[#2b090d]/75 hover:bg-[#2b090d]/[0.06] hover:text-[#2b090d]'
        }`}
    >
      <span className="shrink-0 w-6 flex items-center justify-center" aria-hidden="true">{icon}</span>
      {!collapsed && <span className="truncate whitespace-nowrap">{label}</span>}
    </Link>
  );
}
