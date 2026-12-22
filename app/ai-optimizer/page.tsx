'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  ArrowLeft,
  Brain,
  DollarSign,
  TrendingUp,
  Target,
  Zap,
  BarChart3,
  CheckCircle,
  Sparkles,
  AlertTriangle,
  Lightbulb,
  Cpu,
} from 'lucide-react'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { optimizeBudget, type OptimizationPlan } from '@/lib/optimizer-engine'

interface ChannelInsight {
  channel: string
  fit: number
  reason: string
  creativeAngle: string
}

interface Strategy {
  audienceSegment: string
  audienceReasoning: string
  channelFit: ChannelInsight[]
  summary: string
  quickWins: string[]
  risks: string[]
}

interface OptimizeResponse {
  plan: OptimizationPlan
  strategy: Strategy | null
  engine: { mode: 'ai' | 'local'; model?: string; note?: string }
}

const money = (n: number) => `$${Math.round(n).toLocaleString()}`
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(0)}%`

export default function AIOptimizerPage() {
  const router = useRouter()
  const [isOptimizing, setIsOptimizing] = useState(false)
  const [optimizationResult, setOptimizationResult] = useState<OptimizeResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    budget: '',
    industry: '',
    region: '',
    companyName: '',
    aov: ''
  })
  const [keywords, setKeywords] = useState<string[]>([])
  const [currentKeyword, setCurrentKeyword] = useState('')
  const [targetAudience, setTargetAudience] = useState('')

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  const addKeyword = () => {
    if (currentKeyword.trim() && !keywords.includes(currentKeyword.trim())) {
      setKeywords(prev => [...prev, currentKeyword.trim()])
      setCurrentKeyword('')
    }
  }

  const removeKeyword = (keywordToRemove: string) => {
    setKeywords(prev => prev.filter(keyword => keyword !== keywordToRemove))
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addKeyword()
    }
  }

  const handleOptimize = async () => {
    if (!formData.budget || !formData.industry || !formData.region || !formData.companyName || keywords.length === 0 || !targetAudience || !formData.aov) {
      return
    }

    setIsOptimizing(true)
    setError(null)

    const payload = {
      companyName: formData.companyName,
      industry: formData.industry,
      region: formData.region,
      budget: parseFloat(formData.budget),
      aov: parseFloat(formData.aov),
      targetAudience,
      keywords,
    }

    let result: OptimizeResponse
    try {
      const res = await fetch('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || `Request failed (${res.status})`)
      }
      result = await res.json()
    } catch (err) {
      // Server unreachable (e.g. static export): run the optimizer in the browser.
      console.warn('Optimize API failed, running locally:', err)
      if (!(payload.budget > 0) || !(payload.aov > 0)) {
        setError('Budget and average order value must be positive numbers.')
        setIsOptimizing(false)
        return
      }
      result = {
        plan: optimizeBudget(payload),
        strategy: null,
        engine: { mode: 'local', note: 'API unreachable, ran in browser' },
      }
    }

    localStorage.setItem('spendr_campaign_data', JSON.stringify({
      budget: formData.budget,
      companyName: formData.companyName,
      industry: formData.industry,
      region: formData.region,
      targetAudience,
      keywords,
      productDescription: keywords.join(', '),
      usp: `${formData.industry} solutions for ${targetAudience}`,
    }))
    localStorage.setItem('spendr_ai_optimization', JSON.stringify(result))

    setOptimizationResult(result)
    setIsOptimizing(false)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-4 mb-6">
            <Button 
              variant="outline" 
              onClick={() => router.push('/')}
              className="flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <div>
              <h1 className="text-4xl font-bold text-gray-900 mb-2">
                AI-Powered Optimization
              </h1>
              <p className="text-xl text-gray-600">
                Get the ideal spending structure from our advanced AI
              </p>
            </div>
          </div>
        </div>

        {!optimizationResult ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Input Form */}
            <Card className="shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Brain className="h-6 w-6 text-blue-600" />
                  AI Optimization Setup
                </CardTitle>
                <CardDescription>
                  Provide basic information for AI-powered budget optimization
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Company Name</label>
                  <Input
                    placeholder="Enter your company name"
                    value={formData.companyName}
                    onChange={(e) => handleInputChange('companyName', e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Industry</label>
                  <Select value={formData.industry} onValueChange={(value) => handleInputChange('industry', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select your industry" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="technology">Technology</SelectItem>
                      <SelectItem value="finance">Finance</SelectItem>
                      <SelectItem value="healthcare">Healthcare</SelectItem>
                      <SelectItem value="retail">Retail</SelectItem>
                      <SelectItem value="education">Education</SelectItem>
                      <SelectItem value="manufacturing">Manufacturing</SelectItem>
                      <SelectItem value="real-estate">Real Estate</SelectItem>
                      <SelectItem value="food-beverage">Food & Beverage</SelectItem>
                      <SelectItem value="automotive">Automotive</SelectItem>
                      <SelectItem value="travel">Travel</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Target Region</label>
                  <Select value={formData.region} onValueChange={(value) => handleInputChange('region', value)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select target region" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="north-america">North America</SelectItem>
                      <SelectItem value="europe">Europe</SelectItem>
                      <SelectItem value="asia-pacific">Asia Pacific</SelectItem>
                      <SelectItem value="latin-america">Latin America</SelectItem>
                      <SelectItem value="middle-east-africa">Middle East & Africa</SelectItem>
                      <SelectItem value="global">Global</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium flex items-center gap-2">
                    <DollarSign className="h-4 w-4" />
                    Total Marketing Budget ($)
                  </label>
                  <Input
                    type="number"
                    placeholder="Enter your total budget"
                    value={formData.budget}
                    onChange={(e) => handleInputChange('budget', e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    Average Order Value ($)
                  </label>
                  <Input
                    type="number"
                    placeholder="Enter average order value"
                    value={formData.aov}
                    onChange={(e) => handleInputChange('aov', e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Keywords that describe your company</label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Enter a keyword (e.g., innovative, sustainable, premium)"
                      value={currentKeyword}
                      onChange={(e) => setCurrentKeyword(e.target.value)}
                      onKeyPress={handleKeyPress}
                    />
                    <Button 
                      type="button" 
                      onClick={addKeyword}
                      disabled={!currentKeyword.trim() || keywords.includes(currentKeyword.trim())}
                      variant="outline"
                    >
                      Add
                    </Button>
                  </div>
                  {keywords.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {keywords.map((keyword, index) => (
                        <span
                          key={index}
                          className="inline-flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm"
                        >
                          {keyword}
                          <button
                            type="button"
                            onClick={() => removeKeyword(keyword)}
                            className="ml-1 text-blue-600 hover:text-blue-800"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Target Audience</label>
                  <Input
                    placeholder="Describe your target audience (e.g., young professionals, small business owners, tech enthusiasts)"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    required
                  />
                </div>

                {error && <p className="text-sm text-red-600">{error}</p>}

                <Button 
                  onClick={handleOptimize}
                  disabled={!formData.budget || !formData.industry || !formData.region || !formData.companyName || keywords.length === 0 || !targetAudience || !formData.aov || isOptimizing}
                  className="w-full"
                  size="lg"
                >
                  {isOptimizing ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      AI is Optimizing...
                    </>
                  ) : (
                    <>
                      <Brain className="h-4 w-4 mr-2" />
                      Get AI Optimization
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* AI Benefits */}
            <Card className="shadow-xl h-fit">
              <CardHeader className="pb-4">
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-6 w-6 text-purple-600" />
                  Why Choose AI Optimization?
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <Zap className="h-5 w-5 text-blue-600 mt-1 flex-shrink-0" />
                    <div>
                      <h4 className="font-semibold text-gray-900">Instant Analysis</h4>
                      <p className="text-sm text-gray-600">Get optimized budget allocation in seconds, not weeks</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <BarChart3 className="h-5 w-5 text-green-600 mt-1 flex-shrink-0" />
                    <div>
                      <h4 className="font-semibold text-gray-900">Data-Driven Decisions</h4>
                      <p className="text-sm text-gray-600">Industry CPM, CTR and conversion benchmarks with diminishing returns per channel</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <TrendingUp className="h-5 w-5 text-purple-600 mt-1 flex-shrink-0" />
                    <div>
                      <h4 className="font-semibold text-gray-900">Measurable Results</h4>
                      <p className="text-sm text-gray-600">Every plan is compared against an even budget split, so you see the real lift</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Target className="h-5 w-5 text-orange-600 mt-1 flex-shrink-0" />
                    <div>
                      <h4 className="font-semibold text-gray-900">Industry-Specific</h4>
                      <p className="text-sm text-gray-600">Tailored recommendations based on your industry and region</p>
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-r from-blue-50 to-purple-50 p-4 rounded-lg">
                  <h4 className="font-semibold text-gray-900 mb-3">How it works</h4>
                  <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700">
                    <li>Claude reads your audience and brand keywords, picks the audience segment and scores how well each channel fits your brand.</li>
                    <li>The optimizer models each channel with industry benchmarks and diminishing returns.</li>
                    <li>Budget is allocated dollar by dollar to the channel with the best marginal return, so 100% is always spent where it works hardest.</li>
                  </ol>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          /* Results Display */
          (() => {
            const { plan, strategy, engine } = optimizationResult
            const insightFor = (channel: string) => strategy?.channelFit.find(c => c.channel === channel)
            const conv = plan.improvements.find(i => i.metric === 'Conversions')?.value ?? 0
            const roas = plan.improvements.find(i => i.metric === 'ROAS')?.value ?? 0
            const cac = plan.improvements.find(i => i.metric === 'CAC')?.value ?? 0
            return (
          <div className="space-y-8">
            {/* Success Message */}
            <Card className="bg-gradient-to-r from-green-50 to-emerald-50 border-green-200">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
                  <div className="flex items-center gap-4">
                    <CheckCircle className="h-12 w-12 text-green-600 flex-shrink-0" />
                    <div>
                      <h3 className="text-xl font-semibold text-green-900 mb-1">
                        Optimization complete for {formData.companyName}
                      </h3>
                      <p className="text-green-700">
                        {plan.channels.length} channels for {plan.industry.replace('_', ' ')}, audience segment <strong>{plan.audienceSegment}</strong>.
                        This plan is projected to deliver {signed(conv)} conversions compared with splitting the budget evenly.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap ${engine.mode === 'ai' ? 'bg-purple-100 text-purple-800' : 'bg-gray-100 text-gray-700'}`}
                    title={engine.note}
                  >
                    <Cpu className="h-4 w-4" />
                    {engine.mode === 'ai' ? `AI strategy: ${engine.model}` : 'Local engine'}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Key Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Budget</CardTitle>
                  <DollarSign className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{money(plan.totals.budget)}</div>
                  <p className="text-xs text-muted-foreground">100% allocated across {plan.channels.length} channels</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Expected ROAS</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{plan.totals.roas.toFixed(2)}x</div>
                  <p className="text-xs text-muted-foreground">{signed(roas)} vs even split ({plan.baseline.roas.toFixed(2)}x)</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Expected Conversions</CardTitle>
                  <Target className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{Math.round(plan.totals.conversions).toLocaleString()}</div>
                  <p className="text-xs text-muted-foreground">{signed(conv)} vs even split ({Math.round(plan.baseline.conversions).toLocaleString()})</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Expected CAC</CardTitle>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{money(plan.totals.cac)}</div>
                  <p className="text-xs text-muted-foreground">{cac.toFixed(0)}% lower than even split ({money(plan.baseline.cac)})</p>
                </CardContent>
              </Card>
            </div>

            {/* Channel Allocation */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Target className="h-5 w-5" />
                    Budget Distribution
                  </CardTitle>
                  <CardDescription>
                    Click on any segment to view detailed analysis
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-96">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={plan.channels}
                          cx="50%"
                          cy="50%"
                          labelLine={false}
                          label={({ label, share }) => (share >= 4 ? `${label} ${share.toFixed(0)}%` : '')}
                          outerRadius={95}
                          dataKey="budget"
                          nameKey="label"
                          onClick={() => router.push('/ai-optimizer/channel-breakdown')}
                        >
                          {plan.channels.map((c) => (
                            <Cell key={c.channel} fill={c.color} style={{ cursor: 'pointer' }} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: number, _name: string, props: any) => [
                            `${money(value)} (${props.payload.share.toFixed(1)}%)`,
                            props.payload.label,
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5" />
                    Budget Summary
                  </CardTitle>
                  <CardDescription>
                    Total budget: {money(plan.totals.budget)} · AOV {money(plan.aov)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {plan.channels.map((c) => {
                      const insight = insightFor(c.channel)
                      return (
                        <div key={c.channel} className="p-3 bg-gray-50 rounded-lg">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-4 h-4 rounded" style={{ backgroundColor: c.color }} />
                              <span className="font-medium">{c.label}</span>
                              {insight && Math.abs(insight.fit - 1) >= 0.05 && (
                                <span className={`text-xs px-2 py-0.5 rounded-full ${insight.fit > 1 ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'}`}>
                                  AI fit {insight.fit > 1 ? '+' : ''}{Math.round((insight.fit - 1) * 100)}%
                                </span>
                              )}
                            </div>
                            <div className="text-right">
                              <div className="font-bold">{money(c.budget)}</div>
                              <div className="text-sm text-gray-600">{c.share.toFixed(1)}%</div>
                            </div>
                          </div>
                          <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-gray-600">
                            <span>{Math.round(c.conversions).toLocaleString()} conv.</span>
                            <span>CPA {money(c.cpa)}</span>
                            <span>ROAS {c.roas.toFixed(2)}x</span>
                          </div>
                          {insight?.creativeAngle && (
                            <p className="mt-2 text-xs text-gray-700"><span className="font-semibold">Creative angle:</span> {insight.creativeAngle}</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Strategy */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-purple-600" />
                    {engine.mode === 'ai' ? 'AI Strategy' : 'Strategy'}
                  </CardTitle>
                  <CardDescription>
                    {engine.mode === 'ai'
                      ? 'Claude judged the audience and brand fit; the optimizer did the math.'
                      : 'Generated by the local engine. Add an ANTHROPIC_API_KEY for AI-written strategy.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {strategy?.summary && <p className="text-gray-800">{strategy.summary}</p>}
                  {strategy?.audienceReasoning && (
                    <p className="text-sm text-gray-600"><span className="font-semibold">Audience ({strategy.audienceSegment}):</span> {strategy.audienceReasoning}</p>
                  )}
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-2">Why this split</h4>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700">
                      {plan.explanations.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lightbulb className="h-5 w-5 text-yellow-500" />
                    Next Steps
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {strategy && (
                    <>
                      <div>
                        <h4 className="font-semibold text-gray-900 mb-2">Quick wins</h4>
                        <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700">
                          {strategy.quickWins.map((w, i) => <li key={i}>{w}</li>)}
                        </ul>
                      </div>
                      <div>
                        <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-1">
                          <AlertTriangle className="h-4 w-4 text-orange-500" /> Watch out for
                        </h4>
                        <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700">
                          {strategy.risks.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap justify-center gap-4">
              <Button
                size="lg"
                variant="outline"
                onClick={() => setOptimizationResult(null)}
                className="px-8"
              >
                Edit Inputs
              </Button>
              <Button
                size="lg"
                onClick={() => router.push('/campaign-setup')}
                className="px-8"
              >
                Compare with Manual Strategy
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => router.push('/simulate')}
                className="px-8"
              >
                Simulate Ads
              </Button>
            </div>
          </div>
            )
          })()
        )}
      </div>
    </div>
  )
}
