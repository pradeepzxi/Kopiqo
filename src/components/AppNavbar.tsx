import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Check, Download, Printer } from 'lucide-react';
import { KopiqoLogo } from './KopiqoLogo';

interface AppNavbarProps {
  isInstalled: boolean;
  onInstallClick: () => void;
}

export function AppNavbar({ isInstalled, onInstallClick }: AppNavbarProps) {
  const { pathname } = useLocation();
  const isLanding = pathname === '/';
  const isPrint = pathname.startsWith('/print');
  const isAdmin = pathname.startsWith('/admin');

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <KopiqoLogo size={32} />
          <span className="font-display text-lg font-bold tracking-tight text-zinc-950">
            Kopiqo
          </span>
        </Link>

        {/* Student-only actions on / and /print — zero Admin links exposed */}
        {isLanding && (
          <div className="flex items-center gap-2">
            {isInstalled ? (
              <span className="hidden items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-flex">
                <Check className="h-3.5 w-3.5" />
                Installed
              </span>
            ) : (
              <button
                type="button"
                onClick={onInstallClick}
                className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-50 sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5 text-blue-600" />
                Install App
              </button>
            )}
            <Link
              to="/print"
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Open Web App</span>
            </Link>
          </div>
        )}

        {isPrint && (
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
        )}

        {isAdmin && (
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
            <Link
              to="/print"
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Student Print</span>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
