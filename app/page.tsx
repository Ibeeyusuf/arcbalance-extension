'use client'

import { useState, useEffect, useCallback } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ResponsiveContainer } from 'recharts'
import type { RebalanceDecision } from '@/lib/portfolio'
import { REGIME_COLORS, REGIME_LABELS } from '@/lib/portfolio'

// ── Types ──────────────────────────────────────────────────────────────────
interface Signal { id: string; symbol: string; price: number; change24h: number; change7d: number; momentum: string }
interface AnalysisResult { success: boolean; decision: RebalanceDecision; signals: Signal[]; keyInsights: string[]; riskFactors: string[] }
interface ExecutionResult { success: boolean; agentAddress: string; executed: number; total: number; usdcBalanceBefore: number; usdcBalanceAfter: number; usycBalance: number; results: Array<{ trade: { from: string; to: string; amountUsd: number }; status: string; txHash?: string; explorerUrl?: string; blockNumber?: string }>; message: string; blockNumber: string }
interface HistoryEntry { id: string; created_at: string; regime: string; portfolio_usd: number; trades_executed: number; tx_hashes: string[]; btc_price: number }
interface HistoryMetrics { totalRebalances: number; totalTrades: number; btcBenchmarkReturn: number; mostCommonRegime: string }
interface GatewayData { agentAddress: string; unifiedBalance: number; blockNumber: string; chains: Array<{ chain: string; usdcBalance: number; usycBalance?: number; isLive: boolean; explorerUrl?: string; note?: string; contracts?: Record<string, string> }> }
interface TaxPosition { symbol: string; cost_basis: number; currentPrice: number; quantity: number; unrealizedPnl: number; unrealizedPnlPct: number }
interface HarvestOpp { asset: string; lossUsd: number; lossPct: number; costBasis: number; currentPrice: number; quantity: number; recommendation: string; taxSavingsEstimate: number }
interface TaxData { positions: TaxPosition[]; opportunities: HarvestOpp[]; summary: { totalPortfolioValue: number; totalUnrealizedLoss: number; totalTaxSavings: number; harvestableOpportunities: number } }
interface CCTPData { agentAddress: string; usdcBalance: number; supportedChains: Array<{ name: string; domain: number }>; transfers: Array<{ id: string; created_at: string; from_chain: string; to_chain: string; amount_usdc: number; status: string; burn_tx_hash: string }>; stats: { totalTransfers: number; totalVolumeUsdc: number; totalFeesUsdc: number }; contracts: Record<string, string> }
interface NanoPayment { id: string; created_at: string; type: string; amount_usdc: number; tx_hash: string; block_number: string; status: string }
interface NanoData { payments: NanoPayment[]; stats: { totalPayments: number; totalSpentUsdc: number; byType: Record<string, number>; rates: Record<string, number> } }

// ── Helpers ────────────────────────────────────────────────────────────────
const fmt = (n: number, d = 2) => n?.toLocaleString('en-US', { maximumFractionDigits: d }) ?? '–'
const pct = (n: number) => `${n >= 0 ? '+' : ''}${fmt(n)}%`
const usd = (n: number) => `$${fmt(n, 0)}`

function RegimeBadge({ regime }: { regime: string }) {
  const color = REGIME_COLORS[regime as keyof typeof REGIME_COLORS] ?? '#64748b'
  const label = REGIME_LABELS[regime as keyof typeof REGIME_LABELS] ?? regime
  return (
    <span className="inline-flex items-center gap-2 px-3 py-1 rounded text-sm font-bold"
      style={{ background: `${color}22`, color, border: `1px solid ${color}44` }}>
      <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: color }} />
      {label}
    </span>
  )
}

type Tab = 'dashboard' | 'execute' | 'nano' | 'history' | 'gateway' | 'tax' | 'cctp'

export default function Home() {
  const [tab, setTab] = useState<Tab>('dashboard')
  const [portfolioUsd, setPortfolioUsd] = useState(10000)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [execution, setExecution] = useState<ExecutionResult | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyMetrics, setHistoryMetrics] = useState<HistoryMetrics | null>(null)
  const [gateway, setGateway] = useState<GatewayData | null>(null)
  const [taxData, setTaxData] = useState<TaxData | null>(null)
  const [cctpData, setCctpData] = useState<CCTPData | null>(null)
  const [nanoData, setNanoData] = useState<NanoData | null>(null)
  const [cctpForm, setCctpForm] = useState({ toChain: 'Base Sepolia', amount: 0.1 })
  const [cctpSending, setCctpSending] = useState(false)
  const [cctpResult, setCctpResult] = useState<{ message: string; txHash: string; explorerUrl: string } | null>(null)
  const [cctpError, setCctpError] = useState<string | null>(null)
  const [harvestingAsset, setHarvestingAsset] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastRun, setLastRun] = useState<string | null>(null)
  const [logs, setLogs] = useState<string[]>([
    '> ArcBalance v1.0.0 initialized',
    '> Arc Testnet connected (Chain ID: 5042002)',
    '> USDC: 0x3600000000000000000000000000000000000000',
    '> USYC: 0xe9185F0c5F296Ed1797AaE4238D26CCaBEadb86C',
    '> CCTP TokenMessenger: 0x8FE6B999...',
    '> Nanopayments engine: ready',
    '> Ready.',
  ])

  const addLog = (msg: string) => setLogs(prev => [...prev.slice(-30), `> ${msg}`])

  const loadHistory = useCallback(async () => {
    try { const r = await fetch('/api/history'); const d = await r.json(); if (d.success) { setHistory(d.history ?? []); setHistoryMetrics(d.metrics) } } catch { /* ok */ }
  }, [])

  const loadGateway = useCallback(async () => {
    try { const r = await fetch('/api/gateway'); const d = await r.json(); if (d.success) setGateway(d) } catch { /* ok */ }
  }, [])

  const loadTax = useCallback(async () => {
    try { const r = await fetch('/api/taxharvest'); const d = await r.json(); if (d.success) setTaxData(d) } catch { /* ok */ }
  }, [])

  const loadCCTP = useCallback(async () => {
    try { const r = await fetch('/api/cctp'); const d = await r.json(); if (d.success) setCctpData(d) } catch { /* ok */ }
  }, [])

  const loadNano = useCallback(async () => {
    try { const r = await fetch('/api/nanopayments'); const d = await r.json(); if (d.success) setNanoData(d) } catch { /* ok */ }
  }, [])

  useEffect(() => { loadHistory(); loadGateway(); loadTax(); loadCCTP(); loadNano() }, [loadHistory, loadGateway, loadTax, loadCCTP, loadNano])

  const sendNanopayment = async (type: string) => {
    addLog(`Nanopayment: $${type} triggered on Arc...`)
    try {
      const r = await fetch('/api/nanopayments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type }) })
      const d = await r.json()
      if (d.success) { addLog(`✓ Nanopayment: ${d.amountFormatted} USDC — ${d.txHash?.slice(0, 12)}...`); await loadNano() }
    } catch (e) { addLog(`Nanopayment error: ${String(e)}`) }
  }

  const runAnalysis = useCallback(async () => {
    setLoading(true); setError(null); setExecution(null)
    addLog(`Fetching market data — portfolio: ${usd(portfolioUsd)} USDC`)
    try {
      // Trigger nanopayment for analysis
      sendNanopayment('analysis')
      const res = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ portfolioUsd }) })
      const data: AnalysisResult = await res.json()
      if (!data.success) throw new Error(String(data))
      setResult(data)
      setLastRun(new Date().toLocaleTimeString())
      addLog(`Regime: ${data.decision.regime} (${Math.round(data.decision.regimeConfidence * 100)}% confidence)`)
      addLog(`USYC allocation: ${data.decision.usycAllocation}%`)
      addLog(`${data.decision.tradesPending.length} trade(s) queued`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg); addLog(`ERROR: ${msg}`)
    } finally { setLoading(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portfolioUsd])

  const executeTrades = async () => {
    if (!result?.decision.tradesPending.length) return
    setExecuting(true)
    addLog(`Executing ${result.decision.tradesPending.length} trade(s) on Arc...`)
    sendNanopayment('rebalance')
    try {
      const res = await fetch('/api/execute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trades: result.decision.tradesPending, portfolioUsd }) })
      const data: ExecutionResult = await res.json()
      if (!data.success) throw new Error((data as unknown as { error: string }).error)
      setExecution(data)
      addLog(`✓ ${data.executed}/${data.total} trades executed`)
      addLog(`Block: ${data.blockNumber}`)
      const btcPrice = result.signals.find(s => s.id === 'bitcoin')?.price ?? 0
      await fetch('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regime: result.decision.regime, regimeConfidence: result.decision.regimeConfidence, portfolioUsd, tradesExecuted: data.executed, txHashes: data.results.filter(r => r.txHash).map(r => r.txHash!), btcPriceAtRebalance: btcPrice, blockNumber: data.blockNumber, allocations: Object.fromEntries(result.decision.allocations.map(a => [a.asset, a.target])) }) })
      await loadHistory(); await loadGateway()
      setTab('execute')
    } catch (e) { setError(String(e)); addLog(`Error: ${String(e)}`) }
    finally { setExecuting(false) }
  }

  const harvestLoss = async (asset: string, currentPrice: number) => {
    setHarvestingAsset(asset)
    try {
      const res = await fetch('/api/taxharvest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol: asset, newCostBasis: currentPrice }) })
      const data = await res.json()
      if (data.success) { addLog(`✓ Harvested ${asset}`); await loadTax() }
    } catch (e) { addLog(`Error: ${String(e)}`) }
    finally { setHarvestingAsset(null) }
  }

  const sendCCTP = async () => {
    setCctpSending(true); setCctpResult(null); setCctpError(null)
    addLog(`CCTP: burning ${cctpForm.amount} USDC → ${cctpForm.toChain}`)
    try {
      const res = await fetch('/api/cctp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toChain: cctpForm.toChain, amountUsdc: cctpForm.amount }) })
      const data = await res.json()
      if (!data.success) throw new Error(data.error)
      setCctpResult({ message: data.message, txHash: data.burnTxHash, explorerUrl: data.explorerUrl })
      addLog(`✓ CCTP burn: ${data.burnTxHash?.slice(0, 16)}...`)
      await loadCCTP()
    } catch (e) { setCctpError(String(e)); addLog(`CCTP error: ${String(e)}`) }
    finally { setCctpSending(false) }
  }

  const d = result?.decision

  const tabs: { id: Tab; label: string; badge?: string }[] = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'execute', label: 'Execute' },
    { id: 'nano', label: 'Nanopayments', badge: nanoData?.stats.totalPayments ? String(nanoData.stats.totalPayments) : undefined },
    { id: 'history', label: 'History', badge: history.length > 0 ? String(history.length) : undefined },
    { id: 'gateway', label: 'Gateway' },
    { id: 'tax', label: 'Tax Harvest', badge: taxData?.summary.harvestableOpportunities ? String(taxData.summary.harvestableOpportunities) : undefined },
    { id: 'cctp', label: 'CCTP' },
  ]

  return (
    <div className="relative min-h-screen z-10">
      <header className="border-b px-6 py-4 flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white" style={{ fontFamily: 'Syne, sans-serif' }}>
            Arc<span style={{ color: 'var(--usdc)' }}>Balance</span>
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--dim)' }}>Agentic AI Portfolio Manager · Arc Testnet · Stablecoin Commerce</p>
        </div>
        <div className="flex items-center gap-3">
          {d && <RegimeBadge regime={d.regime} />}
          <a href="https://testnet.arcscan.app" target="_blank" rel="noopener"
            className="text-xs px-3 py-1.5 rounded border transition-all"
            style={{ borderColor: 'var(--border)', color: 'var(--dim)' }}>
            ArcScan ↗
          </a>
        </div>
      </header>

      <div className="border-b px-6 flex gap-1 overflow-x-auto" style={{ borderColor: 'var(--border)' }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className="px-4 py-3 text-sm font-mono transition-all border-b-2 whitespace-nowrap flex items-center gap-2"
            style={{ borderBottomColor: tab === t.id ? 'var(--usdc)' : 'transparent', color: tab === t.id ? 'white' : 'var(--dim)' }}>
            {t.label}
            {t.badge && <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ background: 'var(--usdc)33', color: 'var(--usdc)' }}>{t.badge}</span>}
          </button>
        ))}
      </div>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">

        {/* DASHBOARD */}
        {tab === 'dashboard' && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border rounded-lg p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <label className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>Portfolio Size</label>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-lg" style={{ color: 'var(--usdc)' }}>$</span>
                  <input type="number" value={portfolioUsd} onChange={e => setPortfolioUsd(Number(e.target.value))}
                    className="flex-1 bg-transparent text-2xl font-mono text-white outline-none" min={100} step={100} />
                  <span className="text-sm" style={{ color: 'var(--dim)' }}>USDC</span>
                </div>
                <div className="flex gap-2 mt-3">
                  {[1000, 5000, 10000, 50000].map(v => (
                    <button key={v} onClick={() => setPortfolioUsd(v)}
                      className="text-xs px-2 py-1 rounded border transition-all"
                      style={{ borderColor: portfolioUsd === v ? 'var(--usdc)' : 'var(--border)', color: portfolioUsd === v ? 'var(--usdc)' : 'var(--dim)' }}>
                      ${(v / 1000).toFixed(0)}k
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 justify-center border rounded-lg p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <button onClick={runAnalysis} disabled={loading} className="w-full py-3 rounded font-bold text-lg transition-all" style={{ fontFamily: 'Syne, sans-serif', background: loading ? 'var(--surface-2)' : 'var(--usdc)', color: loading ? 'var(--dim)' : 'white' }}>
                  {loading ? <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Analyzing...</span> : '⚡ Run Analysis'}
                </button>
                {d && d.tradesPending.length > 0 && (
                  <button onClick={executeTrades} disabled={executing} className="w-full py-2 rounded font-mono text-sm border transition-all"
                    style={{ borderColor: 'var(--usyc)', color: executing ? 'var(--dim)' : 'var(--usyc)', background: 'var(--usyc)11' }}>
                    {executing ? <span className="flex items-center justify-center gap-2"><span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />Executing...</span> : `▶ Execute ${d.tradesPending.length} Trade(s) on Arc`}
                  </button>
                )}
                {lastRun && <p className="text-xs text-center" style={{ color: 'var(--dim)' }}>Last run: {lastRun}</p>}
              </div>

              <div className="border rounded-lg p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <label className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>Regime</label>
                <div className="mt-3">
                  {d ? (
                    <>
                      <RegimeBadge regime={d.regime} />
                      <div className="mt-2 text-xs" style={{ color: 'var(--dim)' }}>
                        Confidence: <span className="text-white">{Math.round(d.regimeConfidence * 100)}%</span>
                        <div className="mt-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
                          <div className="h-full rounded-full" style={{ width: `${d.regimeConfidence * 100}%`, background: REGIME_COLORS[d.regime as keyof typeof REGIME_COLORS] }} />
                        </div>
                      </div>
                      <p className="text-xs mt-1" style={{ color: 'var(--dim)' }}>Block: {d.blockNumber}</p>
                    </>
                  ) : <p className="text-sm mt-2" style={{ color: 'var(--dim)' }}>Run analysis to detect regime</p>}
                </div>
              </div>
            </div>

            {error && <div className="border rounded-lg p-4 text-sm font-mono" style={{ borderColor: '#ef444433', background: '#ef444411', color: '#ef4444' }}>⚠ {error}</div>}

            {d && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                  <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Target Allocations</h2>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={d.allocations} margin={{ left: -20 }}>
                      <XAxis dataKey="asset" tick={{ fill: '#5a6080', fontSize: 11, fontFamily: 'Space Mono' }} />
                      <YAxis tick={{ fill: '#5a6080', fontSize: 10 }} unit="%" />
                      <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--border)', fontFamily: 'Space Mono', fontSize: 11 }} formatter={(v: number, n: string) => [`${v}%`, n === 'target' ? 'Target' : 'Current']} />
                      <Bar dataKey="current" fill="#2a2a3e" radius={[2, 2, 0, 0]} name="current" />
                      <Bar dataKey="target" radius={[2, 2, 0, 0]} name="target">
                        {d.allocations.map(e => <Cell key={e.asset} fill={e.asset === 'USYC' ? 'var(--usyc)' : e.target > e.current ? 'var(--bull)' : e.target < e.current ? 'var(--bear)' : 'var(--usdc)'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                  <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Positions</h2>
                  <div className="space-y-2">
                    {d.allocations.map(a => (
                      <div key={a.asset} className="flex items-center gap-3 p-2 rounded" style={{ background: 'var(--surface-2)' }}>
                        <span className="font-bold text-sm w-10" style={{ color: a.asset === 'USYC' ? 'var(--usyc)' : 'var(--text)' }}>{a.asset}</span>
                        <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border)' }}>
                          <div className="h-full rounded-full" style={{ width: `${a.target}%`, background: a.asset === 'USYC' ? 'var(--usyc)' : a.target > a.current ? 'var(--bull)' : a.target < a.current ? 'var(--bear)' : 'var(--usdc)' }} />
                        </div>
                        <span className="text-sm font-mono text-white w-8 text-right">{a.target}%</span>
                        <span className="text-xs w-20 text-right" style={{ color: 'var(--dim)' }}>{usd(a.usdValue)}</span>
                        <span className="text-xs w-4">{a.target > a.current ? '↑' : a.target < a.current ? '↓' : '–'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-2 border rounded-lg p-6" style={{ borderColor: 'var(--usdc)44', background: 'var(--surface)' }}>
                  <div className="flex items-center gap-3 mb-4">
                    <h2 className="font-bold text-white" style={{ fontFamily: 'Syne, sans-serif' }}>Agent Reasoning Trace</h2>
                    <span className="text-xs px-2 py-0.5 rounded" style={{ background: 'var(--usdc)22', color: 'var(--usdc)', border: '1px solid var(--usdc)44' }}>llama-3.3-70b</span>
                  </div>
                  <div className="font-mono text-sm leading-relaxed whitespace-pre-wrap p-4 rounded" style={{ background: 'var(--bg)', borderLeft: '2px solid var(--usdc)', color: 'var(--text)' }}>
                    {d.reasoning}
                  </div>
                </div>

                {result?.signals && (
                  <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Live Market Signals</h2>
                    <div className="grid grid-cols-2 gap-3">
                      {result.signals.map(s => (
                        <div key={s.id} className="p-3 rounded border" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-white text-sm">{s.symbol}</span>
                            <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: s.change24h > 0 ? '#22c55e22' : '#ef444422', color: s.change24h > 0 ? 'var(--bull)' : 'var(--bear)' }}>{pct(s.change24h)}</span>
                          </div>
                          <p className="text-base font-mono text-white">${fmt(s.price)}</p>
                          <p className="text-xs" style={{ color: 'var(--dim)' }}>7d: {pct(s.change7d)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result?.keyInsights && (
                  <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Intelligence</h2>
                    <p className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--usyc)' }}>Key Insights</p>
                    <ul className="space-y-1 mb-4">
                      {result.keyInsights.map((ins, i) => <li key={i} className="text-xs flex gap-2" style={{ color: 'var(--text)' }}><span style={{ color: 'var(--bull)' }}>✓</span>{ins}</li>)}
                    </ul>
                    <p className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--bear)' }}>Risk Factors</p>
                    <ul className="space-y-1">
                      {(result.riskFactors ?? []).map((r, i) => <li key={i} className="text-xs flex gap-2" style={{ color: 'var(--text)' }}><span style={{ color: 'var(--bear)' }}>⚠</span>{r}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* EXECUTE */}
        {tab === 'execute' && (
          <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <h2 className="font-bold text-white mb-2" style={{ fontFamily: 'Syne, sans-serif' }}>On-Chain Execution</h2>
            <p className="text-xs mb-6" style={{ color: 'var(--dim)' }}>Real USDC transfers on Arc Testnet · ~$0.01/tx · Sub-second finality</p>
            {!result ? (
              <div className="text-center py-12">
                <p style={{ color: 'var(--dim)' }}>Run an analysis on the Dashboard first.</p>
                <button onClick={() => setTab('dashboard')} className="mt-4 text-sm hover:underline" style={{ color: 'var(--usdc)' }}>Go to Dashboard →</button>
              </div>
            ) : execution ? (
              <div className="space-y-4">
                <div className="p-4 rounded border" style={{ borderColor: '#22c55e33', background: '#22c55e11' }}>
                  <p className="font-bold" style={{ color: '#22c55e' }}>✓ {execution.message}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--dim)' }}>Agent: {execution.agentAddress}</p>
                  <div className="flex gap-4 mt-2 text-xs" style={{ color: 'var(--dim)' }}>
                    <span>USDC before: <span className="text-white">{execution.usdcBalanceBefore?.toFixed(4)}</span></span>
                    <span>USDC after: <span className="text-white">{execution.usdcBalanceAfter?.toFixed(4)}</span></span>
                    <span>Block: <span className="text-white">{execution.blockNumber}</span></span>
                  </div>
                </div>
                {execution.results.map((r, i) => (
                  <div key={i} className="p-3 rounded border text-sm" style={{ background: 'var(--surface-2)', borderColor: r.status === 'executed' ? 'var(--bull)33' : 'var(--bear)33' }}>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-white">{r.trade.from} → {r.trade.to} · {usd(r.trade.amountUsd)}</span>
                      <span style={{ color: r.status === 'executed' ? '#22c55e' : '#ef4444' }}>{r.status === 'executed' ? '✓' : '✗'} {r.status}</span>
                    </div>
                    {r.explorerUrl && <a href={r.explorerUrl} target="_blank" rel="noopener" className="text-xs mt-1 block hover:underline" style={{ color: 'var(--usdc)' }}>View on ArcScan ↗</a>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {(d?.tradesPending ?? []).map((trade, i) => (
                  <div key={i} className="p-3 rounded border flex items-center justify-between text-sm" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                    <span className="font-mono text-white">{trade.from} → {trade.to}</span>
                    <span style={{ color: 'var(--usdc)' }}>{usd(trade.amountUsd)}</span>
                  </div>
                ))}
                {d && d.tradesPending.length > 0 && (
                  <button onClick={executeTrades} disabled={executing} className="w-full py-3 rounded font-bold mt-2 text-white" style={{ fontFamily: 'Syne, sans-serif', background: 'var(--usyc)' }}>
                    {executing ? 'Executing...' : '▶ Execute All on Arc Testnet'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* NANOPAYMENTS */}
        {tab === 'nano' && (
          <div className="space-y-4">
            <div className="border rounded-lg p-6" style={{ borderColor: 'var(--usdc)44', background: 'var(--surface)' }}>
              <h2 className="font-bold text-white mb-2" style={{ fontFamily: 'Syne, sans-serif' }}>Nanopayments Engine</h2>
              <p className="text-xs mb-6" style={{ color: 'var(--dim)' }}>
                Every AI action triggers a real on-chain micropayment on Arc. Impossible on Ethereum where gas fees (~$10) would cost 10,000x the payment amount. Arc&apos;s ~$0.01 fee makes sub-cent payments economical for the first time.
              </p>

              {nanoData && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                  {[
                    { label: 'Total Payments', value: String(nanoData.stats.totalPayments) },
                    { label: 'Total Spent', value: `$${nanoData.stats.totalSpentUsdc.toFixed(6)}` },
                    { label: 'Per Analysis', value: '$0.000100' },
                    { label: 'Per Price Update', value: '$0.000001' },
                  ].map(m => (
                    <div key={m.label} className="border rounded-lg p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}>
                      <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>{m.label}</p>
                      <p className="text-xl font-mono text-white mt-1">{m.value}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                {[
                  { type: 'analysis', label: 'Pay for Analysis', amount: '$0.000100', color: 'var(--usdc)' },
                  { type: 'priceUpdate', label: 'Pay for Price Feed', amount: '$0.000001', color: 'var(--usyc)' },
                  { type: 'tradeSignal', label: 'Pay for Signal', amount: '$0.000050', color: 'var(--sideways)' },
                  { type: 'rebalance', label: 'Pay for Rebalance', amount: '$0.000500', color: 'var(--bull)' },
                ].map(item => (
                  <button key={item.type}
                    onClick={() => sendNanopayment(item.type)}
                    className="p-4 rounded border text-left transition-all hover:opacity-80"
                    style={{ borderColor: `${item.color}44`, background: `${item.color}11` }}>
                    <p className="text-xs font-mono" style={{ color: item.color }}>{item.amount}</p>
                    <p className="text-sm text-white mt-1">{item.label}</p>
                    <p className="text-xs mt-1" style={{ color: 'var(--dim)' }}>Real USDC on Arc</p>
                  </button>
                ))}
              </div>

              {nanoData && nanoData.payments.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-white mb-3">Payment History</h3>
                  <div className="space-y-2">
                    {nanoData.payments.map(p => (
                      <div key={p.id} className="p-3 rounded border flex items-center gap-4 text-sm" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                        <span className="font-mono text-xs px-2 py-0.5 rounded" style={{ background: 'var(--usdc)22', color: 'var(--usdc)' }}>{p.type}</span>
                        <span className="font-mono text-white">${p.amount_usdc.toFixed(6)}</span>
                        <span className="text-xs flex-1" style={{ color: 'var(--dim)' }}>{new Date(p.created_at).toLocaleString()}</span>
                        <a href={`https://testnet.arcscan.app/tx/${p.tx_hash}`} target="_blank" rel="noopener"
                          className="text-xs hover:underline" style={{ color: 'var(--usdc)' }}>ArcScan ↗</a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* HISTORY */}
        {tab === 'history' && (
          <div className="space-y-4">
            {historyMetrics && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Total Rebalances', value: historyMetrics.totalRebalances },
                  { label: 'Total Trades', value: historyMetrics.totalTrades },
                  { label: 'Top Regime', value: historyMetrics.mostCommonRegime ?? 'N/A' },
                  { label: 'BTC Benchmark Δ', value: historyMetrics.btcBenchmarkReturn ? pct(historyMetrics.btcBenchmarkReturn) : 'N/A' },
                ].map(m => (
                  <div key={m.label} className="border rounded-lg p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>{m.label}</p>
                    <p className="text-2xl font-mono text-white mt-1">{m.value}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
              <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Rebalance History</h2>
              {history.length === 0 ? <p className="text-sm" style={{ color: 'var(--dim)' }}>No rebalances yet.</p> : (
                <div className="space-y-2">
                  {history.map(entry => (
                    <div key={entry.id} className="p-3 rounded border flex items-center gap-4 text-sm" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                      <RegimeBadge regime={entry.regime} />
                      <div className="flex-1">
                        <p className="text-xs" style={{ color: 'var(--dim)' }}>{new Date(entry.created_at).toLocaleString()}</p>
                        <p className="text-xs text-white mt-0.5">{entry.trades_executed} trades · {usd(entry.portfolio_usd)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs" style={{ color: 'var(--dim)' }}>BTC at rebalance</p>
                        <p className="text-xs font-mono text-white">${fmt(entry.btc_price)}</p>
                      </div>
                      {(entry.tx_hashes ?? [])[0] && (
                        <a href={`https://testnet.arcscan.app/tx/${entry.tx_hashes[0]}`} target="_blank" rel="noopener"
                          className="text-xs hover:underline" style={{ color: 'var(--usdc)' }}>ArcScan ↗</a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* GATEWAY */}
        {tab === 'gateway' && (
          <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <h2 className="font-bold text-white mb-2" style={{ fontFamily: 'Syne, sans-serif' }}>Circle Gateway — Unified Balance</h2>
            <p className="text-xs mb-6" style={{ color: 'var(--dim)' }}>Real on-chain balances. Sub-500ms cross-chain USDC via Gateway.</p>
            {gateway ? (
              <>
                <div className="p-4 rounded border mb-4" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                  <p className="text-xs" style={{ color: 'var(--dim)' }}>Agent Wallet</p>
                  <p className="font-mono text-sm text-white mt-1 break-all">{gateway.agentAddress}</p>
                  <div className="flex gap-6 mt-3">
                    <div>
                      <p className="text-xs" style={{ color: 'var(--dim)' }}>Unified USDC</p>
                      <p className="text-2xl font-mono mt-0.5" style={{ color: 'var(--usdc)' }}>{usd(gateway.unifiedBalance)}</p>
                    </div>
                    <div>
                      <p className="text-xs" style={{ color: 'var(--dim)' }}>Arc Block</p>
                      <p className="text-2xl font-mono text-white mt-0.5">{gateway.blockNumber}</p>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  {(gateway.chains ?? []).map(chain => (
                    <div key={chain.chain} className="p-4 rounded border flex items-center justify-between"
                      style={{ background: 'var(--surface-2)', borderColor: chain.isLive ? 'var(--usdc)33' : 'var(--border)' }}>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full" style={{ background: chain.isLive ? '#22c55e' : 'var(--dim)' }} />
                          <span className="text-sm text-white">{chain.chain}</span>
                        </div>
                        {chain.note && <p className="text-xs mt-1 ml-4" style={{ color: 'var(--dim)' }}>{chain.note}</p>}
                        {chain.contracts && (
                          <div className="mt-1 ml-4 space-y-0.5">
                            {Object.entries(chain.contracts).map(([k, v]) => (
                              <p key={k} className="text-xs" style={{ color: 'var(--dim)' }}>
                                {k}: <a href={`https://testnet.arcscan.app/address/${v}`} target="_blank" rel="noopener" className="hover:underline" style={{ color: 'var(--usdc)' }}>{(v as string).slice(0, 12)}...↗</a>
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm" style={{ color: chain.isLive ? 'var(--usdc)' : 'var(--dim)' }}>{fmt(chain.usdcBalance, 4)} USDC</p>
                        {chain.usycBalance !== undefined && chain.usycBalance > 0 && (
                          <p className="text-xs mt-0.5" style={{ color: 'var(--usyc)' }}>{fmt(chain.usycBalance, 4)} USYC</p>
                        )}
                        {chain.explorerUrl && <a href={chain.explorerUrl} target="_blank" rel="noopener" className="text-xs hover:underline" style={{ color: 'var(--usdc)' }}>View ↗</a>}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : <p style={{ color: 'var(--dim)' }}>Loading...</p>}
          </div>
        )}

        {/* TAX HARVEST */}
        {tab === 'tax' && (
          <div className="space-y-4">
            {taxData ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Portfolio Value', value: usd(taxData.summary.totalPortfolioValue) },
                    { label: 'Unrealized Losses', value: usd(taxData.summary.totalUnrealizedLoss), color: 'var(--bear)' },
                    { label: 'Est. Tax Savings', value: usd(taxData.summary.totalTaxSavings), color: 'var(--usyc)' },
                    { label: 'Opportunities', value: String(taxData.summary.harvestableOpportunities) },
                  ].map(m => (
                    <div key={m.label} className="border rounded-lg p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                      <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>{m.label}</p>
                      <p className="text-xl font-mono mt-1" style={{ color: m.color ?? 'var(--text)' }}>{m.value}</p>
                    </div>
                  ))}
                </div>

                {taxData.opportunities.length > 0 && (
                  <div className="border rounded-lg p-6" style={{ borderColor: 'var(--bear)33', background: 'var(--surface)' }}>
                    <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Harvest Opportunities</h2>
                    <div className="space-y-3">
                      {taxData.opportunities.map(opp => (
                        <div key={opp.asset} className="p-4 rounded border" style={{ background: 'var(--surface-2)', borderColor: 'var(--bear)22' }}>
                          <div className="flex items-center justify-between mb-2">
                            <div>
                              <span className="font-bold text-white">{opp.asset}</span>
                              <span className="text-xs ml-2" style={{ color: 'var(--bear)' }}>-{fmt(opp.lossPct)}% loss</span>
                            </div>
                            <div className="text-right">
                              <p className="font-mono text-sm" style={{ color: 'var(--bear)' }}>-{usd(opp.lossUsd)}</p>
                              <p className="text-xs" style={{ color: 'var(--usyc)' }}>saves {usd(opp.taxSavingsEstimate)} in tax</p>
                            </div>
                          </div>
                          <p className="text-xs mb-3" style={{ color: 'var(--dim)' }}>{opp.recommendation}</p>
                          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--dim)' }}>
                            <span>Cost basis: ${fmt(opp.costBasis)} → Now: ${fmt(opp.currentPrice)}</span>
                            <button onClick={() => harvestLoss(opp.asset, opp.currentPrice)} disabled={harvestingAsset === opp.asset}
                              className="px-3 py-1 rounded font-mono transition-all"
                              style={{ background: 'var(--bear)22', color: 'var(--bear)', border: '1px solid var(--bear)44' }}>
                              {harvestingAsset === opp.asset ? 'Harvesting...' : `Harvest ${opp.asset}`}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                  <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>All Positions (Live Prices)</h2>
                  <div className="space-y-2">
                    {(taxData.positions ?? []).map(p => (
                      <div key={p.symbol} className="p-3 rounded border flex items-center gap-4 text-sm" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                        <span className="font-bold text-white w-12">{p.symbol}</span>
                        <div className="flex-1 text-xs flex gap-4" style={{ color: 'var(--dim)' }}>
                          <span>Cost: ${fmt(p.cost_basis)}</span>
                          <span>Now: ${fmt(p.currentPrice)}</span>
                          <span>Qty: {p.quantity}</span>
                        </div>
                        <div className="text-right">
                          <p className="font-mono text-sm" style={{ color: p.unrealizedPnl >= 0 ? 'var(--bull)' : 'var(--bear)' }}>
                            {p.unrealizedPnl >= 0 ? '+' : ''}{usd(p.unrealizedPnl)}
                          </p>
                          <p className="text-xs" style={{ color: p.unrealizedPnlPct >= 0 ? 'var(--bull)' : 'var(--bear)' }}>{pct(p.unrealizedPnlPct)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : <p style={{ color: 'var(--dim)' }}>Loading positions...</p>}
          </div>
        )}

        {/* CCTP */}
        {tab === 'cctp' && (
          <div className="space-y-4">
            {cctpData ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Total Transfers', value: String(cctpData.stats.totalTransfers) },
                    { label: 'Total Volume', value: usd(cctpData.stats.totalVolumeUsdc) },
                    { label: 'Agent USDC', value: `${fmt(cctpData.usdcBalance, 4)}` },
                    { label: 'Fee per Transfer', value: '$0.01' },
                  ].map(m => (
                    <div key={m.label} className="border rounded-lg p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                      <p className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>{m.label}</p>
                      <p className="text-xl font-mono text-white mt-1">{m.value}</p>
                    </div>
                  ))}
                </div>

                <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                  <h2 className="font-bold text-white mb-2" style={{ fontFamily: 'Syne, sans-serif' }}>Burn USDC via CCTP</h2>
                  <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
                    Native USDC — no wrapping. Burns on Arc, mints on destination via Circle attestation.
                    TokenMessenger: <a href={`https://testnet.arcscan.app/address/${cctpData.contracts?.tokenMessenger}`} target="_blank" rel="noopener" className="hover:underline" style={{ color: 'var(--usdc)' }}>{cctpData.contracts?.tokenMessenger?.slice(0, 20)}...↗</a>
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>Destination Chain</label>
                      <select value={cctpForm.toChain} onChange={e => setCctpForm(f => ({ ...f, toChain: e.target.value }))}
                        className="w-full mt-1 p-2 rounded border text-sm font-mono text-white"
                        style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                        {(cctpData.supportedChains ?? []).map(c => (
                          <option key={c.name} value={c.name}>{c.name} (Domain {c.domain})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs uppercase tracking-widest" style={{ color: 'var(--dim)' }}>Amount (USDC)</label>
                      <input type="number" value={cctpForm.amount} onChange={e => setCctpForm(f => ({ ...f, amount: Number(e.target.value) }))}
                        className="w-full mt-1 p-2 rounded border text-sm font-mono text-white"
                        style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }} min={0.01} step={0.01} />
                    </div>
                  </div>
                  <button onClick={sendCCTP} disabled={cctpSending} className="w-full py-3 rounded font-bold transition-all text-white"
                    style={{ fontFamily: 'Syne, sans-serif', background: cctpSending ? 'var(--surface-2)' : 'var(--usdc)' }}>
                    {cctpSending ? 'Burning USDC on Arc...' : `Burn ${cctpForm.amount} USDC → ${cctpForm.toChain}`}
                  </button>
                  {cctpResult && (
                    <div className="mt-3 p-4 rounded border space-y-1" style={{ borderColor: '#22c55e33', background: '#22c55e11' }}>
                      <p className="font-bold text-sm" style={{ color: '#22c55e' }}>✓ {cctpResult.message}</p>
                      <a href={cctpResult.explorerUrl} target="_blank" rel="noopener" className="text-xs hover:underline block" style={{ color: 'var(--usdc)' }}>View burn tx on ArcScan ↗</a>
                    </div>
                  )}
                  {cctpError && <div className="mt-3 p-3 rounded border text-sm" style={{ borderColor: '#ef444433', background: '#ef444411', color: '#ef4444' }}>⚠ {cctpError}</div>}
                </div>

                {(cctpData.transfers ?? []).length > 0 && (
                  <div className="border rounded-lg p-6" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <h2 className="font-bold text-white mb-4" style={{ fontFamily: 'Syne, sans-serif' }}>Transfer History</h2>
                    <div className="space-y-2">
                      {(cctpData.transfers ?? []).map(t => (
                        <div key={t.id} className="p-3 rounded border flex items-center gap-4 text-sm" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <div className="flex-1">
                            <p className="text-white font-mono">{t.from_chain} → {t.to_chain}</p>
                            <p className="text-xs" style={{ color: 'var(--dim)' }}>{new Date(t.created_at).toLocaleString()}</p>
                          </div>
                          <p className="font-mono" style={{ color: 'var(--usdc)' }}>{fmt(t.amount_usdc, 4)} USDC</p>
                          <span className="text-xs" style={{ color: '#22c55e' }}>{t.status}</span>
                          {t.burn_tx_hash && <a href={`https://testnet.arcscan.app/tx/${t.burn_tx_hash}`} target="_blank" rel="noopener" className="text-xs hover:underline" style={{ color: 'var(--usdc)' }}>↗</a>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : <p style={{ color: 'var(--dim)' }}>Loading CCTP data...</p>}
          </div>
        )}

        {/* Terminal */}
        <section className="border rounded-lg p-5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-3 h-3 rounded-full" style={{ background: '#ef4444aa' }} />
            <div className="w-3 h-3 rounded-full" style={{ background: '#f59e0baa' }} />
            <div className="w-3 h-3 rounded-full" style={{ background: '#22c55eaa' }} />
            <span className="ml-2 text-xs" style={{ color: 'var(--dim)' }}>arcbalance — agent log</span>
          </div>
          <div className="space-y-0.5 font-mono text-xs max-h-32 overflow-y-auto" style={{ color: 'var(--dim)' }}>
            {logs.map((log, i) => (
              <div key={i}>
                <span style={{ color: 'var(--usdc)' }}>arcbalance</span>
                <span style={{ color: 'var(--border-bright)' }}> % </span>
                <span>{log.replace('> ', '')}</span>
              </div>
            ))}
          </div>
        </section>

        <footer className="text-center text-xs pb-8" style={{ color: 'var(--dim)' }}>
          <p>ArcBalance · Stablecoin Commerce Stack Challenge · Circle × Arc</p>
          <div className="flex items-center justify-center gap-4 mt-2">
            <a href="https://arc.network" target="_blank" className="hover:underline" style={{ color: 'var(--usdc)' }}>Arc ↗</a>
            <a href="https://developers.circle.com" target="_blank" className="hover:underline" style={{ color: 'var(--usdc)' }}>Circle ↗</a>
            <a href="https://testnet.arcscan.app" target="_blank" className="hover:underline" style={{ color: 'var(--usdc)' }}>Explorer ↗</a>
          </div>
        </footer>
      </main>
    </div>
  )
}
