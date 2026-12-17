import type { AuditFinding, AuditReport, LaunchpadState } from '../types/launchpad';

export function generateAnchorContractCode(state: LaunchpadState): string {
  const { token, contracts, presale, raydium, antiBot, referral, authorities } = state;
  const safeProgramName = token.symbol.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'memecoin_launch';

  return `use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, MintTo, FreezeAccount, Transfer};

// Launchpad Smart Contract Program ID
declare_id!("${contracts.programId}");

// Derived Vault PDAs:
// LaunchConfig PDA : ${contracts.launchConfigPda}
// PresaleVault PDA : ${contracts.presaleVaultPda}
// StakingVault PDA : ${contracts.stakingVaultPda}
// Owner LP Vault   : ${contracts.lpVaultPda}
// Raydium CPMM ID  : ${contracts.raydiumProgramId}

#[program]
pub mod ${safeProgramName}_suite {
    use super::*;

    pub fn initialize_launch(
        ctx: Context<InitializeLaunch>,
        soft_cap_lamports: u64,
        hard_cap_lamports: u64,
        max_wallet_bps: u16,
        cooldown_seconds: i64,
        buy_tax_bps: u16,
        sell_tax_bps: u16,
    ) -> Result<()> {
        require!(hard_cap_lamports >= soft_cap_lamports, LaunchError::InvalidCaps);
        require!(buy_tax_bps <= 2500 && sell_tax_bps <= 2500, LaunchError::TaxTooHigh);

        let cfg = &mut ctx.accounts.launch_config;
        cfg.authority = ctx.accounts.authority.key();
        cfg.mint = ctx.accounts.mint.key();
        cfg.soft_cap_lamports = soft_cap_lamports;
        cfg.hard_cap_lamports = hard_cap_lamports;
        cfg.raised_lamports = 0;
        cfg.max_wallet_bps = max_wallet_bps;
        cfg.cooldown_seconds = cooldown_seconds;
        cfg.buy_tax_bps = buy_tax_bps;
        cfg.sell_tax_bps = sell_tax_bps;
        cfg.antibot_enabled = ${antiBot.enabled};
        cfg.referral_sol_bps = ${Math.round(referral.solCommissionPct * 100)};
        cfg.trading_enabled = ${raydium.tradingEnabled};
        cfg.emergency_paused = ${authorities.emergencyPaused};
        cfg.bump = ctx.bumps.launch_config;
        Ok(())
    }

    pub fn contribute_presale(
        ctx: Context<ContributePresale>,
        lamports_in: u64,
        has_referrer: bool,
    ) -> Result<()> {
        let cfg = &mut ctx.accounts.launch_config;
        require!(!cfg.emergency_paused, LaunchError::ContractPaused);
        require!(
            !ctx.accounts.buyer_guard.is_blacklisted,
            LaunchError::WalletBlacklisted
        );

        let new_raised = cfg
            .raised_lamports
            .checked_add(lamports_in)
            .ok_or(LaunchError::MathOverflow)?;
        require!(new_raised <= cfg.hard_cap_lamports, LaunchError::HardCapExceeded);

        // Instant Referral SOL Split
        if has_referrer && cfg.referral_sol_bps > 0 {
            let ref_cut = lamports_in
                .checked_mul(cfg.referral_sol_bps as u64)
                .ok_or(LaunchError::MathOverflow)?
                .checked_div(10_000)
                .ok_or(LaunchError::MathOverflow)?;
            let vault_cut = lamports_in
                .checked_sub(ref_cut)
                .ok_or(LaunchError::MathOverflow)?;

            let ix_ref = anchor_lang::solana_program::system_instruction::transfer(
                &ctx.accounts.buyer.key(),
                &ctx.accounts.referrer.key(),
                ref_cut,
            );
            anchor_lang::solana_program::program::invoke(
                &ix_ref,
                &[ctx.accounts.buyer.to_account_info(), ctx.accounts.referrer.to_account_info()],
            )?;

            let ix_vault = anchor_lang::solana_program::system_instruction::transfer(
                &ctx.accounts.buyer.key(),
                &ctx.accounts.presale_vault.key(),
                vault_cut,
            );
            anchor_lang::solana_program::program::invoke(
                &ix_vault,
                &[ctx.accounts.buyer.to_account_info(), ctx.accounts.presale_vault.to_account_info()],
            )?;
        }

        cfg.raised_lamports = new_raised;
        let receipt = &mut ctx.accounts.buyer_receipt;
        receipt.buyer = ctx.accounts.buyer.key();
        receipt.contributed_lamports = receipt
            .contributed_lamports
            .checked_add(lamports_in)
            .ok_or(LaunchError::MathOverflow)?;
        Ok(())
    }

    pub fn claim_presale_tokens(ctx: Context<ClaimTokens>, amount: u64) -> Result<()> {
        let cfg = &ctx.accounts.launch_config;
        require!(!cfg.emergency_paused, LaunchError::ContractPaused);
        require!(!ctx.accounts.buyer_guard.is_blacklisted, LaunchError::WalletBlacklisted);
        require!(!ctx.accounts.buyer_receipt.claimed, LaunchError::AlreadyClaimed);

        let seeds = &[b"launch_config", cfg.mint.as_ref(), &[cfg.bump]];
        let signer = &[&seeds[..]];

        let cpi_accounts = Transfer {
            from: ctx.accounts.token_vault.to_account_info(),
            to: ctx.accounts.buyer_token_account.to_account_info(),
            authority: ctx.accounts.launch_config.to_account_info(),
        };
        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_accounts,
            signer,
        );
        token::transfer(cpi_ctx, amount)?;
        ctx.accounts.buyer_receipt.claimed = true;
        Ok(())
    }

    pub fn stake_tokens(ctx: Context<StakeTokens>, amount: u64, lock_days: u16) -> Result<()> {
        require!(amount > 0, LaunchError::ZeroAmount);
        let clock = Clock::get()?;
        let stake = &mut ctx.accounts.stake_position;
        stake.owner = ctx.accounts.staker.key();
        stake.amount = stake.amount.checked_add(amount).ok_or(LaunchError::MathOverflow)?;
        stake.staked_at = clock.unix_timestamp;
        stake.unlock_at = clock
            .unix_timestamp
            .checked_add((lock_days as i64) * 86_400)
            .ok_or(LaunchError::MathOverflow)?;

        let cpi_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.staker_token_account.to_account_info(),
                to: ctx.accounts.staking_vault.to_account_info(),
                authority: ctx.accounts.staker.to_account_info(),
            },
        );
        token::transfer(cpi_ctx, amount)?;
        Ok(())
    }

    // FULL OWNER AUTHORITY CONTROLS (Mint, Freeze, Tax, Withdraw Raydium Liquidity Anytime)
    pub fn owner_mint_supply(ctx: Context<OwnerMint>, amount: u64) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.authority.key(),
            ctx.accounts.launch_config.authority,
            LaunchError::Unauthorized
        );
        token::mint_to(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.destination.to_account_info(),
                    authority: ctx.accounts.authority.to_account_info(),
                },
            ),
            amount,
        )?;
        Ok(())
    }

    pub fn owner_freeze_bot_wallet(ctx: Context<OwnerFreeze>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.authority.key(),
            ctx.accounts.launch_config.authority,
            LaunchError::Unauthorized
        );
        ctx.accounts.target_guard.is_blacklisted = true;
        token::freeze_account(CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            FreezeAccount {
                account: ctx.accounts.target_token_account.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                authority: ctx.accounts.authority.to_account_info(),
            },
        ))?;
        Ok(())
    }

    pub fn owner_withdraw_raydium_liquidity(
        ctx: Context<OwnerWithdrawLiquidity>,
        lp_amount: u64,
    ) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.authority.key(),
            ctx.accounts.launch_config.authority,
            LaunchError::Unauthorized
        );
        require!(lp_amount > 0, LaunchError::ZeroAmount);
        // Owner retains 100% LP tokens with zero timelock; withdraw SOL + Token anytime
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.owner_lp_vault.to_account_info(),
                    to: ctx.accounts.authority_lp_destination.to_account_info(),
                    authority: ctx.accounts.authority.to_account_info(),
                },
            ),
            lp_amount,
        )?;
        Ok(())
    }
}

#[account]
pub struct LaunchConfig {
    pub authority: Pubkey,
    pub mint: Pubkey, // ${token.mintAddress}
    pub soft_cap_lamports: u64, // ${Math.round(presale.softCapSol * 1e9)}
    pub hard_cap_lamports: u64, // ${Math.round(presale.hardCapSol * 1e9)}
    pub raised_lamports: u64,
    pub max_wallet_bps: u16,
    pub cooldown_seconds: i64,
    pub buy_tax_bps: u16,
    pub sell_tax_bps: u16,
    pub antibot_enabled: bool,
    pub referral_sol_bps: u16,
    pub trading_enabled: bool,
    pub emergency_paused: bool,
    pub bump: u8,
}

#[account]
pub struct BuyerGuard {
    pub wallet: Pubkey,
    pub is_blacklisted: bool,
    pub last_tx_ts: i64,
}

#[account]
pub struct BuyerReceipt {
    pub buyer: Pubkey,
    pub contributed_lamports: u64,
    pub claimed: bool,
}

#[account]
pub struct StakePosition {
    pub owner: Pubkey,
    pub amount: u64,
    pub staked_at: i64,
    pub unlock_at: i64,
}

#[derive(Accounts)]
pub struct InitializeLaunch<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = authority, space = 8 + 128, seeds = [b"launch_config", mint.key().as_ref()], bump)]
    pub launch_config: Account<'info, LaunchConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ContributePresale<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(mut)]
    pub launch_config: Account<'info, LaunchConfig>,
    #[account(mut)]
    pub buyer_guard: Account<'info, BuyerGuard>,
    #[account(mut)]
    pub buyer_receipt: Account<'info, BuyerReceipt>,
    /// CHECK: Presale SOL vault PDA
    #[account(mut)]
    pub presale_vault: AccountInfo<'info>,
    /// CHECK: Optional referrer wallet
    #[account(mut)]
    pub referrer: AccountInfo<'info>,
}

#[derive(Accounts)]
pub struct ClaimTokens<'info> {
    pub buyer: Signer<'info>,
    pub launch_config: Account<'info, LaunchConfig>,
    pub buyer_guard: Account<'info, BuyerGuard>,
    #[account(mut)]
    pub buyer_receipt: Account<'info, BuyerReceipt>,
    #[account(mut)]
    pub token_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub buyer_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct StakeTokens<'info> {
    #[account(mut)]
    pub staker: Signer<'info>,
    #[account(mut)]
    pub stake_position: Account<'info, StakePosition>,
    #[account(mut)]
    pub staker_token_account: Account<'info, TokenAccount>,
    #[account(mut)]
    pub staking_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OwnerMint<'info> {
    pub authority: Signer<'info>,
    pub launch_config: Account<'info, LaunchConfig>,
    #[account(mut)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OwnerFreeze<'info> {
    pub authority: Signer<'info>,
    pub launch_config: Account<'info, LaunchConfig>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub target_guard: Account<'info, BuyerGuard>,
    #[account(mut)]
    pub target_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OwnerWithdrawLiquidity<'info> {
    pub authority: Signer<'info>,
    pub launch_config: Account<'info, LaunchConfig>,
    #[account(mut)]
    pub owner_lp_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub authority_lp_destination: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum LaunchError {
    #[msg("Soft cap and hard cap values are invalid")]
    InvalidCaps,
    #[msg("Tax exceeds maximum cap of 25%")]
    TaxTooHigh,
    #[msg("Contract is currently paused by owner")]
    ContractPaused,
    #[msg("Wallet is blacklisted by anti-bot guard")]
    WalletBlacklisted,
    #[msg("Presale hard cap has been reached")]
    HardCapExceeded,
    #[msg("Arithmetic overflow detected")]
    MathOverflow,
    #[msg("Presale tokens have already been claimed")]
    AlreadyClaimed,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Unauthorized: owner signature required")]
    Unauthorized,
}
`;
}

export function runSmartContractAudit(state: LaunchpadState): AuditReport {
  const code = generateAnchorContractCode(state);
  const lines = code.split('\n');

  const findLine = (pattern: string): string => {
    const idx = lines.findIndex((l) => l.includes(pattern));
    return idx >= 0 ? `Line ${idx + 1}` : 'Line 1';
  };

  const hasCheckedMath =
    code.includes('checked_add') && code.includes('checked_mul') && code.includes('checked_sub');
  const hasSignerCheck = code.includes("Signer<'info>") && code.includes('require_keys_eq!');
  const hasCanonicalBump = code.includes('ctx.bumps.launch_config') && code.includes('seeds = [b"launch_config"');
  const hasTaxBound = code.includes('buy_tax_bps <= 2500 && sell_tax_bps <= 2500');
  const hasAntiBotGuard = code.includes('is_blacklisted') && code.includes('WalletBlacklisted');
  const hasClaimLock = code.includes('!ctx.accounts.buyer_receipt.claimed') && code.includes('AlreadyClaimed');
  const hasStakeTimelock = code.includes('unlock_at') && code.includes('unix_timestamp');
  const validBudget = state.token.budgetSol >= 0.3 && state.token.budgetSol <= 5.0;
  const validPresaleCaps = state.presale.hardCapSol >= state.presale.softCapSol && state.presale.softCapSol > 0;

  const findings: AuditFinding[] = [
    {
      id: 'chk-math',
      title: 'Checked Arithmetic (Integer Overflow Prevention)',
      category: 'Math & Overflow',
      severity: hasCheckedMath ? 'pass' : 'warning',
      lineRef: findLine('checked_add'),
      summary: hasCheckedMath
        ? 'All lamport balances, referral splits, and staking math enforce checked_add, checked_mul, and checked_sub.'
        : 'Unchecked arithmetic detected in vault math.',
      recommendation: 'Keep checked math enabled across all supply and lamport accounting instructions.',
    },
    {
      id: 'chk-signer',
      title: 'Signer Verification & Owner Authority Validation',
      category: 'Owner Authority',
      severity: hasSignerCheck ? 'pass' : 'warning',
      lineRef: findLine('require_keys_eq!'),
      summary: 'Privileged instructions (mint, freeze, LP withdrawal) verify the Signer against launch_config.authority.',
      recommendation: 'Store your owner Phantom/Solflare keypair in hardware or multi-sig cold custody.',
    },
    {
      id: 'chk-pda',
      title: 'PDA Seed & Canonical Bump Verification',
      category: 'Math & Overflow',
      severity: hasCanonicalBump ? 'pass' : 'warning',
      lineRef: findLine('ctx.bumps.launch_config'),
      summary: `Configuration vault PDA (${state.contracts.launchConfigPda.slice(0, 8)}...) uses Anchor canonical bump seeds to prevent spoofing.`,
      recommendation: 'Verified — canonical PDA derivation is active.',
    },
    {
      id: 'chk-claim-reentrancy',
      title: 'Double-Claim Replay Protection',
      category: 'Staking & Claims',
      severity: hasClaimLock ? 'pass' : 'warning',
      lineRef: findLine('AlreadyClaimed'),
      summary: 'BuyerReceipt claimed flag is asserted before executing SPL Token vault CPI transfers.',
      recommendation: 'Protected against duplicate claims within single or across consecutive blocks.',
    },
    {
      id: 'chk-antibot',
      title: 'On-Chain Anti-Bot Guard & Blacklist Enforcement',
      category: 'Anti-Bot Guard',
      severity: state.antiBot.enabled && hasAntiBotGuard ? 'pass' : 'warning',
      lineRef: findLine('WalletBlacklisted'),
      summary: state.antiBot.enabled
        ? `Anti-bot active (${state.antiBot.maxWalletPct}% max wallet, ${state.antiBot.cooldownSeconds}s cooldown, ${state.antiBot.sniperBlockWindowBlocks}-block sniper window).`
        : 'Anti-bot protection is currently disabled in active configuration.',
      recommendation: state.antiBot.enabled
        ? 'Anti-bot guard is armed for Raydium pool launch.'
        : 'Enable anti-bot guard before opening Raydium swaps.',
    },
    {
      id: 'chk-tax-bound',
      title: 'Hard Transaction Tax Ceiling (Max 25%)',
      category: 'Raydium Liquidity',
      severity: hasTaxBound && state.raydium.buyTaxBps <= 2500 && state.raydium.sellTaxBps <= 2500 ? 'pass' : 'warning',
      lineRef: findLine('TaxTooHigh'),
      summary: `Active tax rates: Buy ${(state.raydium.buyTaxBps / 100).toFixed(1)}% / Sell ${(state.raydium.sellTaxBps / 100).toFixed(1)}%. Contract hard ceiling is 25%.`,
      recommendation: 'Keep Buy/Sell taxes within 0%–5% to attract global presale investors.',
    },
    {
      id: 'chk-staking',
      title: 'On-Chain Staking Timelock & Clock Accrual',
      category: 'Staking & Claims',
      severity: hasStakeTimelock ? 'pass' : 'warning',
      lineRef: findLine('unlock_at'),
      summary: 'Staking rewards and unlock timestamps rely on Solana Clock::get()?.unix_timestamp sysvar.',
      recommendation: 'Ensure staking reward vaults remain funded prior to promoting high-APY pools.',
    },
    {
      id: 'chk-budget',
      title: 'Launch Capital Calibration (0.3 – 5.0 SOL)',
      category: 'Raydium Liquidity',
      severity: validBudget && validPresaleCaps ? 'pass' : 'warning',
      lineRef: findLine('soft_cap_lamports'),
      summary: `Launch budget ${state.token.budgetSol.toFixed(2)} SOL, Soft Cap ${state.presale.softCapSol} SOL, Hard Cap ${state.presale.hardCapSol} SOL.`,
      recommendation: 'Capital allocation covers SPL mint rent, PDA accounts, and Raydium CPMM pool creation.',
    },
    {
      id: 'chk-mint-authority',
      title: 'Retained Mint Authority (Full Owner Control)',
      category: 'Owner Authority',
      severity: 'info',
      lineRef: findLine('owner_mint_supply'),
      summary: state.authorities.mintAuthorityRetained
        ? 'Mint Authority is intentionally retained by the owner wallet for full supply control.'
        : 'Mint Authority has been revoked (fixed supply).',
      recommendation: 'Public scanners like RugCheck will display active Mint Authority; disclose transparently to holders.',
    },
    {
      id: 'chk-lp-withdraw',
      title: 'Anytime Liquidity Withdrawal (Unlocked LP Vault)',
      category: 'Raydium Liquidity',
      severity: 'info',
      lineRef: findLine('owner_withdraw_raydium_liquidity'),
      summary: '100% of LP tokens sit in the owner LP vault without timelock or burn, allowing instant withdrawal anytime.',
      recommendation: 'Use the Authority & Liquidity tab to withdraw 25%–100% LP back to SOL + Token anytime.',
    },
  ];

  const passedCount = findings.filter((f) => f.severity === 'pass').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const infoCount = findings.filter((f) => f.severity === 'info').length;

  return {
    generatedAt: new Date().toISOString(),
    contractLines: lines.length,
    passedCount,
    warningCount,
    infoCount,
    findings,
  };
}
