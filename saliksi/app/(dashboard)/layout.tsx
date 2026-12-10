import Sidebar from '@/components/Sidebar';
import { LibraryProvider } from '@/lib/libraryContext';
import { DevModeProvider } from '@/lib/devModeContext';
import DevModeOverlay from '@/components/DevModeOverlay';
import MotionProvider from '@/components/MotionProvider';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MotionProvider>
    <DevModeProvider>
      <LibraryProvider>
        <div className="flex min-h-screen overflow-x-hidden">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-xl focus:bg-[#521118] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
          >
            Skip to main content
          </a>
          <Sidebar />
          <div id="main-content" tabIndex={-1} className="focus:outline-none flex-1 bg-[#FAF8F5] flex flex-col *:shrink-0 overflow-y-auto overflow-x-hidden h-screen relative min-w-0 custom-scrollbar">
            {/* Grain/Noise Overlay */}
            <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-[100] opacity-[0.035] noise-texture mix-blend-multiply" />
            
            {/* Decorative Background Blur - Warm Theme */}
            <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden bg-[#f5f2ed]">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full">
                <div className="absolute -top-20 -left-20 w-96 h-96 bg-rose-100/40 rounded-full blur-3xl opacity-60" />
                <div className="absolute top-1/2 -right-20 w-[35rem] h-[35rem] bg-amber-100/30 rounded-full blur-3xl opacity-60" />
              </div>
            </div>
            {children}
            {/* Global Header Gradient */}
            <div className="fixed top-0 inset-x-0 h-96 bg-gradient-to-b from-[#521118]/5 to-transparent pointer-events-none z-40" />
          </div>
          <DevModeOverlay />
        </div>
      </LibraryProvider>
    </DevModeProvider>
    </MotionProvider>
  );
}
