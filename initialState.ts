import type { BotHolderWallet, LaunchpadState } from '../types/launchpad';
import {
  generateFreshPublicKey,
  getOrCreateLocalAddressSync,
  RAYDIUM_CPMM_PROGRAM_ID,
  SPL_TOKEN_PROGRAM_ID,
} from '../utils/solanaWallet';

export const DEFAULT_LOGO_PATH = '/src/assets/images/memecoin_emblem_logo_1796967067112.jpg';

export function createBotHolderWallets(
  totalSupply: number,
  totalSharePct = 6.0,
  acquiredAt = 'Dec 11, 2026, 05:16 PM',
  existingWallets?: BotHolderWallet[]
): BotHolderWallet[] {
  const weights = [
    1.12, 0.94, 1.38, 0.85, 1.24, 0.78, 1.45, 0.91, 1.08, 1.31,
    0.82, 1.19, 0.97, 1.41, 0.88, 1.05, 1.27, 0.76, 1.34, 0.93,
    1.15, 0.89, 1.29, 0.84, 1.21, 0.98, 1.36, 0.81, 1.09, 0.92,
  ];
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  const totalBotTokens = Math.round((totalSupply * totalSharePct) / 100);

  return weights.map((w, idx) => {
    const tokenBalance = Math.round((totalBotTokens * w) / weightSum);
    const supplySharePct = Number(((tokenBalance / Math.max(1, totalSupply)) * 100).toFixed(3));
    const solGasBalance = Number((0.015 + ((idx * 7) % 19) * 0.0015).toFixed(4));
    const num = String(idx + 1).padStart(2, '0');
    return {
      id: `bot-${num}`,
      label: `Holder Bot #${num}`,
      address: existingWallets?.[idx]?.address || generateFreshPublicKey(),
      tokenBalance,
      supplySharePct,
      solGasBalance,
      acquiredAt,
    };
  });
}

export function createInitialLaunchpadState(): LaunchpadState {
  const ownerPk = getOrCreateLocalAddressSync('owner');
  const investorPk = getOrCreateLocalAddressSync('investor');
  const mintAddr = generateFreshPublicKey();
  const programId = generateFreshPublicKey();

  const totalSupply = 1_000_000_000;
  const botHolders = createBotHolderWallets(totalSupply, 6.0, 'Dec 11, 2026, 05:16 PM');
  const botBalances: Record<string, number> = {};
  for (const bot of botHolders) {
    botBalances[bot.address] = bot.tokenBalance;
  }

  return {
    token: {
      name: 'Kronos Wolf',
      symbol: 'KWOLF',
      totalSupply,
      decimals: 6,
      logoUrl: DEFAULT_LOGO_PATH,
      description:
        'High-velocity Solana community memecoin featuring automated presale routing, Raydium CPMM liquidity, anti-bot sniper defense, holder staking, and full owner liquidity control.',
      website: 'https://kronoswolf.sol',
      twitter: 'https://x.com/kronoswolf_sol',
      telegram: 'https://t.me/kronoswolf_official',
      mintAddress: mintAddr,
      programId,
      ownerAddress: ownerPk,
      budgetSol: 1.5,
      deployed: true,
      deployedAt: 'Dec 11, 2026, 05:15 PM',
      deploySignature: '5xK9mN3pQrT7vW2zL8bYcD4fG6hJ1kM9nPqRsTuVwXyZ2aBcDeFgHiJkLmNoPqRsTuVw',
    },
    contracts: {
      programId,
      launchConfigPda: generateFreshPublicKey(),
      presaleVaultPda: generateFreshPublicKey(),
      stakingVaultPda: generateFreshPublicKey(),
      lpVaultPda: generateFreshPublicKey(),
      raydiumProgramId: RAYDIUM_CPMM_PROGRAM_ID,
      splTokenProgramId: SPL_TOKEN_PROGRAM_ID,
    },
    presale: {
      status: 'active',
      softCapSol: 5,
      hardCapSol: 25,
      minBuySol: 0.1,
      maxBuySol: 3.0,
      tokensPerSolPresale: 16_000_000,
      tokensPerSolListing: 12_000_000,
      autoLiquidityPct: 80,
      autoListRaydium: true,
      presaleAllocationPct: 40,
      raisedSol: 14.4,
      contributions: [
        {
          id: 'c-1',
          wallet: investorPk,
          amountSol: 1.2,
          tokensAllocated: 19_200_000,
          bonusTokens: 576_000,
          referralCodeUsed: 'WOLF01',
          claimed: false,
          claimedAt: null,
          txSignature: '3mP8xQ2wErTyUiOpAsDfGhJkLzXcVbNm1234567890AbCdEfGhIjKlMnOpQrStUvWxYz',
          timestamp: 'Dec 11, 2026, 05:42 PM',
        },
        {
          id: 'c-2',
          wallet: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
          amountSol: 2.5,
          tokensAllocated: 40_000_000,
          bonusTokens: 0,
          referralCodeUsed: null,
          claimed: false,
          claimedAt: null,
          txSignature: '4nQ9yR3xFsUzVjPqBtEgHiKmMaYdWcOn2345678901BcDeFgHiJkLmNoPqRsTuVwXyZa',
          timestamp: 'Dec 11, 2026, 05:55 PM',
        },
        {
          id: 'c-3',
          wallet: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
          amountSol: 3.0,
          tokensAllocated: 48_000_000,
          bonusTokens: 1_440_000,
          referralCodeUsed: 'ALPHA88',
          claimed: false,
          claimedAt: null,
          txSignature: '2kL7vP1uDqSwXhMnCrDfGjKlNzXbVcPm3456789012CdEfGhIjKlMnOpQrStUvWxYzAb',
          timestamp: 'Dec 11, 2026, 06:08 PM',
        },
        {
          id: 'c-4',
          wallet: 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH',
          amountSol: 2.7,
          tokensAllocated: 43_200_000,
          bonusTokens: 1_296_000,
          referralCodeUsed: 'WOLF01',
          claimed: true,
          claimedAt: 'Dec 11, 2026, 06:14 PM',
          txSignature: '6pS1zT5zHuWbXlOrEtGhJkLnOaZeWdQp4567890123DeFgHiJkLmNoPqRsTuVwXyZaBc',
          timestamp: 'Dec 11, 2026, 06:12 PM',
        },
        {
          id: 'c-5',
          wallet: '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1',
          amountSol: 5.0,
          tokensAllocated: 80_000_000,
          bonusTokens: 0,
          referralCodeUsed: null,
          claimed: false,
          claimedAt: null,
          txSignature: '8rU3bV7bJwYdZnQtGvIjKlNpQbBgYfSr5678901234EfGhIjKlMnOpQrStUvWxYzAbCd',
          timestamp: 'Dec 11, 2026, 06:20 PM',
        },
      ],
    },
    raydium: {
      poolId: generateFreshPublicKey(),
      ammType: 'CPMM',
      initialized: true,
      tradingEnabled: true,
      solReserve: 12.72,
      tokenReserve: 152_640_000,
      lpTotalSupply: 1_395_200,
      ownerLpBalance: 1_395_200,
      lpLockedPct: 0,
      buyTaxBps: 200,
      sellTaxBps: 300,
      logs: [
        {
          id: 'lp-1',
          type: 'seed',
          solDelta: 1.2,
          tokenDelta: 14_400_000,
          lpDelta: 131_500,
          actor: ownerPk,
          txSignature: '5xK9mN3pQrT7vW2zL8bYcD4fG6hJ1kM9nPqRsTuVwXyZ2',
          timestamp: 'Dec 11, 2026, 05:16 PM',
          note: 'Initial liquidity seed from 1.50 SOL launch budget',
        },
        {
          id: 'lp-2',
          type: 'add',
          solDelta: 11.52,
          tokenDelta: 138_240_000,
          lpDelta: 1_263_700,
          actor: ownerPk,
          txSignature: '9yT4cW8dKxZeApRuHwJkLmOqRcChZgTs6789012345Fg',
          timestamp: 'Dec 11, 2026, 06:22 PM',
          note: 'Auto-routed 80% presale SOL into Raydium CPMM',
        },
      ],
    },
    antiBot: {
      enabled: true,
      maxWalletPct: 2.5,
      cooldownSeconds: 20,
      sniperBlockWindowBlocks: 5,
      sniperTaxPct: 99,
      jitoMevGuard: true,
      blacklistedWallets: ['BotSn1p3r9xKpL2mN4qR6sT8uV0wX1yZ3aB5cD7eF9gH1'],
      frozenWallets: [],
      events: [
        {
          id: 'ab-1',
          wallet: 'BotSn1p3r9xKpL2mN4qR6sT8uV0wX1yZ3aB5cD7eF9gH1',
          reason: 'Sniper attempted buy on launch block #1 (> max wallet cap)',
          action: 'blocked',
          amountSol: 8.5,
          timestamp: 'Dec 11, 2026, 06:22 PM',
        },
        {
          id: 'ab-2',
          wallet: 'MevJit0Bot44kLmN9pQrS2tU5vW8xY1zA3bC6dE9fG2h',
          reason: 'Consecutive swap within < 20s cooldown window',
          action: 'taxed_99',
          amountSol: 1.8,
          timestamp: 'Dec 11, 2026, 06:24 PM',
        },
        {
          id: 'ab-3',
          wallet: investorPk,
          reason: 'Passed max wallet limit and cooldown verification',
          action: 'passed',
          amountSol: 1.2,
          timestamp: 'Dec 11, 2026, 06:25 PM',
        },
      ],
    },
    referral: {
      enabled: true,
      solCommissionPct: 5,
      referrerTokenBonusPct: 5,
      buyerTokenBonusPct: 3,
      records: [
        {
          referrerWallet: ownerPk,
          code: 'WOLF01',
          invitedCount: 2,
          volumeSol: 3.9,
          earnedSol: 0.195,
          earnedTokens: 3_120_000,
          claimedSol: 0,
          claimedTokens: 0,
        },
        {
          referrerWallet: '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T',
          code: 'ALPHA88',
          invitedCount: 1,
          volumeSol: 3.0,
          earnedSol: 0.15,
          earnedTokens: 2_400_000,
          claimedSol: 0.15,
          claimedTokens: 2_400_000,
        },
      ],
    },
    stakingPools: [
      {
        id: 'pool-flex',
        name: 'Flexible Pool',
        lockDays: 0,
        apyPct: 45,
        totalStakedTokens: 28_500_000,
        rewardVaultTokens: 35_000_000,
        active: true,
      },
      {
        id: 'pool-14d',
        name: 'Diamond 14-Day Pool',
        lockDays: 14,
        apyPct: 120,
        totalStakedTokens: 54_000_000,
        rewardVaultTokens: 60_000_000,
        active: true,
      },
      {
        id: 'pool-30d',
        name: 'Whale 30-Day Pool',
        lockDays: 30,
        apyPct: 240,
        totalStakedTokens: 92_000_000,
        rewardVaultTokens: 120_000_000,
        active: true,
      },
    ],
    stakePositions: [
      {
        id: 'stk-1',
        poolId: 'pool-14d',
        wallet: investorPk,
        amountTokens: 5_000_000,
        stakedAtMs: Date.now() - 1000 * 60 * 60 * 36,
        unlockAtMs: Date.now() + 1000 * 60 * 60 * 24 * 12.5,
        claimedRewards: 12_500,
      },
    ],
    authorities: {
      mintAuthorityRetained: true,
      freezeAuthorityRetained: true,
      updateAuthorityRetained: true,
      lpWithdrawAnytime: true,
      emergencyPaused: false,
    },
    holderTokenBalances: {
      [ownerPk]: 250_000_000,
      [investorPk]: 18_000_000,
      HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH: 44_496_000,
      ...botBalances,
    },
    botHolders,
  };
}
