import React, { useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ArrowDownToLine, ArrowLeftRight, CheckCircle2, Flame, Zap } from 'lucide-react';
import type { LaunchpadState, PresaleConfig, WalletSession } from '../types/launchpad';
import { executeWalletAction, shortenAddress } from '../utils/solanaWallet';

interface PresaleRaydiumViewProps {
  state: LaunchpadState;
  wallet: WalletSession;
  onUpdatePresale: (patch: Partial<PresaleConfig>) => void;
  onContributePresale: (params: {
    wallet: string;
    amountSol: number;
    referralCode: string | null;
    signature: string;
  }) => { ok: boolean; message: string };
  onFinalizePresale: (signature: string) => void;
  onExecuteRaydiumSwap: (params: {
    side: 'buy' | 'sell';
    amountIn: number;
    wallet: string;
    signature: string;
  }) => { ok: boolean; message: string };
  onWithdrawLiquidity: (pct: number, signature: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const PresaleRaydiumView: React.FC<PresaleRaydiumViewProps> = ({
  state,
  wallet,
  onUpdatePresale,
  onContributePresale,
  onFinalizePresale,
  onExecuteRaydiumSwap,
  onWithdrawLiquidity,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const { connection } = useConnection();
  const { token, contracts, presale, raydium, referral } = state;
  const [buySolInput, setBuySolInput] = useState('0.5');
  const [refCodeInput, setRefCodeInput] = useState('WOLF01');
  const [swapSide, setSwapSide] = useState<'buy' | 'sell'>('buy');
  const [swapAmount, setSwapAmount] = useState('0.4');
  const [busy, setBusy] = useState(false);

  const progressPct = Math.min(100, (presale.raisedSol / Math.max(0.1, presale.hardCapSol)) * 100);
  const tokenPriceSol = raydium.tokenReserve > 0 ? raydium.solReserve / raydium.tokenReserve : 0;

  const parsedBuySol = Math.max(0, Number(buySolInput) || 0);
  const estimatedPresaleTokens = parsedBuySol * presale.tokensPerSolPresale;
  const validRef = referral.records.find(
    (r) => r.code.toUpperCase() === refCodeInput.trim().toUpperCase()
  );
  const estimatedBonusTokens = validRef
    ? estimatedPresaleTokens * (referral.buyerTokenBonusPct / 100)
    : 0;

  const handleBuyPresale = async () => {
    if (!wallet.connected) {
      onNotify('Connect Phantom, Solflare, or Investor Signer first.', 'error');
      return;
    }
    if (parsedBuySol < presale.minBuySol || parsedBuySol > presale.maxBuySol) {
      onNotify(
        `Contribution must be between ${presale.minBuySol} and ${presale.maxBuySol} SOL.`,
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.programId,
        mintAddress: token.mintAddress,
        memoNote: `PRESALE_BUY:${token.symbol}:${parsedBuySol}SOL:VAULT_${contracts.presaleVaultPda}`,
        role: wallet.role,
      });
      const res = onContributePresale({
        wallet: wallet.address,
        amountSol: parsedBuySol,
        referralCode: validRef ? validRef.code : null,
        signature,
      });
      onNotify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Transaction cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalize = async () => {
    if (!wallet.connected) {
      onNotify('Connect the Owner wallet to finalize presale.', 'error');
      return;
    }
    setBusy(true);
    try {
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.programId,
        mintAddress: token.mintAddress,
        memoNote: `FINALIZE_PRESALE_SEED_RAYDIUM:${token.symbol}:POOL_${raydium.poolId}`,
        role: wallet.role,
      });
      onFinalizePresale(signature);
      onNotify(
        'Presale finalized and liquidity automatically seeded into the Raydium CPMM pool.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to finalize presale.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSwap = async () => {
    if (!wallet.connected) {
      onNotify('Connect a wallet to execute swaps on Raydium.', 'error');
      return;
    }
    const amt = Number(swapAmount) || 0;
    if (amt <= 0) {
      onNotify('Enter a valid swap amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.raydiumProgramId,
        mintAddress: token.mintAddress,
        memoNote: `RAYDIUM_SWAP_${swapSide.toUpperCase()}:${amt}:POOL_${raydium.poolId}`,
        role: wallet.role,
      });
      const res = onExecuteRaydiumSwap({
        side: swapSide,
        amountIn: amt,
        wallet: wallet.address,
        signature,
      });
      onNotify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Swap cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawPoolPct = async (pct: number) => {
    if (!wallet.connected) {
      onNotify('Connect the Owner wallet to withdraw Raydium liquidity.', 'error');
      return;
    }
    if (raydium.ownerLpBalance <= 0 || raydium.solReserve <= 0) {
      onNotify('No remaining liquidity to withdraw.', 'info');
      return;
    }
    setBusy(true);
    try {
      const solPreview = (raydium.solReserve * pct) / 100;
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.programId,
        mintAddress: token.mintAddress,
        memoNote: `OWNER_WITHDRAW_LP:${pct}%:${solPreview.toFixed(3)}SOL:POOL_${raydium.poolId}`,
        role: wallet.role,
      });
      onWithdrawLiquidity(pct, signature);
      onNotify(
        `Withdrew ${pct}% liquidity (${solPreview.toFixed(3)} SOL) to owner wallet.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Withdrawal cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const parsedSwap = Math.max(0, Number(swapAmount) || 0);
  const kConst = raydium.solReserve * raydium.tokenReserve;
  const swapOutputPreview =
    swapSide === 'buy'
      ? Math.max(
          0,
          raydium.tokenReserve - kConst / (raydium.solReserve + parsedSwap * (1 - raydium.buyTaxBps / 10000))
        )
      : Math.max(
          0,
          (raydium.solReserve - kConst / (raydium.tokenReserve + parsedSwap)) *
            (1 - raydium.sellTaxBps / 10000)
        );

  return (
    <div className="space-y-8">
      {/* Presale Config + Live Buy Box */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-100">
                Automated Presale Configuration
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Raised SOL routes automatically into Raydium CPMM according to your liquidity allocation.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdatePresale({ status: presale.status === 'active' ? 'draft' : 'active' })
                }
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700"
              >
                {presale.status === 'active' ? 'Pause Presale' : 'Activate Presale'}
              </button>
              <button
                type="button"
                onClick={handleFinalize}
                disabled={busy || presale.status === 'listed'}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{presale.status === 'listed' ? 'Listed on Raydium' : 'Finalize to Raydium'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Soft Cap (SOL)</label>
              <input
                type="number"
                min={0.2}
                step={0.5}
                value={presale.softCapSol}
                onChange={(e) => onUpdatePresale({ softCapSol: Math.max(0.1, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Hard Cap (SOL)</label>
              <input
                type="number"
                min={0.5}
                step={1}
                value={presale.hardCapSol}
                onChange={(e) =>
                  onUpdatePresale({
                    hardCapSol: Math.max(presale.softCapSol, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Auto-Liquidity (%)</label>
              <input
                type="number"
                min={50}
                max={100}
                value={presale.autoLiquidityPct}
                onChange={(e) =>
                  onUpdatePresale({
                    autoLiquidityPct: Math.min(100, Math.max(50, Number(e.target.value) || 50)),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Min Buy (SOL)</label>
              <input
                type="number"
                min={0.05}
                step={0.05}
                value={presale.minBuySol}
                onChange={(e) => onUpdatePresale({ minBuySol: Math.max(0.01, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max Buy (SOL)</label>
              <input
                type="number"
                min={0.2}
                step={0.5}
                value={presale.maxBuySol}
                onChange={(e) => onUpdatePresale({ maxBuySol: Math.max(0.1, Number(e.target.value) || 0) })}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Presale Rate / 1 SOL</label>
              <input
                type="number"
                min={1000}
                step={100000}
                value={presale.tokensPerSolPresale}
                onChange={(e) =>
                  onUpdatePresale({ tokensPerSolPresale: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                Status:{' '}
                {presale.status === 'active'
                  ? 'Live Presale'
                  : presale.status === 'listed'
                    ? 'Listed on Raydium'
                    : 'Draft'}
              </span>
              <span className="font-mono tabular-nums text-emerald-400 font-medium">
                {presale.raisedSol.toFixed(2)} / {presale.hardCapSol} SOL ({progressPct.toFixed(1)}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#0B0F17] border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span>Soft Cap: {presale.softCapSol} SOL</span>
              <span>
                Est. Raydium Seed: {(presale.raisedSol * (presale.autoLiquidityPct / 100)).toFixed(2)} SOL
              </span>
            </div>
          </div>
        </div>

        {/* Right: Investor Presale Contribution Terminal */}
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="pb-4 border-b border-slate-800/80">
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Investor Presale Terminal
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Participate directly using Phantom or Solflare via Solana Wallet Adapter.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                <span>Contribution Amount (SOL)</span>
                <span className="font-mono tabular-nums">
                  Range: {presale.minBuySol} – {presale.maxBuySol} SOL
                </span>
              </div>
              <input
                type="number"
                min={presale.minBuySol}
                max={presale.maxBuySol}
                step={0.1}
                value={buySolInput}
                onChange={(e) => setBuySolInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-base font-mono tabular-nums text-slate-100"
              />
              <div className="flex gap-2 mt-2">
                {[0.2, 0.5, 1.0, 2.0].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setBuySolInput(String(v))}
                    className="flex-1 py-1 rounded bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs font-mono tabular-nums text-slate-300"
                  >
                    {v} SOL
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Referral Code (Optional · +{referral.buyerTokenBonusPct}% Bonus Tokens)
              </label>
              <input
                type="text"
                value={refCodeInput}
                onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                placeholder="e.g. WOLF01"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono text-slate-100"
              />
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Base Allocation</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {estimatedPresaleTokens.toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Referral Bonus</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  +{estimatedBonusTokens.toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800/80 font-medium">
                <span className="text-slate-200">Total Claimable</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {(estimatedPresaleTokens + estimatedBonusTokens).toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBuyPresale}
            disabled={busy || presale.status !== 'active'}
            className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {busy ? 'Processing Transaction...' : `Buy Presale (${parsedBuySol} SOL)`}
          </button>
        </div>
      </section>

      {/* Raydium CPMM Live Pool & Swap Terminal */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Raydium Liquidity Pool ({raydium.ammType})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono truncate">
                Pool ID: {raydium.poolId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium mr-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className={raydium.tradingEnabled ? 'text-emerald-300' : 'text-amber-300'}>
                  {raydium.tradingEnabled ? 'Trading Active' : 'Trading Paused'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleWithdrawPoolPct(50)}
                disabled={busy || raydium.ownerLpBalance <= 0}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 disabled:opacity-40 whitespace-nowrap"
              >
                Withdraw 50% LP
              </button>
              <button
                type="button"
                onClick={() => handleWithdrawPoolPct(100)}
                disabled={busy || raydium.ownerLpBalance <= 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                <span>Withdraw All Liquidity</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-xs text-slate-400">SOL Reserve</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {raydium.solReserve.toFixed(3)} SOL
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-xs text-slate-400">{token.symbol} Reserve</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {(raydium.tokenReserve / 1_000_000).toFixed(2)}M
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-xs text-slate-400">Spot Price</div>
              <div className="mt-1 font-mono text-base font-semibold text-emerald-400 tabular-nums">
                {tokenPriceSol.toExponential(2)} SOL
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div className="text-xs text-slate-400">Buy / Sell Tax</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
                {(raydium.buyTaxBps / 100).toFixed(1)}% / {(raydium.sellTaxBps / 100).toFixed(1)}%
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-400 mb-2.5">
              Pool &amp; Presale Liquidity Ledger
            </div>
            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                    <th className="py-2.5 px-3 font-medium">Action</th>
                    <th className="py-2.5 px-3 font-medium">Signer</th>
                    <th className="py-2.5 px-3 font-medium text-right">SOL</th>
                    <th className="py-2.5 px-3 font-medium text-right">{token.symbol}</th>
                    <th className="py-2.5 px-3 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {raydium.logs.slice(0, 6).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 font-medium text-slate-200 whitespace-nowrap">
                        {log.type === 'seed'
                          ? 'Initial Seed'
                          : log.type === 'add'
                            ? 'Add LP'
                            : log.type === 'withdraw'
                              ? 'Withdraw LP'
                              : log.type === 'swap_buy'
                                ? 'Swap Buy'
                                : 'Swap Sell'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                        {shortenAddress(log.actor)}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap ${
                          log.solDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {log.solDelta >= 0 ? '+' : ''}
                        {log.solDelta.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-300 whitespace-nowrap">
                        {Math.round(log.tokenDelta).toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 max-w-[220px] truncate">{log.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Raydium Swap Simulator */}
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Raydium CPMM Swap
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Constant-product AMM (x * y = k) with owner tax &amp; anti-bot guard.
                </p>
              </div>
              <Flame className="h-4 w-4 text-emerald-400" />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setSwapSide('buy');
                  setSwapAmount('0.4');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  swapSide === 'buy'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Buy {token.symbol} (with SOL)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwapSide('sell');
                  setSwapAmount('500000');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  swapSide === 'sell'
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sell {token.symbol} (for SOL)
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Input Amount ({swapSide === 'buy' ? 'SOL' : token.symbol})
              </label>
              <input
                type="number"
                min={0}
                step={swapSide === 'buy' ? 0.1 : 10000}
                value={swapAmount}
                onChange={(e) => setSwapAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-base font-mono tabular-nums text-slate-100"
              />
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated Output</span>
                <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                  {swapSide === 'buy'
                    ? `${Math.round(swapOutputPreview).toLocaleString('en-US')} ${token.symbol}`
                    : `${swapOutputPreview.toFixed(4)} SOL`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Owner Swap Tax</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {swapSide === 'buy'
                    ? `${(raydium.buyTaxBps / 100).toFixed(1)}%`
                    : `${(raydium.sellTaxBps / 100).toFixed(1)}%`}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            disabled={busy || !raydium.tradingEnabled}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>
              {raydium.tradingEnabled
                ? `Execute ${swapSide === 'buy' ? 'Buy' : 'Sell'} Swap`
                : 'Trading Paused by Owner'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};
