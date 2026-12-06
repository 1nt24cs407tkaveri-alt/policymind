
/* =============================================
   js/app.js  —  Main controller
   ============================================= */

let csvData      = null;
let csvFields    = [];
let csvName      = '';
let activeModel  = 'seir';
let lastResult   = null;
let lastPolicies = null;
let lastAIReport = null;

const VIEWS = {
  agent:    'agentModePanel',
  sim:      'simModePanel',
  rl:       'rlPanel',
  reports:  'reportsPanel',
  settings: 'settingsPanel',
  help:     'helpPanel',
};

document.addEventListener('DOMContentLoaded', () => {
  initClock();
  initNavigation();
  initUpload();
  initModelButtons();
  initSliders();
  initAgentInput();

  document.getElementById('runBtn').addEventListener('click', runAnalysis);
  document.getElementById('agentRunBtn').addEventListener('click', runAgentMode);

  document.getElementById('clearHistoryBtn').addEventListener('click', () => {
    if (confirm('Delete all saved analyses from this browser?')) clearHistory();
  });

  resetStages();
  renderEmptyBrief();
  renderHistory();
});

/* ---- CLOCK + CONNECTION STATUS ---- */
function initClock() {
  const ts = document.getElementById('ts');

  const tick = () => {
    const d = new Date();
    const date = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const time = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit'
    });

    if (ts) {
      ts.textContent = `${date}  ${time}`;
      ts.dateTime = d.toISOString();
    }
  };

  tick();
  setInterval(tick, 15000);

  const status = document.getElementById('sysStatus');
  const text = document.getElementById('sysStatusText');

  const sync = () => {
    const online = navigator.onLine;

    if (status) status.classList.toggle('offline', !online);
    if (text) text.textContent = online ? 'System Online' : 'Offline';
  };

  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
}

/* ---- NAVIGATION (top tabs + left nav share one router) ---- */
function showView(name) {
  Object.entries(VIEWS).forEach(([key, id]) => {
    const panel = document.getElementById(id);
    if (panel) panel.hidden = key !== name;
  });

  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === name);
  });

  const tabAgent = document.getElementById('tabAgent');
  const tabSim = document.getElementById('tabSim');
  const tabRL = document.getElementById('tabRL');

  if (tabAgent) {
    tabAgent.classList.toggle('active', name === 'agent');
    tabAgent.setAttribute('aria-selected', String(name === 'agent'));
  }

  if (tabSim) {
    tabSim.classList.toggle('active', name === 'sim');
    tabSim.setAttribute('aria-selected', String(name === 'sim'));
  }

  if (tabRL) {
    tabRL.classList.toggle('active', name === 'rl');
    tabRL.setAttribute('aria-selected', String(name === 'rl'));
  }

  if (name === 'reports') renderHistory();

  window.scrollTo({ top: 0 });
}

function initNavigation() {
  const tabAgent = document.getElementById('tabAgent');
  const tabSim = document.getElementById('tabSim');
  const tabRL = document.getElementById('tabRL');
  const viewAllBtn = document.getElementById('viewAllBtn');

  if (tabAgent) {
    tabAgent.addEventListener('click', () => showView('agent'));
  }

  if (tabSim) {
    tabSim.addEventListener('click', () => showView('sim'));
  }

  if (tabRL) {
    tabRL.addEventListener('click', () => showView('rl'));
  }

  document.querySelectorAll('.nav-item').forEach((b) => {
    b.addEventListener('click', () => showView(b.dataset.view));
  });

  if (viewAllBtn) {
    viewAllBtn.addEventListener('click', () => showView('reports'));
  }
}

/* ---- AGENT INPUT ---- */
function initAgentInput() {
  const input = document.getElementById('agentProblemInput');
  const count = document.getElementById('charCount');

  if (!input || !count) return;

  input.addEventListener('input', () => {
    count.textContent = input.value.length;
  });

  // Ctrl/Cmd + Enter submits
  input.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      runAgentMode();
    }
  });
}

/* ---- SIMULATOR AI REPORT ---- */
async function runAIAgent() {
  if (!lastResult || !lastPolicies) return;

  const promptBox = document.getElementById('aiPrompt');
  const outputBox = document.getElementById('aiOutput');
  const btn = document.getElementById('aiRunBtn');

  if (!promptBox || !outputBox || !btn) return;

  const label = btn.querySelector('span');

  btn.disabled = true;
  if (label) label.textContent = 'Generating…';

  outputBox.innerHTML = `
    <div class="loader">
      <div class="spinner"></div>
      Writing the report…
    </div>
  `;

  try {
    const report = await generateAIReport(
      lastResult,
      lastPolicies,
      promptBox.value
    );

    lastAIReport = report;

    outputBox.innerHTML = `
      <div class="ai-report-text markdown-body">
        ${marked.parse(report)}
      </div>
    `;
  } catch (err) {
    outputBox.innerHTML = `
      <div class="ai-error">
        ${icon('alert')}
        <p>${esc(err.message)}</p>
      </div>
    `;
  } finally {
    btn.disabled = false;
    if (label) label.textContent = 'Generate AI report';
  }
}

/* ---- UPLOAD ---- */
function initUpload() {
  const input = document.getElementById('csvInput');
  const dropzone = document.getElementById('dropzone');

  if (!input || !dropzone) return;

  dropzone.addEventListener('click', () => input.click());

  input.addEventListener('change', (e) => {
    if (e.target.files[0]) loadCSV(e.target.files[0]);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');

    const f = e.dataTransfer.files[0];

    if (f && f.name.toLowerCase().endsWith('.csv')) {
      loadCSV(f);
    }
  });
}

function loadCSV(file) {
  document.getElementById('fileName').textContent = file.name;
  document.getElementById('fileInfo').textContent = 'Parsing…';

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,

    complete(r) {
      csvData = r.data;
      csvFields = r.meta.fields || [];
      csvName = file.name;

      document.getElementById('fileInfo').textContent =
        `${r.data.length} rows × ${csvFields.length} cols`;
    },

    error(e) {
      document.getElementById('fileInfo').textContent =
        'Error: ' + e.message;
    }
  });
}

/* ---- MODEL SELECTION ---- */
function initModelButtons() {
  document.querySelectorAll('.model-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.model-btn').forEach((b) => {
        b.classList.remove('active');
      });

      btn.classList.add('active');
      activeModel = btn.dataset.model;
    });
  });
}

/* ---- SLIDERS ---- */
function initSliders() {
  [
    ['beta', 'betaV', 2],
    ['gamma', 'gammaV', 2],
    ['sigma', 'sigmaV', 2],
    ['days', 'daysV', 0]
  ].forEach(([id, valId, dec]) => {
    const el = document.getElementById(id);
    const out = document.getElementById(valId);

    if (!el || !out) return;

    el.addEventListener('input', () => {
      out.textContent = dec > 0
        ? parseFloat(el.value).toFixed(dec)
        : el.value;
    });
  });
}

/* ---- RUN ANALYSIS ---- */

/** True when the CSV looks like epidemic data (cases, deaths, recovered ...). */
function isEpidemicCSV(fields) {
  const hits = fields.filter((f) =>
    /^(cases?|new_cases|deaths?|recovered|recoveries|infected|infections?|susceptible|exposed|hospitali[sz]ed|vaccination_rate)$/i.test(f.trim())
  );

  return hits.length >= 2;
}

function runAnalysis() {
  const area = document.getElementById('contentArea');

  if (!area) return;

  // Any other CSV (e.g. transactions): analyse the data itself instead of running an epidemic model.
  if (csvData && !isEpidemicCSV(csvFields)) {
    runCsvPolicyAnalysis(area, csvName, csvData, csvFields);
    return;
  }

  area.innerHTML = `
    <div class="working">
      <div class="spinner"></div>
      Running the ${activeModel.toUpperCase()} model…
    </div>
  `;

  setTimeout(() => {
    const beta = parseFloat(document.getElementById('beta').value);
    const gamma = parseFloat(document.getElementById('gamma').value);
    const sigma = parseFloat(document.getElementById('sigma').value);
    const days = parseInt(document.getElementById('days').value, 10);
    const N = csvData ? csvData.length * 100 : 1_000_000;

    let result;

    switch (activeModel) {
      case 'seir':
        result = runSEIR(N, beta, gamma, sigma, days);
        break;

      case 'sir':
        result = runSIR(N, beta, gamma, days);
        break;

      case 'llm':
        result = runLLM(N, beta, gamma, sigma, days);
        break;

      case 'agent':
        result = runAgent(N, beta, gamma, days);
        break;

      default:
        result = runSEIR(N, beta, gamma, sigma, days);
    }

    lastResult = result;
    lastPolicies = getPolicies(result);

    renderDashboard(area, result, lastPolicies);
  }, 400);
}

/* ---- RENDER SIMULATION RESULTS ---- */
function renderDashboard(area, r, policies) {
  const pct = (v) => ((v / r.N) * 100).toFixed(1);

  const modelColors = {
    'SEIR': '#20d9b8',
    'LLM-Guided SEIR': '#9d8cff',
    'SIR': '#f5b84b',
    'Agent-Based': '#ff6b6b'
  };

  const mc = modelColors[r.model] || '#20d9b8';
  const R0 = parseFloat(r.R0);

  area.innerHTML = `
    <div class="status-bar">
      <span class="status-dot"></span>
      <span class="model-name">${esc(r.model)}</span>
      <span class="sep">|</span>
      <span>
        N = ${r.N.toLocaleString()} · ${r.ts.length} days · R₀ = ${r.R0}
      </span>
      ${csvData ? `<span class="sep">|</span><span>${csvData.length} rows loaded</span>` : ''}
    </div>

    <div class="metrics-grid">
      <div class="metric-card">
        <div class="label">Peak infections</div>
        <div class="value" style="color:${mc}">
          ${r.peakI.toLocaleString()}
        </div>
        <div class="sub">
          Day ${r.peakDay} · ${pct(r.peakI)}% of population
        </div>
      </div>

      <div class="metric-card">
        <div class="label">Basic reproduction number (R₀)</div>
        <div class="value" style="color:${R0 > 2 ? '#ff6b6b' : '#f5b84b'}">
          ${r.R0}
        </div>
        <div class="sub">
          ${R0 > 2.5 ? 'High risk' : 'Moderate risk'}
        </div>
      </div>

      <div class="metric-card">
        <div class="label">Total affected</div>
        <div class="value" style="color:#9d8cff">
          ${r.finalR.toLocaleString()}
        </div>
        <div class="sub">
          ${pct(r.finalR)}% final attack rate
        </div>
      </div>

      <div class="metric-card">
        <div class="label">Susceptible remaining</div>
        <div class="value" style="color:#8d9bbd">
          ${r.ss[r.ss.length - 1].toLocaleString()}
        </div>
        <div class="sub">
          ${pct(r.ss[r.ss.length - 1])}% of population
        </div>
      </div>
    </div>

    <div>
      <div class="section-title">Epidemic curves and dynamics</div>

      <div class="charts-grid">
        <div class="chart-card">
          <h3>Compartment trajectories</h3>
          <div class="chart-wrap"><canvas id="c1"></canvas></div>
        </div>

        <div class="chart-card">
          <h3>Effective reproduction number (Rₜ)</h3>
          <div class="chart-wrap"><canvas id="c2"></canvas></div>
        </div>

        <div class="chart-card">
          <h3>Daily new infections</h3>
          <div class="chart-wrap"><canvas id="c3"></canvas></div>
        </div>

        <div class="chart-card">
          <h3>Population distribution over time</h3>
          <div class="chart-wrap"><canvas id="c4"></canvas></div>
        </div>
      </div>
    </div>

    <div>
      <div class="section-title">Policy recommendations</div>
      <div class="policies-grid">
        ${renderPolicies(policies)}
      </div>
    </div>

    ${renderLLMBlock(r)}

    <div class="ai-agent-block">
      <div class="section-title">AI report</div>

      <p class="hint">
        The simulation results above are always sent with your request.
        Add a focus below if you want one, for example
        "prioritise schools and hospitals".
      </p>

      <textarea
        id="aiPrompt"
        rows="3"
        placeholder="Optional: add a focus for the report"
      ></textarea>

      <button class="btn-primary" id="aiRunBtn" style="margin-top:12px">
        ${icon('sparkle')}
        <span>Generate AI report</span>
      </button>

      <div id="aiOutput" style="margin-top:14px"></div>
    </div>
  `;

  renderCharts(r);
  lastAIReport = null;

  document.getElementById('aiRunBtn')
    .addEventListener('click', runAIAgent);
}
