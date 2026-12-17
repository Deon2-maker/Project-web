import React from 'react';
import {
  Coins,
  Flame,
  Gift,
  Layers,
  LockKeyhole,
  Menu,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { TokenConfig, WorkspaceTab } from '../types/launchpad';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  token: TokenConfig;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onResetDemo: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Launch & Capital', icon: Rocket },
  { id: 'presale-raydium', label: 'Presale & Raydium', icon: Flame },
  { id: 'claim-referral', label: 'Claims & Referral', icon: Gift },
  { id: 'staking', label: 'Holder Staking', icon: Layers },
  { id: 'antibot', label: 'Anti-Bot Shield', icon: ShieldAlert },
  { id: 'owner-liquidity', label: 'Authority & Liquidity', icon: LockKeyhole },
  { id: 'audit', label: 'Contract Audit', icon: ShieldCheck },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  token,
  mobileOpen,
  onCloseMobile,
  onResetDemo,
}) => {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0E131D] border-r border-slate-800/90 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={token.logoUrl}
              alt={token.name}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-lg object-cover border border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-semibold text-slate-100 truncate">
                SolForge Studio
              </div>
              <div className="text-xs text-slate-400 truncate tabular-nums">
                {token.symbol || 'TOKEN'} · {token.budgetSol.toFixed(2)} SOL
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="mt-5 space-y-1" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-800/80 space-y-3">
        <div className="px-2 text-xs text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>Contract Status</span>
            <span className="font-mono text-slate-200">{token.deployed ? 'Active' : 'Draft'}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>LP Custody</span>
            <span className="font-mono text-emerald-400">100% Owner</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 transition-colors whitespace-nowrap"
        >
          <Coins className="h-3.5 w-3.5 text-slate-400" />
          <span>Reset New Project</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[260px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[268px] max-w-[82vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
};

export const MobileMenuTrigger: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    aria-label="Open navigation"
    className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800"
  >
    <Menu className="h-4 w-4" />
  </button>
);
