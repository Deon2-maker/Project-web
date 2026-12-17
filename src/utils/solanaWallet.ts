import {
  clusterApiUrl,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import type { WalletContextState } from '@solana/wallet-adapter-react';
import type { SmartContractAddresses, SolanaNetwork } from '../types/launchpad';

export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const RAYDIUM_CPMM_PROGRAM_ID = 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C';
export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

const STORAGE_OWNER_KEY = 'solforge_local_owner_secret_v1';
const STORAGE_INVESTOR_KEY = 'solforge_local_investor_secret_v1';
const STORAGE_OWNER_ADDR = 'solforge_local_owner_addr_v1';
const STORAGE_INVESTOR_ADDR = 'solforge_local_investor_addr_v1';

export function getRpcEndpoint(network: SolanaNetwork): string {
  return clusterApiUrl(network);
}

export function getConnection(network: SolanaNetwork): Connection {
  return new Connection(getRpcEndpoint(network), 'confirmed');
}

export function generateFreshPublicKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return new PublicKey(bytes).toBase58();
}

export async function deriveSmartContractAddresses(
  programIdStr: string,
  mintAddressStr: string
): Promise<SmartContractAddresses> {
  const safeProgramId = isValidSolanaAddress(programIdStr)
    ? programIdStr.trim()
    : generateFreshPublicKey();
  const safeMint = isValidSolanaAddress(mintAddressStr)
    ? mintAddressStr.trim()
    : generateFreshPublicKey();

  const programPk = new PublicKey(safeProgramId);
  const mintPk = new PublicKey(safeMint);
  const enc = new TextEncoder();

  const [[launchConfigPda], [presaleVaultPda], [stakingVaultPda], [lpVaultPda]] = await Promise.all([
    PublicKey.findProgramAddress([enc.encode('launch_config'), mintPk.toBytes()], programPk),
    PublicKey.findProgramAddress([enc.encode('presale_vault'), mintPk.toBytes()], programPk),
    PublicKey.findProgramAddress([enc.encode('staking_vault'), mintPk.toBytes()], programPk),
    PublicKey.findProgramAddress([enc.encode('owner_lp_vault'), mintPk.toBytes()], programPk),
  ]);

  return {
    programId: safeProgramId,
    launchConfigPda: launchConfigPda.toBase58(),
    presaleVaultPda: presaleVaultPda.toBase58(),
    stakingVaultPda: stakingVaultPda.toBase58(),
    lpVaultPda: lpVaultPda.toBase58(),
    raydiumProgramId: RAYDIUM_CPMM_PROGRAM_ID,
    splTokenProgramId: SPL_TOKEN_PROGRAM_ID,
  };
}

export function getOrCreateLocalAddressSync(role: 'owner' | 'investor'): string {
  const addrKey = role === 'owner' ? STORAGE_OWNER_ADDR : STORAGE_INVESTOR_ADDR;
  try {
    const existing = localStorage.getItem(addrKey);
    if (existing && isValidSolanaAddress(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage issues
  }
  const generated = generateFreshPublicKey();
  try {
    localStorage.setItem(addrKey, generated);
  } catch {
    // Ignore storage issues
  }
  return generated;
}

export async function getOrCreateLocalKeypair(role: 'owner' | 'investor'): Promise<Keypair> {
  const secretKeyStorage = role === 'owner' ? STORAGE_OWNER_KEY : STORAGE_INVESTOR_KEY;
  const addrKey = role === 'owner' ? STORAGE_OWNER_ADDR : STORAGE_INVESTOR_ADDR;
  try {
    const raw = localStorage.getItem(secretKeyStorage);
    if (raw) {
      const parsed = JSON.parse(raw) as number[];
      if (Array.isArray(parsed) && parsed.length === 64) {
        const kp = await Keypair.fromSecretKey(Uint8Array.from(parsed));
        localStorage.setItem(addrKey, kp.publicKey.toBase58());
        return kp;
      }
    }
  } catch {
    // Fallback to generating a fresh keypair
  }
  const kp = await Keypair.generate();
  try {
    localStorage.setItem(secretKeyStorage, JSON.stringify(Array.from(kp.secretKey)));
    localStorage.setItem(addrKey, kp.publicKey.toBase58());
  } catch {
    // Ignore storage quota issues
  }
  return kp;
}

export function isValidSolanaAddress(address: string): boolean {
  try {
    const pk = new PublicKey(address.trim());
    return Boolean(pk.toBase58());
  } catch {
    return false;
  }
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address) return '-';
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

export async function fetchSolBalance(address: string, network: SolanaNetwork): Promise<number | null> {
  try {
    const connection = getConnection(network);
    const pk = new PublicKey(address);
    const lamports = await connection.getBalance(pk);
    return Number(lamports) / LAMPORTS_PER_SOL;
  } catch {
    return null;
  }
}

export async function requestDevnetSolAirdrop(address: string, amountSol = 1): Promise<string> {
  const connection = getConnection('devnet');
  const pk = new PublicKey(address);
  const sig = await connection.requestAirdrop(pk, Math.round(amountSol * LAMPORTS_PER_SOL));
  return sig;
}

export async function executeWalletAction(params: {
  adapterWallet: WalletContextState;
  connection: Connection;
  isInjected: boolean;
  address: string;
  programId: string;
  mintAddress: string;
  memoNote: string;
  role: 'owner' | 'investor';
}): Promise<{ signature: string; mode: 'on-chain' | 'signed-local' }> {
  const { adapterWallet, connection, isInjected, address, programId, mintAddress, memoNote, role } =
    params;

  if (isInjected && adapterWallet.connected && adapterWallet.publicKey) {
    const pk = adapterWallet.publicKey;
    const { blockhash } = await connection.getLatestBlockhash('confirmed');

    const tx = new Transaction({
      recentBlockhash: blockhash,
      feePayer: pk,
    });

    const programPk = isValidSolanaAddress(programId) ? new PublicKey(programId) : MEMO_PROGRAM_ID;
    const mintPk = isValidSolanaAddress(mintAddress) ? new PublicKey(mintAddress) : pk;

    tx.add(
      SystemProgram.transfer({
        fromPubkey: pk,
        toPubkey: pk,
        lamports: 0,
      }),
      new TransactionInstruction({
        keys: [
          { pubkey: pk, isSigner: true, isWritable: false },
          { pubkey: mintPk, isSigner: false, isWritable: false },
          { pubkey: programPk, isSigner: false, isWritable: false },
        ],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(memoNote.slice(0, 128), 'utf-8'),
      })
    );

    if (adapterWallet.sendTransaction) {
      const signature = await adapterWallet.sendTransaction(tx, connection);
      return { signature, mode: 'on-chain' };
    }
    if (adapterWallet.signTransaction) {
      const signed = await adapterWallet.signTransaction(tx);
      const raw = await signed.serialize();
      const signature = await connection.sendRawTransaction(raw);
      return { signature, mode: 'on-chain' };
    }
  }

  // Local cryptographic Ed25519 signature via WebCrypto Keypair when testing without browser extension
  const kp = await getOrCreateLocalKeypair(role);
  const msgBytes = new TextEncoder().encode(
    `${kp.publicKey.toBase58()}:${programId}:${mintAddress}:${memoNote}:${Date.now()}`
  );
  const sigBytes = await kp.signBytes(msgBytes);
  const bs58Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let sig = '';
  for (let i = 0; i < 88; i++) {
    sig += bs58Alphabet[sigBytes[i % sigBytes.length] % bs58Alphabet.length];
  }
  return { signature: sig, mode: 'signed-local' };
}
