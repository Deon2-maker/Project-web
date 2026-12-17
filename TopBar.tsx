import React from 'react';
import { Wallet } from 'lucide-react';
import type { TokenConfig, WalletSession, WorkspaceTab } from '../types/launchpad';
import { shortenAddress } from '../utils/solanaWallet';
import { MobileMenuTrigger } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  wallet: WalletSession;
  token: TokenConfig;
  onOpenWalletModal: () => void;
  onOpenMobileMenu: () => void;
}

const TAB_LABELS: Record<WorkspaceTab, string> = {
  overview: 'Launch & 0.3–5 SOL Capital',
  'presale-raydium': 'Automated Presale & Raydium',
  'claim-referral': 'Token Claims & Referral',
  staking: 'Holder Staking Pools',
  antibot: 'Anti-Bot Protection',
  'owner-liquidity': 'Owner Authority & Liquidity',
  audit: 'Automated Smart Contract Audit',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  wallet,
  token,
  onOpenWalletModal,
  onOpenMobileMenu,
}) => {
  return (
    <header className="sticky top-0 z-30 h-16 bg-[#0B0F17]/95 backdrop-blur border-b border-slate-800/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
      <div className="flex items-center gap-3 min-w-0">
        <MobileMenuTrigger onOpen={onOpenMobileMenu} />
        <div className="flex items-center gap-2 text-sm min-w-0 truncate">
          <span className="font-display font-semibold text-slate-200 whitespace-nowrap shrink-0">
            {token.name || 'Memecoin'}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <span className="text-slate-400 truncate">{TAB_LABELS[activeTab]}</span>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap shrink-0">
          <span>{wallet.network === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet-Beta'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-300">
            {wallet.connected ? `${wallet.balanceSol.toFixed(3)} SOL` : 'Disconnected'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenWalletModal}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400 ${
            wallet.connected
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
          }`}
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          {wallet.connected ? (
            <span className="font-mono tabular-nums">
              {wallet.providerLabel} · {shortenAddress(wallet.address)}
            </span>
          ) : (
            <span>Connect Wallet</span>
          )}
        </button>
      </div>
    </header>
  );
};
