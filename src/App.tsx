import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectionProvider, WalletProvider, useWallet } from '@solana/wallet-adapter-react';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { AntiBotView } from './components/AntiBotView';
import { AuditView } from './components/AuditView';
import { ClaimReferralView } from './components/ClaimReferralView';
import { OverviewLaunchView } from './components/OverviewLaunchView';
import { OwnerLiquidityView } from './components/OwnerLiquidityView';
import { PresaleRaydiumView } from './components/PresaleRaydiumView';
import { Sidebar } from './components/Sidebar';
import { StakingView } from './components/StakingView';
import { TopBar } from './components/TopBar';
import { WalletModal } from './components/WalletModal';
import { createBotHolderWallets, createInitialLaunchpadState } from './data/initialState';
import type {
  AntiBotConfig,
  LaunchpadState,
  PresaleConfig,
  ReferralConfig,
  SolanaNetwork,
  TokenConfig,
  WalletProviderKind,
  WalletSession,
  WorkspaceTab,
} from './types/launchpad';
import {
  deriveSmartContractAddresses,
  fetchSolBalance,
  getOrCreateLocalAddressSync,
  getRpcEndpoint,
  isValidSolanaAddress,
} from './utils/solanaWallet';

const STORAGE_STATE_KEY = 'solforge_launchpad_state_v2';

interface ToastBanner {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

function loadSavedState(): LaunchpadState {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LaunchpadState;
      if (parsed?.contracts?.programId) {
        if (!Array.isArray(parsed.botHolders) || parsed.botHolders.length < 30) {
          const bots = createBotHolderWallets(
            parsed.token.totalSupply,
            6.0,
            parsed.token.deployedAt || 'Dec 11, 2026, 05:16 PM'
          );
          const botBalances: Record<string, number> = {};
          for (const b of bots) {
            botBalances[b.address] = b.tokenBalance;
          }
          return {
            ...parsed,
            botHolders: bots,
            holderTokenBalances: {
              ...parsed.holderTokenBalances,
              ...botBalances,
            },
          };
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to fresh preset
  }
  return createInitialLaunchpadState();
}

interface WorkspaceProps {
  network: SolanaNetwork;
  onNetworkChange: (next: SolanaNetwork) => void;
}

const LaunchpadWorkspace: React.FC<WorkspaceProps> = ({ network, onNetworkChange }) => {
  const adapterWallet = useWallet();
  const [state, setState] = useState<LaunchpadState>(() => loadSavedState());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);

  const [wallet, setWallet] = useState<WalletSession>(() => {
    const ownerAddr = getOrCreateLocalAddressSync('owner');
    return {
      connected: true,
      provider: 'local-owner',
      providerLabel: 'Owner Signer',
      address: ownerAddr,
      balanceSol: 4.85,
      network,
      isInjected: false,
      role: 'owner',
    };
  });

  // Keep network in sync with ConnectionProvider
  useEffect(() => {
    setWallet((prev) => (prev.network === network ? prev : { ...prev, network }));
  }, [network]);

  // Sync automatically if an external Wallet Adapter wallet (Phantom / Solflare) connects or changes account
  useEffect(() => {
    if (adapterWallet.connected && adapterWallet.publicKey) {
      const pubkey = adapterWallet.publicKey.toBase58();
      const adapterName = adapterWallet.wallet?.adapter.name || 'Solana Wallet';
      const lower = adapterName.toLowerCase();
      const providerKind: WalletProviderKind = lower.includes('phantom')
        ? 'phantom'
        : lower.includes('solflare')
          ? 'solflare'
          : 'wallet-adapter';

      void fetchSolBalance(pubkey, network).then((bal) => {
        setWallet({
          connected: true,
          provider: providerKind,
          providerLabel: adapterName,
          address: pubkey,
          balanceSol: bal ?? 0,
          network,
          isInjected: true,
          role: pubkey === state.token.ownerAddress ? 'owner' : 'investor',
        });
      });
    }
  }, [adapterWallet.connected, adapterWallet.publicKey, adapterWallet.wallet, network, state.token.ownerAddress]);

  // Derive real Solana PDAs on mount & whenever programId / mintAddress updates
  useEffect(() => {
    if (!isValidSolanaAddress(state.token.programId) || !isValidSolanaAddress(state.token.mintAddress)) {
      return;
    }
    let cancelled = false;
    void deriveSmartContractAddresses(state.token.programId, state.token.mintAddress).then(
      (derived) => {
        if (cancelled) return;
        setState((prev) => {
          if (
            prev.contracts.programId === derived.programId &&
            prev.contracts.launchConfigPda === derived.launchConfigPda &&
            prev.contracts.presaleVaultPda === derived.presaleVaultPda
          ) {
            return prev;
          }
          return { ...prev, contracts: derived };
        });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [state.token.programId, state.token.mintAddress]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4200);
  }, []);

  const formatTimeEn = () =>
    new Date().toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  const handleWalletUpdate = (next: WalletSession) => {
    setWallet(next);
    if (next.network !== network) {
      onNetworkChange(next.network);
    }
  };

  const handleUpdateToken = (patch: Partial<TokenConfig>) => {
    setState((prev) => ({
      ...prev,
      token: { ...prev.token, ...patch },
    }));
  };

  const handleUpdateProgramId = (programId: string) => {
    setState((prev) => ({
      ...prev,
      token: { ...prev.token, programId },
      contracts: { ...prev.contracts, programId },
    }));
  };

  const handleDeployToken = (mintAddress: string, programId: string, signature: string) => {
    setState((prev) => {
      const budget = Math.min(5, Math.max(0.3, prev.token.budgetSol));
      const initialSeedSol = Number(Math.max(0.08, (budget - 0.202) * 0.88).toFixed(3));
      const initialSeedTokens = Math.round(initialSeedSol * prev.presale.tokensPerSolListing);
      const deployedAt = formatTimeEn();
      const postLaunchBots = createBotHolderWallets(
        prev.token.totalSupply,
        6.0,
        deployedAt,
        prev.botHolders
      );
      const nextBalances = { ...prev.holderTokenBalances };
      for (const b of postLaunchBots) {
        nextBalances[b.address] = b.tokenBalance;
      }

      return {
        ...prev,
        token: {
          ...prev.token,
          mintAddress,
          programId,
          ownerAddress: wallet.address || prev.token.ownerAddress,
          deployed: true,
          deployedAt,
          deploySignature: signature,
        },
        raydium: {
          ...prev.raydium,
          initialized: true,
          solReserve: prev.token.deployed ? prev.raydium.solReserve : initialSeedSol,
          tokenReserve: prev.token.deployed ? prev.raydium.tokenReserve : initialSeedTokens,
          logs: [
            {
              id: `lp-${Date.now()}`,
              type: 'seed',
              solDelta: initialSeedSol,
              tokenDelta: initialSeedTokens,
              lpDelta: Math.round(Math.sqrt(initialSeedSol * initialSeedTokens)),
              actor: wallet.address || prev.token.ownerAddress,
              txSignature: signature,
              timestamp: deployedAt,
              note: `SPL deployed, LP seeded & 30 holder bots funded (${budget.toFixed(2)} SOL)`,
            },
            ...prev.raydium.logs,
          ],
        },
        holderTokenBalances: nextBalances,
        botHolders: postLaunchBots,
      };
    });
  };

  const handleDistributeToBots = (totalSharePct: number) => {
    setState((prev) => {
      const updatedBots = createBotHolderWallets(
        prev.token.totalSupply,
        totalSharePct,
        formatTimeEn(),
        prev.botHolders
      );
      const nextBalances = { ...prev.holderTokenBalances };
      for (const b of updatedBots) {
        nextBalances[b.address] = b.tokenBalance;
      }
      return {
        ...prev,
        botHolders: updatedBots,
        holderTokenBalances: nextBalances,
      };
    });
    notify(
      `Distributed ${totalSharePct}% supply across 30 post-launch holder bot wallets.`,
      'success'
    );
  };

  const handleReclaimBotTokens = (botId?: string) => {
    const ownerAddr = wallet.address || state.token.ownerAddress;
    let reclaimedSum = 0;
    setState((prev) => {
      const nextBalances = { ...prev.holderTokenBalances };
      const nextBots = prev.botHolders.map((b) => {
        if (!botId || b.id === botId) {
          reclaimedSum += b.tokenBalance;
          nextBalances[b.address] = 0;
          return { ...b, tokenBalance: 0, supplySharePct: 0 };
        }
        return b;
      });
      nextBalances[ownerAddr] = (nextBalances[ownerAddr] || 0) + reclaimedSum;
      return {
        ...prev,
        botHolders: nextBots,
        holderTokenBalances: nextBalances,
      };
    });
    notify(
      botId
        ? `Reclaimed tokens from ${botId.toUpperCase()} back to owner wallet.`
        : 'Reclaimed all 30 bot wallet token balances back to owner wallet.',
      'info'
    );
  };

  const handleUpdatePresale = (patch: Partial<PresaleConfig>) => {
    setState((prev) => ({
      ...prev,
      presale: { ...prev.presale, ...patch },
    }));
  };

  const handleContributePresale = ({
    wallet: buyerAddr,
    amountSol,
    referralCode,
    signature,
  }: {
    wallet: string;
    amountSol: number;
    referralCode: string | null;
    signature: string;
  }): { ok: boolean; message: string } => {
    if (state.authorities.emergencyPaused) {
      return { ok: false, message: 'Contract is currently paused by the owner.' };
    }
    if (
      state.antiBot.enabled &&
      (state.antiBot.blacklistedWallets.includes(buyerAddr) ||
        state.antiBot.frozenWallets.includes(buyerAddr))
    ) {
      setState((prev) => ({
        ...prev,
        antiBot: {
          ...prev.antiBot,
          events: [
            {
              id: `ab-${Date.now()}`,
              wallet: buyerAddr,
              reason: 'Wallet is listed on anti-bot blacklist',
              action: 'blocked',
              amountSol,
              timestamp: formatTimeEn(),
            },
            ...prev.antiBot.events,
          ],
        },
      }));
      return { ok: false, message: 'Transaction rejected by anti-bot shield (wallet blacklisted).' };
    }
    if (state.presale.raisedSol + amountSol > state.presale.hardCapSol) {
      return { ok: false, message: 'Amount exceeds remaining presale Hard Cap.' };
    }

    const baseTokens = Math.round(amountSol * state.presale.tokensPerSolPresale);
    const refRecord = referralCode
      ? state.referral.records.find((r) => r.code.toUpperCase() === referralCode.toUpperCase())
      : undefined;
    const buyerBonus = refRecord
      ? Math.round(baseTokens * (state.referral.buyerTokenBonusPct / 100))
      : 0;
    const refSolCut = refRecord
      ? Number((amountSol * (state.referral.solCommissionPct / 100)).toFixed(4))
      : 0;
    const refTokenBonus = refRecord
      ? Math.round(baseTokens * (state.referral.referrerTokenBonusPct / 100))
      : 0;

    const autoLpSol = state.presale.autoListRaydium
      ? Number(((amountSol - refSolCut) * (state.presale.autoLiquidityPct / 100)).toFixed(4))
      : 0;
    const autoLpTokens = Math.round(autoLpSol * state.presale.tokensPerSolListing);
    const autoLpMinted = autoLpSol > 0 ? Math.round(Math.sqrt(autoLpSol * autoLpTokens)) : 0;

    setState((prev) => ({
      ...prev,
      presale: {
        ...prev.presale,
        raisedSol: Number((prev.presale.raisedSol + amountSol).toFixed(4)),
        contributions: [
          {
            id: `c-${Date.now()}`,
            wallet: buyerAddr,
            amountSol,
            tokensAllocated: baseTokens,
            bonusTokens: buyerBonus,
            referralCodeUsed: refRecord ? refRecord.code : null,
            claimed: false,
            claimedAt: null,
            txSignature: signature,
            timestamp: formatTimeEn(),
          },
          ...prev.presale.contributions,
        ],
      },
      referral: {
        ...prev.referral,
        records: prev.referral.records.map((r) =>
          refRecord && r.code === refRecord.code
            ? {
                ...r,
                invitedCount: r.invitedCount + 1,
                volumeSol: Number((r.volumeSol + amountSol).toFixed(3)),
                earnedSol: Number((r.earnedSol + refSolCut).toFixed(4)),
                earnedTokens: r.earnedTokens + refTokenBonus,
              }
            : r
        ),
      },
      raydium: autoLpSol > 0
        ? {
            ...prev.raydium,
            solReserve: Number((prev.raydium.solReserve + autoLpSol).toFixed(4)),
            tokenReserve: prev.raydium.tokenReserve + autoLpTokens,
            lpTotalSupply: prev.raydium.lpTotalSupply + autoLpMinted,
            ownerLpBalance: prev.raydium.ownerLpBalance + autoLpMinted,
            logs: [
              {
                id: `lp-${Date.now()}`,
                type: 'add',
                solDelta: autoLpSol,
                tokenDelta: autoLpTokens,
                lpDelta: autoLpMinted,
                actor: buyerAddr,
                txSignature: signature,
                timestamp: formatTimeEn(),
                note: `Auto-liquidity ${prev.presale.autoLiquidityPct}% routed from presale buy`,
              },
              ...prev.raydium.logs,
            ],
          }
        : prev.raydium,
      antiBot: {
        ...prev.antiBot,
        events: [
          {
            id: `ab-${Date.now()}`,
            wallet: buyerAddr,
            reason: 'Presale buy passed max wallet and cooldown verification',
            action: 'passed',
            amountSol,
            timestamp: formatTimeEn(),
          },
          ...prev.antiBot.events,
        ],
      },
    }));

    if (wallet.address === buyerAddr && !wallet.isInjected) {
      setWallet((w) => ({ ...w, balanceSol: Math.max(0, Number((w.balanceSol - amountSol).toFixed(4))) }));
    }

    return {
      ok: true,
      message: `Purchased ${amountSol} SOL! ${(baseTokens + buyerBonus).toLocaleString('en-US')} ${state.token.symbol} allocated for claim.`,
    };
  };

  const handleFinalizePresale = (signature: string) => {
    setState((prev) => ({
      ...prev,
      presale: { ...prev.presale, status: 'listed' },
      raydium: {
        ...prev.raydium,
        initialized: true,
        tradingEnabled: true,
        logs: [
          {
            id: `lp-${Date.now()}`,
            type: 'seed',
            solDelta: 0,
            tokenDelta: 0,
            lpDelta: 0,
            actor: wallet.address || prev.token.ownerAddress,
            txSignature: signature,
            timestamp: formatTimeEn(),
            note: 'Presale finalized & Raydium CPMM trading opened',
          },
          ...prev.raydium.logs,
        ],
      },
    }));
  };

  const handleExecuteRaydiumSwap = ({
    side,
    amountIn,
    wallet: traderAddr,
    signature,
  }: {
    side: 'buy' | 'sell';
    amountIn: number;
    wallet: string;
    signature: string;
  }): { ok: boolean; message: string } => {
    if (state.authorities.emergencyPaused || !state.raydium.tradingEnabled) {
      return { ok: false, message: 'Raydium trading is currently paused by the owner.' };
    }
    if (
      state.antiBot.enabled &&
      (state.antiBot.blacklistedWallets.includes(traderAddr) ||
        state.antiBot.frozenWallets.includes(traderAddr))
    ) {
      return { ok: false, message: 'Wallet is blacklisted or frozen by owner anti-bot controls.' };
    }

    const { solReserve, tokenReserve, buyTaxBps, sellTaxBps } = state.raydium;
    if (solReserve <= 0 || tokenReserve <= 0) {
      return { ok: false, message: 'Raydium liquidity pool is empty.' };
    }

    const k = solReserve * tokenReserve;

    if (side === 'buy') {
      const effectiveSol = amountIn * (1 - buyTaxBps / 10000);
      const newSolReserve = solReserve + effectiveSol;
      const newTokenReserve = k / newSolReserve;
      const tokensOut = Math.max(0, tokenReserve - newTokenReserve);

      setState((prev) => ({
        ...prev,
        raydium: {
          ...prev.raydium,
          solReserve: Number(newSolReserve.toFixed(4)),
          tokenReserve: Math.round(newTokenReserve),
          logs: [
            {
              id: `lp-${Date.now()}`,
              type: 'swap_buy',
              solDelta: effectiveSol,
              tokenDelta: -tokensOut,
              lpDelta: 0,
              actor: traderAddr,
              txSignature: signature,
              timestamp: formatTimeEn(),
              note: `Raydium buy swap (${(buyTaxBps / 100).toFixed(1)}% tax)`,
            },
            ...prev.raydium.logs,
          ],
        },
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [traderAddr]: (prev.holderTokenBalances[traderAddr] || 0) + Math.round(tokensOut),
        },
      }));

      return {
        ok: true,
        message: `Swap succeeded: +${Math.round(tokensOut).toLocaleString('en-US')} ${state.token.symbol} received.`,
      };
    }

    const userBal = state.holderTokenBalances[traderAddr] || 0;
    if (amountIn > userBal) {
      return {
        ok: false,
        message: `Insufficient ${state.token.symbol} balance (${userBal.toLocaleString('en-US')}) to sell.`,
      };
    }

    const newTokenReserve = tokenReserve + amountIn;
    const newSolReserve = k / newTokenReserve;
    const grossSolOut = Math.max(0, solReserve - newSolReserve);
    const netSolOut = grossSolOut * (1 - sellTaxBps / 10000);

    setState((prev) => ({
      ...prev,
      raydium: {
        ...prev.raydium,
        solReserve: Number(newSolReserve.toFixed(4)),
        tokenReserve: Math.round(newTokenReserve),
        logs: [
          {
            id: `lp-${Date.now()}`,
            type: 'swap_sell',
            solDelta: -netSolOut,
            tokenDelta: amountIn,
            lpDelta: 0,
            actor: traderAddr,
            txSignature: signature,
            timestamp: formatTimeEn(),
            note: `Raydium sell swap (${(sellTaxBps / 100).toFixed(1)}% tax)`,
          },
          ...prev.raydium.logs,
        ],
      },
      holderTokenBalances: {
        ...prev.holderTokenBalances,
        [traderAddr]: Math.max(0, (prev.holderTokenBalances[traderAddr] || 0) - amountIn),
      },
    }));

    return {
      ok: true,
      message: `Sell swap succeeded: +${netSolOut.toFixed(4)} SOL received.`,
    };
  };

  const handleWithdrawLiquidity = (pct: number, signature: string) => {
    setState((prev) => {
      const ratio = Math.min(1, Math.max(0, pct / 100));
      const solOut = Number((prev.raydium.solReserve * ratio).toFixed(4));
      const tokenOut = Math.round(prev.raydium.tokenReserve * ratio);
      const lpOut = Math.round(prev.raydium.ownerLpBalance * ratio);
      const actor = wallet.address || prev.token.ownerAddress;

      return {
        ...prev,
        raydium: {
          ...prev.raydium,
          solReserve: Math.max(0, Number((prev.raydium.solReserve - solOut).toFixed(4))),
          tokenReserve: Math.max(0, prev.raydium.tokenReserve - tokenOut),
          ownerLpBalance: Math.max(0, prev.raydium.ownerLpBalance - lpOut),
          lpTotalSupply: Math.max(0, prev.raydium.lpTotalSupply - lpOut),
          logs: [
            {
              id: `lp-${Date.now()}`,
              type: 'withdraw',
              solDelta: -solOut,
              tokenDelta: -tokenOut,
              lpDelta: -lpOut,
              actor,
              txSignature: signature,
              timestamp: formatTimeEn(),
              note: `Unrestricted owner LP withdrawal (${pct}%)`,
            },
            ...prev.raydium.logs,
          ],
        },
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [actor]: (prev.holderTokenBalances[actor] || 0) + tokenOut,
        },
      };
    });
    if (!wallet.isInjected) {
      const solOut = (state.raydium.solReserve * pct) / 100;
      setWallet((w) => ({ ...w, balanceSol: Number((w.balanceSol + solOut).toFixed(4)) }));
    }
  };

  const handleAddLiquidity = (solAmount: number, signature: string) => {
    setState((prev) => {
      const tokenAdd = Math.round(solAmount * prev.presale.tokensPerSolListing);
      const lpMinted = Math.round(Math.sqrt(solAmount * tokenAdd));
      const actor = wallet.address || prev.token.ownerAddress;
      return {
        ...prev,
        raydium: {
          ...prev.raydium,
          solReserve: Number((prev.raydium.solReserve + solAmount).toFixed(4)),
          tokenReserve: prev.raydium.tokenReserve + tokenAdd,
          ownerLpBalance: prev.raydium.ownerLpBalance + lpMinted,
          lpTotalSupply: prev.raydium.lpTotalSupply + lpMinted,
          logs: [
            {
              id: `lp-${Date.now()}`,
              type: 'add',
              solDelta: solAmount,
              tokenDelta: tokenAdd,
              lpDelta: lpMinted,
              actor,
              txSignature: signature,
              timestamp: formatTimeEn(),
              note: 'Manual liquidity addition by owner',
            },
            ...prev.raydium.logs,
          ],
        },
      };
    });
  };

  const handleOwnerMint = (amount: number, targetWallet: string) => {
    setState((prev) => ({
      ...prev,
      token: {
        ...prev.token,
        totalSupply: prev.token.totalSupply + amount,
      },
      holderTokenBalances: {
        ...prev.holderTokenBalances,
        [targetWallet]: (prev.holderTokenBalances[targetWallet] || 0) + amount,
      },
    }));
  };

  const handleToggleFreezeWallet = (targetWallet: string) => {
    setState((prev) => {
      const exists = prev.antiBot.frozenWallets.includes(targetWallet);
      const nextFrozen = exists
        ? prev.antiBot.frozenWallets.filter((w) => w !== targetWallet)
        : [targetWallet, ...prev.antiBot.frozenWallets];
      notify(
        exists
          ? `Token account ${targetWallet.slice(0, 6)}... thawed.`
          : `Token account ${targetWallet.slice(0, 6)}... frozen.`,
        'info'
      );
      return {
        ...prev,
        antiBot: {
          ...prev.antiBot,
          frozenWallets: nextFrozen,
        },
      };
    });
  };

  const handleClaimPresaleTokens = (walletAddress: string) => {
    setState((prev) => {
      let claimedTotal = 0;
      const updatedContribs = prev.presale.contributions.map((c) => {
        if (c.wallet === walletAddress && !c.claimed) {
          claimedTotal += c.tokensAllocated + c.bonusTokens;
          return { ...c, claimed: true, claimedAt: formatTimeEn() };
        }
        return c;
      });
      return {
        ...prev,
        presale: { ...prev.presale, contributions: updatedContribs },
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [walletAddress]: (prev.holderTokenBalances[walletAddress] || 0) + claimedTotal,
        },
      };
    });
  };

  const handleCreateReferralCode = (walletAddress: string): string => {
    const existing = state.referral.records.find((r) => r.referrerWallet === walletAddress);
    if (existing) return existing.code;
    const prefix = (state.token.symbol || 'SOL').slice(0, 4).toUpperCase();
    const suffix = walletAddress.slice(0, 4).toUpperCase();
    const code = `${prefix}${suffix}`;
    setState((prev) => ({
      ...prev,
      referral: {
        ...prev.referral,
        records: [
          {
            referrerWallet: walletAddress,
            code,
            invitedCount: 0,
            volumeSol: 0,
            earnedSol: 0,
            earnedTokens: 0,
            claimedSol: 0,
            claimedTokens: 0,
          },
          ...prev.referral.records,
        ],
      },
    }));
    return code;
  };

  const handleClaimReferralRewards = (walletAddress: string) => {
    setState((prev) => {
      let tokenGain = 0;
      const nextRecords = prev.referral.records.map((r) => {
        if (r.referrerWallet === walletAddress) {
          tokenGain = Math.max(0, r.earnedTokens - r.claimedTokens);
          return {
            ...r,
            claimedSol: r.earnedSol,
            claimedTokens: r.earnedTokens,
          };
        }
        return r;
      });
      return {
        ...prev,
        referral: { ...prev.referral, records: nextRecords },
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [walletAddress]: (prev.holderTokenBalances[walletAddress] || 0) + tokenGain,
        },
      };
    });
  };

  const handleStakeTokens = (poolId: string, amount: number, walletAddress: string) => {
    setState((prev) => {
      const pool = prev.stakingPools.find((p) => p.id === poolId);
      const lockMs = (pool?.lockDays || 0) * 86_400 * 1000;
      const now = Date.now();
      return {
        ...prev,
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [walletAddress]: Math.max(0, (prev.holderTokenBalances[walletAddress] || 0) - amount),
        },
        stakingPools: prev.stakingPools.map((p) =>
          p.id === poolId ? { ...p, totalStakedTokens: p.totalStakedTokens + amount } : p
        ),
        stakePositions: [
          {
            id: `stk-${now}`,
            poolId,
            wallet: walletAddress,
            amountTokens: amount,
            stakedAtMs: now,
            unlockAtMs: now + lockMs,
            claimedRewards: 0,
          },
          ...prev.stakePositions,
        ],
      };
    });
  };

  const handleHarvestStake = (positionId: string, rewardAmount: number) => {
    const rounded = Math.round(rewardAmount);
    setState((prev) => {
      const pos = prev.stakePositions.find((p) => p.id === positionId);
      if (!pos) return prev;
      return {
        ...prev,
        stakePositions: prev.stakePositions.map((p) =>
          p.id === positionId ? { ...p, claimedRewards: p.claimedRewards + rewardAmount } : p
        ),
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [pos.wallet]: (prev.holderTokenBalances[pos.wallet] || 0) + rounded,
        },
      };
    });
  };

  const handleUnstakePosition = (positionId: string, rewardAmount: number) => {
    setState((prev) => {
      const pos = prev.stakePositions.find((p) => p.id === positionId);
      if (!pos) return prev;
      const totalReturn = pos.amountTokens + Math.round(rewardAmount);
      return {
        ...prev,
        stakePositions: prev.stakePositions.filter((p) => p.id !== positionId),
        stakingPools: prev.stakingPools.map((pool) =>
          pool.id === pos.poolId
            ? { ...pool, totalStakedTokens: Math.max(0, pool.totalStakedTokens - pos.amountTokens) }
            : pool
        ),
        holderTokenBalances: {
          ...prev.holderTokenBalances,
          [pos.wallet]: (prev.holderTokenBalances[pos.wallet] || 0) + totalReturn,
        },
      };
    });
  };

  const handleSimulateBotAttack = () => {
    const fakeBot = `Bot${Math.random().toString(36).slice(2, 6).toUpperCase()}9xKpL2mN4qR6sT8uV0wX1yZ`;
    setState((prev) => ({
      ...prev,
      antiBot: {
        ...prev.antiBot,
        blacklistedWallets: [fakeBot, ...prev.antiBot.blacklistedWallets],
        events: [
          {
            id: `ab-${Date.now()}`,
            wallet: fakeBot,
            reason: prev.antiBot.jitoMevGuard
              ? 'Detected Jito MEV bundle & buy exceeding max wallet limit'
              : 'Transaction cooldown violation (< 20s)',
            action: prev.antiBot.enabled ? 'blocked' : 'taxed_99',
            amountSol: 4.5,
            timestamp: formatTimeEn(),
          },
          ...prev.antiBot.events,
        ],
      },
    }));
    notify('Simulated sniper bot attack intercepted and blacklisted.', 'success');
  };

  const handleResetDemo = () => {
    const fresh = createInitialLaunchpadState();
    setState(fresh);
    setActiveTab('overview');
    notify('Workspace reset to a clean default project.', 'info');
  };

  return (
    <div className="min-h-screen flex bg-[#0B0F17] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        token={state.token}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onResetDemo={handleResetDemo}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          wallet={wallet}
          token={state.token}
          onOpenWalletModal={() => setWalletModalOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewLaunchView
              state={state}
              wallet={wallet}
              onUpdateToken={handleUpdateToken}
              onUpdateProgramId={handleUpdateProgramId}
              onDeployToken={handleDeployToken}
              onWithdrawLiquidity={handleWithdrawLiquidity}
              onDistributeToBots={handleDistributeToBots}
              onReclaimBotTokens={handleReclaimBotTokens}
              onToggleFreezeWallet={handleToggleFreezeWallet}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onNotify={notify}
            />
          )}

          {activeTab === 'presale-raydium' && (
            <PresaleRaydiumView
              state={state}
              wallet={wallet}
              onUpdatePresale={handleUpdatePresale}
              onContributePresale={handleContributePresale}
              onFinalizePresale={handleFinalizePresale}
              onExecuteRaydiumSwap={handleExecuteRaydiumSwap}
              onWithdrawLiquidity={handleWithdrawLiquidity}
              onNotify={notify}
            />
          )}

          {activeTab === 'claim-referral' && (
            <ClaimReferralView
              state={state}
              wallet={wallet}
              onClaimPresaleTokens={handleClaimPresaleTokens}
              onCreateReferralCode={handleCreateReferralCode}
              onClaimReferralRewards={handleClaimReferralRewards}
              onUpdateReferralConfig={(patch: Partial<ReferralConfig>) =>
                setState((prev) => ({
                  ...prev,
                  referral: { ...prev.referral, ...patch },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'staking' && (
            <StakingView
              state={state}
              wallet={wallet}
              onStakeTokens={handleStakeTokens}
              onHarvestStake={handleHarvestStake}
              onUnstakePosition={handleUnstakePosition}
              onUpdatePoolApy={(poolId, apyPct) =>
                setState((prev) => ({
                  ...prev,
                  stakingPools: prev.stakingPools.map((p) =>
                    p.id === poolId ? { ...p, apyPct } : p
                  ),
                }))
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'antibot' && (
            <AntiBotView
              state={state}
              onUpdateAntiBot={(patch: Partial<AntiBotConfig>) =>
                setState((prev) => ({
                  ...prev,
                  antiBot: { ...prev.antiBot, ...patch },
                }))
              }
              onToggleBlacklist={(addr) =>
                setState((prev) => {
                  const exists = prev.antiBot.blacklistedWallets.includes(addr);
                  return {
                    ...prev,
                    antiBot: {
                      ...prev.antiBot,
                      blacklistedWallets: exists
                        ? prev.antiBot.blacklistedWallets.filter((w) => w !== addr)
                        : [addr, ...prev.antiBot.blacklistedWallets],
                    },
                  };
                })
              }
              onSimulateBotAttack={handleSimulateBotAttack}
              onNotify={notify}
            />
          )}

          {activeTab === 'owner-liquidity' && (
            <OwnerLiquidityView
              state={state}
              wallet={wallet}
              onWithdrawLiquidity={handleWithdrawLiquidity}
              onAddLiquidity={handleAddLiquidity}
              onOwnerMint={handleOwnerMint}
              onToggleFreezeWallet={handleToggleFreezeWallet}
              onUpdateTax={(buyTaxBps, sellTaxBps) =>
                setState((prev) => ({
                  ...prev,
                  raydium: { ...prev.raydium, buyTaxBps, sellTaxBps },
                }))
              }
              onToggleTrading={() =>
                setState((prev) => ({
                  ...prev,
                  raydium: {
                    ...prev.raydium,
                    tradingEnabled: !prev.raydium.tradingEnabled,
                  },
                }))
              }
              onToggleEmergencyPause={() =>
                setState((prev) => ({
                  ...prev,
                  authorities: {
                    ...prev.authorities,
                    emergencyPaused: !prev.authorities.emergencyPaused,
                  },
                }))
              }
              onNotify={notify}
            />
          )}

          {activeTab === 'audit' && <AuditView state={state} onNotify={notify} />}
        </main>
      </div>

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        wallet={wallet}
        ownerAddress={state.token.ownerAddress}
        onUpdateWallet={handleWalletUpdate}
        onNotify={notify}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md flex items-center gap-3 px-4 py-3 rounded-xl bg-[#111827] border border-slate-700 shadow-2xl text-xs text-slate-100"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : toast.tone === 'error' ? (
            <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-sky-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default function App() {
  const [network, setNetwork] = useState<SolanaNetwork>('devnet');
  const endpoint = useMemo(() => getRpcEndpoint(network), [network]);
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    []
  );

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <LaunchpadWorkspace network={network} onNetworkChange={setNetwork} />
      </WalletProvider>
    </ConnectionProvider>
  );
}
