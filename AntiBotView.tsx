import React, { useState } from 'react';
import { Ban, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import type { AntiBotConfig, LaunchpadState } from '../types/launchpad';
import { isValidSolanaAddress, shortenAddress } from '../utils/solanaWallet';

interface AntiBotViewProps {
  state: LaunchpadState;
  onUpdateAntiBot: (patch: Partial<AntiBotConfig>) => void;
  onToggleBlacklist: (wallet: string) => void;
  onSimulateBotAttack: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AntiBotView: React.FC<AntiBotViewProps> = ({
  state,
  onUpdateAntiBot,
  onToggleBlacklist,
  onSimulateBotAttack,
  onNotify,
}) => {
  const { antiBot, token } = state;
  const [newBanInput, setNewBanInput] = useState('');

  const handleAddBlacklist = () => {
    const trimmed = newBanInput.trim();
    if (!isValidSolanaAddress(trimmed)) {
      onNotify('Invalid Solana address. Please check the Base58 public key format.', 'error');
      return;
    }
    onToggleBlacklist(trimmed);
    setNewBanInput('');
    onNotify(`Address ${shortenAddress(trimmed)} added to the anti-bot blacklist.`, 'success');
  };

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Anti-Bot Parameter Rules */}
        <div className="xl:col-span-6 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-100">
                Anti-Bot &amp; Sniper Defense System
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Prevent Jito snipers and MEV sandwich bots from draining Raydium liquidity at launch.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateAntiBot({ enabled: !antiBot.enabled })}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                antiBot.enabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {antiBot.enabled ? 'Shield Armed' : 'Shield Disabled'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Max Wallet Holding (% Supply)
              </label>
              <input
                type="number"
                min={0.2}
                max={15}
                step={0.1}
                value={antiBot.maxWalletPct}
                onChange={(e) =>
                  onUpdateAntiBot({ maxWalletPct: Math.min(15, Math.max(0.2, Number(e.target.value) || 0.2)) })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                Limit: {Math.round((token.totalSupply * antiBot.maxWalletPct) / 100).toLocaleString('en-US')}{' '}
                {token.symbol}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Transaction Cooldown (Seconds)
              </label>
              <input
                type="number"
                min={0}
                max={300}
                value={antiBot.cooldownSeconds}
                onChange={(e) =>
                  onUpdateAntiBot({ cooldownSeconds: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Sniper Block Window (Opening Slots)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={antiBot.sniperBlockWindowBlocks}
                onChange={(e) =>
                  onUpdateAntiBot({ sniperBlockWindowBlocks: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Sniper Penalty Tax (%)</label>
              <input
                type="number"
                min={10}
                max={99}
                value={antiBot.sniperTaxPct}
                onChange={(e) =>
                  onUpdateAntiBot({ sniperTaxPct: Math.min(99, Math.max(10, Number(e.target.value) || 10)) })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
            <div>
              <div className="text-sm font-medium text-slate-200">Jito MEV &amp; Sandwich Protection</div>
              <div className="text-xs text-slate-400">
                Reject duplicate swaps within the same Solana slot
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateAntiBot({ jitoMevGuard: !antiBot.jitoMevGuard })}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                antiBot.jitoMevGuard
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {antiBot.jitoMevGuard ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>

        {/* Blacklist Wallet Manager */}
        <div className="xl:col-span-6 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Blacklisted Bot Wallets ({antiBot.blacklistedWallets.length})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Blacklisted wallets are barred from presale buys, token claims, and Raydium swaps.
                </p>
              </div>
              <Ban className="h-4 w-4 text-rose-400" />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newBanInput}
                onChange={(e) => setNewBanInput(e.target.value)}
                placeholder="Paste Solana Base58 wallet address to blacklist..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddBlacklist}
                className="px-4 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-semibold whitespace-nowrap"
              >
                Blacklist Wallet
              </button>
            </div>

            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-[#0B0F17]">
              {antiBot.blacklistedWallets.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  No blacklisted wallets.
                </div>
              ) : (
                antiBot.blacklistedWallets.map((addr) => (
                  <div key={addr} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <span className="font-mono text-slate-200 truncate mr-3">{addr}</span>
                    <button
                      type="button"
                      onClick={() => onToggleBlacklist(addr)}
                      className="text-slate-400 hover:text-emerald-400 whitespace-nowrap"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onSimulateBotAttack}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-semibold transition-colors"
          >
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            <span>Test Sniper Bot Interception</span>
          </button>
        </div>
      </section>

      {/* Anti-Bot Inspection Log */}
      <section className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Bot Screening &amp; Mitigation Log
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every presale contribution and Raydium swap is screened before execution.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {antiBot.events.length} events logged
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                <th className="py-2.5 px-3 font-medium">Time</th>
                <th className="py-2.5 px-3 font-medium">Wallet Address</th>
                <th className="py-2.5 px-3 font-medium">Screening Details</th>
                <th className="py-2.5 px-3 font-medium text-right">Amount (SOL)</th>
                <th className="py-2.5 px-3 font-medium">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {antiBot.events.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">{ev.timestamp}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                    {shortenAddress(ev.wallet, 6)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300">{ev.reason}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                    {ev.amountSol.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {ev.action === 'passed' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Passed</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>{ev.action === 'taxed_99' ? '99% Penalty' : 'Blocked'}</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
