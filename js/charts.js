/* =============================================
   js/charts.js  —  Chart.js rendering
   ============================================= */

const chartRegistry = {};

function destroyAllCharts() {
  Object.values(chartRegistry).forEach(c => { try { c.destroy(); } catch(_){} });
  Object.keys(chartRegistry).forEach(k => delete chartRegistry[k]);
}

function thinArray(arr, skip) { return arr.filter((_,i) => i % skip === 0); }

function applyChartDefaults() {
  Chart.defaults.font.family = "'Outfit', system-ui, sans-serif";
  Chart.defaults.color = '#8d9bbd';
}

function axisStyle(extra={}) {
  return { ticks:{color:'#8d9bbd',font:{size:11},...extra}, grid:{color:'#1b2a4e'} };
}

function baseLineOpts(legendOpts) {
  return {
    responsive:true, maintainAspectRatio:false, animation:false,
    plugins:{ legend:legendOpts },
    scales:{ x:axisStyle({maxTicksLimit:8}), y:axisStyle({}) }
  };
}

const LEGEND = {
  display:true,
  labels:{ color:'#c3cde6', font:{size:12}, boxWidth:10, usePointStyle:true, padding:12 }
};

function renderCharts(r) {
  destroyAllCharts();
  applyChartDefaults();
  const skip   = Math.max(1, Math.floor(r.ts.length / 60));
  const labels = thinArray(r.ts, skip);
  const R0     = parseFloat(r.R0);

  /* Chart 1 — Compartment Trajectories */
  chartRegistry.c1 = new Chart(document.getElementById('c1'), {
    type:'line',
    data:{ labels, datasets:[
      { label:'Susceptible', data:thinArray(r.ss,skip), borderColor:'#8d9bbd', backgroundColor:'transparent', borderWidth:1.5, pointRadius:0 },
      { label:'Exposed',     data:thinArray(r.es,skip), borderColor:'#f5b84b', backgroundColor:'transparent', borderWidth:1.5, pointRadius:0 },
      { label:'Infected',    data:thinArray(r.is,skip), borderColor:'#ff6b6b', backgroundColor:'rgba(255,107,107,0.1)', borderWidth:2, pointRadius:0, fill:true },
      { label:'Recovered',   data:thinArray(r.rs,skip), borderColor:'#20d9b8', backgroundColor:'transparent', borderWidth:1.5, pointRadius:0 }
    ]},
    options:baseLineOpts(LEGEND)
  });

  /* Chart 2 — Effective Rₜ */
  const rtData = thinArray(r.Rt || r.ts.map(()=>R0), skip);
  chartRegistry.c2 = new Chart(document.getElementById('c2'), {
    type:'line',
    data:{ labels, datasets:[
      { label:'Rₜ',           data:rtData, borderColor:'#9d8cff', backgroundColor:'rgba(157,140,255,0.08)', borderWidth:2, pointRadius:0, fill:true },
      { label:'Threshold (1.0)', data:labels.map(()=>1), borderColor:'#ff6b6b', borderWidth:1, borderDash:[5,5], pointRadius:0 }
    ]},
    options:{ ...baseLineOpts(LEGEND), scales:{ x:axisStyle({maxTicksLimit:8}), y:axisStyle({min:0,max:Math.max(3,R0+0.5)}) } }
  });

  /* Chart 3 — Daily New Infections */
  const daily     = r.is.map((_,i)=>i===0?0:Math.max(0,(r.rs[i]-r.rs[i-1])+(r.is[i]-r.is[i-1])));
  const dailyThin = thinArray(daily, skip);
  chartRegistry.c3 = new Chart(document.getElementById('c3'), {
    type:'bar',
    data:{ labels, datasets:[{
      label:'New Cases', data:dailyThin,
      backgroundColor:dailyThin.map(v=>v>r.peakI*0.3?'rgba(255,107,107,0.7)':'rgba(157,140,255,0.6)'),
      borderWidth:0
    }]},
    options:{ responsive:true, maintainAspectRatio:false, animation:false,
      plugins:{legend:{display:false}},
      scales:{ x:axisStyle({maxTicksLimit:8}), y:axisStyle({}) } }
  });

  /* Chart 4 — Stacked Population */
  const step       = Math.max(1, Math.floor(r.ts.length / 8));
  const stackLabel = r.ts.filter((_,i)=>i%step===0);
  const sl         = arr => arr.filter((_,i)=>i%step===0);
  chartRegistry.c4 = new Chart(document.getElementById('c4'), {
    type:'bar',
    data:{ labels:stackLabel, datasets:[
      { label:'Susceptible', data:sl(r.ss), backgroundColor:'rgba(141,155,189,0.75)', borderWidth:0 },
      { label:'Exposed',     data:sl(r.es), backgroundColor:'rgba(245,184,75,0.75)',  borderWidth:0 },
      { label:'Infected',    data:sl(r.is), backgroundColor:'rgba(255,107,107,0.75)',   borderWidth:0 },
      { label:'Recovered',   data:sl(r.rs), backgroundColor:'rgba(32,217,184,0.75)',   borderWidth:0 }
    ]},
    options:{ responsive:true, maintainAspectRatio:false, animation:false,
      plugins:{ legend:LEGEND },
      scales:{ x:{stacked:true,...axisStyle({maxTicksLimit:8})}, y:{stacked:true,...axisStyle({})} } }
  });
}
