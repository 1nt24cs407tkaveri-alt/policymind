/* =============================================
   js/rl.js  —  PPO vs DQN vs rule-based policies
   =============================================
   Self-contained RL engine (no libraries, no DOM). Trains DQN and PPO on an
   epidemic-control environment, then evaluates them against rule-based
   policies on the SAME fixed set of scenarios.

   Environment: SEIR model, one decision every 5 days over 150 days.
   Actions    : 0 None · 1 Mild · 2 Moderate · 3 Strict  (scale β by 1 / .75 / .5 / .3)
   Cost       : 100 × new infections (fraction of pop.) + restriction cost
                + hospital-overload penalty (infected > 5% of population)
   Lower cost is better.
*/
const RL = (() => {
  const ACTIONS = [
    { name: 'None',     mult: 1.0,  cost: 0 },
    { name: 'Mild',     mult: 0.75, cost: 0.25 },
    { name: 'Moderate', mult: 0.5,  cost: 0.6 },
    { name: 'Strict',   mult: 0.3,  cost: 1.2 },
  ];
  const DT = 5, HORIZON = 150, STEPS = HORIZON / DT, CAP = 0.05, REW_SCALE = 0.1;
  const OBS_DIM = 6, N_ACT = ACTIONS.length;

  function makeRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Environment ---------- */
  class Env {
    constructor(p) { this.beta = p.beta; this.gamma = p.gamma; this.sigma = p.sigma; }
    reset() {
      this.S = 0.999; this.E = 0.0005; this.I = 0.0005; this.R = 0;
      this.t = 0; this.last = 0;
      return this.obs();
    }
    obs() {
      return [this.S, Math.min(this.E * 5, 1.5), Math.min(this.I * 5, 1.5), this.R, this.last / 3, this.t / STEPS];
    }
    step(a) {
      const b = this.beta * ACTIONS[a].mult;
      let newInf = 0, overDays = 0, pen = 0, peak = 0;
      for (let d = 0; d < DT; d++) {
        const inf = b * this.S * this.I, prog = this.sigma * this.E, rec = this.gamma * this.I;
        this.S -= inf; this.E += inf - prog; this.I += prog - rec; this.R += rec;
        newInf += inf;
        if (this.I > CAP) { overDays++; pen += 0.4 + 20 * (this.I - CAP); }
        peak = Math.max(peak, this.I);
      }
      const health = 100 * newInf, econ = ACTIONS[a].cost, cost = health + econ + pen;
      this.t++; this.last = a;
      return { obs: this.obs(), reward: -cost * REW_SCALE, done: this.t >= STEPS,
               info: { health, econ, pen, cost, overDays, peak, I: this.I } };
    }
  }

  /* ---------- Tiny MLP with Adam ---------- */
  class MLP {
    constructor(sizes, rng) {
      this.sizes = sizes; this.W = []; this.b = []; this.gW = []; this.gb = [];
      this.mW = []; this.vW = []; this.mb = []; this.vb = []; this.t = 0;
      for (let l = 0; l < sizes.length - 1; l++) {
        const i = sizes[l], o = sizes[l + 1], lim = Math.sqrt(6 / (i + o));
        const w = new Float64Array(i * o);
        for (let k = 0; k < w.length; k++) w[k] = (rng() * 2 - 1) * lim;
        this.W.push(w); this.b.push(new Float64Array(o));
        this.gW.push(new Float64Array(i * o)); this.gb.push(new Float64Array(o));
        this.mW.push(new Float64Array(i * o)); this.vW.push(new Float64Array(i * o));
        this.mb.push(new Float64Array(o)); this.vb.push(new Float64Array(o));
      }
    }
    forward(x) {
      this.a = [x]; let h = x;
      const L = this.W.length;
      for (let l = 0; l < L; l++) {
        const i = this.sizes[l], o = this.sizes[l + 1], W = this.W[l], b = this.b[l];
        const out = new Float64Array(o);
        for (let j = 0; j < o; j++) {
          let s = b[j];
          for (let k = 0; k < i; k++) s += W[j * i + k] * h[k];
          out[j] = l < L - 1 ? Math.tanh(s) : s;
        }
        this.a.push(out); h = out;
      }
      return h;
    }
    zeroGrad() { for (let l = 0; l < this.W.length; l++) { this.gW[l].fill(0); this.gb[l].fill(0); } }
    backward(dout) {
      let d = Float64Array.from(dout);
      const L = this.W.length;
      for (let l = L - 1; l >= 0; l--) {
        const i = this.sizes[l], o = this.sizes[l + 1], W = this.W[l], hin = this.a[l], hout = this.a[l + 1];
        const dz = new Float64Array(o);
        for (let j = 0; j < o; j++) dz[j] = l < L - 1 ? d[j] * (1 - hout[j] * hout[j]) : d[j];
        const nd = new Float64Array(i);
        for (let j = 0; j < o; j++) {
          this.gb[l][j] += dz[j];
          for (let k = 0; k < i; k++) { this.gW[l][j * i + k] += dz[j] * hin[k]; nd[k] += W[j * i + k] * dz[j]; }
        }
        d = nd;
      }
    }
    adam(lr, scale = 1, clip = 1.0) {
      let norm = 0;
      for (let l = 0; l < this.W.length; l++) {
        for (const g of this.gW[l]) norm += (g * scale) ** 2;
        for (const g of this.gb[l]) norm += (g * scale) ** 2;
      }
      norm = Math.sqrt(norm);
      const c = norm > clip ? clip / norm : 1, B1 = 0.9, B2 = 0.999;
      this.t++;
      const c1 = 1 - B1 ** this.t, c2 = 1 - B2 ** this.t;
      const upd = (p, g, m, v) => {
        for (let k = 0; k < p.length; k++) {
          const gg = g[k] * scale * c;
          m[k] = B1 * m[k] + (1 - B1) * gg; v[k] = B2 * v[k] + (1 - B2) * gg * gg;
          p[k] -= lr * (m[k] / c1) / (Math.sqrt(v[k] / c2) + 1e-8);
        }
      };
      for (let l = 0; l < this.W.length; l++) {
        upd(this.W[l], this.gW[l], this.mW[l], this.vW[l]);
        upd(this.b[l], this.gb[l], this.mb[l], this.vb[l]);
      }
    }
    copyFrom(o) { for (let l = 0; l < this.W.length; l++) { this.W[l].set(o.W[l]); this.b[l].set(o.b[l]); } }
  }

  const argmax = (v) => { let m = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[m]) m = i; return m; };
  function softmax(z) {
    let mx = -Infinity; for (const x of z) mx = Math.max(mx, x);
    const e = Array.from(z, (x) => Math.exp(x - mx)), s = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / s);
  }
  const trainBeta = (p, rng) => p.beta * (0.6 + 0.8 * rng()); // domain randomisation

  /* ---------- DQN ---------- */
  function* trainDQN(p, o = {}) {
    const episodes = o.episodes || 600, rng = makeRng((o.seed || 42) + 1);
    const gamma = 0.97, lr = 1e-3, batch = 32, bufMax = 8000;
    const q = new MLP([OBS_DIM, 32, 32, N_ACT], rng), tgt = new MLP([OBS_DIM, 32, 32, N_ACT], rng);
    tgt.copyFrom(q);
    const buf = []; let steps = 0; const curve = [];
    const env = new Env(p);
    for (let ep = 0; ep < episodes; ep++) {
      env.beta = trainBeta(p, rng);
      let s = env.reset(), cost = 0, done = false;
      const eps = Math.max(0.05, 1 - ep / (0.6 * episodes));
      while (!done) {
        const a = rng() < eps ? Math.floor(rng() * N_ACT) : argmax(q.forward(s));
        const r = env.step(a);
        buf.push({ s, a, r: r.reward, s2: r.obs, d: r.done });
        if (buf.length > bufMax) buf.shift();
        cost += r.info.cost; s = r.obs; done = r.done; steps++;
        if (buf.length >= 128 && steps % 2 === 0) {
          q.zeroGrad();
          for (let k = 0; k < batch; k++) {
            const x = buf[Math.floor(rng() * buf.length)];
            const target = x.r + (x.d ? 0 : gamma * Math.max(...tgt.forward(x.s2)));
            const out = q.forward(x.s), err = Math.max(-1, Math.min(1, out[x.a] - target));
            const d = new Float64Array(N_ACT); d[x.a] = err; q.backward(d);
          }
          q.adam(lr, 1 / batch);
        }
        if (steps % 100 === 0) tgt.copyFrom(q);
      }
      curve.push(cost);
      yield { done: ep + 1, total: episodes, cost };
    }
    return { policy: (obs) => argmax(q.forward(obs)), curve };
  }

  /* ---------- PPO ---------- */
  function* trainPPO(p, o = {}) {
    const iters = o.iterations || 50, perIter = 16, rng = makeRng((o.seed || 42) + 2);
    const gamma = 0.97, lam = 0.95, clipE = 0.2, epochs = 4, mb = 64, lr = 1e-3;
    const actor = new MLP([OBS_DIM, 32, 32, N_ACT], rng), critic = new MLP([OBS_DIM, 32, 32, 1], rng);
    const env = new Env(p), curve = [];
    for (let it = 0; it < iters; it++) {
      const data = [];
      let itCost = 0;
      for (let e = 0; e < perIter; e++) {
        env.beta = trainBeta(p, rng);
        let s = env.reset(), done = false, cost = 0; const traj = [];
        while (!done) {
          const pr = softmax(actor.forward(s));
          let u = rng(), a = 0, c = pr[0];
          while (u > c && a < N_ACT - 1) { a++; c += pr[a]; }
          const v = critic.forward(s)[0], r = env.step(a);
          traj.push({ s, a, logp: Math.log(pr[a] + 1e-8), r: r.reward, v });
          cost += r.info.cost; s = r.obs; done = r.done;
        }
        let adv = 0;
        for (let t = traj.length - 1; t >= 0; t--) {
          const nv = t === traj.length - 1 ? 0 : traj[t + 1].v;
          const delta = traj[t].r + gamma * nv - traj[t].v;
          adv = delta + gamma * lam * adv; traj[t].adv = adv; traj[t].ret = adv + traj[t].v;
        }
        data.push(...traj); curve.push(cost); itCost += cost;
      }
      const mean = data.reduce((a, x) => a + x.adv, 0) / data.length;
      const sd = Math.sqrt(data.reduce((a, x) => a + (x.adv - mean) ** 2, 0) / data.length) + 1e-8;
      data.forEach((x) => { x.adv = (x.adv - mean) / sd; });
      const entC = 0.02 * (1 - it / iters) + 0.003;
      for (let ep = 0; ep < epochs; ep++) {
        const idx = data.map((_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
        for (let st = 0; st < idx.length; st += mb) {
          const chunk = idx.slice(st, st + mb);
          actor.zeroGrad(); critic.zeroGrad();
          for (const id of chunk) {
            const x = data[id], pr = softmax(actor.forward(x.s));
            const ratio = Math.exp(Math.log(pr[x.a] + 1e-8) - x.logp);
            const clipped = (x.adv > 0 && ratio > 1 + clipE) || (x.adv < 0 && ratio < 1 - clipE);
            const H = -pr.reduce((a, q) => a + q * Math.log(q + 1e-8), 0);
            const d = new Float64Array(N_ACT);
            for (let k = 0; k < N_ACT; k++) {
              d[k] = clipped ? 0 : -x.adv * ratio * ((k === x.a ? 1 : 0) - pr[k]);
              d[k] += entC * pr[k] * (Math.log(pr[k] + 1e-8) + H);
            }
            actor.backward(d);
            critic.backward([0.5 * (critic.forward(x.s)[0] - x.ret)]);
          }
          actor.adam(lr, 1 / chunk.length); critic.adam(lr, 1 / chunk.length);
        }
      }
      yield { done: it + 1, total: iters, cost: itCost / perIter };
    }
    return { policy: (obs) => argmax(actor.forward(obs)), curve };
  }

  /* ---------- Rule-based policies ---------- */
  const rawI = (obs) => obs[2] / 5;
  const noIntervention = () => 0;
  const makeRule = (t1, t2, t3) => (obs) => { const i = rawI(obs); return i < t1 ? 0 : i < t2 ? 1 : i < t3 ? 2 : 3; };
  const STANDARD_RULE = makeRule(0.004, 0.015, 0.04);

  function scenarioBetas(p, K, lo = 0.7, hi = 1.3) {
    return Array.from({ length: K }, (_, i) => p.beta * (lo + (hi - lo) * (K === 1 ? 0.5 : i / (K - 1))));
  }

  function runEpisode(policy, p, beta, trace = false) {
    const env = new Env({ ...p, beta });
    let s = env.reset(), done = false;
    const m = { cost: 0, health: 0, econ: 0, pen: 0, overDays: 0, peak: 0 };
    const tr = { I: [env.I], action: [] };
    while (!done) {
      const a = policy(s), r = env.step(a);
      m.cost += r.info.cost; m.health += r.info.health; m.econ += r.info.econ; m.pen += r.info.pen;
      m.overDays += r.info.overDays; m.peak = Math.max(m.peak, r.info.peak);
      if (trace) { tr.I.push(env.I); tr.action.push(a); }
      s = r.obs; done = r.done;
    }
    m.attack = 1 - env.S - 0.001;
    return trace ? { m, tr } : m;
  }

  function tuneRule(p, seed = 7) {
    const betas = scenarioBetas(p, 15, 0.6, 1.4);
    let best = null;
    for (const t1 of [0.001, 0.002, 0.004, 0.008])
      for (const t2 of [0.005, 0.01, 0.02, 0.03])
        for (const t3 of [0.02, 0.04, 0.06, 0.1]) {
          if (!(t1 < t2 && t2 < t3)) continue;
          const pol = makeRule(t1, t2, t3);
          const c = betas.reduce((a, b) => a + runEpisode(pol, p, b).cost, 0) / betas.length;
          if (!best || c < best.cost) best = { cost: c, t: [t1, t2, t3] };
        }
    return { policy: makeRule(...best.t), thresholds: best.t };
  }

  /* ---------- Evaluation on shared scenarios ---------- */
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

  function evaluate(policies, p, K = 40) {
    const betas = scenarioBetas(p, K), out = {};
    for (const [name, pol] of Object.entries(policies)) {
      const runs = betas.map((b) => runEpisode(pol, p, b));
      out[name] = { runs, trace: runEpisode(pol, p, p.beta, true).tr };
    }
    const ref = out['Rule-based (tuned)'].runs.map((r) => r.cost);
    const rows = Object.entries(out).map(([name, o]) => {
      const c = o.runs.map((r) => r.cost);
      return {
        name, trace: o.trace,
        cost: mean(c), costStd: std(c),
        health: mean(o.runs.map((r) => r.health)), econ: mean(o.runs.map((r) => r.econ)), pen: mean(o.runs.map((r) => r.pen)),
        peak: mean(o.runs.map((r) => r.peak)) * 100, attack: mean(o.runs.map((r) => r.attack)) * 100,
        overDays: mean(o.runs.map((r) => r.overDays)),
        winRate: (c.filter((x, i) => x < ref[i] - 1e-9).length / K) * 100,
        gainVsRule: mean(c.map((x, i) => ((ref[i] - x) / ref[i]) * 100)),
      };
    });
    return { rows, betas, K };
  }

  return { ACTIONS, STEPS, DT, HORIZON, CAP, makeRng, trainDQN, trainPPO, tuneRule, noIntervention, STANDARD_RULE, evaluate, makeRule };
})();
if (typeof module !== 'undefined') module.exports = RL;
