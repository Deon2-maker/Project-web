import React, { useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { Check, Copy, Gift, Search, Share2 } from 'lucide-react';
import type { LaunchpadState, ReferralConfig, WalletSession } from '../types/launchpad';
import { executeWalletAction, shortenAddress } from '../utils/solanaWallet';

interface ClaimReferralViewProps {
  state: LaunchpadState;
  wallet: WalletSession;
  onClaimPresaleTokens: (walletAddress: string, signature: string) => void;
  onCreateReferralCode: (walletAddress: string) => string;
  onClaimReferralRewards: (walletAddress: string, signature: string) => void;
  onUpdateReferralConfig: (patch: Partial<ReferralConfig>) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ClaimReferralView: React.FC<ClaimReferralViewProps> = ({
  state,
  wallet,
  onClaimPresaleTokens,
  onCreateReferralCode,
  onClaimReferralRewards,
  onUpdateReferralConfig,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const { connection } = useConnection();
  const { token, contracts, presale, referral, authorities, antiBot } = state;
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'unclaimed' | 'claimed'>('all');
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeAddress = wallet.connected ? wallet.address : '';
  const myContributions = useMemo(
    () => presale.contributions.filter((c) => c.wallet === activeAddress),
    [presale.contributions, activeAddress]
  );

  const myUnclaimedTokens = myContributions
    .filter((c) => !c.claimed)
    .reduce((acc, c) => acc + c.tokensAllocated + c.bonusTokens, 0);

  const myClaimedTokens = myContributions
    .filter((c) => c.claimed)
    .reduce((acc, c) => acc + c.tokensAllocated + c.bonusTokens, 0);

  const myReferralRecord = referral.records.find((r) => r.referrerWallet === activeAddress);
  const activeRefCode = myReferralRecord?.code || '';
  const referralUrl = activeRefCode
    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://solforge.app'}/?ref=${activeRefCode}`
    : '';

  const pendingRefSol = myReferralRecord
    ? Math.max(0, myReferralRecord.earnedSol - myReferralRecord.claimedSol)
    : 0;
  const pendingRefTokens = myReferralRecord
    ? Math.max(0, myReferralRecord.earnedTokens - myReferralRecord.claimedTokens)
    : 0;

  const filteredContributions = presale.contributions.filter((c) => {
    const matchesSearch =
      !searchQuery.trim() ||
      c.wallet.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.referralCodeUsed && c.referralCodeUsed.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'claimed' && c.claimed) ||
      (filterStatus === 'unclaimed' && !c.claimed);
    return matchesSearch && matchesStatus;
  });

  const handleClaimTokens = async () => {
    if (!wallet.connected) {
      onNotify('Connect Phantom, Solflare, or Investor Signer to claim tokens.', 'error');
      return;
    }
    if (authorities.emergencyPaused) {
      onNotify('Claims are temporarily paused by the contract owner.', 'error');
      return;
    }
    if (antiBot.blacklistedWallets.includes(wallet.address) || antiBot.frozenWallets.includes(wallet.address)) {
      onNotify('This wallet is blacklisted or frozen by the contract owner.', 'error');
      return;
    }
    if (myUnclaimedTokens <= 0) {
      onNotify('No unclaimed presale tokens available for this wallet.', 'info');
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
        memoNote: `CLAIM_TOKENS:${Math.round(myUnclaimedTokens)}:${token.symbol}`,
        role: wallet.role,
      });
      onClaimPresaleTokens(wallet.address, signature);
      onNotify(
        `Successfully claimed ${myUnclaimedTokens.toLocaleString('en-US')} ${token.symbol} to your wallet.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Claim cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateOrCopyRef = async () => {
    if (!wallet.connected) {
      onNotify('Connect a wallet first to generate your referral link.', 'error');
      return;
    }
    const code = activeRefCode || onCreateReferralCode(wallet.address);
    const link = `${window.location.origin}/?ref=${code}`;
    await navigator.clipboard.writeText(link);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
    onNotify(`Referral link (${code}) copied to clipboard.`, 'success');
  };

  const handleClaimReferral = async () => {
    if (!wallet.connected) {
      onNotify('Connect a wallet first.', 'error');
      return;
    }
    if (pendingRefSol <= 0 && pendingRefTokens <= 0) {
      onNotify('No referral commissions ready to claim.', 'info');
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
        memoNote: `CLAIM_REFERRAL:${pendingRefSol.toFixed(3)}SOL`,
        role: wallet.role,
      });
      onClaimReferralRewards(wallet.address, signature);
      onNotify(
        `Claimed ${pendingRefSol.toFixed(3)} SOL + ${pendingRefTokens.toLocaleString('en-US')} ${token.symbol} referral rewards.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Referral claim cancelled.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Claim & Referral Top Split */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-6 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
              <div>
                <h1 className="font-display text-lg font-semibold text-slate-100">
                  Investor Token Claim Portal
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verify presale and referral bonus allocations for your connected wallet.
                </p>
              </div>
              <Gift className="h-4 w-4 text-emerald-400" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">Ready to Claim</div>
                <div className="mt-1 font-mono text-xl font-semibold text-emerald-400 tabular-nums">
                  {myUnclaimedTokens.toLocaleString('en-US')}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{token.symbol}</div>
              </div>
              <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">Already Claimed</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-100 tabular-nums">
                  {myClaimedTokens.toLocaleString('en-US')}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{token.symbol}</div>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Recipient ATA Address</span>
                <span className="font-mono text-slate-200">
                  {wallet.connected ? shortenAddress(wallet.address, 6) : 'Disconnected'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Vesting Schedule</span>
                <span className="text-slate-200">100% Unlocked at TGE</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Current Wallet Balance</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {(state.holderTokenBalances[activeAddress] || 0).toLocaleString('en-US')} {token.symbol}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClaimTokens}
            disabled={busy || myUnclaimedTokens <= 0}
            className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {busy
              ? 'Processing Claim...'
              : myUnclaimedTokens > 0
                ? `Claim ${myUnclaimedTokens.toLocaleString('en-US')} ${token.symbol}`
                : 'No Allocations Ready to Claim'}
          </button>
        </div>

        {/* Referral Engine */}
        <div className="xl:col-span-6 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Global Investor Referral Program
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Grow presale volume with instant SOL commissions and bonus token rewards.
                </p>
              </div>
              <Share2 className="h-4 w-4 text-emerald-400" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">SOL Commission (%)</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step={0.5}
                  value={referral.solCommissionPct}
                  onChange={(e) =>
                    onUpdateReferralConfig({
                      solCommissionPct: Math.min(20, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Referrer Bonus (%)</label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={referral.referrerTokenBonusPct}
                  onChange={(e) =>
                    onUpdateReferralConfig({
                      referrerTokenBonusPct: Math.min(25, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Buyer Bonus (%)</label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={referral.buyerTokenBonusPct}
                  onChange={(e) =>
                    onUpdateReferralConfig({
                      buyerTokenBonusPct: Math.min(25, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs text-slate-400">Your Referral Link</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={referralUrl || 'Connect a wallet to generate your unique referral link'}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono text-slate-300"
                />
                <button
                  type="button"
                  onClick={handleGenerateOrCopyRef}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 border border-slate-700 whitespace-nowrap"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{activeRefCode ? 'Copy Link' : 'Generate Link'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs p-3.5 rounded-lg bg-[#0B0F17] border border-slate-800">
              <div>
                <div className="text-slate-400">Claimable SOL Commission</div>
                <div className="font-mono text-base font-semibold text-emerald-400 tabular-nums mt-0.5">
                  {pendingRefSol.toFixed(3)} SOL
                </div>
              </div>
              <div>
                <div className="text-slate-400">Claimable Token Bonus</div>
                <div className="font-mono text-base font-semibold text-slate-100 tabular-nums mt-0.5">
                  {pendingRefTokens.toLocaleString('en-US')} {token.symbol}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClaimReferral}
            disabled={busy || (pendingRefSol <= 0 && pendingRefTokens <= 0)}
            className="w-full py-3 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            Claim Referral Rewards
          </button>
        </div>
      </section>

      {/* Referral Leaderboard + Presale Claim Table */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Referral Leaderboard
          </h2>
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                  <th className="py-2.5 px-3 font-medium">Code</th>
                  <th className="py-2.5 px-3 font-medium">Wallet</th>
                  <th className="py-2.5 px-3 font-medium text-right">Referrals</th>
                  <th className="py-2.5 px-3 font-medium text-right">SOL Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {referral.records.map((rec) => (
                  <tr key={rec.code} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3 font-mono font-semibold text-emerald-400">
                      {rec.code}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">
                      {shortenAddress(rec.referrerWallet)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-200">
                      {rec.invitedCount}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-200">
                      {rec.volumeSol.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Investor Claim Ledger ({filteredContributions.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search wallet or code..."
                  className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200 w-44"
                />
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-[#0B0F17] border border-slate-800 rounded-lg">
                {(
                  [
                    ['all', 'All'],
                    ['unclaimed', 'Unclaimed'],
                    ['claimed', 'Claimed'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterStatus(key)}
                    className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                      filterStatus === key
                        ? 'bg-slate-800 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0B0F17] text-slate-400 border-b border-slate-800">
                  <th className="py-2.5 px-3 font-medium">Investor</th>
                  <th className="py-2.5 px-3 font-medium text-right">SOL</th>
                  <th className="py-2.5 px-3 font-medium text-right">Token Allocation</th>
                  <th className="py-2.5 px-3 font-medium">Referral</th>
                  <th className="py-2.5 px-3 font-medium">Claim Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredContributions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No contributions match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredContributions.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                        {shortenAddress(c.wallet, 5)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-200">
                        {c.amountSol.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-200">
                        {(c.tokensAllocated + c.bonusTokens).toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {c.referralCodeUsed || '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={c.claimed ? 'text-emerald-400 font-medium' : 'text-amber-300'}>
                          {c.claimed ? 'Claimed' : 'Ready to Claim'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
