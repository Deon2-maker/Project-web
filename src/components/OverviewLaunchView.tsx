import React, { useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  ArrowDownToLine,
  Bot,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Snowflake,
  Upload,
} from 'lucide-react';
import { DEFAULT_LOGO_PATH } from '../data/initialState';
import type { LaunchpadState, TokenConfig, WalletSession } from '../types/launchpad';
import {
  executeWalletAction,
  generateFreshPublicKey,
  isValidSolanaAddress,
  shortenAddress,
} from '../utils/solanaWallet';

interface OverviewLaunchViewProps {
  state: LaunchpadState;
  wallet: WalletSession;
  onUpdateToken: (patch: Partial<TokenConfig>) => void;
  onUpdateProgramId: (programId: string) => void;
  onDeployToken: (mintAddress: string, programId: string, signature: string) => void;
  onWithdrawLiquidity: (pct: number, signature: string) => void;
  onDistributeToBots: (totalSharePct: number) => void;
  onReclaimBotTokens: (botId?: string) => void;
  onToggleFreezeWallet: (targetWallet: string) => void;
  onNavigateTab: (tab: 'presale-raydium' | 'owner-liquidity' | 'audit') => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const OverviewLaunchView: React.FC<OverviewLaunchViewProps> = ({
  state,
  wallet,
  onUpdateToken,
  onUpdateProgramId,
  onDeployToken,
  onWithdrawLiquidity,
  onDistributeToBots,
  onReclaimBotTokens,
  onToggleFreezeWallet,
  onNavigateTab,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const { connection } = useConnection();
  const { token, contracts, presale, raydium, authorities, botHolders, antiBot } = state;
  const [deploying, setDeploying] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [botSearch, setBotSearch] = useState('');
  const [botSharePct, setBotSharePct] = useState(6.0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const budget = Math.min(5, Math.max(0.3, token.budgetSol));
  const splMintRent = 0.022;
  const presalePdaRent = 0.015;
  const raydiumCreationFee = 0.165;
  const fixedProtocolRent = Number((splMintRent + presalePdaRent + raydiumCreationFee).toFixed(3));
  const initialLpSeedSol = Number(Math.max(0.08, (budget - fixedProtocolRent) * 0.88).toFixed(3));
  const antiBotGasReserve = Number(Math.max(0.018, budget - fixedProtocolRent - initialLpSeedSol).toFixed(3));

  const processLogoFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a valid image file (PNG, JPG, WEBP, GIF, or SVG).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify('Maximum coin image size is 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateToken({ logoUrl: reader.result });
        setImageUrlInput('');
        onNotify(`Coin image "${file.name}" uploaded successfully.`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processLogoFile(file);
    e.target.value = '';
  };

  const handleDropImage = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processLogoFile(file);
    }
  };

  const handleApplyImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/|^ipfs:\/\//i.test(trimmed)) {
      onNotify('Enter a valid https:// or ipfs:// image URL.', 'error');
      return;
    }
    const resolved = trimmed.startsWith('ipfs://')
      ? `https://ipfs.io/ipfs/${trimmed.slice(7)}`
      : trimmed;
    onUpdateToken({ logoUrl: resolved });
    onNotify('Coin image URL updated.', 'success');
  };

  const handleDeploy = async () => {
    if (!wallet.connected) {
      onNotify('Connect Phantom, Solflare, or the Owner Signer first.', 'error');
      return;
    }
    if (!token.name.trim() || !token.symbol.trim()) {
      onNotify('Token name and ticker symbol are required.', 'error');
      return;
    }
    if (!isValidSolanaAddress(token.programId)) {
      onNotify('Smart Contract Program ID must be a valid Solana Base58 address.', 'error');
      return;
    }
    setDeploying(true);
    try {
      const targetMint = token.deployed && isValidSolanaAddress(token.mintAddress)
        ? token.mintAddress
        : generateFreshPublicKey();

      const { signature, mode } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: token.programId,
        mintAddress: targetMint,
        memoNote: `DEPLOY_SPL:${token.symbol}:${targetMint}:PROG_${token.programId}:BUDGET_${budget.toFixed(2)}SOL`,
        role: wallet.role,
      });
      onDeployToken(targetMint, token.programId, signature);
      onNotify(
        mode === 'on-chain'
          ? `${token.symbol} deployed on-chain via Wallet Adapter (${shortenAddress(signature, 6)})`
          : `${token.symbol} smart contract & presale vault active (${shortenAddress(signature, 6)})`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sign launch transaction.';
      onNotify(msg, 'error');
    } finally {
      setDeploying(false);
    }
  };

  const handleCopyAddress = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleQuickWithdrawAll = async () => {
    if (!wallet.connected) {
      onNotify('Connect Phantom, Solflare, or the Owner Signer first.', 'error');
      return;
    }
    if (raydium.ownerLpBalance <= 0 || raydium.solReserve <= 0) {
      onNotify('No remaining liquidity to withdraw.', 'info');
      return;
    }
    setWithdrawing(true);
    try {
      const { signature } = await executeWalletAction({
        adapterWallet,
        connection,
        isInjected: wallet.isInjected,
        address: wallet.address,
        programId: contracts.programId,
        mintAddress: token.mintAddress,
        memoNote: `OWNER_WITHDRAW_LP:100%:${raydium.solReserve.toFixed(3)}SOL:VAULT_${contracts.lpVaultPda}`,
        role: wallet.role,
      });
      const withdrawnSol = raydium.solReserve;
      onWithdrawLiquidity(100, signature);
      onNotify(
        `Withdrew 100% Raydium liquidity (${withdrawnSol.toFixed(3)} SOL) to owner wallet.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Liquidity withdrawal cancelled.', 'error');
    } finally {
      setWithdrawing(false);
    }
  };

  const progressPct = Math.min(100, (presale.raisedSol / Math.max(0.1, presale.hardCapSol)) * 100);
  const clusterSuffix = wallet.network === 'devnet' ? '?cluster=devnet' : '';

  return (
    <div className="space-y-8">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Launch Capital</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {budget.toFixed(2)} SOL
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Calibrated for 0.30 – 5.00 SOL
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Presale Raised</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {presale.raisedSol.toFixed(2)} / {presale.hardCapSol} SOL
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {progressPct.toFixed(1)}% filled · {presale.contributions.length} investors
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">Raydium Liquidity ({raydium.ammType})</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
              {raydium.solReserve.toFixed(2)} SOL
            </div>
            <div className="mt-1 text-xs text-slate-400 tabular-nums">
              Owner LP: 100% withdrawable anytime
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickWithdrawAll}
              disabled={withdrawing || raydium.ownerLpBalance <= 0}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span>{withdrawing ? 'Withdrawing...' : 'Withdraw Liquidity'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('owner-liquidity')}
              className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 whitespace-nowrap"
            >
              Custom %
            </button>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Owner Authority</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-slate-100">
            {authorities.mintAuthorityRetained && authorities.lpWithdrawAnytime ? 'Full Control' : 'Custom'}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Mint · Freeze · Tax · Withdraw LP active
          </div>
        </div>
      </section>

      {/* Main 2-column Launch Studio + Budget Breakdown */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-6">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-100">
                  Memecoin Configuration &amp; 0.3–5 SOL Launch
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Configure SPL token metadata, supply, and smart contract addresses.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeploy}
                disabled={deploying}
                className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>
                  {deploying
                    ? 'Signing Transaction...'
                    : token.deployed
                      ? 'Update & Redeploy'
                      : 'Launch Token Now'}
                </span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-400">
                  Coin Image Upload ({token.symbol || 'MEME'} Emblem)
                </label>
                {token.logoUrl !== DEFAULT_LOGO_PATH && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateToken({ logoUrl: DEFAULT_LOGO_PATH });
                      setImageUrlInput('');
                      onNotify('Restored default coin emblem.', 'info');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Default</span>
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingImage(true);
                }}
                onDragLeave={() => setIsDraggingImage(false)}
                onDrop={handleDropImage}
                className={`p-4 rounded-xl border border-dashed transition-colors flex flex-col sm:flex-row items-start sm:items-center gap-4 ${
                  isDraggingImage
                    ? 'bg-emerald-500/10 border-emerald-400'
                    : 'bg-[#0B0F17] border-slate-700 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-3 shrink-0">
                  <img
                    src={token.logoUrl}
                    alt={token.name}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 rounded-full object-cover border-2 border-slate-700 bg-slate-900"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div>
                    <div className="text-sm font-medium text-slate-200 flex items-center gap-2">
                      <ImagePlus className="h-4 w-4 text-emerald-400 shrink-0" />
                      <span>Drag &amp; drop coin artwork here, or browse from device</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      PNG, JPG, WEBP, GIF, or SVG up to 5 MB · Synced to Phantom, Solflare &amp; Raydium metadata.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload Coin Image</span>
                    </button>

                    <div className="flex-1 min-w-[200px] flex gap-1.5">
                      <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(e) => setImageUrlInput(e.target.value)}
                        placeholder="Or paste https:// or ipfs:// image URL"
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-800 focus:border-emerald-500 focus:outline-none text-xs text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={handleApplyImageUrl}
                        disabled={!imageUrlInput.trim()}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 disabled:opacity-40 whitespace-nowrap"
                      >
                        Apply URL
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Token Name</label>
                <input
                  type="text"
                  value={token.name}
                  onChange={(e) => onUpdateToken({ name: e.target.value })}
                  placeholder="e.g. Kronos Wolf"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Ticker Symbol</label>
                <input
                  type="text"
                  value={token.symbol}
                  onChange={(e) => onUpdateToken({ symbol: e.target.value.toUpperCase().slice(0, 10) })}
                  placeholder="KWOLF"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm font-mono text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Initial Total Supply</label>
                <input
                  type="number"
                  min={100000}
                  step={1000000}
                  value={token.totalSupply}
                  onChange={(e) => onUpdateToken({ totalSupply: Math.max(1000, Number(e.target.value) || 0) })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm font-mono tabular-nums text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">SPL Decimals</label>
                <select
                  value={token.decimals}
                  onChange={(e) => onUpdateToken({ decimals: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm font-mono text-slate-100"
                >
                  <option value={6}>6 Decimals (Standard Memecoin)</option>
                  <option value={9}>9 Decimals (SOL Standard)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Anchor Smart Contract Program ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={token.programId}
                  onChange={(e) => onUpdateProgramId(e.target.value)}
                  placeholder="Enter Solana Program Public Key..."
                  className="flex-1 px-3.5 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-xs font-mono text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => onUpdateProgramId(generateFreshPublicKey())}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>New Program ID</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Project Narrative</label>
              <textarea
                rows={2}
                value={token.description}
                onChange={(e) => onUpdateToken({ description: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-slate-200 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Website</label>
                <input
                  type="text"
                  value={token.website}
                  onChange={(e) => onUpdateToken({ website: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">X / Twitter</label>
                <input
                  type="text"
                  value={token.twitter}
                  onChange={(e) => onUpdateToken({ twitter: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Telegram</label>
                <input
                  type="text"
                  value={token.telegram}
                  onChange={(e) => onUpdateToken({ telegram: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-slate-400">SPL Mint:</span>
              <code className="font-mono text-slate-200 truncate">{token.mintAddress}</code>
              <button
                type="button"
                onClick={() => handleCopyAddress('mint', token.mintAddress)}
                className="p-1 rounded text-slate-400 hover:text-slate-100"
                title="Copy Mint Address"
              >
                {copiedKey === 'mint' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            {token.deploySignature && (
              <a
                href={`https://solscan.io/token/${token.mintAddress}${clusterSuffix}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
              >
                <span>View on Solscan</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>

        {/* Right: 0.3 - 5.0 SOL Budget Allocator */}
        <div className="xl:col-span-5 p-6 rounded-xl bg-[#111827] border border-slate-800 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="pb-4 border-b border-slate-800/80">
              <h2 className="font-display text-lg font-semibold text-slate-100">
                0.3 – 5.0 SOL Capital Allocator
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Automatic Solana account rent breakdown and initial Raydium liquidity seeding.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="budget-slider" className="text-sm font-medium text-slate-200">
                  Total Launch Capital
                </label>
                <span className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                  {budget.toFixed(2)} SOL
                </span>
              </div>

              <input
                id="budget-slider"
                type="range"
                min={0.3}
                max={5.0}
                step={0.05}
                value={budget}
                onChange={(e) => onUpdateToken({ budgetSol: Number(e.target.value) })}
                className="w-full accent-emerald-500 cursor-pointer"
              />

              <div className="flex items-center justify-between gap-2">
                {[0.3, 0.75, 1.5, 3.0, 5.0].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateToken({ budgetSol: preset })}
                    className={`flex-1 py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                      Math.abs(budget - preset) < 0.03
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#0B0F17] text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {preset} SOL
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-800/80 border-y border-slate-800/80">
              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="text-slate-200">SPL Mint &amp; Metaplex Metadata</div>
                  <div className="text-xs text-slate-500">Permanent Solana program account rent</div>
                </div>
                <span className="font-mono tabular-nums text-slate-200">{splMintRent.toFixed(3)} SOL</span>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="text-slate-200">Raydium CPMM Pool Creation</div>
                  <div className="text-xs text-slate-500">Pool initialization &amp; owner LP account</div>
                </div>
                <span className="font-mono tabular-nums text-slate-200">{raydiumCreationFee.toFixed(3)} SOL</span>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="text-slate-200">Presale &amp; Staking Vault PDAs</div>
                  <div className="text-xs text-slate-500">Escrow for presale, claims, &amp; referrals</div>
                </div>
                <span className="font-mono tabular-nums text-slate-200">{presalePdaRent.toFixed(3)} SOL</span>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="text-emerald-300 font-medium">Initial Raydium Liquidity Seed</div>
                  <div className="text-xs text-slate-400">100% owner-held LP — withdrawable anytime</div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-emerald-400">
                  {initialLpSeedSol.toFixed(3)} SOL
                </span>
              </div>

              <div className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="text-slate-200">Anti-Bot &amp; Priority Gas Buffer</div>
                  <div className="text-xs text-slate-500">Jito execution &amp; freeze guard fees</div>
                </div>
                <span className="font-mono tabular-nums text-slate-300">{antiBotGasReserve.toFixed(3)} SOL</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('presale-raydium')}
              className="px-3 py-2.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
            >
              Presale &amp; LP
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('owner-liquidity')}
              className="px-3 py-2.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
            >
              Withdraw LP
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="px-3 py-2.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
            >
              Contract Audit
            </button>
          </div>
        </div>
      </section>

      {/* Verified On-Chain Smart Contract Addresses Registry */}
      <section className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Smart Contract &amp; Derived PDA Addresses
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Program-derived addresses (PDAs) computed via @solana/web3.js PublicKey.findProgramAddress.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Cluster: {wallet.network === 'devnet' ? 'devnet' : 'mainnet-beta'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'Launchpad Program ID', value: contracts.programId },
            { label: 'SPL Token Mint', value: token.mintAddress },
            { label: 'LaunchConfig PDA', value: contracts.launchConfigPda },
            { label: 'Presale Vault PDA', value: contracts.presaleVaultPda },
            { label: 'Staking Vault PDA', value: contracts.stakingVaultPda },
            { label: 'Owner LP Vault PDA', value: contracts.lpVaultPda },
            { label: 'Raydium CPMM Program', value: contracts.raydiumProgramId },
            { label: 'SPL Token Program', value: contracts.splTokenProgramId },
            { label: 'Raydium Pool ID', value: raydium.poolId },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-slate-400">{item.label}</div>
                <div className="font-mono text-slate-200 truncate mt-0.5">{item.value}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyAddress(item.label, item.value)}
                  className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                  title={`Copy ${item.label}`}
                >
                  {copiedKey === item.label ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={`https://solscan.io/account/${item.value}${clusterSuffix}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-400"
                  title="Inspect on Solscan"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Post-Launch 30 Bot Holder Wallets */}
      <section className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-emerald-400 shrink-0">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Post-Launch Holder Bot Wallets ({botHolders.filter((b) => b.tokenBalance > 0).length} / 30 Active)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                30 automated Solana holder wallets funded immediately upon token launch. Owner can freeze or reclaim tokens anytime.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0F17] border border-slate-800">
              {[3, 6, 10].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setBotSharePct(pct)}
                  className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                    botSharePct === pct
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pct}% Supply
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onDistributeToBots(botSharePct)}
              className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Distribute to 30 Bots
            </button>

            <button
              type="button"
              onClick={() => onReclaimBotTokens()}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
            >
              Reclaim All to Owner
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4 text-slate-400 tabular-nums">
            <span>
              Total Held:{' '}
              <strong className="font-mono text-slate-100">
                {botHolders.reduce((sum, b) => sum + b.tokenBalance, 0).toLocaleString('en-US')}{' '}
                {token.symbol}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Combined Share:{' '}
              <strong className="font-mono text-emerald-400">
                {botHolders.reduce((sum, b) => sum + b.supplySharePct, 0).toFixed(2)}%
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Total Gas SOL:{' '}
              <strong className="font-mono text-slate-200">
                {botHolders.reduce((sum, b) => sum + b.solGasBalance, 0).toFixed(3)} SOL
              </strong>
            </span>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={botSearch}
              onChange={(e) => setBotSearch(e.target.value)}
              placeholder="Search bot # or address..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200 w-52"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto border border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#0B0F17] border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-medium">Bot Wallet</th>
                <th className="py-2.5 px-3 font-medium">Solana Address</th>
                <th className="py-2.5 px-3 font-medium text-right">Token Balance</th>
                <th className="py-2.5 px-3 font-medium text-right">% Supply</th>
                <th className="py-2.5 px-3 font-medium text-right">SOL Gas</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Owner Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {botHolders
                .filter(
                  (b) =>
                    !botSearch.trim() ||
                    b.label.toLowerCase().includes(botSearch.toLowerCase()) ||
                    b.address.toLowerCase().includes(botSearch.toLowerCase())
                )
                .map((bot) => {
                  const isFrozen = antiBot.frozenWallets.includes(bot.address);
                  return (
                    <tr key={bot.id} className="hover:bg-slate-800/30">
                      <td className="py-2 px-3 font-medium text-slate-200 whitespace-nowrap">
                        {bot.label}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-300 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{shortenAddress(bot.address, 6)}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyAddress(bot.id, bot.address)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                            title="Copy bot wallet address"
                          >
                            {copiedKey === bot.id ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-100 whitespace-nowrap">
                        {bot.tokenBalance.toLocaleString('en-US')}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-300 whitespace-nowrap">
                        {bot.supplySharePct.toFixed(3)}%
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-400 whitespace-nowrap">
                        {bot.solGasBalance.toFixed(4)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={
                            isFrozen
                              ? 'text-sky-400 font-medium'
                              : bot.tokenBalance > 0
                                ? 'text-emerald-400 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {isFrozen ? 'Frozen' : bot.tokenBalance > 0 ? 'Holding' : 'Reclaimed'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleFreezeWallet(bot.address)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                            title={isFrozen ? 'Thaw account' : 'Freeze account'}
                          >
                            <Snowflake className="h-3 w-3 text-sky-400" />
                            <span>{isFrozen ? 'Thaw' : 'Freeze'}</span>
                          </button>
                          {bot.tokenBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => onReclaimBotTokens(bot.id)}
                              className="px-2 py-1 rounded bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                            >
                              Reclaim
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
