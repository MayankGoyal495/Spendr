# $pendr – AI-Powered Marketing Optimization Platform

**$pendr (a.k.a. spendr)** is an AI-driven marketing companion that helps founders, marketers, and agencies stop wasting ad budget.

It lets you:

- Optimize marketing budgets across channels  
- Compare manual strategy vs AI-recommended allocations  
- Simulate creatives on major ad platforms  
- Rate and improve ad copy with a built-in scoring rubric  

---

## 🚀 Features

### 1. AI Budget Optimization (`/ai-optimizer`)
Input: company, industry, region, budget, average order value, brand keywords, and a free-text target audience.

How it works: an LLM handles the judgment, and a deterministic optimizer does the math.

1. **AI strategy layer** (`lib/ai-strategist.ts`, server-side via `POST /api/optimize`):
   Claude reads the free-text audience and brand keywords, classifies the audience segment,
   scores each channel's brand fit (0.7-1.3x), and writes creative angles, quick wins and risks.
   It uses structured outputs (Zod schema), so the response is always valid JSON.
2. **Optimizer** (`lib/optimizer-engine.ts`):
   - Industry benchmarks (CPM, CTR, CVR) per channel, audience CTR multipliers, regional CPM multipliers
   - **Diminishing returns**: effective spend = S * (1 - e^(-budget/S)) per channel
   - **Greedy marginal allocation**: a 5% testing floor per channel, then the rest goes in small
     increments to whichever channel has the best marginal conversions per dollar
     (optimal for concave response curves; 100% of the budget is always allocated)
   - Every plan is compared against an even split of the same channels
3. **Graceful fallback**: with no API key, or if the AI call fails, the optimizer runs with keyword-based
   audience matching and template insights, so the demo always works.

Outputs: channel allocation (chart and table), expected conversions, ROAS, CAC, and lift vs. an even split,
per-channel CPA and ROAS, AI creative angles, and the reasoning behind the split.

---

### 2. Campaign Setup & Dashboard (`/campaign-setup`, `/dashboard`)
Rich form for defining a campaign:

- Company, industry, budget, duration  
- Region, product description, USP  
- Demographics & target audience  
- Optional current performance (impressions, clicks, conversions)  
- Current budget allocation across platforms  
- Saved to **localStorage** (`spendr_campaign_data`, `spendr_projects`)  

Dashboard includes:

- Summary cards  
- Predicted metrics (CAC, CTR, ROAS)  
- Visualizations:
  - Funnel chart  
  - Regional heatmap  
  - Budget allocation chart  
- Tabs:
  - Visualization  
  - Shortcomings  
  - Optimize & Compare  
  - Simulate Ad  
  - Rate Ad  

---

### 3. Ad Simulation (`/simulate`)
Use campaign data or uploaded creatives to generate previews on:

- Facebook  
- Google Search  
- Instagram  
- LinkedIn  

Device Views:  
- Desktop  
- Tablet  
- Mobile  

Ideal for demos and stakeholder presentations.

---

### 4. Ad Rating & Analysis (`/rate-ad`)
Powered by **`lib/ad-analyzer.ts`** (no external APIs):

Analyzes:

- Readability (Flesch-like metric)  
- Length & conciseness  
- Emotional impact  
- Power words  
- CTA presence  
- Uniqueness (n-gram similarity)  

Outputs:

- Score (0–100) + band (Excellent/Good/Average/Weak)  
- Per-criterion scores  
- Actionable suggestions  

---

### 5. Landing & Marketing Site (`/landing`)
Includes:

- Problem statement (wasted ad spend)  
- $pendr solution  
- Feature highlights  
- Pricing tiers:
  - Playground  
  - Kickstarter  
  - Overdrive  
- CTA flow connecting to core tools  

---

### 6. Lightweight Auth (Demo Only)
Client-side session using localStorage.

- Any email/password works  
- Stored in `spendr_user`  
- Redirects unauthenticated users to `/landing`  
- Implemented via `AuthContext`  

---

## 🛠 Tech Stack

- **Framework:** Next.js 15 (App Router)  
- **Language:** TypeScript + React 18  
- **Styling:** Tailwind CSS  
- **UI:** Custom components + Radix UI + lucide-react icons  
- **Charts:** Recharts  
- **State:** React Hooks + custom `AuthContext`  
- **Storage:** localStorage  
- **Tooling:** ESLint, TypeScript, PostCSS, Tailwind  

---

## 📦 Getting Started

### Prerequisites
- Node.js **18+**  
- npm  

### Installation

```bash
# 1. Install dependencies
npm install

# 2. (Optional) enable the AI strategy layer
cp .env.example .env.local
# then set ANTHROPIC_API_KEY in .env.local (get a key at https://platform.claude.com)

# 3. Run the development server
npm run dev
```

### Deploying on Vercel
Add `ANTHROPIC_API_KEY` under Project Settings > Environment Variables. The `/api/optimize`
route runs on the Node.js runtime; without the key, the app falls back to the local engine.

## ✅ Testing

### Smoke test
With the app running (`npm run dev`), in a second terminal:

```bash
npm run smoke
```

It finds the app on ports 3000-3005 by itself, then sends 3 companies (B2B SaaS, Gen Z skincare, a dermatology clinic) plus one invalid request
to `/api/optimize` and checks that:
- 100% of the budget is allocated, and every channel keeps a 5% testing floor
- industry and audience are mapped correctly
- the plan beats an even budget split
- marginal return per dollar is equal across the main channels (the sign of an optimal split)
- bad input is rejected with HTTP 400

With an API key set, Claude chooses the audience segment and channel fit, so segment and
channel-order checks become warnings instead of failures.

### Demo walkthrough
1. Open the URL `npm run dev` prints (http://localhost:3000, or 3001 if another app already uses 3000),
   sign in with any email and password, and go to **AI Optimizer**.
2. Enter:

   | Field | Value |
   |---|---|
   | Company Name | GlowLab Skincare |
   | Industry | Retail |
   | Target Region | North America |
   | Total Marketing Budget | 25000 |
   | Average Order Value | 45 |
   | Keywords | `vegan`, `clean beauty` (press Enter after each) |
   | Target Audience | Gen Z college students who care about sustainability |

3. Click **Get AI Optimization**. Expected on the local engine (no API key):
   - Google Ads ~61%, TikTok ~23%, Instagram, YouTube and Facebook ~5% each
   - ~1,116 conversions vs ~863 for an even split (**+29%**), ROAS ~2.01x, CAC ~$22
   - Audience segment **GenZ**, which is why TikTok gets the second-largest share
4. Click **Edit Inputs**, change the audience to `busy parents`, and run it again: TikTok's share
   drops and Facebook's rises, because the audience changed.
