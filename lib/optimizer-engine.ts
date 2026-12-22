// $pendr budget optimization engine
//
// A deterministic optimizer that allocates a marketing budget across ad
// channels to maximize expected conversions.
//
// Model:
//   * Each channel has benchmark CPM / CTR / CVR for the industry.
//   * Audience segment multipliers adjust CTR per channel.
//   * Region multipliers adjust CPM (media is cheaper outside North America).
//   * Spend has diminishing returns: effective spend = S * (1 - e^(-b/S)),
//     where S is the channel's saturation point. The first dollars are
//     the most efficient; each additional dollar buys a little less.
//
// Allocation:
//   * Every channel gets a small testing floor (so the plan keeps learning).
//   * The rest is handed out in small increments, each to the channel with
//     the highest marginal conversions per dollar at that moment (greedy
//     marginal allocation, which is optimal for concave response curves).
//   * 100% of the budget is always allocated.
//
// The optional AI layer (app/api/optimize/route.ts) can supply an audience
// segment and per-channel "fit" multipliers; the math here stays the same.

export type IndustryKey = 'Ecommerce' | 'B2B_SaaS' | 'Healthcare' | 'Travel' | 'Education'
export type AudienceSegment = 'GenZ' | 'Millennials' | 'B2B' | 'Healthcare' | 'Travelers' | 'General'
export type ChannelKey = 'GoogleAds' | 'Facebook' | 'Instagram' | 'TikTok' | 'YouTube' | 'LinkedIn' | 'Email'

export interface ChannelStats {
  CPM: number // $ per 1000 impressions
  CTR: number // click-through rate (0-1)
  CVR: number // conversion rate of clicks (0-1)
}

export const AUDIENCE_SEGMENTS: AudienceSegment[] = ['GenZ', 'Millennials', 'B2B', 'Healthcare', 'Travelers', 'General']
export const ALL_CHANNELS: ChannelKey[] = ['GoogleAds', 'Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'Email']

// ---------------------------------------------------------------------------
// Benchmark data (industry averages; illustrative, not live market data)
// ---------------------------------------------------------------------------
export const BENCHMARKS: Record<IndustryKey, Partial<Record<ChannelKey, ChannelStats>>> = {
  Ecommerce: {
    TikTok: { CPM: 6, CTR: 0.018, CVR: 0.012 },
    Instagram: { CPM: 8, CTR: 0.015, CVR: 0.015 },
    GoogleAds: { CPM: 12, CTR: 0.025, CVR: 0.04 },
    YouTube: { CPM: 10, CTR: 0.01, CVR: 0.012 },
    Facebook: { CPM: 7, CTR: 0.013, CVR: 0.02 },
  },
  B2B_SaaS: {
    LinkedIn: { CPM: 20, CTR: 0.007, CVR: 0.06 },
    GoogleAds: { CPM: 15, CTR: 0.02, CVR: 0.05 },
    Email: { CPM: 5, CTR: 0.05, CVR: 0.02 },
    Facebook: { CPM: 7, CTR: 0.013, CVR: 0.02 },
    YouTube: { CPM: 8, CTR: 0.012, CVR: 0.02 },
  },
  Healthcare: {
    GoogleAds: { CPM: 10, CTR: 0.015, CVR: 0.03 },
    YouTube: { CPM: 8, CTR: 0.012, CVR: 0.015 },
    Facebook: { CPM: 7, CTR: 0.013, CVR: 0.02 },
    LinkedIn: { CPM: 20, CTR: 0.007, CVR: 0.06 },
  },
  Travel: {
    Instagram: { CPM: 9, CTR: 0.016, CVR: 0.01 },
    TikTok: { CPM: 7, CTR: 0.018, CVR: 0.012 },
    GoogleAds: { CPM: 11, CTR: 0.02, CVR: 0.02 },
    YouTube: { CPM: 8, CTR: 0.012, CVR: 0.015 },
    Facebook: { CPM: 7, CTR: 0.012, CVR: 0.012 },
  },
  Education: {
    GoogleAds: { CPM: 9, CTR: 0.02, CVR: 0.04 },
    Facebook: { CPM: 6, CTR: 0.014, CVR: 0.025 },
    YouTube: { CPM: 8, CTR: 0.012, CVR: 0.02 },
    LinkedIn: { CPM: 20, CTR: 0.007, CVR: 0.06 },
    Instagram: { CPM: 8, CTR: 0.013, CVR: 0.015 },
  },
}

// CTR multipliers: how much better a channel performs for a given audience.
export const AUDIENCE_MULTIPLIERS: Record<AudienceSegment, Partial<Record<ChannelKey, number>>> = {
  GenZ: { TikTok: 1.35, Instagram: 1.2, YouTube: 1.1, Facebook: 0.75, LinkedIn: 0.6, Email: 0.8 },
  Millennials: { Instagram: 1.15, GoogleAds: 1.05, Facebook: 1.05, TikTok: 1.0 },
  B2B: { LinkedIn: 1.4, GoogleAds: 1.15, Email: 1.2, TikTok: 0.6, Instagram: 0.75 },
  Healthcare: { GoogleAds: 1.15, YouTube: 1.1, Facebook: 1.05, TikTok: 0.7 },
  Travelers: { Instagram: 1.3, TikTok: 1.2, YouTube: 1.1, LinkedIn: 0.6 },
  General: {},
}

// CPM multipliers by region (media cost relative to North America).
export const REGION_CPM_MULTIPLIERS: Record<string, number> = {
  'north-america': 1.0,
  europe: 0.85,
  'asia-pacific': 0.6,
  'latin-america': 0.45,
  'middle-east-africa': 0.5,
  global: 0.7,
}

// Monthly spend (USD, North America) at which a channel starts to saturate
// for a typical small/mid-size advertiser.
const SATURATION_SPEND: Record<ChannelKey, number> = {
  GoogleAds: 15000, // limited by keyword search volume
  Facebook: 15000,
  Instagram: 12000,
  TikTok: 12000,
  YouTube: 12000,
  LinkedIn: 8000,
  Email: 2500, // owned lists are small; extra spend saturates fast
}

export const CHANNEL_LABELS: Record<ChannelKey, string> = {
  GoogleAds: 'Google Ads',
  Facebook: 'Facebook Ads',
  Instagram: 'Instagram',
  TikTok: 'TikTok',
  YouTube: 'YouTube',
  LinkedIn: 'LinkedIn Ads',
  Email: 'Email',
}

export const CHANNEL_COLORS: Record<ChannelKey, string> = {
  GoogleAds: '#10B981',
  Facebook: '#3B82F6',
  Instagram: '#EC4899',
  TikTok: '#111827',
  YouTube: '#EF4444',
  LinkedIn: '#0A66C2',
  Email: '#8B5CF6',
}

const TESTING_FLOOR_SHARE = 0.05 // each channel keeps 5% for testing
const ALLOCATION_STEPS = 400

// ---------------------------------------------------------------------------
// Input mapping
// ---------------------------------------------------------------------------
const INDUSTRY_MAP: Record<string, IndustryKey> = {
  technology: 'B2B_SaaS',
  finance: 'B2B_SaaS',
  manufacturing: 'B2B_SaaS',
  healthcare: 'Healthcare',
  retail: 'Ecommerce',
  ecommerce: 'Ecommerce',
  'e-commerce': 'Ecommerce',
  'food-beverage': 'Ecommerce',
  automotive: 'Ecommerce',
  'real-estate': 'Ecommerce',
  education: 'Education',
  travel: 'Travel',
  other: 'Ecommerce',
}

export function mapIndustry(industry: string): IndustryKey {
  return INDUSTRY_MAP[industry.trim().toLowerCase()] ?? 'Ecommerce'
}

const AUDIENCE_KEYWORDS: Record<Exclude<AudienceSegment, 'General'>, string[]> = {
  GenZ: ['gen z', 'genz', 'student', 'teen', 'college', 'gamer', 'gaming', '18-24', 'youth', 'young adult'],
  Millennials: ['millennial', 'young professional', 'parent', 'mom', 'dad', '25-35', '25-40', 'urban', 'homeowner'],
  B2B: ['b2b', 'business', 'founder', 'startup', 'smb', 'enterprise', 'owner', 'manager', 'executive', 'cto', 'ceo', 'developer', 'saas', 'professional', 'decision maker', 'hr', 'agency'],
  Healthcare: ['health', 'medical', 'patient', 'doctor', 'clinic', 'nurse', 'wellness', 'fitness', 'pharma'],
  Travelers: ['travel', 'tourist', 'vacation', 'holiday', 'adventure', 'backpack', 'hotel', 'flight', 'trip'],
}

/** Keyword-based audience classifier (used when the AI layer is unavailable). */
export function classifyAudience(text: string): AudienceSegment {
  const t = ` ${text.toLowerCase()} `
  let best: AudienceSegment = 'General'
  let bestScore = 0
  for (const [segment, words] of Object.entries(AUDIENCE_KEYWORDS)) {
    const score = words.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0)
    if (score > bestScore) {
      best = segment as AudienceSegment
      bestScore = score
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Response model
// ---------------------------------------------------------------------------
interface ChannelModel {
  key: ChannelKey
  cpm: number
  ctr: number
  cvr: number
  saturation: number
}

function effectiveSpend(budget: number, saturation: number): number {
  return saturation * (1 - Math.exp(-budget / saturation))
}

function conversionsPerEffectiveDollar(m: ChannelModel): number {
  return (1000 / m.cpm) * m.ctr * m.cvr
}

function marginalConversions(m: ChannelModel, budget: number): number {
  // d/db of conversions(b) = rate * e^(-b/S)
  return conversionsPerEffectiveDollar(m) * Math.exp(-budget / m.saturation)
}

export interface ChannelResult {
  channel: ChannelKey
  label: string
  color: string
  budget: number
  share: number // 0-100
  impressions: number
  clicks: number
  conversions: number
  revenue: number
  roas: number
  cpa: number
  ctr: number // effective CTR, 0-1
  marginalRoas: number // revenue from the next $1 at this allocation
}

export interface PlanTotals {
  budget: number
  impressions: number
  clicks: number
  conversions: number
  revenue: number
  roas: number
  cac: number
  ctr: number // percent
}

function simulate(m: ChannelModel, budget: number, aov: number): Omit<ChannelResult, 'share' | 'label' | 'color' | 'channel'> {
  const eff = effectiveSpend(budget, m.saturation)
  const impressions = (eff / m.cpm) * 1000
  const clicks = impressions * m.ctr
  const conversions = clicks * m.cvr
  const revenue = conversions * aov
  return {
    budget,
    impressions,
    clicks,
    conversions,
    revenue,
    roas: budget > 0 ? revenue / budget : 0,
    cpa: conversions > 0 ? budget / conversions : 0,
    ctr: m.ctr,
    marginalRoas: marginalConversions(m, budget) * aov,
  }
}

function totalsOf(rows: Array<{ budget: number; impressions: number; clicks: number; conversions: number; revenue: number }>): PlanTotals {
  const t = rows.reduce(
    (acc, r) => ({
      budget: acc.budget + r.budget,
      impressions: acc.impressions + r.impressions,
      clicks: acc.clicks + r.clicks,
      conversions: acc.conversions + r.conversions,
      revenue: acc.revenue + r.revenue,
    }),
    { budget: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
  )
  return {
    ...t,
    roas: t.budget > 0 ? t.revenue / t.budget : 0,
    cac: t.conversions > 0 ? t.budget / t.conversions : 0,
    ctr: t.impressions > 0 ? (t.clicks / t.impressions) * 100 : 0,
  }
}

// ---------------------------------------------------------------------------
// Optimizer
// ---------------------------------------------------------------------------
export interface OptimizeInput {
  budget: number
  aov: number
  industry: string // form value, e.g. "technology"
  region: string // form value, e.g. "north-america"
  targetAudience: string
  keywords?: string[]
  /** Optional overrides from the AI layer. */
  audienceSegment?: AudienceSegment
  channelFit?: Partial<Record<ChannelKey, number>>
}

export interface OptimizationPlan {
  industry: IndustryKey
  audienceSegment: AudienceSegment
  region: string
  aov: number
  channels: ChannelResult[]
  totals: PlanTotals
  baseline: PlanTotals // equal split across the same channels
  improvements: { metric: string; value: number; better: boolean }[]
  explanations: string[]
}

export function optimizeBudget(input: OptimizeInput): OptimizationPlan {
  const budget = Math.max(0, input.budget)
  const aov = Math.max(0, input.aov)
  const industry = mapIndustry(input.industry)
  const segment =
    input.audienceSegment ?? classifyAudience(`${input.targetAudience} ${(input.keywords ?? []).join(' ')}`)
  const regionMult = REGION_CPM_MULTIPLIERS[input.region] ?? 1.0
  const audienceMult = AUDIENCE_MULTIPLIERS[segment] ?? {}

  const models: ChannelModel[] = (Object.entries(BENCHMARKS[industry]) as [ChannelKey, ChannelStats][]).map(
    ([key, s]) => {
      const fit = clamp(input.channelFit?.[key] ?? 1, 0.5, 1.5)
      return {
        key,
        cpm: s.CPM * regionMult,
        ctr: s.CTR * (audienceMult[key] ?? 1) * fit,
        cvr: s.CVR,
        // cheaper regions saturate at a lower dollar spend
        saturation: SATURATION_SPEND[key] * regionMult,
      }
    },
  )

  // 1. testing floor
  const alloc = new Map<ChannelKey, number>()
  const floor = models.length * TESTING_FLOOR_SHARE <= 0.5 ? budget * TESTING_FLOOR_SHARE : 0
  models.forEach((m) => alloc.set(m.key, floor))

  // 2. greedy marginal allocation of the remainder
  const remaining = budget - floor * models.length
  const step = remaining / ALLOCATION_STEPS
  if (step > 0) {
    for (let i = 0; i < ALLOCATION_STEPS; i++) {
      let best = models[0]
      let bestGain = -Infinity
      for (const m of models) {
        const gain = marginalConversions(m, alloc.get(m.key)! + step / 2)
        if (gain > bestGain) {
          best = m
          bestGain = gain
        }
      }
      alloc.set(best.key, alloc.get(best.key)! + step)
    }
  }

  const channels: ChannelResult[] = models
    .map((m) => {
      const b = alloc.get(m.key)!
      return {
        channel: m.key,
        label: CHANNEL_LABELS[m.key],
        color: CHANNEL_COLORS[m.key],
        share: budget > 0 ? (b / budget) * 100 : 0,
        ...simulate(m, b, aov),
      }
    })
    .sort((a, b) => b.budget - a.budget)

  const totals = totalsOf(channels)
  const baseline = totalsOf(models.map((m) => simulate(m, budget / models.length, aov)))

  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : 0)
  const improvements = [
    { metric: 'Conversions', value: pct(totals.conversions, baseline.conversions), better: true },
    { metric: 'Revenue', value: pct(totals.revenue, baseline.revenue), better: true },
    { metric: 'ROAS', value: pct(totals.roas, baseline.roas), better: true },
    { metric: 'Clicks', value: pct(totals.clicks, baseline.clicks), better: true },
    { metric: 'CAC', value: -pct(totals.cac, baseline.cac), better: true }, // lower CAC = positive improvement
  ].map((i) => ({ ...i, value: Math.round(i.value * 10) / 10 }))

  const explanations = buildExplanations(channels, segment, industry, input.channelFit)

  return { industry, audienceSegment: segment, region: input.region, aov, channels, totals, baseline, improvements, explanations }
}

function buildExplanations(
  channels: ChannelResult[],
  segment: AudienceSegment,
  industry: IndustryKey,
  fit?: Partial<Record<ChannelKey, number>>,
): string[] {
  const out: string[] = []
  const [top, second] = channels
  if (top) {
    out.push(
      `${top.label} gets the largest share (${top.share.toFixed(0)}%) because it delivers the most conversions per dollar for ${industry.replace('_', ' ')} at a $${top.cpa.toFixed(0)} CPA.`,
    )
  }
  if (second) {
    out.push(
      `${second.label} is next: once ${top.label} starts to saturate, its marginal dollars convert better than adding more to ${top.label}.`,
    )
  }
  const boosted = channels.filter((c) => (AUDIENCE_MULTIPLIERS[segment]?.[c.channel] ?? 1) > 1).map((c) => c.label)
  if (boosted.length) {
    out.push(`Audience "${segment}" lifts engagement on ${boosted.join(', ')}.`)
  }
  const aiAdjusted = channels.filter((c) => fit?.[c.channel] && Math.abs((fit[c.channel] ?? 1) - 1) >= 0.05)
  if (aiAdjusted.length) {
    out.push(
      `AI brand-fit adjustments applied to ${aiAdjusted.map((c) => `${c.label} (${(fit![c.channel]! * 100 - 100).toFixed(0)}%)`).join(', ')}.`,
    )
  }
  const floorOnly = channels.filter((c) => c.share <= TESTING_FLOOR_SHARE * 100 + 0.5).map((c) => c.label)
  if (floorOnly.length) {
    out.push(`${floorOnly.join(', ')} keep a ${TESTING_FLOOR_SHARE * 100}% testing budget to keep learning without wasting spend.`)
  }
  out.push('At this split the marginal return of the next dollar is roughly equal across the main channels, which is what an optimal allocation looks like.')
  return out
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, n))
}
