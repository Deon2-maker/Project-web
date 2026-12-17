export type WorkspaceTab =
  | 'overview'
  | 'presale-raydium'
  | 'claim-referral'
  | 'staking'
  | 'antibot'
  | 'owner-liquidity'
  | 'audit';

export type SolanaNetwork = 'devnet' | 'mainnet-beta';
export type WalletProviderKind = 'phantom' | 'solflare' | 'wallet-adapter' | 'local-owner' | 'local-investor';

export interface WalletSession {
  connected: boolean;
  provider: WalletProviderKind | null;
  providerLabel: string;
  address: string;
  balanceSol: number;
  network: SolanaNetwork;
  isInjected: boolean;
  role: 'owner' | 'investor';
}

export interface SmartContractAddresses {
  programId: string;
  launchConfigPda: string;
  presaleVaultPda: string;
  stakingVaultPda: string;
  lpVaultPda: string;
  raydiumProgramId: string;
  splTokenProgramId: string;
}

export interface TokenConfig {
  name: string;
  symbol: string;
  totalSupply: number;
  decimals: number;
  logoUrl: string;
  description: string;
  website: string;
  twitter: string;
  telegram: string;
  mintAddress: string;
  programId: string;
  ownerAddress: string;
  budgetSol: number; // 0.3 to 5.0 SOL
  deployed: boolean;
  deployedAt: string | null;
  deploySignature: string | null;
}

export interface PresaleContribution {
  id: string;
  wallet: string;
  amountSol: number;
  tokensAllocated: number;
  bonusTokens: number;
  referralCodeUsed: string | null;
  claimed: boolean;
  claimedAt: string | null;
  txSignature: string;
  timestamp: string;
}

export type PresaleStatus = 'draft' | 'active' | 'finalized' | 'listed';

export interface PresaleConfig {
  status: PresaleStatus;
  softCapSol: number;
  hardCapSol: number;
  minBuySol: number;
  maxBuySol: number;
  tokensPerSolPresale: number;
  tokensPerSolListing: number;
  autoLiquidityPct: number;
  autoListRaydium: boolean;
  presaleAllocationPct: number;
  raisedSol: number;
  contributions: PresaleContribution[];
}

export interface LiquidityActionLog {
  id: string;
  type: 'seed' | 'add' | 'withdraw' | 'swap_buy' | 'swap_sell';
  solDelta: number;
  tokenDelta: number;
  lpDelta: number;
  actor: string;
  txSignature: string;
  timestamp: string;
  note: string;
}

export interface RaydiumPoolState {
  poolId: string;
  ammType: 'CPMM' | 'AMM-v4';
  initialized: boolean;
  tradingEnabled: boolean;
  solReserve: number;
  tokenReserve: number;
  lpTotalSupply: number;
  ownerLpBalance: number;
  lpLockedPct: number;
  buyTaxBps: number;
  sellTaxBps: number;
  logs: LiquidityActionLog[];
}

export interface AntiBotConfig {
  enabled: boolean;
  maxWalletPct: number;
  cooldownSeconds: number;
  sniperBlockWindowBlocks: number;
  sniperTaxPct: number;
  jitoMevGuard: boolean;
  blacklistedWallets: string[];
  frozenWallets: string[];
  events: AntiBotEvent[];
}

export interface AntiBotEvent {
  id: string;
  wallet: string;
  reason: string;
  action: 'blocked' | 'frozen' | 'taxed_99' | 'passed';
  amountSol: number;
  timestamp: string;
}

export interface ReferralEntry {
  referrerWallet: string;
  code: string;
  invitedCount: number;
  volumeSol: number;
  earnedSol: number;
  earnedTokens: number;
  claimedSol: number;
  claimedTokens: number;
}

export interface ReferralConfig {
  enabled: boolean;
  solCommissionPct: number;
  referrerTokenBonusPct: number;
  buyerTokenBonusPct: number;
  records: ReferralEntry[];
}

export interface StakingPool {
  id: string;
  name: string;
  lockDays: number;
  apyPct: number;
  totalStakedTokens: number;
  rewardVaultTokens: number;
  active: boolean;
}

export interface StakePosition {
  id: string;
  poolId: string;
  wallet: string;
  amountTokens: number;
  stakedAtMs: number;
  unlockAtMs: number;
  claimedRewards: number;
}

export interface OwnerAuthorities {
  mintAuthorityRetained: boolean;
  freezeAuthorityRetained: boolean;
  updateAuthorityRetained: boolean;
  lpWithdrawAnytime: boolean;
  emergencyPaused: boolean;
}

export type AuditSeverity = 'pass' | 'warning' | 'info';

export interface AuditFinding {
  id: string;
  title: string;
  category:
    | 'Math & Overflow'
    | 'Owner Authority'
    | 'Anti-Bot Guard'
    | 'Raydium Liquidity'
    | 'Staking & Claims';
  severity: AuditSeverity;
  lineRef: string;
  summary: string;
  recommendation: string;
}

export interface AuditReport {
  generatedAt: string;
  contractLines: number;
  passedCount: number;
  warningCount: number;
  infoCount: number;
  findings: AuditFinding[];
}

export interface BotHolderWallet {
  id: string;
  label: string;
  address: string;
  tokenBalance: number;
  supplySharePct: number;
  solGasBalance: number;
  acquiredAt: string;
}

export interface LaunchpadState {
  token: TokenConfig;
  contracts: SmartContractAddresses;
  presale: PresaleConfig;
  raydium: RaydiumPoolState;
  antiBot: AntiBotConfig;
  referral: ReferralConfig;
  stakingPools: StakingPool[];
  stakePositions: StakePosition[];
  authorities: OwnerAuthorities;
  holderTokenBalances: Record<string, number>;
  botHolders: BotHolderWallet[];
}
