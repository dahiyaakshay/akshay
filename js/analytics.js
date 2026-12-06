/* ===========================================================
   analytics.js — why Search Console and GA4 never agree
   One underlying reality, then each cause applied in turn as a
   stated multiplier. The mechanisms are documented behaviour;
   the magnitudes are adjustable because yours will differ.
   =========================================================== */
"use strict";

const TRUTH = 10000;   // real human arrivals from Google organic in the period

/* mag: [conservative, typical, severe] multipliers. side: which tool it moves. */
const CAUSES = [
{id:"unit", side:"ga4", k:"Clicks are not sessions", on:true,
 mag:[0.97, 0.93, 0.88],
 what:"Search Console counts a click every time someone clicks a result. GA4 groups activity into sessions that time out after thirty minutes of inactivity. Someone who clicks your result, reads, goes back to Google and clicks again is two clicks and one session.",
 fix:"Nothing to fix. It is a definitional difference and it never goes away — but it sets the floor for how close the two can ever be."},

{id:"consent", side:"ga4", k:"Consent and blockers", on:true,
 mag:[0.92, 0.80, 0.62],
 what:"GA4 only records what its tag is allowed to send. Visitors who decline consent, use a blocker, or leave before the tag loads are not counted. Search Console sits on the search side and is unaffected by any of it.",
 fix:"Measure your own consent rate rather than assuming one, and compare against server logs. This is usually the single largest cause and the one most often left out of the explanation."},

{id:"tagtiming", side:"ga4", k:"The tag fires too late", on:true,
 mag:[0.98, 0.95, 0.90],
 what:"A visitor who leaves before the analytics request completes is never recorded. Slow pages, heavy tag managers and immediate bounces all land here, and mobile makes all three worse.",
 fix:"Load the tag early, keep it off the critical path, and check how long it actually takes to fire on a cold mobile connection."},

{id:"referrer", side:"ga4", k:"Redirects lose the referrer", on:false,
 mag:[0.99, 0.96, 0.90],
 what:"If the landing URL redirects, the original referrer can be dropped on the way. GA4 then attributes the visit to Direct rather than Organic Search, so it leaves the organic number entirely while still being counted somewhere.",
 fix:"Remove redirect hops on URLs that receive search traffic, and check how much Direct traffic lands on deep pages nobody types."},

{id:"scope", side:"gsc", k:"The properties cover different things", on:true,
 mag:[1.02, 1.06, 1.14],
 what:"A Search Console domain property covers every subdomain and both protocols. A GA4 data stream usually covers one hostname. Any traffic to a subdomain, a non-canonical host or a stray protocol is in one tool and not the other.",
 fix:"Compare a URL-prefix property against the matching stream, or filter GA4 to the same hostname set. Half of the gap people report is this and nothing else."},

{id:"bots", side:"ga4", k:"Automated traffic is filtered differently", on:false,
 mag:[1.01, 1.03, 1.07],
 what:"Both tools exclude known automated traffic, using different lists and different timing. Search Console filters on the search side before a click is logged; GA4 applies its own exclusions on the measurement side.",
 fix:"Nothing precise. Treat small residual differences as expected rather than as a bug to be chased."},

{id:"freshness", side:"gsc", k:"Search Console is behind", on:true,
 mag:[0.98, 0.95, 0.90],
 what:"Search Console data lags by a day or more, and the most recent days in any window are incomplete. Comparing a period that ends today compares a finished number against an unfinished one.",
 fix:"End every comparison window at least three days ago. This one is free to fix and it is the most common cause of a gap that then disappears on its own."},

{id:"midnight", side:"ga4", k:"Sessions restart", on:false,
 mag:[1.01, 1.03, 1.06],
 what:"A GA4 session ends at midnight in the property's timezone, and a new campaign parameter starts a fresh one. Both create extra sessions from the same visit, pushing GA4 up rather than down.",
 fix:"Be aware of it when the two tools are close; it is a small effect that can mask a larger one underneath."},

{id:"timezone", side:"gsc", k:"The clocks differ", on:false,
 mag:[0.995, 0.98, 0.96],
 what:"Search Console reports in Pacific Time. GA4 reports in whatever timezone the property is set to. For a single day the boundary can move a meaningful share of traffic into the neighbouring day.",
 fix:"Compare weeks or months rather than days, or accept that daily comparisons will never reconcile exactly."}
];

const LEVELS = [["Conservative", 0], ["Typical", 1], ["Severe", 2]];
const state = {level: 1, on: Object.fromEntries(CAUSES.map(c => [c.id, c.on]))};

function compute(){
  let gsc = TRUTH, ga4 = TRUTH;
  const steps = [];
  CAUSES.forEach(c => {
    if(!state.on[c.id]) return;
    const m = c.mag[state.level];
    const before = c.side === "gsc" ? gsc : ga4;
    const after = Math.round(before * m);
    if(c.side === "gsc") gsc = after; else ga4 = after;
    steps.push({...c, m, before, after, delta: after - before});
  });
  const gap = gsc ? (gsc - ga4) / gsc : 0;
  return {gsc, ga4, steps, gap};
}

const TERMDEFS = {
 click:{n:"Click (Search Console)",
  s:"One press of one result in Google's search results.",
  t:"Counted on the search side, before the visitor reaches your server, so it is unaffected by consent, blockers, page speed or anything in your tag setup. It is also not a visit: a click that never finishes loading is still a click.",
  c:"Use clicks to understand search demand and the behaviour of results.",
  i:"Treat clicks as traffic.",
  q:"You end up explaining a gap that was never a discrepancy, because the two things were never the same measurement."},
 session:{n:"Session (GA4)",
  s:"A period of activity on your site, ending after thirty minutes of inactivity.",
  t:"Measured on your site by a tag that has to load, be permitted, and complete its request. A session can span several pages, can restart at midnight in the property's timezone, and can be started fresh by a new campaign parameter.",
  c:"Use sessions to understand on-site behaviour.",
  i:"Expect sessions to equal clicks.",
  q:"They measure different things at different moments by different means, and the difference compounds."},
 consentmode:{n:"Consent",
  s:"Whether a visitor has allowed measurement.",
  t:"Where consent is required and declined, the analytics tag either does not fire or sends a signal with no identifiers. Modelling can estimate some of what is missing, and an estimate is what it stays. Search Console never sees this layer at all.",
  c:"Know your actual consent rate and state it when you report the gap.",
  i:"Report GA4 organic as though it were complete.",
  q:"Every downstream number — conversion rate, channel share, attribution — inherits the same shortfall."},
 property:{n:"Property scope",
  s:"Which hostnames and protocols a tool is actually covering.",
  t:"A Search Console domain property includes every subdomain and both protocols. A GA4 data stream typically covers one hostname. Comparing them compares two different sets of URLs before any other cause is considered.",
  c:"Match the scopes first, every time, before investigating anything else.",
  i:"Compare a domain property against a single-host stream.",
  q:"You spend a week explaining a gap that one filter would have closed."},
 attribution:{n:"Attribution",
  s:"Which channel a visit gets credited to.",
  t:"GA4 assigns a channel from the referrer and campaign parameters at the moment a session starts. If the referrer is lost — through a redirect, a protocol change or a privacy setting — the visit becomes Direct. It is still counted; it is just no longer organic.",
  c:"Look at whether Direct traffic is landing on pages nobody would type.",
  i:"Assume missing organic traffic vanished.",
  q:"It is often sitting in Direct, and the real problem is a redirect you could remove."},
 freshness:{n:"Data freshness",
  s:"How long after an event a tool can report it.",
  t:"Search Console lags by a day or more and the last days of any window are incomplete. GA4 is close to real time for most dimensions. Any window ending today compares a partial number against a complete one.",
  c:"End comparison windows at least three days in the past.",
  i:"Compare the last seven days including today.",
  q:"The gap appears, gets escalated, and closes by itself two days later."}
};

const DD = [
 {k:"Comparing them at all",
  do:["Match the property scope first — same hostnames, same protocols.","End the window at least three days ago.","Compare weeks or months rather than single days.","Filter GA4 to organic search from Google only."],
  dont:["Compare a domain property against a single-host stream.","Include today in either window.","Compare clicks against users rather than sessions."],
  out:"A comparison where the remaining difference means something."},
 {k:"Explaining the gap to a client",
  do:["Name the causes in order of size and say which you can fix.","Give your actual consent rate rather than an industry figure.","Show the trend, which stays useful even when the levels do not match."],
  dont:["Say the tools are just different and leave it there.","Pick whichever number is more flattering.","Promise they can be reconciled exactly."],
  out:"A client who understands the numbers instead of distrusting both."},
 {k:"Which number to use",
  do:["Use Search Console for demand, queries, impressions and result behaviour.","Use GA4 for what happened on the site.","Pick one for each metric and stay with it."],
  dont:["Average them.","Switch between them depending on the story.","Report organic traffic from GA4 without noting what it excludes."],
  out:"Reporting that stays consistent when someone checks it next quarter."}
];

const MYTHS = [
 ["One of the two tools is wrong.","Neither is. They measure different events, at different points, with different exclusions. A gap is the expected state; an exact match would be the surprising result."],
 ["The gap is mostly ad blockers.","Blockers and consent are usually the largest single cause, and they are rarely the whole story. Property scope mismatch is more common and easier to fix, and data freshness explains a gap that often closes on its own."],
 ["GA4 missing traffic means the traffic did not happen.","Some of it is sitting in Direct because a redirect dropped the referrer. The visit was counted, just not as organic — which is a different problem with a different fix."],
 ["You can reconcile them if you try hard enough.","You can account for most of the difference and you cannot make them equal. The sensible goal is a gap you can explain and that stays stable, not a gap of zero."]
];

/* ---------- render ---------- */
function render(){
  const r = compute();
  const pct = Math.round(r.ga4 / Math.max(r.gsc, 1) * 100);

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} One reality, two counters</span>
      <h2 class="h2" style="font-size:21px">${TRUTH.toLocaleString()} people really did arrive from Google</h2>
      <p style="font-size:14px;color:var(--ink-2)">Both tools start from that. Switch each cause on and watch them come apart.</p>
    </div>
    <div class="sim__bd">
      <div class="panelrow" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">
        <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--info)">Search Console</span>
          <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${r.gsc.toLocaleString()}</b>
          <span style="font-size:12.5px;color:var(--ink-2)">${term("click","clicks")}</span></div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--accent)">GA4</span>
          <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${r.ga4.toLocaleString()}</b>
          <span style="font-size:12.5px;color:var(--ink-2)">organic ${term("session","sessions")}</span></div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:${Math.abs(r.gap) > 0.3 ? "var(--bad)" : Math.abs(r.gap) > 0.12 ? "var(--warn)" : "var(--ok)"}">The gap</span>
          <b style="font-family:var(--display);font-size:30px;font-weight:800;letter-spacing:-.03em">${(r.gap * 100).toFixed(0)}%</b>
          <span style="font-size:12.5px;color:var(--ink-2)">GA4 shows ${pct}% of what Search Console does</span></div>
      </div>

      <div class="minicard" style="background:var(--surface)">
        <span class="lbl">How far apart they sit</span>
        <div style="display:flex;gap:10px;align-items:center;font-size:12.5px">
          <span style="width:104px;flex:none;color:var(--info)">Search Console</span>
          <span style="flex:1;min-width:0;height:13px;border-radius:99px;background:var(--line);overflow:hidden">
            <i style="display:block;height:100%;width:${(r.gsc / Math.max(r.gsc, r.ga4, TRUTH) * 100).toFixed(1)}%;background:var(--info);transition:width .35s var(--ease)"></i></span>
          <span style="font-family:var(--mono);font-size:11.5px;width:62px;text-align:right;flex:none">${r.gsc.toLocaleString()}</span></div>
        <div style="display:flex;gap:10px;align-items:center;font-size:12.5px">
          <span style="width:104px;flex:none;color:var(--accent)">GA4</span>
          <span style="flex:1;min-width:0;height:13px;border-radius:99px;background:var(--line);overflow:hidden">
            <i style="display:block;height:100%;width:${(r.ga4 / Math.max(r.gsc, r.ga4, TRUTH) * 100).toFixed(1)}%;background:var(--accent);transition:width .35s var(--ease)"></i></span>
          <span style="font-family:var(--mono);font-size:11.5px;width:62px;text-align:right;flex:none">${r.ga4.toLocaleString()}</span></div>
      </div>

      <div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:9px">
          <span style="font-family:var(--display);font-weight:600;font-size:14.5px">Causes · switch each on or off</span>
          <div class="row" style="gap:5px">${LEVELS.map(([k,v])=>`<button class="tchip" type="button" data-act="level" data-v="${v}"
            style="${state.level===v?"border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink);font-weight:600":""}">${esc(k)}</button>`).join("")}</div>
        </div>
        <div class="checks">${CAUSES.map(c => {
          const m = c.mag[state.level];
          const dir = m < 1 ? "down" : "up";
          return `<label class="chk"><input type="checkbox" data-act="cause" data-i="${c.id}" ${state.on[c.id] ? "checked" : ""}>
          <span style="flex:1">${esc(c.k)}
            <small>${esc(c.what)}</small></span>
          <span class="doc__pill ${c.side === "gsc" ? "p-info" : "p-warn"}" style="flex:none;align-self:center;white-space:nowrap">${c.side === "gsc" ? "Search Console" : "GA4"} ${dir === "down" ? "−" : "+"}${Math.abs((1 - m) * 100).toFixed(0)}%</span>
        </label>`;}).join("")}</div>
      </div>

      <div class="out">
        <div>
          <span class="lbl" style="font-size:10.5px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-3)">From ${TRUTH.toLocaleString()} real arrivals to two different numbers</span>
          <div class="stack" style="gap:7px;margin-top:8px">${r.steps.length ? r.steps.map(s => `<div class="doc">
            <span class="doc__pill ${s.side === "gsc" ? "p-info" : "p-warn"}">${s.side === "gsc" ? "GSC" : "GA4"}</span>
            <span class="min0"><b style="font-family:var(--display);font-size:13.5px;display:block">${esc(s.k)}</b>
              <span style="font-family:var(--mono);font-size:11.5px;color:${s.delta < 0 ? "var(--bad)" : "var(--ok)"}">${s.before.toLocaleString()} → ${s.after.toLocaleString()} (${s.delta > 0 ? "+" : "−"}${Math.abs(s.delta).toLocaleString()})</span>
              <span style="display:block;font-size:12.5px;color:var(--ink-2);margin-top:3px">${esc(s.fix)}</span></span></div>`).join("")
            : `<p class="out__empty">Nothing switched on. Both tools read ${TRUTH.toLocaleString()}, which is the one thing that never happens in practice.</p>`}</div>
        </div>

        <div class="note">${ICON.info}<span><b>Expect a residual you cannot attribute.</b> Work through these in order and most of a real gap resolves. Some of it will not, because sampling, modelling, deduplication and the exact moment each tool decides something happened are not fully documented by either. A gap you can explain and that stays stable month to month is the goal; a gap of zero is not available.</span></div>

        <div class="disclaim">${ICON.info}<span><b>What is real here and what is not.</b> The causes are documented behaviour of the two tools and the directions they push are fixed. The magnitudes are not measurements of your site — they are adjustable defaults, which is why there are three settings and not one number. Use the structure to work out which causes apply to you, then substitute your own figures: your real consent rate, your real redirect hops, your real property scope.</span></div>
        <div class="row">
          <button class="ig-banner__btn" type="button" data-act="all">Switch every cause on</button>
          <button class="ig-banner__btn" type="button" data-act="none">Switch them all off</button>
          <button class="ig-banner__btn" type="button" data-act="reset">Back to the common set</button>
        </div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">The order to work through them</h2></div>
    <div class="grid g3">
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--ok)">1 · Free to fix</span>
        <p>Property scope and data freshness. Match the hostnames, end the window three days ago, and a large share of reported gaps closes before you have investigated anything.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">2 · Worth fixing</span>
        <p>Redirect hops dropping the referrer, and a tag firing too late on mobile. Both are real engineering problems that also cost you visitors, not just measurement.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--bad)">3 · Not fixable</span>
        <p>Clicks are not sessions, and consent is consent. Measure your own rate, state it, and build the reporting around a gap that is going to stay.</p></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Comparing and reporting</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "an")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-ab-test.html'">${ICON.back}<span><small>Related</small><b>When to stop an A/B test</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

setTerms(TERMDEFS);
on("cause", b => { state.on[b.dataset.i] = b.checked; render(); });
on("level", b => { state.level = +b.dataset.v; render(); });
on("all", () => { CAUSES.forEach(c => state.on[c.id] = true); render(); });
on("none", () => { CAUSES.forEach(c => state.on[c.id] = false); render(); });
on("reset", () => { CAUSES.forEach(c => state.on[c.id] = c.on); state.level = 1; render(); });
render();
