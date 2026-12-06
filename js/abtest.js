/* ===========================================================
   abtest.js — when to stop an A/B test
   Everything numeric here is computed: a two-proportion z-test,
   the standard sample-size formula, and a Monte Carlo of a few
   thousand simulated experiments run in the browser each time
   an input changes.
   =========================================================== */
"use strict";

/* ---------- statistics ---------- */
function normCdf(z){                       // Abramowitz & Stegun 26.2.17
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 +
            t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}
function zTest(ca, na, cb, nb){
  if(!na || !nb) return 1;
  const pa = ca / na, pb = cb / nb, pp = (ca + cb) / (na + nb);
  const se = Math.sqrt(pp * (1 - pp) * (1 / na + 1 / nb));
  if(se === 0) return 1;
  return 2 * (1 - normCdf(Math.abs(pa - pb) / se));
}
function sampleSize(p, mde, za = 1.959963985, zb = 0.841621234){
  const p2 = p * (1 + mde);
  return Math.ceil((za + zb) ** 2 * (p * (1 - p) + p2 * (1 - p2)) / (p2 - p) ** 2);
}
/* seeded, so the same inputs always give the same figures */
function rng(seed){
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function gauss(r){
  let u = 0, v = 0;
  while(u === 0) u = r();
  while(v === 0) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function binom(n, p, r){
  if(n <= 0) return 0;
  if(n < 60){ let c = 0; for(let i = 0; i < n; i++) if(r() < p) c++; return c; }
  const m = n * p, s = Math.sqrt(n * p * (1 - p));
  return Math.max(0, Math.min(n, Math.round(m + s * gauss(r))));
}

/* ---------- the experiment ---------- */
function trial(cfg, r, trace){
  const per = Math.floor(cfg.daily / 2);
  let ca = 0, cb = 0, na = 0, nb = 0, stop = null;
  const path = [];
  for(let day = 1; day <= cfg.days; day++){
    na += per; nb += per;
    ca += binom(per, cfg.base, r);
    cb += binom(per, cfg.base * (1 + cfg.lift), r);
    const p = zTest(ca, na, cb, nb);
    if(trace) path.push({day, p, lift: na && ca ? (cb / nb) / (ca / na) - 1 : 0, n: nb});
    const eligible = cfg.rule === "peek" ? day >= 3
                   : cfg.rule === "peekmin" ? nb >= 1000 : false;
    if(eligible && p < 0.05 && !stop){
      stop = {stopped: true, day, p, bWon: cb / nb > ca / na, obs: (cb / nb) / (ca / na) - 1};
      // A traced run keeps going so the chart can show where the line went
      // after the point someone would have shipped. A counted run stops.
      if(!trace) return {...stop, path};
    }
  }
  if(stop) return {...stop, path};
  const p = zTest(ca, na, cb, nb);
  return {stopped: p < 0.05, day: cfg.days, p, bWon: cb / nb > ca / na,
          obs: (cb / nb) / (ca / na) - 1, path};
}

function montecarlo(cfg, runs = 2000){
  const r = rng(20261206);
  let declared = 0, wrong = 0, daySum = 0, obsSum = 0;
  for(let i = 0; i < runs; i++){
    const t = trial(cfg, r, false);
    if(!t.stopped) continue;
    declared++; daySum += t.day; obsSum += Math.abs(t.obs);
    if(cfg.lift === 0 || (cfg.lift > 0) !== t.bWon) wrong++;
  }
  return {runs, declared, rate: declared / runs, wrongRate: wrong / runs,
          wrongOfDeclared: declared ? wrong / declared : 0,
          avgDay: declared ? daySum / declared : 0,
          avgObs: declared ? obsSum / declared : 0};
}

/* ---------- inputs ---------- */
const CONTROLS = [
 {id:"base", k:"Baseline conversion rate", opts:[["2%",0.02],["5%",0.05],["10%",0.10]], def:1},
 {id:"lift", k:"True difference between A and B", opts:[["None",0],["5% better",0.05],["10% better",0.10],["20% better",0.20]], def:0},
 {id:"daily", k:"Visitors per day, both arms", opts:[["500",500],["1,000",1000],["5,000",5000]], def:1},
 {id:"days", k:"How long you let it run", opts:[["14 days",14],["30 days",30],["60 days",60]], def:1},
 {id:"rule", k:"When you look at the result", opts:[["Only at the end","fixed"],["Every day","peek"],["Daily, after 1,000 per arm","peekmin"]], def:1}
];
const state = {};
CONTROLS.forEach(c => state[c.id] = c.opts[c.def][1]);

const TERMDEFS = {
 pvalue:{n:"p-value",
  s:"How surprising this result would be if the two variants were actually identical.",
  t:"The probability of seeing a difference at least this large when the true difference is zero. It is not the probability that B is better, and it is not a measure of how big the effect is. p < 0.05 is a convention, not a law of nature.",
  e:"p = 0.04 means: if A and B were the same, four runs in a hundred would look at least this different.",
  c:"Fix when you will look at it, before you start.",
  i:"Watch it daily and stop the first time it dips below 0.05.",
  q:"That is the single change that turns a 5% error rate into roughly one in four. Set the test here to no real difference and daily checks to see it."},
 peeking:{n:"Peeking",
  s:"Checking a running test repeatedly and stopping when it looks significant.",
  t:"Also called optional stopping. Every look is another chance for random noise to cross the threshold, and the threshold was calculated for one look. The more often you check, the more often you stop on noise — and you only stop when the noise is flattering.",
  e:"Thirty daily checks on a test with no real effect declares a winner about a quarter of the time in the simulation on this page.",
  c:"Decide the sample size in advance and look once, or use a method designed for continuous monitoring.",
  i:"Check every morning and ship when it goes green.",
  q:"Most of the wins you ship are noise, and they quietly fail to replicate in the business metrics."},
 power:{n:"Statistical power",
  s:"The chance of detecting a real difference, if there is one.",
  t:"Conventionally set at 80%: with the planned sample, a real effect of the size you specified would be detected four times in five. Power depends on baseline rate, effect size and sample size. An underpowered test does not give you a safe “no difference” — it gives you no information.",
  e:"Set a real 10% lift and 30 days at 1,000 a day here, and the fixed-horizon test finds it under half the time.",
  c:"Compute the sample you need before starting, and accept that some tests are not worth running.",
  i:"Run a test on traffic that cannot possibly detect the effect you care about.",
  q:"A null result gets read as “the change did nothing” when it means “this test could never have told you”."},
 mde:{n:"Minimum detectable effect",
  s:"The smallest difference your test is actually built to find.",
  t:"The effect size you plug into the sample-size calculation. Halving it roughly quadruples the sample you need, which is why detecting small lifts is so expensive and why most tests on modest traffic can only find large ones.",
  e:"At a 5% baseline: a 20% lift needs around 8,000 per arm, a 10% lift around 31,000, a 5% lift around 122,000."},
 winnerscurse:{n:"Winner's curse",
  s:"Effects measured at the moment you stopped are overstated.",
  t:"If you stop as soon as a result crosses a threshold, you stop on the runs where noise happened to favour you. The measured effect is therefore biased upward, even when the effect is real. The earlier you stop, the worse the inflation.",
  e:"Compare the average measured lift under daily checks against the true lift you set on this page.",
  c:"Treat an early-stopped estimate as a ceiling, and confirm it in the metric that matters.",
  i:"Forecast revenue from the lift a stopped test reported.",
  q:"The forecast does not arrive, and the test programme loses credibility for reasons nobody can point at."},
 srm:{n:"Sample ratio mismatch",
  s:"The split between variants is not the split you asked for.",
  t:"If you requested 50/50 and the arms differ by more than chance allows, something in the assignment, tracking or filtering is broken — and the comparison is invalid regardless of what the result says. It is the single cheapest validity check available and it is usually skipped.",
  e:"50,000 visitors split 25,800 / 24,200 is far outside the expected range.",
  c:"Run a chi-square check on the split before reading any result.",
  i:"Explain the imbalance as a quirk and read the result anyway.",
  q:"Whatever caused the imbalance also skewed who ended up in which arm, so the measured difference is partly selection."},
 sequential:{n:"Sequential testing",
  s:"Methods built for looking at results as they arrive.",
  t:"Approaches such as alpha spending or always-valid confidence sequences adjust the threshold so that repeated looks do not inflate the error rate. They are not free: in exchange for being allowed to monitor continuously, they need more data to reach the same confidence.",
  c:"Use one if continuous monitoring matters to you, and accept the extra sample.",
  i:"Apply a fixed-horizon threshold continuously and call it sequential testing.",
  q:"That is just peeking with a longer name, and the error rate behaves exactly as this page shows."}
};

const DD = [
 {k:"Before you start",
  do:["Compute the sample you need from the baseline rate and the smallest effect worth shipping.","Decide the stopping point and write it down.","Check the test can finish in a sensible time at your traffic.","Agree what result would make you ship, and what would make you stop."],
  dont:["Start a test and work out the sample size later.","Pick a duration because it is a round number of weeks.","Run a test you know cannot detect the effect you care about."],
  out:"A test that can answer the question, or an honest decision not to run it."},
 {k:"While it runs",
  do:["Check for a sample ratio mismatch early.","Watch for instrumentation breaking, which is a different thing from watching the result.","Let it reach the planned sample."],
  dont:["Check significance every morning.","Stop early because the number looks good.","Add a variant halfway through."],
  out:"A result whose error rate is the one you planned for."},
 {k:"After it ends",
  do:["Report the confidence interval, not only the point estimate.","Treat an early-stopped effect size as a ceiling.","Keep a record of tests that found nothing."],
  dont:["Forecast revenue from the measured lift without a margin.","Re-cut the data by segment until something is significant.","Quietly drop the tests that did not work."],
  out:"A test programme whose track record survives being checked."}
];

const MYTHS = [
 ["A p-value below 0.05 means there is a 95% chance B is better.","It means that if the variants were identical, a difference this large would turn up less than one time in twenty. It says nothing directly about the probability that B is better, which depends on how plausible a real effect was before you started."],
 ["If you have enough traffic you can stop whenever you like.","Traffic volume is not what drives the error \u2014 the number of looks is. The threshold is calibrated for one look and a daily check over a month takes thirty. Raise the daily visitors on this page from 1,000 to 5,000 and the false-positive rate barely moves, because the number of looks did not change."],
 ["A test that found nothing was a waste.","Only if it was adequately powered — then it genuinely tells you the effect is smaller than you cared about. An underpowered null result tells you nothing at all, which is a different and more expensive failure."],
 ["Running the test longer is always safer.","Longer helps power. It does not help if you are also looking every day, and it introduces its own problems: cookie churn, seasonality, and the population drifting away from the one you started with."]
];

/* ---------- chart ---------- */
function chart(path, stopDay){
  const W = 1060, H = 210, L = 46, Rp = 14, T = 14, B = 30;
  const n = path.length, maxP = 0.6;
  const x = i => L + (W - L - Rp) * (n === 1 ? 0 : i / (n - 1));
  const y = p => (H - B) - (H - T - B) * (Math.min(p, maxP) / maxP);
  const line = path.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.p).toFixed(1)}`).join("");
  const yThresh = y(0.05);
  return `<div class="flow chart"><svg viewBox="0 0 ${W} ${H}" role="img"
      aria-label="p-value across ${n} days, with the 0.05 threshold marked">
    ${[0, 0.05, 0.2, 0.4, 0.6].map(v => `<g>
      <line x1="${L}" y1="${y(v)}" x2="${W - Rp}" y2="${y(v)}" stroke="${v === 0.05 ? "var(--bad)" : "var(--line)"}" stroke-width="1" ${v === 0.05 ? 'stroke-dasharray="4 4"' : ""}/>
      <text class="fl-s" x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="${v === 0.05 ? "var(--bad)" : "var(--ink-3)"}">${v === 0.05 ? "0.05" : v.toFixed(1)}</text></g>`).join("")}
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
    ${stopDay ? `<line x1="${x(stopDay - 1)}" y1="${T}" x2="${x(stopDay - 1)}" y2="${H - B}" stroke="var(--warn)" stroke-width="1.5"/>
      <circle cx="${x(stopDay - 1)}" cy="${y(path[stopDay - 1].p)}" r="5" fill="var(--warn)"/>
      <text class="fl-k" x="${x(stopDay - 1) + (stopDay > n * 0.66 ? -9 : 9)}" y="${T + 14}" text-anchor="${stopDay > n * 0.66 ? "end" : "start"}" font-size="11" font-weight="700" fill="var(--warn)">stopped, day ${stopDay}</text>` : ""}
    <text class="fl-s" x="${L}" y="${H - 10}" font-size="10.5" fill="var(--ink-3)">day 1</text>
    <text class="fl-s" x="${W - Rp}" y="${H - 10}" text-anchor="end" font-size="10.5" fill="var(--ink-3)">day ${n}</text>
    <text class="fl-s" x="${(L + W) / 2}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="var(--ink-3)">p-value over the life of one test</text>
  </svg></div>`;
}

/* ---------- render ---------- */
function render(){
  const cfg = {base: state.base, lift: state.lift, daily: state.daily, days: state.days, rule: state.rule};
  const t0 = performance.now();
  const mc = montecarlo(cfg);
  const ms = Math.round(performance.now() - t0);
  // Show a run that stopped early where the rule allows one, so the marker is
  // not hypothetical. It is a real run from the same generator, not a chosen one.
  let ex = trial(cfg, rng(424242), true), exEarly = false;
  if(cfg.rule !== "fixed"){
    for(let k = 0; k < 60; k++){
      const t = trial(cfg, rng(424242 + k * 7919), true);
      if(t.stopped && t.day < cfg.days){ ex = t; exEarly = true; break; }
    }
  }
  const need = state.lift > 0 ? sampleSize(state.base, state.lift) : null;
  const perArm = Math.floor(cfg.daily / 2) * cfg.days;
  const daysNeeded = need ? Math.ceil(need / Math.floor(cfg.daily / 2)) : null;
  const noEffect = state.lift === 0;

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} ${mc.runs.toLocaleString()} simulated experiments</span>
      <h2 class="h2" style="font-size:21px">Run the same test two thousand times</h2>
      <p style="font-size:14px;color:var(--ink-2)">Set the conditions, including whether there is any real difference at all, then see how often the test declares a winner.</p>
    </div>
    <div class="sim__bd">
      <div class="stack" style="gap:15px">${CONTROLS.map(c => `<div>
        <div style="font-family:var(--display);font-weight:600;font-size:14.5px;margin-bottom:7px">${esc(c.k)}</div>
        <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
          ${c.opts.map(([lab, val]) => `<button class="opt" type="button" data-act="set" data-c="${c.id}" data-v="${esc(String(val))}" aria-pressed="${state[c.id] === val}">
            <b style="font-size:13.5px">${esc(lab)}</b></button>`).join("")}
        </div></div>`).join("")}</div>

      <div class="out">
        <div class="panelrow">
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:${noEffect ? (mc.rate > 0.1 ? "var(--bad)" : "var(--ok)") : "var(--accent)"}">Declared a winner</span>
            <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${(mc.rate * 100).toFixed(1)}%</b>
            <span style="font-size:12.5px;color:var(--ink-2)">of ${mc.runs.toLocaleString()} runs${noEffect ? " — and there was nothing to find" : ""}</span>
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:${mc.wrongRate > 0.1 ? "var(--bad)" : "var(--ok)"}">Wrong call</span>
            <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${(mc.wrongRate * 100).toFixed(1)}%</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${noEffect ? "every declared winner is a false positive" : "shipped a winner that was not there, or the wrong arm"}</span>
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl">Average stop</span>
            <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${mc.avgDay ? "day " + mc.avgDay.toFixed(1) : "—"}</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${state.rule === "fixed" ? "fixed horizon, so always the last day" : "among the runs that stopped"}</span>
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:var(--warn)">Measured effect when it stopped</span>
            <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${mc.avgObs ? (mc.avgObs * 100).toFixed(1) + "%" : "—"}</b>
            <span style="font-size:12.5px;color:var(--ink-2)">true difference ${(state.lift * 100).toFixed(0)}% · ${term("winnerscurse", "winner's curse")}</span>
          </div>
        </div>

        ${noEffect && mc.rate > 0.1 ? `<div class="note warn">${ICON.info}<span><b>There is no difference between A and B in this simulation.</b>
          Both arms convert at exactly ${(state.base * 100).toFixed(0)}%. Every one of those ${(mc.rate * 100).toFixed(1)}% declared winners is noise that happened to cross the line while someone was looking. The threshold was built for one look, and this rule takes up to ${state.days}.</span></div>`
        : noEffect ? `<div class="note">${ICON.info}<span><b>There is no difference between A and B here</b>, and the test says so about ${(100 - mc.rate * 100).toFixed(0)}% of the time. A false-positive rate near 5% is what the 0.05 threshold is supposed to buy you — and it only holds because you are looking once.</span></div>`
        : `<div class="note">${ICON.info}<span><b>B is genuinely ${(state.lift * 100).toFixed(0)}% better here.</b> The test finds it ${(mc.rate * 100).toFixed(1)}% of the time${mc.rate < 0.8 ? ", which is below the 80% that is conventionally considered adequate — this test is underpowered for the effect it is looking for" : ""}.</span></div>`}

        <div>
          <span class="lbl" style="font-size:10.5px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-3)">${exEarly ? "The first run that stopped early" : "One run, day by day"}</span>
          ${chart(ex.path, state.rule !== "fixed" && ex.stopped ? ex.day : null)}
          <p style="font-size:12.5px;color:var(--ink-3);margin-top:7px">${ex.stopped && state.rule !== "fixed" && ex.day < state.days
            ? `This run crossed 0.05 on day ${ex.day} and would have been shipped. Watch where the line goes afterwards.`
            : `This run ${ex.p < 0.05 ? "ended significant" : "never crossed the line"}. The ${term("pvalue","p-value")} wanders because it is computed from an accumulating sample, not because anything about the variants is changing.`}</p>
        </div>

        <div class="panelrow">
          <div class="minicard" style="background:var(--surface-2)"><span class="lbl">Sample you will collect</span>
            <b style="font-family:var(--display);font-size:20px;font-weight:700">${perArm.toLocaleString()}</b>
            <span style="font-size:12.5px;color:var(--ink-2)">per arm, over ${state.days} days at ${state.daily.toLocaleString()} a day</span></div>
          <div class="minicard" style="background:var(--surface-2)"><span class="lbl">Sample you would need</span>
            <b style="font-family:var(--display);font-size:20px;font-weight:700">${need ? need.toLocaleString() : "—"}</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${need ? `per arm to detect ${(state.lift*100).toFixed(0)}% at 80% ${term("power","power")} — about ${daysNeeded} days` : "set a real difference above to calculate this"}</span></div>
          <div class="minicard" style="background:var(--surface-2)"><span class="lbl">${term("mde","Minimum detectable effect")}</span>
            <div class="stack" style="gap:4px">${[0.05, 0.10, 0.20].map(m => `<span style="font-size:12.5px;display:flex;justify-content:space-between;gap:10px">
              <span style="color:var(--ink-2)">${(m*100).toFixed(0)}% lift</span>
              <b style="font-variant-numeric:tabular-nums">${sampleSize(state.base, m).toLocaleString()}</b></span>`).join("")}</div>
            <span style="font-size:11.5px;color:var(--ink-3)">per arm, at a ${(state.base*100).toFixed(0)}% baseline</span></div>
        </div>

        <div class="disclaim">${ICON.info}<span><b>What is being computed.</b> Each run simulates ${state.days} days of traffic, drawing conversions from a binomial distribution and applying a two-proportion z-test. ${mc.runs.toLocaleString()} runs completed in ${ms} ms in your browser. Sample sizes use the standard normal-approximation formula at 95% confidence and 80% power. The random seed is fixed, so the same inputs always produce the same figures. Real tests are messier than this — traffic is not uniform, users are not independent, and conversion is rarely a single clean event — and every one of those makes the stopping problem worse, not better.</span></div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">The three settings worth trying</h2></div>
    <div class="grid g3">
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--bad)">No difference, checked daily</span>
        <p>The default. Two identical variants, thirty daily looks, and a winner declared roughly a quarter of the time. If your team checks dashboards every morning, this is the error rate you are running at.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--ok)">No difference, checked once</span>
        <p>Same test, one look at the end. The false-positive rate drops to about 5%, which is what the threshold was always supposed to deliver. Nothing changed except when you looked.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">A real lift, checked once</span>
        <p>Set a genuine 10% improvement and look only at the end. At 1,000 visitors a day for 30 days the test misses it more often than it finds it — the sample needed is roughly double what the test collects.</p></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Running tests you can defend</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "ab")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-gsc-vs-ga4.html'">${ICON.back}<span><small>Related</small><b>Why Search Console and GA4 never agree</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

setTerms(TERMDEFS);
on("set", b => {
  const v = b.dataset.v;
  state[b.dataset.c] = /^-?[\d.]+$/.test(v) ? parseFloat(v) : v;
  render();
});
render();
