<<<<<<< HEAD
=======
<<<<<<< HEAD
>>>>>>> d3ef2dba9e9086d6338ed97553415576ce794487
# PolicyMind — AI Policy Analysis Dashboard

Epidemic modelling + policy recommendations + downloadable report.

## Folder Structure

```
policy-dashboard/
├── index.html              ← Open this in VS Code Live Server
├── css/
│   └── style.css           ← All dark-theme styles
├── js/
│   ├── models.js           ← SEIR · SIR · LLM-Guided · Agent-Based
│   ├── charts.js           ← 4 Chart.js graphs
│   ├── policies.js         ← Policy cards + LLM analysis
│   ├── report.js           ← Downloadable HTML report generator
│   └── app.js              ← Main controller (upload · run · render)
├── data/
│   └── sample_data.csv     ← Test CSV (20 rows, 4 regions)
└── README.md
```

---

## Run in VS Code (3 steps)

1. Open the `policy-dashboard/` folder in VS Code
2. Install **Live Server** extension → `Ctrl+Shift+X` → search *Live Server* → Install
3. Right-click `index.html` → **"Open with Live Server"**  
   → Opens at `http://127.0.0.1:5500`

> **Do NOT** open `index.html` as a `file://` URL — Chart.js & PapaParse CDN links
> won't load without a local server.

### Alternative: Python server
```bash
cd policy-dashboard
python -m http.server 8080
# → open http://localhost:8080
```

---

## How to Use

| Step | Action |
|------|--------|
| 1 | Upload CSV (drag & drop or click 📂) — or skip to use N=1,000,000 default |
| 2 | Pick a model from the sidebar |
| 3 | Adjust β / γ / σ / Days sliders |
| 4 | Click **Run analysis** |
| 5 | Click **Download report** for the full HTML or PDF report |

**General Policy Agent (default tab):** describe any policy challenge, then select **Generate AI report**.
The pipeline shows progress, the research brief appears, and the analysis is saved under *Recent analyses*
(click one to reopen it without another AI call).

---

## 4 Models

| Model | Description |
|-------|-------------|
| **SEIR** | Susceptible→Exposed→Infected→Recovered. Includes incubation (σ). |
| **LLM-Guided SEIR** | SEIR + AI intervention at Day 25% (45% β reduction). |
| **SIR** | Classic 3-compartment. No incubation. Faster spread. |
| **Agent-Based** | Individual agents on 2D grid. Spatial local transmission. |

---

## Parameters

| Symbol | Name | Typical Range |
|--------|------|---------------|
| **β** | Transmission rate | 0.1 – 0.5 (COVID ≈ 0.3) |
| **γ** | Recovery rate | 0.05 – 0.2 (1/γ = days ill) |
| **σ** | Incubation rate | 0.1 – 0.3 (1/σ = incubation days) |
| **R₀** | Basic reproduction no. | β/γ |

---

## Report Contents

The generated `.html` report includes:
1. Cover page with risk level, model, and key stats
2. Executive summary (prose)
3. Key metrics (4 cards)
4. Model parameters table
5. All 4 epidemic charts (captured as images)
6. 4 policy recommendation cards
7. LLM / model analysis block
8. Interpretation guide table


## AI report notes

- The model sometimes replied with "which epidemic do you mean?" instead of a report. `js/aiAgent.js` now always
  attaches the simulation data (even with a custom prompt), tells the model never to ask questions, and
  retries automatically if it still does.
- The Dify API key lives in `js/aiAgent.js` and is visible to anyone who opens the page. Rotate it if it has been
  shared, and move the call to a small backend before any public deployment.
<<<<<<< HEAD

## RL Policy Comparison (PPO vs DQN vs rule-based)
Open the **RL Policy Comparison** tab. It trains a DQN and a PPO agent (pure JS, `js/rl.js`) to pick a restriction level
(None/Mild/Moderate/Strict) every 5 days on an SEIR environment, then compares them with a standard and a grid-search-tuned
rule-based policy on 40 shared scenarios. Metrics: total cost, health/restriction/overload cost, peak infected %, attack rate %,
overload days, win-rate vs tuned rules. Results can be exported as CSV.
=======
=======
# Polymind
>>>>>>> 20a22411de51a63798cbfcbe275585ea9a46eccc
"# policymind"
>>>>>>> d3ef2dba9e9086d6338ed97553415576ce794487

git add .
git commit -m "Updated PolicyMind features"
git push origin mains