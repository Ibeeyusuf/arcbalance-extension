export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { getWalletClient, getAgentAccount, getUsdcBalance, publicClient, CONTRACTS, ERC20_ABI, toUsdc } from '@/lib/arc-client'
import { getSupabase } from '@/lib/supabase'

// Nanopayment rates in USDC
const RATES = {
  analysis:    0.000100, // $0.0001 per AI analysis run
  priceUpdate: 0.000001, // $0.000001 per price feed update
  tradeSignal: 0.000050, // $0.00005 per trade signal
  rebalance:   0.000500, // $0.0005 per rebalance execution
}

export type NanopaymentType = keyof typeof RATES

export async function POST(req: NextRequest) {
  try {
    const { type, recipient } = await req.json() as { type: NanopaymentType; recipient?: string }

    if (!RATES[type]) throw new Error(`Unknown payment type: ${type}`)

    const account = getAgentAccount()
    const walletClient = getWalletClient()
    const amount = RATES[type]

    const usdcBalance = await getUsdcBalance(account.address)
    if (usdcBalance < amount) {
      throw new Error(`Insufficient USDC for nanopayment. Have ${usdcBalance.toFixed(6)}, need ${amount}`)
    }

    // Send real nanopayment on Arc
    // Arc's ~$0.01 fee makes even $0.000001 payments economical
    const to = (recipient || account.address) as `0x${string}`
    const hash = await walletClient.writeContract({
      address: CONTRACTS.USDC,
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [to, toUsdc(amount)],
    })

    const receipt = await publicClient.waitForTransactionReceipt({ hash })
    const blockNumber = receipt.blockNumber.toString()

    // Log to Supabase
    try {
      const supabase = getSupabase()
      await supabase.from('nanopayments').insert({
        type,
        amount_usdc: amount,
        tx_hash: hash,
        block_number: blockNumber,
        from_address: account.address,
        to_address: to,
        status: receipt.status,
      })
    } catch { /* non-fatal */ }

    return NextResponse.json({
      success: true,
      type,
      amountUsdc: amount,
      amountFormatted: `$${amount.toFixed(6)}`,
      txHash: hash,
      blockNumber,
      explorerUrl: `https://testnet.arcscan.app/tx/${hash}`,
      message: `Nanopayment of $${amount.toFixed(6)} USDC sent for ${type}`,
      note: 'Arc enables sub-cent payments economically. On Ethereum gas fees (~$10) would make this impossible.',
    })
  } catch (err) {
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 })
  }
}

export async function GET() {
  try {
    const supabase = getSupabase()
    const { data } = await supabase
      .from('nanopayments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50)

    const payments = data ?? []
    const totalSpent = payments.reduce((s: number, p: { amount_usdc: number }) => s + p.amount_usdc, 0)
    const byType: Record<string, number> = {}
    for (const p of payments as Array<{ type: string }>) {
      byType[p.type] = (byType[p.type] || 0) + 1
    }

    return NextResponse.json({
      success: true,
      payments,
      stats: {
        totalPayments: payments.length,
        totalSpentUsdc: totalSpent,
        byType,
        rates: RATES,
        note: 'Each AI action triggers a real on-chain nanopayment on Arc. Impossible on Ethereum due to gas costs.',
      }
    })
  } catch (err) {
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 })
  }
}
