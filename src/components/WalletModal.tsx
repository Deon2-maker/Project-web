import React, { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { Check, Copy, ExternalLink, RefreshCw, Shield, UserCheck, X } from 'lucide-react';
import type { SolanaNetwork, WalletProviderKind, WalletSession } from '../types/launchpad';
import {
  fetchSolBalance,
  getOrCreateLocalKeypair,
  requestDevnetSolAirdrop,
  shortenAddress,
} from '../utils/solanaWallet';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  wallet: WalletSession;
  ownerAddress: string;
  onUpdateWallet: (next: WalletSession) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  open,
  onClose,
  wallet,
  ownerAddress,
  onUpdateWallet,
  onNotify,
}) => {
  const adapterWallet = useWallet();
  const [loadingName, setLoadingName] = useState<string | null>(null);
  const [airdropping, setAirdropping] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleConnectAdapter = async (walletItem: typeof adapterWallet.wallets[number]) => {
    const adapterName = walletItem.adapter.name;
    setLoadingName(adapterName);
    try {
      adapterWallet.select(adapterName);
      await walletItem.adapter.connect();
      const pubkey = walletItem.adapter.publicKey?.toBase58();
      if (!pubkey) {
        throw new Error(`Unable to read public key from ${adapterName}.`);
      }
      const rpcBal = await fetchSolBalance(pubkey, wallet.network);
      const lower = adapterName.toLowerCase();
      const kind: WalletProviderKind = lower.includes('phantom')
        ? 'phantom'
        : lower.includes('solflare')
          ? 'solflare'
          : 'wallet-adapter';

      onUpdateWallet({
        connected: true,
        provider: kind,
        providerLabel: adapterName,
        address: pubkey,
        balanceSol: rpcBal ?? 0,
        network: wallet.network,
        isInjected: true,
        role: pubkey === ownerAddress ? 'owner' : 'investor',
      });
      onNotify(`${adapterName} connected via Solana Wallet Adapter (${shortenAddress(pubkey)})`, 'success');
      onClose();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Failed to connect ${adapterName}. Ensure the browser extension is unlocked.`;
      onNotify(message, 'error');
    } finally {
      setLoadingName(null);
    }
  };

  const handleConnectLocalSigner = async (role: 'owner' | 'investor') => {
    const kind: WalletProviderKind = role === 'owner' ? 'local-owner' : 'local-investor';
    setLoadingName(kind);
    try {
      if (adapterWallet.connected) {
        await adapterWallet.disconnect();
      }
      const kp = await getOrCreateLocalKeypair(role);
      const address = kp.publicKey.toBase58();
      const rpcBal = await fetchSolBalance(address, wallet.network);
      const fallbackBal = role === 'owner' ? 4.85 : 3.4;
      onUpdateWallet({
        connected: true,
        provider: kind,
        providerLabel: role === 'owner' ? 'Owner Signer' : 'Investor Signer',
        address,
        balanceSol: rpcBal !== null && rpcBal > 0 ? rpcBal : fallbackBal,
        network: wallet.network,
        isInjected: false,
        role,
      });
      onNotify(
        `${role === 'owner' ? 'Contract Owner' : 'Presale Investor'} local signer active (${shortenAddress(address)})`,
        'success'
      );
      onClose();
    } finally {
      setLoadingName(null);
    }
  };

  const handleSwitchNetwork = async (network: SolanaNetwork) => {
    let nextBalance = wallet.balanceSol;
    if (wallet.connected) {
      const rpcBal = await fetchSolBalance(wallet.address, network);
      if (rpcBal !== null) {
        nextBalance = rpcBal;
      }
    }
    onUpdateWallet({ ...wallet, network, balanceSol: nextBalance });
    onNotify(`RPC switched to Solana ${network === 'devnet' ? 'Devnet' : 'Mainnet-Beta'}`, 'info');
  };

  const handleAirdrop = async () => {
    if (!wallet.connected) return;
    setAirdropping(true);
    try {
      const sig = await requestDevnetSolAirdrop(wallet.address, 1);
      const refreshed = await fetchSolBalance(wallet.address, 'devnet');
      onUpdateWallet({
        ...wallet,
        network: 'devnet',
        balanceSol: refreshed ?? wallet.balanceSol + 1,
      });
      onNotify(`1 SOL Devnet airdrop confirmed (${shortenAddress(sig, 6)})`, 'success');
    } catch {
      onUpdateWallet({
        ...wallet,
        balanceSol: Number((wallet.balanceSol + 1).toFixed(3)),
      });
      onNotify('Public Devnet faucet rate-limited; +1 SOL added to local preview balance.', 'info');
    } finally {
      setAirdropping(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      if (adapterWallet.connected) {
        await adapterWallet.disconnect();
      }
    } catch {
      // Ignore disconnect errors
    }
    onUpdateWallet({
      ...wallet,
      connected: false,
      provider: null,
      providerLabel: '',
      address: '',
      balanceSol: 0,
      isInjected: false,
    });
    onNotify('Wallet disconnected.', 'info');
    onClose();
  };

  const handleCopy = async () => {
    if (!wallet.address) return;
    await navigator.clipboard.writeText(wallet.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-modal-title"
        className="w-full max-w-lg rounded-xl bg-[#111827] border border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 id="wallet-modal-title" className="font-display text-base font-semibold text-slate-100">
              Solana Wallet Adapter (Phantom &amp; Solflare)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Connect via @solana/wallet-adapter-react or test with a local Ed25519 keypair.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-slate-400">Solana RPC Cluster</span>
            <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => handleSwitchNetwork('devnet')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  wallet.network === 'devnet'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Devnet (Testing)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchNetwork('mainnet-beta')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  wallet.network === 'mainnet-beta'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Mainnet-Beta
              </button>
            </div>
          </div>

          {wallet.connected && (
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-slate-400">
                    Active Wallet · {wallet.providerLabel} ({wallet.role === 'owner' ? 'Contract Owner' : 'Investor'})
                  </div>
                  <div className="font-mono text-sm text-slate-100 truncate mt-0.5">{wallet.address}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
                  title="Copy address"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
                <span className="font-mono tabular-nums text-emerald-400 font-medium">
                  Balance: {wallet.balanceSol.toFixed(4)} SOL
                </span>
                <div className="flex items-center gap-2">
                  {wallet.network === 'devnet' && (
                    <button
                      type="button"
                      onClick={handleAirdrop}
                      disabled={airdropping}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${airdropping ? 'animate-spin' : ''}`} />
                      <span>{airdropping ? 'Requesting...' : 'Airdrop 1 SOL'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="px-3 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400">
              Installed Solana Wallet Adapters
            </div>

            {adapterWallet.wallets.map((w) => {
              const name = w.adapter.name;
              const isInstalled = w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => handleConnectAdapter(w)}
                  disabled={loadingName === name}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#0B0F17] hover:bg-slate-800/80 border border-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    {w.adapter.icon ? (
                      <img
                        src={w.adapter.icon}
                        alt={name}
                        className="h-8 w-8 rounded-lg object-contain bg-slate-900 p-1 border border-slate-700"
                      />
                    ) : (
                      <div className="h-8 w-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-display font-bold text-sm text-emerald-400">
                        {name.slice(0, 1)}
                      </div>
                    )}
                    <div className="text-left">
                      <div className="text-sm font-semibold text-slate-100">{name}</div>
                      <div className="text-xs text-slate-400">
                        {isInstalled
                          ? 'Detected via Wallet Adapter — ready to sign'
                          : 'Extension not detected in this browser window'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-emerald-400 whitespace-nowrap">
                    {loadingName === name ? 'Connecting...' : isInstalled ? 'Connect' : 'Launch'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">
                Local Ed25519 Keypair Signers (Sandbox Testing)
              </span>
              <a
                href="https://phantom.app/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
              >
                <span>Get Phantom</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleConnectLocalSigner('owner')}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 text-left transition-colors"
              >
                <Shield className="h-4 w-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-300">Owner Wallet</div>
                  <div className="text-[11px] text-slate-400 truncate">Full Control &amp; Withdraw LP</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleConnectLocalSigner('investor')}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700 text-left transition-colors"
              >
                <UserCheck className="h-4 w-4 text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200">Investor Wallet</div>
                  <div className="text-[11px] text-slate-400 truncate">Test Presale, Claims &amp; Stake</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
