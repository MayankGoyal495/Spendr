// Server-only: calls Claude to add judgment on top of the optimizer.
//
// Claude does what a formula can't: read a free-text audience and brand
// keywords, decide which segment they are, and judge how well each channel
// fits the brand. The optimizer (lib/optimizer-engine.ts) then does the math,
// so budgets always add up and numbers stay reproducible.

import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import {
  ALL_CHANNELS,
  AUDIENCE_SEGMENTS,
  BENCHMARKS,
  CHANNEL_LABELS,
  mapIndustry,
  type AudienceSegment,
  type ChannelKey,
  type OptimizationPlan,
  type OptimizeInput,
} from './optimizer-engine'

export const AI_MODEL = process.env.SPENDR_AI_MODEL || 'claude-opus-5-5'

const StrategySchema = z.object({
  audienceSegment: z.enum(AUDIENCE_SEGMENTS as [AudienceSegment, ...AudienceSegment[]]),
  audienceReasoning: z.string(),
  channelFit: z.array(
    z.object({
      channel: z.enum(ALL_CHANNELS as [ChannelKey, ...ChannelKey[]]),
      fit: z.number(),
      reason: z.string(),
      creativeAngle: z.string(),
    }),
  ),
  summary: z.string(),
  quickWins: z.array(z.string()),
  risks: z.array(z.string()),
})

export type AIStrategy = z.infer<typeof StrategySchema>

const SYSTEM_PROMPT = `You are the strategy layer of $pendr, a marketing budget optimizer.
A deterministic optimizer will split the budget using industry benchmarks (CPM, CTR, CVR),
diminishing returns, and the inputs you return. Your job is the judgment a formula can't make:

1. audienceSegment: pick the single segment that best matches the target audience and brand keywords.
   GenZ = under ~26, students, creators. Millennials = ~27-42 consumers, young professionals, parents.
   B2B = buyers acting for a business (founders, managers, IT, procurement). Healthcare = patients,
   clinicians or health-conscious buyers. Travelers = people planning trips. General = none clearly fits.
2. channelFit: for EVERY channel listed in the request, a multiplier between 0.7 and 1.3 for how well
   that channel suits this specific brand and product beyond the generic benchmark (1.0 = neutral).
   Be decisive but realistic; most values should land between 0.85 and 1.15. Give a one-sentence reason
   and one concrete creative angle (what the ad on that channel should show or say) for each.
3. summary: 2-3 sentences of strategy for this company, written to the founder. Do not quote dollar
   amounts or percentages; the app shows the exact numbers next to your text.
4. quickWins: 3 specific, actionable things to do in the first two weeks.
5. risks: 2 specific risks or assumptions to validate.

Be specific to the company, product keywords and region. No generic marketing filler.`

function hasCredentials(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)
}

export function aiEnabled(): boolean {
  return process.env.SPENDR_AI !== 'off' && hasCredentials()
}

export async function getAIStrategy(input: OptimizeInput & { companyName: string }): Promise<AIStrategy> {
  const industry = mapIndustry(input.industry)
  const channels = Object.keys(BENCHMARKS[industry]) as ChannelKey[]

  const brief = [
    `Company: ${input.companyName}`,
    `Industry (form value): ${input.industry} -> benchmark set ${industry}`,
    `Region: ${input.region}`,
    `Monthly budget: $${input.budget}`,
    `Average order value: $${input.aov}`,
    `Target audience (free text): ${input.targetAudience}`,
    `Brand / product keywords: ${(input.keywords ?? []).join(', ') || '(none)'}`,
    `Channels to score: ${channels.map((c) => `${c} (${CHANNEL_LABELS[c]})`).join(', ')}`,
  ].join('\n')

  const client = new Anthropic({ timeout: 60_000, maxRetries: 1 })

  const response = await client.beta.messages.parse({
    model: AI_MODEL,
    max_tokens: 4000,
    // If the primary model declines, the API retries on a fallback model in the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: betaZodOutputFormat(StrategySchema),
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: brief }],
  })

  if (response.stop_reason === 'refusal') {
    throw new Error('AI declined this request')
  }
  if (!response.parsed_output) {
    throw new Error(`AI returned no structured output (stop_reason: ${response.stop_reason})`)
  }

  const out = response.parsed_output
  // keep only channels we actually model, clamp fit to the documented range
  out.channelFit = out.channelFit
    .filter((c) => channels.includes(c.channel))
    .map((c) => ({ ...c, fit: Math.min(1.3, Math.max(0.7, c.fit)) }))
  return out
}

/** Template insights used when the AI layer is off or unavailable. */
export function localStrategy(plan: OptimizationPlan, companyName: string): AIStrategy {
  const [top, second] = plan.channels
  return {
    audienceSegment: plan.audienceSegment,
    audienceReasoning: 'Matched from keywords in the target audience description.',
    channelFit: plan.channels.map((c) => ({
      channel: c.channel,
      fit: 1,
      reason: `Benchmark CPA of about $${c.cpa.toFixed(0)} for this industry and audience.`,
      creativeAngle: '',
    })),
    summary: top
      ? `Lead with ${top.label}${second ? ` and ${second.label}` : ''}, where ${companyName} gets the most conversions per dollar, and keep small testing budgets elsewhere.`
      : 'Not enough data to build a strategy.',
    quickWins: [
      `Launch 2-3 ad variants on ${top?.label ?? 'your top channel'} and cut the weakest after one week.`,
      'Set up conversion tracking on every channel before scaling spend.',
      'Re-run the optimizer with real CPM/CTR once you have two weeks of data.',
    ],
    risks: [
      'Benchmarks are industry averages; your real costs may differ.',
      'Diminishing returns are estimated; watch CPA as you scale each channel.',
    ],
  }
}
