import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Code2, Copy, Download, Info, RefreshCw } from 'lucide-react';
import type { AuditFinding, LaunchpadState } from '../types/launchpad';
import { generateAnchorContractCode, runSmartContractAudit } from '../utils/contractGenerator';

interface AuditViewProps {
  state: LaunchpadState;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AuditView: React.FC<AuditViewProps> = ({ state, onNotify }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [copiedCode, setCopiedCode] = useState(false);
  const [auditTick, setAuditTick] = useState(0);

  const contractCode = useMemo(() => generateAnchorContractCode(state), [state]);
  const report = useMemo(() => {
    void auditTick;
    return runSmartContractAudit(state);
  }, [state, auditTick]);

  const categories = [
    'All',
    'Math & Overflow',
    'Owner Authority',
    'Anti-Bot Guard',
    'Raydium Liquidity',
    'Staking & Claims',
  ];

  const visibleFindings: AuditFinding[] =
    selectedCategory === 'All'
      ? report.findings
      : report.findings.filter((f) => f.category === selectedCategory);

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(contractCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
    onNotify('Anchor Rust contract source (lib.rs) copied to clipboard.', 'success');
  };

  const handleDownloadRust = () => {
    const blob = new Blob([contractCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.token.symbol.toLowerCase() || 'memecoin'}_suite.rs`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonReport = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit_${state.token.symbol.toLowerCase() || 'memecoin'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Audit Summary Bar */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Checks Passed</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {report.passedCount} / {report.findings.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">Static &amp; runtime config analysis</div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Config Warnings</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-400 tabular-nums">
            {report.warningCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">Review prior to mainnet deploy</div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Owner Privileges</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-sky-400 tabular-nums">
            {report.infoCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">Mint &amp; LP withdraw retained</div>
        </div>

        <div className="p-5 rounded-xl bg-[#111827] border border-slate-800">
          <div className="text-xs text-slate-400">Smart Contract Size</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {report.contractLines} lines
          </div>
          <div className="mt-1 text-xs text-slate-400">Anchor Rust · SPL Token</div>
        </div>
      </section>

      {/* Automated Findings Table */}
      <section className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-100">
              Automated Smart Contract Audit Report
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Verifies checked arithmetic, PDA canonical bumps, replay locks, anti-bot guards, and owner LP permissions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAuditTick((t) => t + 1);
                onNotify('Smart contract re-scan completed.', 'success');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Re-Run Audit</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonReport}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download JSON Report</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-[#0B0F17] text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-[#0B0F17]">
          {visibleFindings.map((item) => (
            <div key={item.id} className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-slate-100">
                  {item.severity === 'pass' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : item.severity === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  ) : (
                    <Info className="h-4 w-4 text-sky-400 shrink-0" />
                  )}
                  <span>{item.title}</span>
                  <span className="text-xs font-normal text-slate-500">
                    {item.category} · {item.lineRef}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{item.summary}</p>
                <p className="text-xs text-slate-500">Recommendation: {item.recommendation}</p>
              </div>
              <div className="shrink-0">
                <span
                  className={`text-xs font-semibold ${
                    item.severity === 'pass'
                      ? 'text-emerald-400'
                      : item.severity === 'warning'
                        ? 'text-amber-400'
                        : 'text-sky-400'
                  }`}
                >
                  {item.severity === 'pass'
                    ? 'Verified Pass'
                    : item.severity === 'warning'
                      ? 'Warning'
                      : 'Owner Authority'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Anchor Rust Source Code Inspector */}
      <section className="p-6 rounded-xl bg-[#111827] border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Code2 className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Anchor Rust Smart Contract Source (lib.rs)
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Copy Source</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRust}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .rs</span>
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto max-h-[420px] leading-relaxed">
          <code>{contractCode}</code>
        </pre>
      </section>
    </div>
  );
};
