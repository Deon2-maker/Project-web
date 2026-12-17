import React, { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { Layers, Sparkles } from 'lucide-react';
import type { LaunchpadState, WalletSession } from '../types/launchpad';
import { executeWalletAction } from '../utils/solanaWallet';

interface StakingViewProps {
  state: LaunchpadState;
  wallet: WalletSession;
  onStakeTokens: (poolId: string, amount: number, walletAddress: string, signature: string) => void;
  onHarvestStake: (positionId: string, rewardAmount: number, signature: string) => void;
  onUnstakePosition: (positionId: string, rewardAmount: number, signature: string) => void;
  onUpdatePoolApy: (poolId: string, apyPct: number) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const StakingView: React.FC<StakingViewProps> = ({
  state,
  wallet,
  onStakeTokens,
  onHarvestStake,
  onUnstakePosition,
  onUpdatePoolApy,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const { connection } = useConnection();
  const { token, contracts, stakingPools, stakePositions, holderTokenBalances } = state;
  const [selectedPoolId, setSelectedPoolId] = useState(stakingPools[1]?.id || stakingPools[0]?.id);
  const [stakeAmountInput, setStakeAmountInput] = useState('1000000');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeAddress = wallet.connected ? wallet.address : '';
  const availableBalance = activeAddress ? holderTokenBalances[activeAddress] || 0 : 0;
  const myPositions = stakePositions.filter((p) => p.wallet === activeAddress);
  const totalStakedAll = stakingPools.reduce((sum, p) => sum + p.totalStakedTokens, 0);

  const calcAccruedReward = (pos: typeof stakePositions[number]) => {
    const pool = stakingPools.find((p) => p.id === pos.poolId);
    if (!pool) return 0;
    const elapsedSec = Math.max(0, (nowMs - pos.stakedAtMs) / 1000);
    const annualRate = pool.apyPct / 100;
    const gross = pos.amountTokens * annualRate * (elapsedSec / (365 * 24 * 3600));
    return Math.max(0, gross - pos.claimedRewards);
  };

  const handleStake = async () => {
    if (!wallet.connected) {
      onNotify('Connect your wallet first to stake tokens.', 'error');
      return;
    }
    const amt = Number(stakeAmountInput) || 0;
    if (amt <= 0) {
      onNotify('Enter a valid token amount.', 'error');
      return;
    }
    if (amt > availableBalance) {
      onNotify(
        `Insufficient ${token.symbol} balance (${availableBalance.toLocaleString('en-US')}). Claim presale tokens or mint supply first.`,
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
        memoNote: `STAKE:${amt}:${token.symbol}:VAULT_${contracts.stakingVaultPda}`,
        role: wallet.role,
      });
      onStakeTokens(selectedPoolId, amt, wallet.address, signature);
      onNotify(`Staked ${amt.toLocaleString('en-US')} ${token.symbol} into pool.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Staking cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleHarvest = async (posId: string, reward: number) => {
    if (!wallet.connected) return;
    setBusy(true);
    try {
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.programId,
        mintAddress: token.mintAddress,
        memoNote: `HARVEST_STAKE:${reward.toFixed(2)}:${token.symbol}`,
        role: wallet.role,
      });
      onHarvestStake(posId, reward, signature);
      onNotify(`Harvested ${Math.round(reward).toLocaleString('en-US')} ${token.symbol}.`, 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleUnstake = async (posId: string, reward: number, unlockAtMs: number) => {
    if (!wallet.connected) return;
    if (nowMs < unlockAtMs && wallet.role !== 'owner') {
      const daysLeft = Math.ceil((unlockAtMs - nowMs) / (1000 * 60 * 60 * 24));
      onNotify(`Position is still locked for ${daysLeft} more days.`, 'error');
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
        memoNote: `UNSTAKE:${posId}:VAULT_${contracts.stakingVaultPda}`,
        role: wallet.role,
      });
      onUnstakePosition(posId, reward, signature);
      onNotify('Unstake completed — principal and rewards credited to your wallet.', 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Pool Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {stakingPools.map((pool) => {
          const isSelected = selectedPoolId === pool.id;
          return (
            <div
              key={pool.id}
              className={`p-5 rounded-xl bg-[#111827] border transition-colors flex flex-col justify-between space-y-5 ${
                isSelected ? 'border-emerald-500/60' : 'border-slate-800'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-100">{pool.name}</h2>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {pool.lockDays === 0 ? 'No lockup period' : `${pool.lockDays}-day lockup`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                      {pool.apyPct}%
                    </div>
                    <div className="text-[11px] text-slate-500">APY</div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Staked</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {(pool.totalStakedTokens / 1_000_000).toFixed(2)}M {token.symbol}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Reward Vault</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {(pool.rewardVaultTokens / 1_000_000).toFixed(1)}M {token.symbol}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Owner APY Setting ({pool.apyPct}%)
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={400}
                    step={5}
                    value={pool.apyPct}
                    onChange={(e) => onUpdatePoolApy(pool.id, Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPoolId(pool.id)}
                className={`w-full py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  isSelected
                    ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                    : 'bg-[#0B0F17] hover:bg-slate-800 text-slate-200 border-slate-800'
                }`}
              >
                {isSelected ? 'Selected Pool' : 'Select Pool'}
              </button>
            </div>
          );
        })}
      </section>

      {/* Stake Form + Active Positions */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Stake {token.symbol} Tokens
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Available balance:{' '}
                  <span className="font-mono text-slate-200 tabular-nums">
                    {availableBalance.toLocaleString('en-US')} {token.symbol}
                  </span>
                </p>
              </div>
              <Layers className="h-4 w-4 text-emerald-400" />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Amount to Stake</label>
              <input
                type="number"
                min={0}
                value={stakeAmountInput}
                onChange={(e) => setStakeAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-base font-mono tabular-nums text-slate-100"
              />
              <div className="flex gap-2 mt-2">
                {[0.25, 0.5, 1].map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setStakeAmountInput(String(Math.floor(availableBalance * ratio)))}
                    className="flex-1 py-1.5 rounded bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300"
                  >
                    {ratio * 100}% Balance
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Total Protocol TVL</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {totalStakedAll.toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Est. Annual Yield</span>
                <span className="font-mono tabular-nums text-emerald-400">
                  +{Math.round(
                    ((Number(stakeAmountInput) || 0) *
                      (stakingPools.find((p) => p.id === selectedPoolId)?.apyPct || 0)) /
                      100
                  ).toLocaleString('en-US')}{' '}
                  {token.symbol}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStake}
            disabled={busy}
            className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {busy ? 'Processing...' : `Stake into ${stakingPools.find((p) => p.id === selectedPoolId)?.name}`}
          </button>
        </div>

        {/* Active Positions */}
        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Active Staking Positions ({myPositions.length})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time yield accrual calculated per second from Solana block timestamps.
              </p>
            </div>
            <Sparkles className="h-4 w-4 text-emerald-400" />
          </div>

          {myPositions.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-800 rounded-lg">
              {wallet.connected
                ? 'No active staking positions for this wallet. Stake tokens on the left to start earning.'
                : 'Connect Phantom, Solflare, or Investor Signer to view staking positions.'}
            </div>
          ) : (
            <div className="space-y-3">
              {myPositions.map((pos) => {
                const pool = stakingPools.find((p) => p.id === pos.poolId);
                const reward = calcAccruedReward(pos);
                const isLocked = nowMs < pos.unlockAtMs;
                const daysRemaining = Math.max(0, Math.ceil((pos.unlockAtMs - nowMs) / (1000 * 60 * 60 * 24)));

                return (
                  <div
                    key={pos.id}
                    className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <span>{pool?.name || 'Staking Pool'}</span>
                        <span className="text-slate-600">·</span>
                        <span className="font-mono text-emerald-400">{pool?.apyPct}% APY</span>
                      </div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        Principal: {pos.amountTokens.toLocaleString('en-US')} {token.symbol} ·{' '}
                        {isLocked ? `Locked ${daysRemaining} days left` : 'Unlocked'}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-emerald-300">
                        Accrued Rewards: +{reward.toFixed(4)} {token.symbol}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleHarvest(pos.id, reward)}
                        disabled={busy || reward <= 0}
                        className="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold"
                      >
                        Harvest
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUnstake(pos.id, reward, pos.unlockAtMs)}
                        disabled={busy}
                        className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold"
                      >
                        Unstake
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
