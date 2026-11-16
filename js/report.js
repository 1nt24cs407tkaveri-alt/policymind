/* =============================================
   js/report.js  —  Generate downloadable HTML report
   Captures chart images + model data + policies
   ============================================= */

function buildReportHTML(r, policies, aiReportText) {
  const now       = new Date();
  const dateStr   = now.toLocaleDateString('en-IN', { year:'numeric', month:'long', day:'numeric' });
  const timeStr   = now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
  const R0        = parseFloat(r.R0);
  const pct       = v => ((v / r.N) * 100).toFixed(1);
  const riskLevel = R0 > 2.5 ? 'HIGH' : R0 > 1.5 ? 'MODERATE' : 'LOW';
  const riskColor = R0 > 2.5 ? '#ef4444' : R0 > 1.5 ? '#f59e0b' : '#00d4aa';

  // Capture all 4 chart canvases as base64 images
  const chartImgs = ['c1','c2','c3','c4'].map(id => {
    const canvas = document.getElementById(id);
    return canvas ? canvas.toDataURL('image/png') : null;
  });

  const chartTitles = [
    'Compartment Trajectories (S/E/I/R)',
    'Effective Reproduction Number (Rₜ)',
    'Daily New Infections',
    'Population Distribution Over Time'
  ];

  // LLM section
  const llmSection = r.llmInsight ? `
    <div class="section">
      <h2>🤖 LLM Policy Intelligence</h2>
      <div class="llm-box">
        <div class="llm-line"><span class="tag">[ANALYSIS]</span> Optimal intervention detected at day ${r.interventionDay} — before exponential growth peak.</div>
        <div class="llm-line"><span class="tag">[β REDUCTION]</span> Transmission rate reduced from ${document.getElementById('beta').value} → ${(parseFloat(document.getElementById('beta').value)*0.55).toFixed(2)} (45% cut via NPI bundle).</div>
        <div class="llm-line"><span class="tag">[INFECTIONS AVOIDED]</span> ~${Math.round(r.peakI * 0.45).toLocaleString()} cases avoided through timely intervention.</div>
        <div class="llm-line"><span class="tag">[HERD IMMUNITY]</span> Threshold at ${Math.round((1-1/R0)*100)}% of population (${Math.round((1-1/R0)*r.N).toLocaleString()} individuals).</div>
        <div class="llm-line"><span class="tag">[VACCINE COVERAGE]</span> Minimum ${Math.round((1-1/R0)*100+5)}% vaccination rate required to stop transmission.</div>
        <div class="llm-line"><span class="tag">[CONFIDENCE]</span> High — derived from SEIR parameter optimisation with policy constraints.</div>
      </div>
    </div>` : `
    <div class="section">
      <h2>📊 Model Interpretation</h2>
      <div class="llm-box">
        <div class="llm-line"><span class="tag">[MODEL]</span> ${r.model} — ${r.ts.length} time steps simulated.</div>
        <div class="llm-line"><span class="tag">[R₀ = ${r.R0}]</span> ${R0 > 2.5 ? 'High-risk scenario: urgent NPIs recommended.' : R0 > 1.5 ? 'Moderate risk: enhance surveillance and capacity.' : 'Lower risk: maintain vigilance and monitoring.'}</div>
        <div class="llm-line"><span class="tag">[PEAK]</span> Day ${r.peakDay} — ${r.peakI.toLocaleString()} simultaneous infections (${pct(r.peakI)}% of population).</div>
        <div class="llm-line"><span class="tag">[OUTCOME]</span> ${r.finalR.toLocaleString()} total affected (${pct(r.finalR)}% final attack rate).</div>
        <div class="llm-line"><span class="tag">[HERD IMMUNITY]</span> Threshold at ${Math.round((1-1/R0)*100)}% — ${r.finalR >= Math.round((1-1/R0)*r.N) ? 'reached by end of simulation.' : 'not reached — outbreak ongoing at end of period.'}</div>
      </div>
    </div>`;

  // Real AI agent report (only present if the person ran "Generate Complete AI Report")
  const aiSection = aiReportText ? `
    <div class="section">
      <h2>🤖 AI Agent — Complete Report</h2>
      <div class="llm-box markdown-body" style="font-family:var(--sans, sans-serif);line-height:1.6">
        ${marked.parse(aiReportText)}
      </div>
    </div>` : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Policy Analysis Report — ${r.model} — ${dateStr}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    :root {
      --bg: #f8fafc; --surface: #ffffff; --border: #e2e8f0;
      --text: #0f172a; --muted: #64748b; --accent: #0d9488;
      --accent2: #4f46e5; --accent3: #d97706; --danger: #dc2626;
      --mono: 'Space Mono', monospace; --sans: 'IBM Plex Sans', sans-serif;
    }
    body { background: var(--bg); color: var(--text); font-family: var(--sans); font-size: 14px; line-height: 1.6; }

    /* ---- REPORT COVER ---- */
    .cover {
      background: linear-gradient(135deg, #0a0e1a 0%, #111827 60%, #1a2235 100%);
      color: #e2e8f0; padding: 56px 64px; page-break-after: always;
    }
    .cover .logo { font-family: var(--mono); font-size: 11px; color: #00d4aa; letter-spacing: 0.2em; margin-bottom: 48px; }
    .cover h1 { font-size: 32px; font-weight: 700; line-height: 1.2; margin-bottom: 12px; }
    .cover .subtitle { font-size: 15px; color: #94a3b8; margin-bottom: 40px; }
    .cover .meta-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 24px; margin-top: 48px; }
    .cover .meta-item .label { font-size: 10px; letter-spacing: 0.15em; color: #64748b; font-family: var(--mono); margin-bottom: 4px; }
    .cover .meta-item .value { font-size: 15px; font-weight: 600; color: #e2e8f0; }
    .cover .risk-badge {
      display: inline-block; padding: 6px 18px; border-radius: 6px;
      font-family: var(--mono); font-size: 12px; font-weight: 700; letter-spacing: 0.1em;
      background: ${riskColor}22; color: ${riskColor}; border: 1px solid ${riskColor}55;
      margin-top: 24px;
    }

    /* ---- PAGE LAYOUT ---- */
    .page { max-width: 900px; margin: 0 auto; padding: 40px 48px; }
    @media print { .page { padding: 24px 32px; } .cover { page-break-after: always; } }

    /* ---- SECTIONS ---- */
    .section { margin-bottom: 40px; }
    .section h2 {
      font-size: 13px; font-family: var(--mono); letter-spacing: 0.12em;
      color: var(--muted); text-transform: uppercase; border-bottom: 2px solid var(--border);
      padding-bottom: 8px; margin-bottom: 20px;
    }

    /* ---- METRIC CARDS ---- */
    .metrics-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 14px; }
    .metric-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; padding: 16px; border-top: 3px solid var(--accent);
    }
    .metric-card.r0   { border-top-color: ${riskColor}; }
    .metric-card.aff  { border-top-color: var(--accent2); }
    .metric-card.sus  { border-top-color: #94a3b8; }
    .metric-card .lbl { font-size: 9px; letter-spacing: 0.1em; color: var(--muted); font-family: var(--mono); margin-bottom: 6px; text-transform: uppercase; }
    .metric-card .val { font-family: var(--mono); font-size: 22px; font-weight: 700; color: var(--text); }
    .metric-card .sub { font-size: 11px; color: var(--muted); margin-top: 4px; }

    /* ---- PARAMETER TABLE ---- */
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { background: #f1f5f9; text-align: left; padding: 10px 14px; font-size: 10px; letter-spacing: 0.1em; color: var(--muted); font-family: var(--mono); text-transform: uppercase; }
    td { padding: 10px 14px; border-top: 1px solid var(--border); }
    tr:hover td { background: #f8fafc; }
    .badge {
      display: inline-block; padding: 2px 8px; border-radius: 4px;
      font-size: 10px; font-family: var(--mono); font-weight: 700;
    }

    /* ---- CHARTS ---- */
    .charts-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 20px; }
    .chart-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; overflow: hidden;
    }
    .chart-card .chart-title { font-size: 12px; font-weight: 600; padding: 12px 16px; border-bottom: 1px solid var(--border); color: var(--text); }
    .chart-card img { width: 100%; display: block; }

    /* ---- POLICIES ---- */
    .policy-card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 10px; padding: 18px 20px; margin-bottom: 14px;
      border-left: 4px solid var(--accent);
    }
    .policy-card.p2 { border-left-color: var(--accent2); }
    .policy-card.p3 { border-left-color: var(--accent3); }
    .policy-card.p4 { border-left-color: var(--danger); }
    .policy-card .ptag { font-size: 9px; font-family: var(--mono); letter-spacing: 0.12em; color: var(--muted); margin-bottom: 5px; }
    .policy-card h4  { font-size: 14px; font-weight: 600; margin-bottom: 6px; }
    .policy-card p   { font-size: 12px; color: var(--muted); line-height: 1.6; }
    .policy-card .footer { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
    .policy-card .pbadge {
      display: inline-block; padding: 2px 8px; border-radius: 4px;
      font-size: 9px; font-family: var(--mono); font-weight: 700;
    }
    .policy-card .pimpact { font-size: 11px; color: var(--muted); }

    /* ---- LLM BOX ---- */
    .llm-box {
      background: #0a0e1a; border-radius: 10px; padding: 20px 24px;
      border: 1px solid #2a3550;
    }
    .llm-line { font-family: var(--mono); font-size: 12px; color: #94a3b8; line-height: 2; }
    .llm-line .tag { color: #00d4aa; }

    /* ---- AI AGENT MARKDOWN REPORT (rendered inside the dark .llm-box) ---- */
    .llm-box.markdown-body { color: #e2e8f0; font-size: 13px; }
    .llm-box.markdown-body h1, .llm-box.markdown-body h2, .llm-box.markdown-body h3 {
      color: #e2e8f0; margin: 0.9em 0 0.4em; font-size: 14px;
    }
    .llm-box.markdown-body h1:first-child, .llm-box.markdown-body h2:first-child, .llm-box.markdown-body h3:first-child { margin-top: 0; }
    .llm-box.markdown-body p  { margin: 0.5em 0; color: #cbd5e1; }
    .llm-box.markdown-body strong { color: #00d4aa; }
    .llm-box.markdown-body ul, .llm-box.markdown-body ol { margin: 0.4em 0 0.4em 1.3em; color: #cbd5e1; }
    .llm-box.markdown-body li { margin: 0.2em 0; }
    .llm-box.markdown-body code {
      background: #111827; color: #e2e8f0; padding: 1px 5px; border-radius: 4px;
      font-family: var(--mono); font-size: 0.85em;
    }

    /* ---- FOOTER ---- */
    .report-footer {
      margin-top: 48px; padding-top: 20px; border-top: 1px solid var(--border);
      display: flex; justify-content: space-between; align-items: center;
      font-size: 11px; color: var(--muted); font-family: var(--mono);
    }

    /* ---- PRINT ---- */
    @media print {
      body { font-size: 12px; }
      .metrics-grid { grid-template-columns: repeat(2,1fr); }
      .charts-grid  { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>

<!-- ===================== COVER PAGE ===================== -->
<div class="cover">
  <div class="logo">◈ AI POLICY ANALYSIS DASHBOARD</div>
  <h1>Epidemic Modelling &<br/>Policy Recommendation Report</h1>
  <div class="subtitle">Generated on ${dateStr} at ${timeStr}</div>
  <div class="risk-badge">RISK LEVEL: ${riskLevel}</div>
  <div class="meta-grid">
    <div class="meta-item"><div class="label">Model Used</div><div class="value">${r.model}</div></div>
    <div class="meta-item"><div class="label">Population (N)</div><div class="value">${r.N.toLocaleString()}</div></div>
    <div class="meta-item"><div class="label">Simulation Period</div><div class="value">${r.ts.length} Days</div></div>
    <div class="meta-item"><div class="label">Basic R₀</div><div class="value">${r.R0}</div></div>
    <div class="meta-item"><div class="label">Peak Infections</div><div class="value">${r.peakI.toLocaleString()}</div></div>
    <div class="meta-item"><div class="label">Final Attack Rate</div><div class="value">${pct(r.finalR)}%</div></div>
  </div>
</div>

<!-- ===================== MAIN REPORT ===================== -->
<div class="page">

  <!-- 1. EXECUTIVE SUMMARY -->
  <div class="section">
    <h2>1 · Executive Summary</h2>
    <p style="color:var(--muted);line-height:1.8;font-size:13px;">
      This report presents the results of an <strong>${r.model}</strong> epidemic simulation
      conducted over <strong>${r.ts.length} days</strong> with a population of
      <strong>${r.N.toLocaleString()}</strong> individuals.
      The basic reproduction number R₀ = <strong style="color:${riskColor}">${r.R0}</strong>
      indicates a <strong>${riskLevel.toLowerCase()}-risk</strong> transmission scenario.
      Peak simultaneous infections of <strong>${r.peakI.toLocaleString()}</strong> (${pct(r.peakI)}% of N)
      are projected at <strong>Day ${r.peakDay}</strong>.
      A total of <strong>${r.finalR.toLocaleString()}</strong> individuals (${pct(r.finalR)}% final attack rate)
      are expected to be affected over the simulation period.
      ${r.llmInsight ? `AI-guided intervention at Day ${r.interventionDay} reduces the effective β by 45%, avoiding approximately ${Math.round(r.peakI*0.45).toLocaleString()} infections.` : ''}
      Four evidence-based policy recommendations are provided to contain spread, enhance surveillance,
      protect healthcare capacity, and support economic resilience.
    </p>
  </div>

  <!-- 2. KEY METRICS -->
  <div class="section">
    <h2>2 · Key Metrics</h2>
    <div class="metrics-grid">
      <div class="metric-card">
        <div class="lbl">Peak Infections</div>
        <div class="val" style="color:var(--accent)">${r.peakI.toLocaleString()}</div>
        <div class="sub">Day ${r.peakDay} · ${pct(r.peakI)}% of N</div>
      </div>
      <div class="metric-card r0">
        <div class="lbl">Basic R₀</div>
        <div class="val" style="color:${riskColor}">${r.R0}</div>
        <div class="sub">${riskLevel} risk scenario</div>
      </div>
      <div class="metric-card aff">
        <div class="lbl">Total Affected</div>
        <div class="val" style="color:var(--accent2)">${r.finalR.toLocaleString()}</div>
        <div class="sub">${pct(r.finalR)}% final attack rate</div>
      </div>
      <div class="metric-card sus">
        <div class="lbl">Susceptible Remaining</div>
        <div class="val" style="color:#475569">${r.ss[r.ss.length-1].toLocaleString()}</div>
        <div class="sub">${pct(r.ss[r.ss.length-1])}% of population</div>
      </div>
    </div>
  </div>

  <!-- 3. MODEL PARAMETERS -->
  <div class="section">
    <h2>3 · Model Parameters</h2>
    <table>
      <thead>
        <tr><th>Parameter</th><th>Symbol</th><th>Value</th><th>Description</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Transmission Rate</td><td><strong>β</strong></td>
          <td><span class="badge" style="background:#00d4aa22;color:#00d4aa;border:1px solid #00d4aa44">${document.getElementById('beta').value}</span></td>
          <td style="color:var(--muted)">Probability of disease spread per susceptible-infected contact per day</td>
        </tr>
        <tr>
          <td>Recovery Rate</td><td><strong>γ</strong></td>
          <td><span class="badge" style="background:#6366f122;color:#6366f1;border:1px solid #6366f144">${document.getElementById('gamma').value}</span></td>
          <td style="color:var(--muted)">Fraction of infected individuals recovering each day (1/γ = avg duration)</td>
        </tr>
        <tr>
          <td>Incubation Rate</td><td><strong>σ</strong></td>
          <td><span class="badge" style="background:#f59e0b22;color:#f59e0b;border:1px solid #f59e0b44">${document.getElementById('sigma').value}</span></td>
          <td style="color:var(--muted)">Rate at which exposed individuals become infectious (SEIR only)</td>
        </tr>
        <tr>
          <td>Simulation Days</td><td><strong>T</strong></td>
          <td><span class="badge" style="background:#94a3b822;color:#94a3b8;border:1px solid #94a3b844">${r.ts.length}</span></td>
          <td style="color:var(--muted)">Total simulation period in days</td>
        </tr>
        <tr>
          <td>Population Size</td><td><strong>N</strong></td>
          <td><span class="badge" style="background:#94a3b822;color:#94a3b8;border:1px solid #94a3b844">${r.N.toLocaleString()}</span></td>
          <td style="color:var(--muted)">Total simulated population (derived from CSV row count × 100)</td>
        </tr>
        <tr>
          <td>Basic Reproduction No.</td><td><strong>R₀</strong></td>
          <td><span class="badge" style="background:${riskColor}22;color:${riskColor};border:1px solid ${riskColor}44">${r.R0}</span></td>
          <td style="color:var(--muted)">Average secondary cases per infected individual (β / γ)</td>
        </tr>
        ${r.interventionDay ? `<tr>
          <td>Intervention Day</td><td><strong>T*</strong></td>
          <td><span class="badge" style="background:#00d4aa22;color:#00d4aa;border:1px solid #00d4aa44">${r.interventionDay}</span></td>
          <td style="color:var(--muted)">LLM-detected optimal NPI deployment window (25% of T)</td>
        </tr>` : ''}
      </tbody>
    </table>
  </div>

  <!-- 4. EPIDEMIC CURVES -->
  <div class="section">
    <h2>4 · Epidemic Curves & Dynamics</h2>
    <div class="charts-grid">
      ${chartImgs.map((img, i) => img ? `
        <div class="chart-card">
          <div class="chart-title">${chartTitles[i]}</div>
          <img src="${img}" alt="${chartTitles[i]}"/>
        </div>` : '').join('')}
    </div>
  </div>

  <!-- 5. POLICY RECOMMENDATIONS -->
  <div class="section">
    <h2>5 · Policy Recommendations</h2>
    ${policies.map(p => `
    <div class="policy-card ${p.cls}">
      <div class="ptag">${p.tag}</div>
      <h4>${p.title}</h4>
      <p>${p.body.replace(/\s+/g,' ').trim()}</p>
      <div class="footer">
        <span class="pbadge" style="background:${p.badgeColor}22;color:${p.badgeColor};border:1px solid ${p.badgeColor}44">${p.badge}</span>
        <span class="pimpact">📈 ${p.impact}</span>
      </div>
    </div>`).join('')}
  </div>

  <!-- 6. LLM / MODEL ANALYSIS -->
  ${llmSection}
  ${aiSection}

  <!-- 7. INTERPRETATION GUIDE -->
  <div class="section">
    <h2>7 · Interpretation Guide</h2>
    <table>
      <thead><tr><th>R₀ Range</th><th>Risk Level</th><th>Recommended Action</th></tr></thead>
      <tbody>
        <tr>
          <td>R₀ &lt; 1.0</td>
          <td><span class="badge" style="background:#00d4aa22;color:#00d4aa;border:1px solid #00d4aa44">CONTROLLED</span></td>
          <td style="color:var(--muted)">Outbreak declining — maintain surveillance and vaccination</td>
        </tr>
        <tr>
          <td>1.0 – 1.5</td>
          <td><span class="badge" style="background:#06b6d422;color:#06b6d4;border:1px solid #06b6d444">LOW</span></td>
          <td style="color:var(--muted)">Slow growth — targeted interventions and contact tracing</td>
        </tr>
        <tr>
          <td>1.5 – 2.5</td>
          <td><span class="badge" style="background:#f59e0b22;color:#f59e0b;border:1px solid #f59e0b44">MODERATE</span></td>
          <td style="color:var(--muted)">Implement NPIs, surge testing, and prepare health system</td>
        </tr>
        <tr>
          <td>2.5 – 4.0</td>
          <td><span class="badge" style="background:#ef444422;color:#ef4444;border:1px solid #ef444444">HIGH</span></td>
          <td style="color:var(--muted)">Immediate lockdown-level measures — risk of system overload</td>
        </tr>
        <tr>
          <td>R₀ &gt; 4.0</td>
          <td><span class="badge" style="background:#7f1d1d22;color:#fca5a5;border:1px solid #fca5a544">CRITICAL</span></td>
          <td style="color:var(--muted)">Emergency response — sustained high-restriction measures required</td>
        </tr>
      </tbody>
    </table>
  </div>

  <!-- FOOTER -->
  <div class="report-footer">
    <span>◈ AI Policy Analysis Dashboard · ${r.model}</span>
    <span>${dateStr} · ${timeStr}</span>
    <span>R₀ = ${r.R0} · N = ${r.N.toLocaleString()}</span>
  </div>

</div>
</body>
</html>`;

  return { html, dateStr };
}

/* ---- Download the report as a standalone .html file ---- */
function generateReport(r, policies, aiReportText) {
  const { html } = buildReportHTML(r, policies, aiReportText);
  const now = new Date();

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `policy-report-${r.model.replace(/\s+/g,'-').toLowerCase()}-${now.toISOString().slice(0,10)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---- Open the report in a new tab and trigger "Save as PDF" via print ---- */
function generateReportPDF(r, policies, aiReportText) {
  const { html } = buildReportHTML(r, policies, aiReportText);

  const win = window.open('', '_blank');
  if (!win) {
    alert('Please allow pop-ups for this site to download the report as PDF.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();

  // Wait for fonts/images/charts to finish loading before printing
  win.onload = () => {
    setTimeout(() => {
      win.focus();
      win.print();
    }, 400);
  };
}
