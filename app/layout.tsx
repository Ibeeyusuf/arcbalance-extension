import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'ArcBalance — Agentic AI Portfolio Manager on Arc',
  description: 'Autonomous AI portfolio manager with nanopayments, CCTP cross-chain transfers, tax harvesting, and USYC yield — built on Arc by Circle.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
