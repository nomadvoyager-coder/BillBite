import { Link } from 'react-router-dom';
import { Coffee, LogOut } from 'lucide-react';
import { IS_MOCK_MODE } from '@/config/env';
import { useAuth } from '@/state/AuthContext';

export function AppHeader() {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5D3B8] bg-[#FFFDF9]/95 backdrop-blur-sm">
      <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="h-9 w-9 rounded-lg bg-[#D96B27] text-white flex items-center justify-center shadow-xs group-hover:bg-[#C15B1D] transition-colors">
            <Coffee className="h-5 w-5" />
          </div>
          <span className="font-display text-xl font-bold tracking-tight text-[#2B1D14]">
            BillBite
          </span>
          {IS_MOCK_MODE && (
            <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
              DEV MOCK
            </span>
          )}
        </Link>

        {user && (
          <div className="flex items-center gap-3">
            <div className="text-right leading-tight">
              <div className="text-sm font-semibold text-[#2B1D14]">{user.display_name}</div>
              <div className="text-xs text-[#7D5E47]">@{user.username}</div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DEC9AC] bg-white hover:bg-[#FAF1E4] px-3 py-1.5 text-xs font-semibold text-[#4A3222] transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
