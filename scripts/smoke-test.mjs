#!/usr/bin/env node
// Smoke test for the $pendr optimizer API.
//
// Start the app first (npm run dev), then in another terminal:
//   npm run smoke
// It finds $pendr on ports 3000-3005 by itself. To point it somewhere specific:
//   SMOKE_URL=http://localhost:3124 npm run smoke

let BASE = process.env.SMOKE_URL || 'http://localhost:3000'

const CASES = [
  {
    name: 'B2B SaaS, North America',
    input: {
      companyName: 'Acme Analytics',
      industry: 'technology',
      region: 'north-america',
      budget: 20000,
      aov: 900,
      targetAudience: 'SaaS founders and CTOs at seed-stage startups',
      keywords: ['analytics', 'dashboards', 'developer-friendly'],
    },
    expect: { industry: 'B2B_SaaS', segment: 'B2B', topChannel: 'GoogleAds' },
  },
  {
    name: 'Gen Z skincare brand, North America',
    input: {
      companyName: 'GlowLab Skincare',
      industry: 'retail',
      region: 'north-america',
      budget: 25000,
      aov: 45,
      targetAudience: 'Gen Z college students who care about sustainability',
      keywords: ['vegan', 'clean beauty'],
    },
    expect: { industry: 'Ecommerce', segment: 'GenZ', topChannel: 'GoogleAds', secondChannel: 'TikTok' },
  },
  {
    name: 'Dermatology clinic, Europe',
    input: {
      companyName: 'DermaCare Clinics',
      industry: 'healthcare',
      region: 'europe',
      budget: 50000,
      aov: 250,
      targetAudience: 'patients looking for a dermatology clinic near them',
      keywords: ['dermatology', 'acne', 'same-week appointments'],
    },
    expect: { industry: 'Healthcare', segment: 'Healthcare', topChannel: 'GoogleAds' },
  },
]

let failures = 0
let warnings = 0
const pass = (msg) => console.log(`  \x1b[32mPASS\x1b[0m ${msg}`)
const fail = (msg) => {
  failures++
  console.log(`  \x1b[31mFAIL\x1b[0m ${msg}`)
}
const warn = (msg) => {
  warnings++
  console.log(`  \x1b[33mWARN\x1b[0m ${msg}`)
}
const check = (ok, msg) => (ok ? pass(msg) : fail(msg))
const money = (n) => `$${Math.round(n).toLocaleString()}`

async function post(body) {
  const res = await fetch(`${BASE}/api/optimize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

async function runCase({ name, input, expect }) {
  console.log(`\n▶ ${name}  (${money(input.budget)} budget, ${money(input.aov)} AOV)`)
  const started = Date.now()
  const { status, json } = await post(input)
  const secs = ((Date.now() - started) / 1000).toFixed(1)

  if (status !== 200 || !json?.plan) {
    fail(`API returned ${status}: ${JSON.stringify(json)}`)
    return
  }
  const { plan, strategy, engine } = json
  const ai = engine.mode === 'ai'
  console.log(`  engine: ${ai ? `AI (${engine.model})` : `local (${engine.note || 'no note'})`}, ${secs}s`)
  console.log(
    `  split:  ${plan.channels.map((c) => `${c.label} ${c.share.toFixed(0)}%`).join(' | ')}`,
  )

  const allocated = plan.channels.reduce((s, c) => s + c.budget, 0)
  check(Math.abs(allocated - input.budget) < 1, `100% of budget allocated (${money(allocated)} of ${money(input.budget)})`)
  check(plan.channels.every((c) => c.share >= 4.99), 'every channel keeps its 5% testing budget')
  check(plan.industry === expect.industry, `industry mapped to ${expect.industry} (got ${plan.industry})`)

  // With AI on, Claude picks the segment and channel fit, so these are judgment calls: warn, don't fail.
  const soft = ai ? (ok, msg) => (ok ? pass(msg) : warn(`${msg} [AI chose differently]`)) : check
  soft(plan.audienceSegment === expect.segment, `audience segment ${expect.segment} (got ${plan.audienceSegment})`)
  soft(plan.channels[0].channel === expect.topChannel, `top channel ${expect.topChannel} (got ${plan.channels[0].channel})`)
  if (expect.secondChannel) {
    soft(plan.channels[1].channel === expect.secondChannel, `second channel ${expect.secondChannel} (got ${plan.channels[1].channel})`)
  }

  const lift = plan.improvements.find((i) => i.metric === 'Conversions').value
  check(plan.totals.conversions >= plan.baseline.conversions, `beats an even split: ${Math.round(plan.totals.conversions)} vs ${Math.round(plan.baseline.conversions)} conversions (+${lift}%)`)
  check(plan.totals.roas > 0 && plan.totals.cac > 0, `ROAS ${plan.totals.roas.toFixed(2)}x, CAC ${money(plan.totals.cac)}`)

  // Optimality: channels above the floor should have near-equal marginal return per dollar.
  const main = plan.channels.filter((c) => c.share > 5.5)
  if (main.length >= 2) {
    const m = main.map((c) => c.marginalRoas)
    const spread = (Math.max(...m) - Math.min(...m)) / Math.max(...m)
    check(spread < 0.05, `marginal return equalized across main channels (spread ${(spread * 100).toFixed(1)}%)`)
  }

  check(
    Boolean(strategy?.summary) && strategy.quickWins?.length > 0 && strategy.risks?.length > 0,
    'strategy has summary, quick wins and risks',
  )
  if (ai) {
    check(strategy.channelFit.every((c) => c.fit >= 0.7 && c.fit <= 1.3), 'AI channel fit within 0.7-1.3')
    console.log(`  AI summary: ${strategy.summary}`)
  }
}

async function runBadInput() {
  console.log('\n▶ Bad input (negative budget)')
  const { status } = await post({ companyName: 'X', industry: 'retail', budget: -5, aov: 50 })
  check(status === 400, `rejected with 400 (got ${status})`)
}

// Next.js moves to 3001, 3002, ... when 3000 is taken by another app, so find the
// port that is actually serving $pendr instead of assuming 3000.
async function pageTitle(url) {
  try {
    const html = await (await fetch(url, { signal: AbortSignal.timeout(15000) })).text()
    return html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '(no title)'
  } catch {
    return null
  }
}
const isSpendr = (title) => Boolean(title && title.includes('pendr'))

if (process.env.SMOKE_URL) {
  const title = await pageTitle(BASE)
  if (title === null) {
    console.error(`Cannot reach ${BASE}. Start the app first: npm run dev`)
    process.exit(2)
  }
  if (!isSpendr(title)) {
    console.error(`${BASE} is serving a different app ("${title}"), not $pendr.`)
    process.exit(2)
  }
} else {
  const found = []
  for (let port = 3000; port <= 3005; port++) {
    const url = `http://localhost:${port}`
    const title = await pageTitle(url)
    if (isSpendr(title)) {
      BASE = url
      found.length = 0
      break
    }
    if (title !== null) found.push(`${url} ("${title}")`)
  }
  if (!isSpendr(await pageTitle(BASE))) {
    console.error('Could not find $pendr running on ports 3000-3005. Start it first: npm run dev')
    if (found.length) console.error(`Other apps found: ${found.join(', ')}`)
    process.exit(2)
  }
}

console.log(`$pendr optimizer smoke test against ${BASE}`)
for (const c of CASES) await runCase(c)
await runBadInput()

console.log(
  `\n${failures === 0 ? '\x1b[32mALL CHECKS PASSED\x1b[0m' : `\x1b[31m${failures} CHECK(S) FAILED\x1b[0m`}` +
    (warnings ? ` (${warnings} warning(s))` : ''),
)
process.exit(failures === 0 ? 0 : 1)
