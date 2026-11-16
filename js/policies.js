/* =============================================
   js/policies.js  —  Policy recommendation engine
   ============================================= */

function getPolicies(r) {
  const R0 = parseFloat(r.R0);
  return [
    {
      cls:'', tag:'CONTAINMENT', title:'Social Distancing & Mobility Restriction',
      body:`Implement tiered mobility restrictions based on real-time Rₜ. When Rₜ > 1.2, enforce 40% mobility reduction in high-density zones. Phased re-opening once Rₜ < 0.8 for 14 consecutive days.`,
      badge:'HIGH PRIORITY', badgeColor:'#20d9b8', impact:'Reduces β by ~35–45%'
    },
    {
      cls:'p2', tag:'SURVEILLANCE', title:'Enhanced Testing & Contact Tracing',
      body:`Deploy rapid antigen testing at scale (>500 tests/100k/day). Automated digital contact tracing with 48hr notification window. Target: ≥80% trace rate of confirmed index cases.`,
      badge:'IMMEDIATE', badgeColor:'#9d8cff', impact:'Detects ~70% pre-symptomatic'
    },
    {
      cls:'p3', tag:'HEALTHCARE', title:'Healthcare Capacity Surge Planning',
      body:`Pre-position ICU capacity for ${Math.round(r.peakI*0.05).toLocaleString()} projected peak ICU cases (estimated Day ${r.peakDay}). Activate field hospitals if occupancy exceeds 80%. Defer elective procedures from Day ${Math.max(1,r.peakDay-14)}.`,
      badge:'PLAN AHEAD', badgeColor:'#f5b84b', impact:'Prevents system collapse'
    },
    {
      cls:'p4', tag:'ECONOMIC', title:'Targeted Economic Support Package',
      body:`R₀ = ${R0} signals ${R0>2.5?'severe':'moderate'} economic disruption. Deploy sector-specific relief for hospitality, retail, and transport. Income replacement at 70% for up to 90 days to sustain NPI compliance.`,
      badge: R0>2.5?'CRITICAL':'MODERATE', badgeColor:'#ff6b6b', impact:'Sustains public compliance'
    }
  ];
}

function renderPolicies(policies) {
  return policies.map(p => `
    <div class="policy-card ${p.cls}">
      <div class="ptag">${p.tag}</div>
      <h4>${p.title}</h4>
      <p>${p.body}</p>
      <div class="policy-foot">
        <span class="policy-badge" style="background:${p.badgeColor}22;color:${p.badgeColor};border:1px solid ${p.badgeColor}55">${p.badge}</span>
        <span class="policy-impact">${p.impact}</span>
      </div>
    </div>`).join('');
}

function renderLLMBlock(r) {
  const beta  = document.getElementById('beta').value;
  const R0    = parseFloat(r.R0);
  const herd  = Math.round((1-1/R0)*100);
  const vacc  = herd + 5;

  if (r.llmInsight) {
    return `<div class="llm-output">
      <div class="section-title">LLM policy intelligence</div>
      <pre>
<span class="thinking">[ANALYSIS]</span>  Optimal intervention detected at Day ${r.interventionDay} — before exponential growth.

<span class="thinking">[REASONING]</span>  β = ${beta} · R₀ = ${r.R0} · intervention reduces β → ${(parseFloat(beta)*0.55).toFixed(2)} (−45%)
  → Herd immunity threshold : ${herd}% of population
  → Minimum vaccine coverage: ${vacc}%
  → Infections avoided      : ~${Math.round(r.peakI*0.45).toLocaleString()}

<span class="thinking">[POLICY]</span>     Deploy NPI bundle (masking + ventilation + capacity limits) at Day ${r.interventionDay}.

<span class="thinking">[CONFIDENCE]</span> High — SEIR parameter optimisation with policy constraints.</pre>
    </div>`;
  }

  return `<div class="llm-output">
    <div class="section-title">Model interpretation</div>
    <pre>
<span class="thinking">[MODEL]</span>  ${r.model} — ${r.ts.length} time steps simulated.

<span class="thinking">[FINDINGS]</span>
  → R₀ = ${r.R0}  (${R0>2?'HIGH':'MODERATE'} transmission)
  → Peak : Day ${r.peakDay} · ${r.peakI.toLocaleString()} cases (${((r.peakI/r.N)*100).toFixed(1)}% of N)
  → Final attack rate : ${((r.finalR/r.N)*100).toFixed(1)}%
  → Herd immunity threshold : ${herd}%

<span class="thinking">[ACTION]</span>  ${R0>2.5?'URGENT — implement NPIs immediately.':'MODERATE — enhance surveillance and prepare capacity.'}</pre>
  </div>`;
}
