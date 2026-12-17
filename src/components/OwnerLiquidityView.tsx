import React, { useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ArrowDownToLine, Coins, Lock, PauseCircle, PlayCircle, Plus, Snowflake } from 'lucide-react';
import type { LaunchpadState, WalletSession } from '../types/launchpad';
import { executeWalletAction, isValidSolanaAddress, shortenAddress } from '../utils/solanaWallet';

interface OwnerLiquidityViewProps {
  state: LaunchpadState;
  wallet: WalletSession;
  onWithdrawLiquidity: (pct: number, signature: string) => void;
  onAddLiquidity: (solAmount: number, signature: string) => void;
  onOwnerMint: (amount: number, targetWallet: string, signature: string) => void;
  onToggleFreezeWallet: (targetWallet: string) => void;
  onUpdateTax: (buyBps: number, sellBps: number) => void;
  onToggleTrading: () => void;
  onToggleEmergencyPause: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const OwnerLiquidityView: React.FC<OwnerLiquidityViewProps> = ({
  state,
  wallet,
  onWithdrawLiquidity,
  onAddLiquidity,
  onOwnerMint,
  onToggleFreezeWallet,
  onUpdateTax,
  onToggleTrading,
  onToggleEmergencyPause,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const { connection } = useConnection();
  const { token, contracts, raydium, authorities, antiBot } = state;
  const [withdrawPct, setWithdrawPct] = useState(50);
  const [addSolInput, setAddSolInput] = useState('0.5');
  const [mintAmountInput, setMintAmountInput] = useState('50000000');
  const [mintDestInput, setMintDestInput] = useState(token.ownerAddress);
  const [freezeTargetInput, setFreezeTargetInput] = useState('');
  const [busy, setBusy] = useState(false);

  const previewSolOut = (raydium.solReserve * withdrawPct) / 100;
  const previewTokenOut = (raydium.tokenReserve * withdrawPct) / 100;
  const previewLpBurn = Math.round((raydium.ownerLpBalance * withdrawPct) / 100);

  const requireOwner = (): boolean => {
    if (!wallet.connected) {
      onNotify('Connect the Owner wallet (Phantom, Solflare, or Owner Signer).', 'error');
      return false;
    }
    return true;
  };

  const handleWithdrawLp = async () => {
    if (!requireOwner()) return;
    if (raydium.ownerLpBalance <= 0 || raydium.solReserve <= 0) {
      onNotify('No remaining liquidity to withdraw.', 'error');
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
        memoNote: `OWNER_WITHDRAW_LP:${withdrawPct}%:${previewSolOut.toFixed(3)}SOL:VAULT_${contracts.lpVaultPda}`,
        role: wallet.role,
      });
      onWithdrawLiquidity(withdrawPct, signature);
      onNotify(
        `Withdrew ${withdrawPct}% liquidity (${previewSolOut.toFixed(3)} SOL + ${Math.round(previewTokenOut).toLocaleString('en-US')} ${token.symbol}).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'LP withdrawal cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddLp = async () => {
    if (!requireOwner()) return;
    const solAmt = Number(addSolInput) || 0;
    if (solAmt <= 0) {
      onNotify('Enter a valid SOL amount to add to the pool.', 'error');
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
        memoNote: `OWNER_ADD_LP:${solAmt}SOL:POOL_${raydium.poolId}`,
        role: wallet.role,
      });
      onAddLiquidity(solAmt, signature);
      onNotify(`Added ${solAmt} SOL liquidity to Raydium CPMM.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Add liquidity cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMint = async () => {
    if (!requireOwner()) return;
    const amt = Number(mintAmountInput) || 0;
    if (amt <= 0) {
      onNotify('Mint amount must be greater than 0.', 'error');
      return;
    }
    if (!isValidSolanaAddress(mintDestInput)) {
      onNotify('Invalid destination Solana wallet address.', 'error');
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
        memoNote: `OWNER_MINT:${amt}:${token.symbol}:DEST_${mintDestInput.trim()}`,
        role: wallet.role,
      });
      onOwnerMint(amt, mintDestInput.trim(), signature);
      onNotify(
        `Minted ${amt.toLocaleString('en-US')} ${token.symbol} to ${shortenAddress(mintDestInput)}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mint cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFreeze = () => {
    if (!requireOwner()) return;
    if (!isValidSolanaAddress(freezeTargetInput)) {
      onNotify('Enter a valid Solana wallet address to freeze or thaw.', 'error');
      return;
    }
    onToggleFreezeWallet(freezeTargetInput.trim());
    setFreezeTargetInput('');
  };

  return (
    <div className="space-y-8">
      {/* Top Authority Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Owner LP Token Balance</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {raydium.ownerLpBalance.toLocaleString('en-US')} LP
          </div>
          <div className="mt-1 text-xs text-slate-400">
            0% Locked · Withdrawable anytime
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Raydium Pool Depth</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {raydium.solReserve.toFixed(3)} SOL
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {(raydium.tokenReserve / 1_000_000).toFixed(2)}M {token.symbol}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Mint &amp; Freeze Authority</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            Retained (Owner)
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono">
            {shortenAddress(token.ownerAddress)}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Contract State</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            {authorities.emergencyPaused ? 'Paused' : raydium.tradingEnabled ? 'Operational' : 'Swaps Off'}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            LP Vault: {shortenAddress(contracts.lpVaultPda)}
          </div>
        </div>
      </section>

      {/* Liquidity Withdrawal Anytime + Trading Controls */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
              <div>
                <h1 className="font-display text-lg font-semibold text-slate-100">
                  Withdraw Raydium Liquidity Anytime
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  100% of LP tokens sit directly in your Owner LP Vault with zero lockups or timelocks.
                </p>
              </div>
              <Lock className="h-4 w-4 text-emerald-400" />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-200">LP Withdrawal Percentage</span>
                <span className="font-mono text-xl font-semibold text-emerald-400 tabular-nums">
                  {withdrawPct}%
                </span>
              </div>

              <input
                type="range"
                min={5}
                max={100}
                step={5}
                value={withdrawPct}
                onChange={(e) => setWithdrawPct(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />

              <div className="grid grid-cols-4 gap-2">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setWithdrawPct(pct)}
                    className={`py-2 rounded-lg text-xs font-mono font-medium border transition-colors ${
                      withdrawPct === pct
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#0B0F17] text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">LP Tokens Redeemed</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {previewLpBurn.toLocaleString('en-US')} LP
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">SOL Returned to Owner Wallet</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-400">
                  +{previewSolOut.toFixed(4)} SOL
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{token.symbol} Returned</span>
                <span className="font-mono tabular-nums text-slate-200">
                  +{Math.round(previewTokenOut).toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleWithdrawLp}
            disabled={busy || raydium.ownerLpBalance <= 0}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <ArrowDownToLine className="h-4 w-4" />
            <span>
              {busy ? 'Withdrawing Liquidity...' : `Withdraw ${withdrawPct}% Liquidity Now`}
            </span>
          </button>
        </div>

        {/* Right: Trading Switches, Taxes & Add Liquidity */}
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-6">
          <div className="pb-4 border-b border-slate-800/80">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Market &amp; Tax Controls
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Toggle Raydium trading, global emergency pause, and dynamic buy/sell fees.
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={onToggleTrading}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#0B0F17] hover:bg-slate-800/80 border border-slate-800 transition-colors"
            >
              <div className="flex items-center gap-3">
                {raydium.tradingEnabled ? (
                  <PauseCircle className="h-4 w-4 text-amber-400" />
                ) : (
                  <PlayCircle className="h-4 w-4 text-emerald-400" />
                )}
                <div className="text-left">
                  <div className="text-sm font-medium text-slate-200">
                    {raydium.tradingEnabled ? 'Pause Raydium Swaps' : 'Enable Raydium Swaps'}
                  </div>
                  <div className="text-xs text-slate-400">
                    Instant DEX market open/close switch
                  </div>
                </div>
              </div>
              <span className="text-xs font-mono text-slate-300">
                {raydium.tradingEnabled ? 'ACTIVE' : 'PAUSED'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleEmergencyPause}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#0B0F17] hover:bg-slate-800/80 border border-slate-800 transition-colors"
            >
              <div className="text-left">
                <div className="text-sm font-medium text-slate-200">Global Emergency Pause</div>
                <div className="text-xs text-slate-400">
                  Halt presale claims and contract interactions immediately
                </div>
              </div>
              <span
                className={`text-xs font-mono font-medium ${
                  authorities.emergencyPaused ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {authorities.emergencyPaused ? 'PAUSED' : 'NORMAL'}
              </span>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400">Buy Tax</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {(raydium.buyTaxBps / 100).toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2500}
                step={50}
                value={raydium.buyTaxBps}
                onChange={(e) => onUpdateTax(Number(e.target.value), raydium.sellTaxBps)}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400">Sell Tax</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {(raydium.sellTaxBps / 100).toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2500}
                step={50}
                value={raydium.sellTaxBps}
                onChange={(e) => onUpdateTax(raydium.buyTaxBps, Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
            <label className="block text-xs font-medium text-slate-400">
              Add Manual Liquidity to Raydium (SOL)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={0.05}
                step={0.1}
                value={addSolInput}
                onChange={(e) => setAddSolInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddLp}
                disabled={busy}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 border border-slate-700 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add LP</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Owner Mint & Freeze Account Authority */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Owner Mint Additional Supply
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Current circulating supply: {token.totalSupply.toLocaleString('en-US')} {token.symbol}
              </p>
            </div>
            <Coins className="h-4 w-4 text-emerald-400" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Token Amount</label>
              <input
                type="number"
                min={1}
                value={mintAmountInput}
                onChange={(e) => setMintAmountInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Destination Wallet</label>
              <input
                type="text"
                value={mintDestInput}
                onChange={(e) => setMintDestInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono text-slate-100"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleMint}
            disabled={busy}
            className="px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors"
          >
            Mint Tokens to Wallet
          </button>
        </div>

        <div className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Freeze / Thaw SPL Token Account
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Freeze sniper bots or malicious holder token accounts anytime.
              </p>
            </div>
            <Snowflake className="h-4 w-4 text-sky-400" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={freezeTargetInput}
              onChange={(e) => setFreezeTargetInput(e.target.value)}
              placeholder="Paste Solana wallet address..."
              className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono text-slate-100"
            />
            <button
              type="button"
              onClick={handleFreeze}
              className="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-xs font-semibold whitespace-nowrap"
            >
              Freeze / Thaw
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-slate-400">
              Frozen Accounts ({antiBot.frozenWallets.length})
            </div>
            {antiBot.frozenWallets.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No token accounts currently frozen.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {antiBot.frozenWallets.map((addr) => (
                  <button
                    key={addr}
                    type="button"
                    onClick={() => onToggleFreezeWallet(addr)}
                    className="px-2.5 py-1 rounded bg-[#0B0F17] border border-slate-700 text-xs font-mono text-sky-300 hover:border-rose-500/50"
                    title="Click to thaw account"
                  >
                    {shortenAddress(addr, 6)} · Thaw
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
