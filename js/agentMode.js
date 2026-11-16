/* =============================================
   js/agentMode.js  —  General Policy Agent
   =============================================
   The person describes ANY real-world problem. The LLM returns strict JSON
   (brief, metrics, projection, policies, full report) which this file renders
   as the research brief, a chart, policy cards and a downloadable PDF.

   Uses callDify() / looksLikeClarification() from js/aiAgent.js.
*/

const agentCharts = {}; // Chart.js instances by canvas id, destroyed before each re-render
let agentResult = null;  // last parsed result, used by the PDF download

const STAGE_ORDER = ['research', 'data', 'analysis', 'policy', 'report'];
const HISTORY_KEY = 'policyAgentHistory';

/* ---------- helpers ---------- */
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
const icon = (name) => `<svg class="i"><use href="#i-${name}"/></svg>`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatStamp(iso) {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `${date} • ${time}`;
}

function shortTitle(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 42 ? clean.slice(0, 40).trimEnd() + '…' : clean;
}

/* ---------- pipeline ---------- */
const STAGE_BADGE = {
  pending: () => `${icon('clock')}Pending`,
  active:  () => `<span class="ring"></span>In progress…`,
  done:    () => `${icon('check-circle')}Completed`,
};

function setStage(stageName, status) {
  const el = document.querySelector(`.stage-card[data-stage="${stageName}"]`);
  if (!el) return;
  el.classList.remove('active', 'done');
  if (status === 'active') el.classList.add('active');
  if (status === 'done') el.classList.add('done');
  el.querySelector('.stage-badge').innerHTML = STAGE_BADGE[status]();
}

function resetStages() { STAGE_ORDER.forEach((s) => setStage(s, 'pending')); }
function completeAllStages() { STAGE_ORDER.forEach((s) => setStage(s, 'done')); }

/**
 * Walks the first three stages on a timer while the real request runs, then
 * holds on "Policy design" until the response arrives. The cancel flag lets
 * the response (or an error) stop it immediately.
 */
function startStageProgress(cancel) {
  return (async () => {
    for (const stage of ['research', 'data', 'analysis']) {
      if (cancel.stopped) return;
      setStage(stage, 'active');
      await delay(1800);
      if (cancel.stopped) return;
      setStage(stage, 'done');
    }
    if (!cancel.stopped) setStage('policy', 'active');
  })();
}

/* ---------- saved analyses ---------- */
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); }
  catch { return []; }
}

function persistHistory(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // Storage full: drop the stored results (keep titles) and try once more.
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.map(({ result, ...rest }) => rest)));
    } catch { /* ignore */ }
  }
}

function saveHistoryEntry(problemText, status, result) {
  const list = loadHistory();
  list.unshift({
    id: Date.now(),
    title: (result && result.title) || shortTitle(problemText),
    problem: problemText,
    timestamp: new Date().toISOString(),
    status, // 'complete' | 'incomplete'
    result: result || null,
  });
  persistHistory(list.slice(0, 20));
  renderHistory();
}

function historyItemHtml(h) {
  return `
    <button class="recent-item" data-id="${esc(h.id)}">
      <span class="rdot ${h.status === 'complete' ? '' : 'incomplete'}"></span>
      <span>
        <span class="rtitle" style="display:block">${esc(h.title || shortTitle(h.problem))}</span>
        <span class="rmeta" style="display:block">${esc(formatStamp(h.timestamp))}${h.status === 'complete' ? '' : ' • incomplete'}</span>
      </span>
    </button>`;
}

function renderHistory() {
  const history = loadHistory();
  const empty = `<p class="recent-empty">No analyses yet. Describe a challenge above and generate your first report.</p>`;
  const recent = document.getElementById('recentAnalysesList');
  const all = document.getElementById('allReportsList');

  if (recent) recent.innerHTML = history.length ? history.slice(0, 5).map(historyItemHtml).join('') : empty;
  if (all) all.innerHTML = history.length ? history.map(historyItemHtml).join('') : empty;

  document.querySelectorAll('.recent-item').forEach((item) => {
    item.addEventListener('click', () => openHistoryEntry(Number(item.dataset.id)));
  });
}

function openHistoryEntry(id) {
  const entry = loadHistory().find((h) => h.id === id);
  if (!entry) return;
  if (typeof showView === 'function') showView('agent');
  document.getElementById('agentProblemInput').value = entry.problem;
  document.getElementById('charCount').textContent = entry.problem.length;

  if (entry.result) {
    agentResult = entry.result;
    completeAllStages();
    renderAgentResult(entry.result, entry.problem);
  } else {
    resetStages();
    renderEmptyBrief();
  }
}

function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory();
}


/* ---------- CSV summary (used by the simulator's data source) ---------- */
const isNum = (v) => v !== '' && v != null && !Number.isNaN(Number(String(v).replace(/,/g, '')));
const toNum = (v) => Number(String(v).replace(/,/g, ''));
const fmt = (n) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('en-US') : String(Math.round(n * 100) / 100));

/** Turns parsed CSV rows into a compact text summary the model can read. */
function summarizeCSV(rows, fields, name) {
  const lines = [`File: ${name}`, `Rows: ${rows.length}`, `Columns (${fields.length}): ${fields.join(', ')}`, ''];

  fields.slice(0, 30).forEach((col) => {
    const vals = [];
    for (const r of rows) {
      const v = r[col] == null ? '' : String(r[col]).trim();
      if (v !== '') vals.push(v);
    }
    if (!vals.length) { lines.push(`- ${col}: empty`); return; }

    const sample = vals.slice(0, 500);
    const numeric = sample.filter(isNum).length / sample.length > 0.9;
    const dates = !numeric && sample.filter((v) => !Number.isNaN(Date.parse(v))).length / sample.length > 0.9;

    if (numeric) {
      let sum = 0, min = Infinity, max = -Infinity, n = 0;
      for (const v of vals) {
        if (!isNum(v)) continue;
        const x = toNum(v);
        sum += x; n += 1;
        if (x < min) min = x;
        if (x > max) max = x;
      }
      lines.push(`- ${col} (number): sum ${fmt(sum)}, mean ${fmt(sum / n)}, min ${fmt(min)}, max ${fmt(max)}`);
    } else if (dates) {
      let min = Infinity, max = -Infinity;
      for (const v of vals) {
        const t = Date.parse(v);
        if (Number.isNaN(t)) continue;
        if (t < min) min = t;
        if (t > max) max = t;
      }
      lines.push(`- ${col} (date): ${new Date(min).toISOString().slice(0, 10)} to ${new Date(max).toISOString().slice(0, 10)}`);
    } else {
      const counts = {};
      for (const v of vals) counts[v] = (counts[v] || 0) + 1;
      const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
      const top = entries.slice(0, 5).map(([k, c]) => `${k} (${c})`).join(', ');
      lines.push(`- ${col} (text): ${entries.length} distinct; top: ${top}`);
    }
  });

  lines.push('', 'Sample rows:');
  rows.slice(0, 8).forEach((r) => lines.push(fields.map((f) => r[f]).join(' | ')));
  return lines.join('\n').slice(0, 5000);
}

/** Policy analysis for a non-epidemic CSV, rendered into the simulator's content area. */
async function runCsvPolicyAnalysis(area, fileName, rows, fields) {
  const problemText = `Analyse the uploaded dataset "${fileName}" and recommend data-driven policies based on what the data shows (patterns, anomalies, risks and opportunities).`;
  area.innerHTML = `<div class="working"><div class="spinner"></div>Analysing ${esc(fileName)}. This usually takes 10 to 30 seconds.</div>`;
  try {
    const result = await requestAgentResult(problemText, summarizeCSV(rows, fields, fileName));
    renderAgentResult(result, problemText, { outputId: area.id, suffix: 'Sim', download: false });
  } catch (err) {
    const msg = err.message.replace('Select Generate AI report to try again.', 'Select Run analysis to try again.');
    area.innerHTML = `<div class="ai-error">${icon('alert')}<p>${esc(msg)}</p></div>`;
  }
}

/* ---------- prompt + parsing ---------- */
function buildAgentPrompt(problemText, dataset) {
  return `You are a policy analysis agent. A user has described a real-world problem. Research it conceptually using your general knowledge, then respond with ONLY a single JSON object (no markdown fences, no prose outside the JSON) in exactly this shape:

{
  "title": "3-5 word title for this analysis, e.g. Bengaluru Traffic Policy",
  "problem_summary": "2-3 sentence restatement of the problem, naming the place and the main effects",
  "key_considerations": ["short actionable consideration", "short actionable consideration", "short actionable consideration"],
  "recommended_direction": "1-2 sentence overall recommendation",
  "root_causes": ["short phrase", "short phrase", "short phrase"],
  "metrics": [
    {"label": "short metric name", "value": <number>, "unit": "e.g. %, years, USD"}
  ],
  "projection": {
    "chart_title": "what this chart shows",
    "x_label": "e.g. Year",
    "series": [
      {"period": "label for this point, e.g. Year 1", "baseline": <number>, "with_policy": <number>}
    ]
  },
  "policies": [
    {
      "title": "policy name",
      "body": "2-3 sentence description of the intervention",
      "priority": "HIGH" | "MEDIUM" | "LOW",
      "expected_impact": "short phrase, e.g. 'Reduces congestion 15-20%'"
    }
  ],
  "report": "A complete written report as plain text with clear paragraph breaks (put a blank line between sections; write each section heading on its own line). Cover: Executive Summary, Root Cause Analysis, Recommended Policies (ranked, with justification), Expected Outcomes, and Risks & Caveats. 400-600 words."
}

Provide exactly 3 key_considerations, 4-6 metrics, a projection with 5-8 points comparing a "baseline" (no intervention) trend against a "with_policy" trend, and 3-5 policies ranked by priority. All numbers must be plausible estimates for this specific problem, derived from reasoning about it, never placeholders.

${NO_QUESTIONS_RULE}
${dataset ? `
DATASET PROVIDED BY THE USER (base the analysis, metrics, projection and policies on this real data. Do not assume an epidemic, COVID or any topic the data does not support):
"""
${dataset}
"""
` : ''}
PROBLEM:
"""
${problemText}
"""`;
}

function extractJson(rawText) {
  let cleaned = (rawText || '').trim().replace(/^```json\s*|^```\s*|```$/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new SyntaxError('No JSON object in the reply');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

/** The model sometimes double-escapes newlines, so they show up as the text "\\n". Turn them into real breaks. */
function fixEscapes(text) {
  return String(text || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, ' ');
}

/** Fills gaps so the renderer never breaks on a partial reply. */
function normalizeResult(r, problemText) {
  const out = { ...r };
  out.title = out.title || shortTitle(problemText);
  out.problem_summary = out.problem_summary || '';
  out.root_causes = Array.isArray(out.root_causes) ? out.root_causes : [];
  out.metrics = Array.isArray(out.metrics) ? out.metrics : [];
  out.policies = Array.isArray(out.policies) ? out.policies : [];
  out.key_considerations = Array.isArray(out.key_considerations) && out.key_considerations.length
    ? out.key_considerations
    : out.policies.slice(0, 3).map((p) => p.title).filter(Boolean);
  out.recommended_direction = out.recommended_direction
    || (out.policies[0] ? `${out.policies[0].title}: ${out.policies[0].body}` : '');
  out.report = fixEscapes(out.report || '');
  out.problem_summary = fixEscapes(out.problem_summary);
  return out;
}

async function requestAgentResult(problemText, dataset) {
  const systemPrompt =
    'You are a policy analysis agent. Respond with ONLY a single valid JSON object, no markdown fences, no prose outside the JSON. ' +
    NO_QUESTIONS_RULE;

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const userContent = attempt === 0
      ? buildAgentPrompt(problemText, dataset)
      : buildAgentPrompt(problemText, dataset) + '\n\nYour previous reply was not valid JSON. Reply with the JSON object only, starting with "{".';
    // eslint-disable-next-line no-await-in-loop
    const answer = await callDify({ systemPrompt, userContent, userId: 'policymind-agent' });

    if (looksLikeClarification(answer)) { lastError = new Error('The model asked a question instead of answering.'); continue; }
    try { return normalizeResult(extractJson(answer), problemText); }
    catch (err) { lastError = err; }
  }
  if (lastError instanceof SyntaxError) {
    throw new Error("The agent's reply wasn't valid JSON. Select Generate AI report to try again.");
  }
  throw new Error(`${lastError ? lastError.message : 'No reply.'} Select Generate AI report to try again.`);
}

/* ---------- run ---------- */
function renderEmptyBrief() {
  document.getElementById('agentOutputArea').innerHTML = `
    <div class="empty-brief">
      <h3>Your research brief will appear here</h3>
      <p>Describe the challenge above, including the place, who is affected and the outcome you want, then generate the report.</p>
    </div>`;
}

function renderAgentError(message) {
  document.getElementById('agentOutputArea').innerHTML =
    `<div class="ai-error">${icon('alert')}<p>${esc(message)}</p></div>`;
}

async function runAgentMode() {
  const problemInput = document.getElementById('agentProblemInput');
  const runBtn       = document.getElementById('agentRunBtn');
  const outputArea   = document.getElementById('agentOutputArea');
  const problemText  = problemInput.value.trim();

  if (!problemText) {
    resetStages();
    renderAgentError('Describe a policy challenge first, for example: "How can Bengaluru reduce peak-hour traffic congestion over the next 5 years?"');
    problemInput.focus();
    return;
  }

  runBtn.disabled = true;
  runBtn.querySelector('span').textContent = 'Generating…';
  outputArea.innerHTML = `<div class="working"><div class="spinner"></div>Researching your challenge. This usually takes 10 to 30 seconds.</div>`;
  resetStages();

  const cancel = { stopped: false };
  const progress = startStageProgress(cancel);

  try {
    const result = await requestAgentResult(problemText);
    cancel.stopped = true;
    await progress;

    // Finish the remaining stages quickly so the pipeline reads as complete.
    for (const stage of STAGE_ORDER) {
      const el = document.querySelector(`.stage-card[data-stage="${stage}"]`);
      if (el.classList.contains('done')) continue;
      setStage(stage, 'active');
      // eslint-disable-next-line no-await-in-loop
      await delay(260);
      setStage(stage, 'done');
    }

    agentResult = result;
    renderAgentResult(result, problemText);
    saveHistoryEntry(problemText, 'complete', result);
  } catch (err) {
    cancel.stopped = true;
    resetStages();
    renderAgentError(err.message);
    saveHistoryEntry(problemText, 'incomplete', null);
  } finally {
    runBtn.disabled = false;
    runBtn.querySelector('span').textContent = 'Generate AI report';
  }
}

/* ---------- render ---------- */
function renderAgentResult(r, problemText, opts = {}) {
  const { outputId = 'agentOutputArea', suffix = '', download = true } = opts;
  const outputArea = document.getElementById(outputId);

  const metricsHtml = r.metrics.map((m) => `
    <div class="metric-card">
      <div class="label">${esc(m.label)}</div>
      <div class="value" style="color:var(--teal)">${esc(m.value)}${m.unit ? ` <small>${esc(m.unit)}</small>` : ''}</div>
    </div>`).join('');

  const priorityColor = { HIGH: '#ff6b6b', MEDIUM: '#f5b84b', LOW: '#20d9b8' };
  const policiesHtml = r.policies.map((p) => {
    const pr = String(p.priority || 'MEDIUM').toUpperCase();
    const c = priorityColor[pr] || priorityColor.MEDIUM;
    return `
    <div class="policy-card" data-priority="${esc(pr)}">
      <h4>${esc(p.title)}</h4>
      <p>${esc(p.body)}</p>
      <div class="policy-foot">
        <span class="policy-badge" style="background:${c}22;color:${c};border:1px solid ${c}55">${esc(pr.charAt(0) + pr.slice(1).toLowerCase())} priority</span>
        ${p.expected_impact ? `<span class="policy-impact">${esc(p.expected_impact)}</span>` : ''}
      </div>
    </div>`;
  }).join('');

  const considerations = r.key_considerations.map((c) => `<li>${esc(c)}</li>`).join('');
  const causes = r.root_causes.map((c) => `<li>${esc(c)}</li>`).join('');

  outputArea.innerHTML = `
    <article class="brief">
      <div class="brief-head">
        ${icon('file')}
        <h2>AI research brief</h2>
        <span class="pill ok">${icon('check')}Complete</span>
      </div>
      <div class="brief-body">
        <section class="brief-sec">
          <h3>Problem summary</h3>
          <p>${esc(r.problem_summary)}</p>
        </section>
        ${causes ? `<section class="brief-sec"><h3>Root causes</h3><ul>${causes}</ul></section>` : ''}
        <section class="brief-sec">
          <h3>Key considerations</h3>
          <ul>${considerations}</ul>
          ${r.recommended_direction ? `
          <div class="direction">
            ${icon('bulb')}
            <div><h4>Recommended direction</h4><p>${esc(r.recommended_direction)}</p></div>
          </div>` : ''}
        </section>
      </div>
    </article>

    ${metricsHtml ? `<div><div class="section-title">Key metrics</div><div class="metrics-grid">${metricsHtml}</div></div>` : ''}

    ${r.projection && Array.isArray(r.projection.series) ? `
    <div class="chart-card">
      <h3>${esc(r.projection.chart_title || 'Projected impact')}</h3>
      <div class="chart-wrap"><canvas id="agentChartCanvas${suffix}"></canvas></div>
    </div>` : ''}

    ${policiesHtml ? `<div><div class="section-title">Recommended policies</div><div class="policies-grid">${policiesHtml}</div></div>` : ''}

    <div class="report-block">
      <div class="report-block-head">
        <div class="section-title">Complete report</div>
        ${download ? `<button class="btn-ghost" id="agentDownloadBtn${suffix}">${icon('download')}<span>Download PDF</span></button>` : ''}
      </div>
      <div class="ai-report-text markdown-body">${marked.parse(r.report || '')}</div>
    </div>
  `;

  renderAgentChart(r.projection, `agentChartCanvas${suffix}`);
  const dlBtn = document.getElementById(`agentDownloadBtn${suffix}`);
  if (dlBtn) dlBtn.addEventListener('click', () => downloadAgentReportPDF(r, problemText, suffix));
}

function renderAgentChart(projection, canvasId = 'agentChartCanvas') {
  if (!projection || !Array.isArray(projection.series)) return;
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  if (agentCharts[canvasId]) agentCharts[canvasId].destroy();
  if (typeof applyChartDefaults === 'function') applyChartDefaults();

  agentCharts[canvasId] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: projection.series.map((p) => p.period),
      datasets: [
        { label: 'Baseline (no intervention)', data: projection.series.map((p) => p.baseline),
          borderColor: '#ff6b6b', backgroundColor: 'rgba(255,107,107,.10)', tension: 0.35, borderWidth: 2.5, pointRadius: 3 },
        { label: 'With recommended policy', data: projection.series.map((p) => p.with_policy),
          borderColor: '#20d9b8', backgroundColor: 'rgba(32,217,184,.12)', tension: 0.35, borderWidth: 2.5, pointRadius: 3, fill: true },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#c3cde6', usePointStyle: true, boxWidth: 8 } } },
      scales: {
        x: { ticks: { color: '#8d9bbd' }, grid: { color: '#1b2a4e' }, title: { display: !!projection.x_label, text: projection.x_label || '', color: '#8d9bbd' } },
        y: { ticks: { color: '#8d9bbd' }, grid: { color: '#1b2a4e' } },
      },
    },
  });
}

/* ---------- PDF ---------- */
async function downloadAgentReportPDF(r, problemText, suffix = '') {
  const btn = document.getElementById(`agentDownloadBtn${suffix}`);
  const label = btn.querySelector('span');
  const originalLabel = label.textContent;
  btn.disabled = true;
  label.textContent = 'Building PDF…';

  const chartImg = document.getElementById(`agentChartCanvas${suffix}`)?.toDataURL('image/png') || '';
  const now = new Date();
  const BLOCK_WIDTH = 794; // px, A4 width at 96dpi
  const H2 = 'font-size:14px;color:#0d9488;border-bottom:1px solid #e2e8f0;padding-bottom:6px;';

  // Each entry is rasterised on its own and page breaks only happen between
  // blocks, so cards and paragraphs are never cut in half.
  const blocks = [];

  blocks.push(`
    <div style="border-bottom:3px solid #0d9488;padding-bottom:16px;">
      <div style="font-size:11px;letter-spacing:0.15em;color:#0d9488;font-weight:bold;">POLICYMIND</div>
      <h1 style="font-size:26px;margin:8px 0 4px;">${esc(r.title || 'AI policy report')}</h1>
      <div style="font-size:12px;color:#64748b;">Generated ${esc(now.toLocaleString())}</div>
    </div>`);

  blocks.push(`<h2 style="${H2}">Policy challenge</h2><p style="font-size:13px;line-height:1.6;margin-top:8px;">${esc(problemText)}</p>`);
  blocks.push(`<h2 style="${H2}">Problem summary</h2><p style="font-size:13px;line-height:1.6;margin-top:8px;">${esc(r.problem_summary)}</p>`);

  if (r.key_considerations.length) {
    blocks.push(`<h2 style="${H2}">Key considerations</h2><ul style="font-size:13px;line-height:1.8;margin:8px 0 0 20px;">${r.key_considerations.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`);
  }
  if (r.recommended_direction) {
    blocks.push(`<div style="border-left:4px solid #6d5df0;background:#f3f1ff;border-radius:6px;padding:12px 16px;"><div style="font-size:11px;color:#6d5df0;font-weight:bold;margin-bottom:3px;">Recommended direction</div><div style="font-size:13px;line-height:1.6;">${esc(r.recommended_direction)}</div></div>`);
  }
  if (r.root_causes.length) {
    blocks.push(`<h2 style="${H2}">Root causes</h2><ul style="font-size:13px;line-height:1.8;margin:8px 0 0 20px;">${r.root_causes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`);
  }
  if (r.metrics.length) {
    blocks.push(`
    <h2 style="${H2}">Key metrics</h2>
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;">
      ${r.metrics.map((m) => `
        <div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;min-width:140px;">
          <div style="font-size:10px;color:#64748b;">${esc(m.label)}</div>
          <div style="font-size:18px;font-weight:bold;color:#0d9488;">${esc(m.value)}${m.unit ? ` <span style="font-size:11px;color:#64748b;">${esc(m.unit)}</span>` : ''}</div>
        </div>`).join('')}
    </div>`);
  }
  if (chartImg) {
    blocks.push(`<h2 style="${H2}">${esc(r.projection?.chart_title || 'Projected impact')}</h2><img src="${chartImg}" style="max-width:100%;border:1px solid #e2e8f0;border-radius:8px;margin-top:8px;display:block;background:#0d1630;"/>`);
  }
  if (r.policies.length) {
    blocks.push(`<h2 style="${H2}">Recommended policies</h2>`);
    r.policies.forEach((p) => {
      blocks.push(`
      <div style="border-left:4px solid #0d9488;background:#f8fafc;border-radius:6px;padding:14px 18px;">
        <div style="font-size:10px;color:#64748b;margin-bottom:3px;">${esc(String(p.priority || 'MEDIUM').toLowerCase())} priority</div>
        <div style="font-size:14px;font-weight:bold;margin-bottom:4px;">${esc(p.title)}</div>
        <div style="font-size:12px;color:#334155;line-height:1.6;">${esc(p.body)}</div>
        ${p.expected_impact ? `<div style="font-size:11px;color:#64748b;margin-top:6px;">Expected impact: ${esc(p.expected_impact)}</div>` : ''}
      </div>`);
    });
  }

  const reportContainer = document.createElement('div');
  reportContainer.innerHTML = marked.parse(r.report || '');
  const reportElements = Array.from(reportContainer.children).length ? Array.from(reportContainer.children) : [reportContainer];
  blocks.push(`<h2 style="${H2}">Complete report</h2>`);
  reportElements.forEach((el) => {
    blocks.push(`<div style="font-size:12.5px;line-height:1.7;background:#f8fafc;border-radius:8px;padding:14px 16px;">${el.outerHTML}</div>`);
  });

  blocks.push(`
    <div style="padding-top:14px;border-top:1px solid #e2e8f0;font-size:10px;color:#94a3b8;display:flex;justify-content:space-between;">
      <span>PolicyMind</span><span>${esc(now.toLocaleDateString())}</span>
    </div>`);

  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${BLOCK_WIDTH}px;background:#ffffff;color:#0f172a;padding:0 4px;font-family:Arial,Helvetica,sans-serif;`;
  document.body.appendChild(host);

  try {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 12, marginTop = 14, marginBottom = 14, gapMM = 4;
    const contentWidth = pageWidth - marginX * 2;
    const usableHeight = pageHeight - marginTop - marginBottom;

    let cursorY = marginTop;
    let isFirstBlock = true;

    for (const blockHtml of blocks) {
      host.innerHTML = blockHtml;
      // eslint-disable-next-line no-await-in-loop
      const canvas = await html2canvas(host, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const imgHeightMM = (canvas.height * contentWidth) / canvas.width;
      const imgData = canvas.toDataURL('image/png');

      if (!isFirstBlock && cursorY + imgHeightMM > pageHeight - marginBottom) {
        pdf.addPage();
        cursorY = marginTop;
      }
      isFirstBlock = false;

      if (imgHeightMM > usableHeight) {
        // A single block taller than one page (a very long paragraph): slice it.
        if (cursorY !== marginTop) { pdf.addPage(); cursorY = marginTop; }
        let renderedMM = 0;
        while (renderedMM < imgHeightMM) {
          pdf.addImage(imgData, 'PNG', marginX, cursorY - renderedMM, contentWidth, imgHeightMM);
          renderedMM += usableHeight;
          if (renderedMM < imgHeightMM) { pdf.addPage(); cursorY = marginTop; }
        }
        cursorY = marginTop + (imgHeightMM - (renderedMM - usableHeight)) + gapMM;
        if (cursorY > pageHeight - marginBottom) { pdf.addPage(); cursorY = marginTop; }
      } else {
        pdf.addImage(imgData, 'PNG', marginX, cursorY, contentWidth, imgHeightMM);
        cursorY += imgHeightMM + gapMM;
      }
    }

    pdf.save(`policymind-report-${now.getTime()}.pdf`);
  } catch (err) {
    alert(`Could not generate the PDF: ${err.message}`);
  } finally {
    document.body.removeChild(host);
    btn.disabled = false;
    label.textContent = originalLabel;
  }
}
