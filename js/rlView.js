/* =============================================
   js/rlView.js  —  "RL Policy Comparison" tab
   Trains PPO + DQN in the browser, compares with rule-based policies.
   ============================================= */
const rlCharts = {};
let rlLastRows = null;

const RL_COLORS = {
  'No intervention': '#8d9bbd', 'Rule-based (standard)': '#f5b84b', 'Rule-based (tuned)': '#ff6b6b',
  'DQN': '#3b9cff', 'PPO': '#20d9b8',
};

function rlEl(id) { return document.getElementById(id); }

function initRL() {
  const sync = (id, out, fmt) => { const el = rlEl(id); el.addEventListener('input', () => { rlEl(out).textContent = fmt(el.value); }); };
  sync('rlBeta', 'rlBetaV', (v) => (+v).toFixed(2));
  sync('rlGamma', 'rlGammaV', (v) => (+v).toFixed(2));
  sync('rlSigma', 'rlSigmaV', (v) => (+v).toFixed(2));
  rlEl('rlRunBtn').addEventListener('click', runRLComparison);
  rlEl('rlCsvBtn').addEventListener('click', downloadRLCsv);
}

/** Runs a generator in small time slices so the page stays responsive. */
function runSliced(gen, onProgress) {
  return new Promise((resolve) => {
    const tick = () => {
      const t0 = performance.now();
      let r;
      while (performance.now() - t0 < 25) {
        r = gen.next();
        if (r.done) { resolve(r.value); return; }
        onProgress(r.value);
      }
      setTimeout(tick, 0);
    };
    tick();
  });
}

async function runRLComparison() {
  const btn = rlEl('rlRunBtn');
  btn.disabled = true;
  const p = { beta: +rlEl('rlBeta').value, gamma: +rlEl('rlGamma').value, sigma: +rlEl('rlSigma').value };
  const seed = parseInt(rlEl('rlSeed').value, 10) || 42;
  const eps = parseInt(rlEl('rlEpisodes').value, 10), iters = parseInt(rlEl('rlIters').value, 10);
  const status = rlEl('rlStatus'), bar = rlEl('rlBar');
  rlEl('rlResults').hidden = true;
  const setProg = (label, f) => { status.textContent = label; bar.style.width = `${Math.round(f * 100)}%`; };

  try {
    setProg('Training DQN…', 0);
    const dqn = await runSliced(RL.trainDQN(p, { episodes: eps, seed }), (r) => setProg(`Training DQN… episode ${r.done}/${r.total}`, (r.done / r.total) * 0.5));
    setProg('Training PPO…', 0.5);
    const ppo = await runSliced(RL.trainPPO(p, { iterations: iters, seed }), (r) => setProg(`Training PPO… iteration ${r.done}/${r.total}`, 0.5 + (r.done / r.total) * 0.45));
    setProg('Tuning rule-based baseline and evaluating…', 0.96);
    await new Promise((r) => setTimeout(r, 20));
    const tuned = RL.tuneRule(p);
    const res = RL.evaluate({
      'No intervention': RL.noIntervention,
      'Rule-based (standard)': RL.STANDARD_RULE,
      'Rule-based (tuned)': tuned.policy,
      'DQN': dqn.policy,
      'PPO': ppo.policy,
    }, p, 40);
    rlLastRows = res.rows;
    renderRLResults(res, { dqn, ppo, tuned, p });
    setProg('Done — 40 evaluation scenarios (β from 70% to 130% of the chosen value).', 1);
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
  } finally {
    btn.disabled = false;
  }
}

function renderRLResults(res, ctx) {
  rlEl('rlResults').hidden = false;
  const rows = res.rows, byName = Object.fromEntries(rows.map((r) => [r.name, r]));
  const contenders = rows.filter((r) => r.name !== 'No intervention');
  const best = contenders.reduce((a, b) => (b.cost < a.cost ? b : a));
  const tuned = byName['Rule-based (tuned)'];

  rlEl('rlCards').innerHTML = [
    ['Best policy', best.name, `mean cost ${best.cost.toFixed(1)} (lower is better)`],
    ['PPO vs tuned rules', `${byName.PPO.gainVsRule >= 0 ? '−' : '+'}${Math.abs(byName.PPO.gainVsRule).toFixed(1)}% cost`, `PPO wins ${byName.PPO.winRate.toFixed(0)}% of scenarios`],
    ['DQN vs tuned rules', `${byName.DQN.gainVsRule >= 0 ? '−' : '+'}${Math.abs(byName.DQN.gainVsRule).toFixed(1)}% cost`, `DQN wins ${byName.DQN.winRate.toFixed(0)}% of scenarios`],
    ['Tuned rule thresholds', ctx.tuned.thresholds.map((t) => `${(t * 100).toFixed(1)}%`).join(' / '), 'infected share → Mild / Moderate / Strict'],
  ].map(([l, v, s]) => `<div class="metric-card"><div class="label">${l}</div><div class="value" style="font-size:1.25rem">${v}</div><div class="sub">${s}</div></div>`).join('');

  const th = ['Policy', 'Total cost (mean ± sd)', 'Health cost', 'Restriction cost', 'Overload penalty', 'Peak infected %', 'Attack rate %', 'Overload days', 'Win-rate vs tuned rules'];
  rlEl('rlTable').innerHTML = `<table class="rl-table"><thead><tr>${th.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `
    <tr class="${r.name === best.name ? 'best' : ''}"><td><span class="rl-dot" style="background:${RL_COLORS[r.name]}"></span>${r.name}</td>
    <td><b>${r.cost.toFixed(1)}</b> ± ${r.costStd.toFixed(1)}</td><td>${r.health.toFixed(1)}</td><td>${r.econ.toFixed(1)}</td><td>${r.pen.toFixed(1)}</td>
    <td>${r.peak.toFixed(2)}</td><td>${r.attack.toFixed(1)}</td><td>${r.overDays.toFixed(1)}</td>
    <td>${r.name === 'Rule-based (tuned)' ? '—' : r.winRate.toFixed(0) + '%'}</td></tr>`).join('')}</tbody></table>`;

  const sorted = [...contenders].sort((a, b) => a.cost - b.cost);
  rlEl('rlSummary').textContent =
    `Ranking by mean cost across ${res.K} scenarios: ${sorted.map((r, i) => `${i + 1}. ${r.name} (${r.cost.toFixed(1)})`).join('  ·  ')}. ` +
    `Cost = 100 × share of population newly infected + restriction cost + hospital-overload penalty. ` +
    `Results come from a simulated SEIR environment, not real-world data, and from a single training seed; change the seed to check stability.`;

  applyChartDefaults();
  Object.values(rlCharts).forEach((c) => { try { c.destroy(); } catch (_) {} });
  const names = rows.map((r) => r.name), colors = names.map((n) => RL_COLORS[n]);

  rlCharts.cost = new Chart(rlEl('rlCostChart'), {
    type: 'bar',
    data: { labels: names, datasets: [{ label: 'Mean total cost', data: rows.map((r) => +r.cost.toFixed(2)), backgroundColor: colors }] },
    options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false } },
      scales: { x: axisStyle({ maxRotation: 0 }), y: axisStyle({}) } },
  });

  const labels = Array.from({ length: RL.STEPS + 1 }, (_, i) => i * RL.DT);
  rlCharts.traj = new Chart(rlEl('rlTrajChart'), {
    type: 'line',
    data: { labels, datasets: rows.map((r) => ({ label: r.name, data: r.trace.I.map((v) => +(v * 100).toFixed(3)), borderColor: RL_COLORS[r.name], backgroundColor: RL_COLORS[r.name], pointRadius: 0, borderWidth: 2, tension: 0.25 })) },
    options: { ...baseLineOpts(LEGEND), scales: { x: axisStyle({ maxTicksLimit: 8 }), y: { ...axisStyle({}), title: { display: true, text: 'Infected (% of population)', color: '#8d9bbd' } } } },
  });

  rlCharts.act = new Chart(rlEl('rlActChart'), {
    type: 'line',
    data: { labels: labels.slice(0, -1), datasets: rows.filter((r) => r.name !== 'No intervention').map((r) => ({ label: r.name, data: r.trace.action, borderColor: RL_COLORS[r.name], backgroundColor: RL_COLORS[r.name], stepped: true, pointRadius: 0, borderWidth: 2 })) },
    options: { ...baseLineOpts(LEGEND), scales: { x: axisStyle({ maxTicksLimit: 8 }), y: { ...axisStyle({ callback: (v) => RL.ACTIONS[v]?.name ?? '' }), min: 0, max: 3 } } },
  });

  const smooth = (a, w = 20) => a.map((_, i) => { const s = a.slice(Math.max(0, i - w + 1), i + 1); return s.reduce((x, y) => x + y, 0) / s.length; });
  const n = Math.min(ctx.dqn.curve.length, ctx.ppo.curve.length), skip = Math.max(1, Math.floor(n / 80));
  const thin = (a) => a.slice(0, n).filter((_, i) => i % skip === 0);
  rlCharts.learn = new Chart(rlEl('rlLearnChart'), {
    type: 'line',
    data: { labels: thin(Array.from({ length: n }, (_, i) => i + 1)),
      datasets: [
        { label: 'DQN', data: thin(smooth(ctx.dqn.curve)), borderColor: RL_COLORS.DQN, pointRadius: 0, borderWidth: 2 },
        { label: 'PPO', data: thin(smooth(ctx.ppo.curve)), borderColor: RL_COLORS.PPO, pointRadius: 0, borderWidth: 2 },
        { label: 'Tuned rules (eval)', data: thin(Array.from({ length: n }, () => tuned.cost)), borderColor: RL_COLORS['Rule-based (tuned)'], borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5 },
      ] },
    options: { ...baseLineOpts(LEGEND), scales: { x: { ...axisStyle({ maxTicksLimit: 8 }), title: { display: true, text: 'Training episode', color: '#8d9bbd' } }, y: { ...axisStyle({}), title: { display: true, text: 'Episode cost (20-ep moving avg)', color: '#8d9bbd' } } } },
  });
}

function downloadRLCsv() {
  if (!rlLastRows) return;
  const head = ['policy', 'mean_cost', 'cost_sd', 'health_cost', 'restriction_cost', 'overload_penalty', 'peak_infected_pct', 'attack_rate_pct', 'overload_days', 'win_rate_vs_tuned_rules_pct', 'mean_gain_vs_tuned_rules_pct'];
  const lines = rlLastRows.map((r) => [r.name, r.cost, r.costStd, r.health, r.econ, r.pen, r.peak, r.attack, r.overDays, r.winRate, r.gainVsRule].map((v) => (typeof v === 'number' ? v.toFixed(3) : `"${v}"`)).join(','));
  const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'rl_policy_comparison.csv'; a.click();
  URL.revokeObjectURL(a.href);
}

document.addEventListener('DOMContentLoaded', initRL);
