import { NextResponse } from 'next/server'
import { optimizeBudget, type ChannelKey, type OptimizeInput } from '@/lib/optimizer-engine'
import { AI_MODEL, aiEnabled, getAIStrategy, localStrategy, type AIStrategy } from '@/lib/ai-strategist'

export const runtime = 'nodejs'
export const maxDuration = 60

interface OptimizeRequest {
  companyName?: string
  industry?: string
  region?: string
  budget?: number | string
  aov?: number | string
  targetAudience?: string
  keywords?: string[]
}

export async function POST(req: Request) {
  let body: OptimizeRequest
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const budget = Number(body.budget)
  const aov = Number(body.aov)
  if (!Number.isFinite(budget) || budget <= 0 || !Number.isFinite(aov) || aov <= 0) {
    return NextResponse.json({ error: 'budget and aov must be positive numbers' }, { status: 400 })
  }

  const companyName = (body.companyName || 'Your company').slice(0, 120)
  const input: OptimizeInput = {
    budget,
    aov,
    industry: String(body.industry || 'other'),
    region: String(body.region || 'global'),
    targetAudience: String(body.targetAudience || '').slice(0, 500),
    keywords: Array.isArray(body.keywords) ? body.keywords.slice(0, 20).map((k) => String(k).slice(0, 60)) : [],
  }

  let strategy: AIStrategy | null = null
  let engine: { mode: 'ai' | 'local'; model?: string; note?: string } = { mode: 'local' }

  if (aiEnabled()) {
    try {
      strategy = await getAIStrategy({ ...input, companyName })
      engine = { mode: 'ai', model: AI_MODEL }
    } catch (err) {
      console.error('[optimize] AI layer failed, using local engine:', err instanceof Error ? err.message : err)
      engine = { mode: 'local', note: 'AI layer unavailable, used local engine' }
    }
  } else {
    engine = { mode: 'local', note: 'No ANTHROPIC_API_KEY set, used local engine' }
  }

  const plan = optimizeBudget({
    ...input,
    audienceSegment: strategy?.audienceSegment,
    channelFit: strategy
      ? (Object.fromEntries(strategy.channelFit.map((c) => [c.channel, c.fit])) as Partial<Record<ChannelKey, number>>)
      : undefined,
  })

  return NextResponse.json({
    plan,
    strategy: strategy ?? localStrategy(plan, companyName),
    engine,
  })
}
