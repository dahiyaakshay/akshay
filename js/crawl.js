/* ===========================================================
   crawl.js — how a crawler spends its budget
   A scheduler simulation. URLs are held as counted buckets by
   depth and kind; the crawler drains them in priority order,
   spending real time per request, until the budget runs out.
   =========================================================== */
"use strict";

const CONTROLS = [
 {id:"pages", k:"Unique pages worth having", opts:[["1,000",1000],["10,000",10000],["100,000",100000]], def:1},
 {id:"rt", k:"Median server response time", opts:[["200 ms",200],["600 ms",600],["1,500 ms",1500]], def:1},
 {id:"params", k:"Parameter variants per page", opts:[["None",0],["2 — sort and view",2],["8 — faceted filters",8]], def:1},
 {id:"dupes", k:"Near-duplicate pages", opts:[["None",0],["20%",0.2],["50%",0.5]], def:1},
 {id:"errors", k:"Requests that fail", opts:[["None",0],["2%",0.02],["10%",0.1]], def:1},
 {id:"budget", k:"Crawl time per day", opts:[["30 minutes",1800],["2 hours",7200],["8 hours",28800]], def:1},
 {id:"sitemap", k:"Sitemap covering deep pages", opts:[["No","no"],["Yes","yes"]], def:1}
];
const state = {};
CONTROLS.forEach(c => state[c.id] = c.opts[c.def][1]);

/* Depth profile of a typical catalogue: a few hubs, then the long tail. */
const DEPTH_SHARE = [0.001, 0.02, 0.18, 0.55, 0.249];

const KINDS = {
 unique:{k:"Unique pages", c:"var(--ok)", worth:true},
 param:{k:"Parameter variants", c:"var(--warn)", worth:false},
 dupe:{k:"Near-duplicates", c:"var(--bad)", worth:false},
 error:{k:"Failed requests", c:"var(--ink-4)", worth:false}
};

/* Priority: depth, because depth is the only thing a crawler knows before it
   fetches. A near-duplicate and a parameter variant are indistinguishable from
   a real page until they have been downloaded, so they queue alongside one and
   the band is drained in proportion to what is in it. A sitemap lifts deep
   unique pages part of the way up the queue. Lower is sooner. */
function priority(kind, depth, sitemap){
  let p = depth * 10;
  if(sitemap === "yes" && kind === "unique" && depth >= 3) p -= 6;
  return p;
}

function simulate(s){
  const buckets = [];
  for(let d = 0; d < 5; d++){
    const uniq = Math.round(s.pages * DEPTH_SHARE[d]);
    if(!uniq) continue;
    buckets.push({kind:"unique", depth:d + 1, total:uniq, left:uniq, done:0});
    if(s.params) buckets.push({kind:"param", depth:d + 1, total:uniq * s.params, left:uniq * s.params, done:0});
    if(s.dupes) buckets.push({kind:"dupe", depth:d + 1, total:Math.round(uniq * s.dupes), left:Math.round(uniq * s.dupes), done:0});
  }
  buckets.forEach(b => b.pri = priority(b.kind, b.depth, s.sitemap));

  const cost = s.rt / 1000;              // seconds per successful request
  const errCost = cost * 1.4;            // a failure still costs time, plus retry overhead
  const eff = cost * (1 - s.errors) + errCost * s.errors;

  const groups = new Map();
  buckets.forEach(b => { if(!groups.has(b.pri)) groups.set(b.pri, []); groups.get(b.pri).push(b); });
  const pris = [...groups.keys()].sort((a, b) => a - b);

  let spent = 0, requests = 0, errors = 0;
  const totals = {unique:0, param:0, dupe:0, error:0};

  for(const pri of pris){
    if(spent >= s.budget) break;
    const g = groups.get(pri);
    const want = g.reduce((a, b) => a + b.left, 0);
    if(!want) continue;
    // how many requests this priority band can afford out of what is left
    const afford = Math.floor((s.budget - spent) / eff);
    const attempts = Math.min(afford, Math.ceil(want / (1 - s.errors)));
    const failed = Math.round(attempts * s.errors);
    const ok = attempts - failed;
    // successes land across the band in proportion to what is queued in it
    let placed = 0;
    g.forEach((b, i) => {
      const share = i === g.length - 1 ? ok - placed : Math.round(ok * b.left / want);
      const got = Math.min(b.left, Math.max(0, share));
      b.left -= got; b.done += got; totals[b.kind] += got; placed += got;
    });
    requests += attempts; errors += failed; totals.error += failed;
    spent += attempts * eff;
  }

  const uniqTotal = buckets.filter(b => b.kind === "unique").reduce((a, b) => a + b.total, 0);
  const byDepth = [1,2,3,4,5].map(d => {
    const b = buckets.find(x => x.kind === "unique" && x.depth === d);
    return b ? {depth:d, total:b.total, done:b.done} : {depth:d, total:0, done:0};
  });
  const worthwhile = totals.unique;
  const wasted = requests - worthwhile;
  const allUrls = buckets.reduce((a, b) => a + b.total, 0);
  const daysForAll = worthwhile ? Math.ceil(uniqTotal / worthwhile) : Infinity;

  return {requests, spent, totals, errors, uniqTotal, byDepth, worthwhile, wasted, allUrls,
          daysForAll, cost, pct: requests ? worthwhile / requests : 0};
}

const TERMDEFS = {
 budget:{n:"Crawl budget",
  s:"How much crawling a site gets, which is really a question of time rather than a quota.",
  t:"Usually described as the product of two things: how much load the server will tolerate, and how much the engine wants from the site. Neither is a number you are issued. Both respond to what happens when requests are made — fast, useful responses earn more; slow or worthless ones earn less.",
  e:"Two hours of crawl time at 600 ms per request is about 12,000 requests. What those requests land on is entirely up to your site.",
  c:"Treat it as a spending problem: every wasted request is one not made on something that mattered.",
  i:"Treat it as a number to be increased.",
  q:"Effort goes into asking for more crawling instead of removing the things eating it."},
 hostload:{n:"Host load",
  s:"How hard a crawler is willing to push your server.",
  t:"Crawlers watch response times and error rates and back off when either deteriorates. This is the half of crawl budget you control most directly: a server that answers in 200 ms is simply asked more often than one answering in 1,500 ms.",
  e:"Change the response time on this page and watch the request count move proportionally.",
  c:"Treat time to first byte as a crawl metric, not only a user metric.",
  i:"Add caching for users and leave crawler paths uncached.",
  q:"The crawler experiences the slow path, and the budget is set from that."},
 facets:{n:"Faceted navigation",
  s:"Filter and sort links that multiply one page into many URLs.",
  t:"Three filters with five options each produce well over a hundred combinations per listing, almost all near-identical. Because they are linked, they are discoverable, and because they are discoverable, they are crawled. This is the largest single source of wasted requests on most catalogue sites.",
  e:"Eight parameter variants per page turns 10,000 pages into 90,000 URLs.",
  c:"Decide which combinations have value, link only those, and block the rest from crawling.",
  i:"Canonicalise the variants and consider it handled.",
  q:"A canonical requires the page to be fetched first, so the requests are still spent. Canonicals fix indexing; they do not fix crawling."},
 depth:{n:"Crawl depth",
  s:"How many links from the home page a URL sits.",
  t:"Deeper pages are discovered later and revisited less. Depth is a consequence of structure, so it is fixed by changing linking rather than by asking for more crawling.",
  e:"Switch the sitemap off here and watch coverage at depths four and five collapse.",
  c:"Keep commercially important pages within about three clicks.",
  i:"Rely on pagination to expose a large catalogue."},
 softerror:{n:"Failed and soft-failed requests",
  s:"Requests that cost time and return nothing useful.",
  t:"5xx responses, timeouts, and soft 404s — pages returning 200 with no real content. The last kind is the worst, because it looks successful, gets processed, and has to be worked out later.",
  e:"A 10% failure rate removes about a seventh of the effective budget once retries are counted.",
  c:"Alert on crawler-facing error rates separately from user-facing ones.",
  i:"Serve a 200 page saying “no results found”.",
  q:"Every one of those is a request spent, processed and then discarded."},
 sitemapx:{n:"XML sitemap, for crawling",
  s:"A list of URLs offered directly to the crawler.",
  t:"It helps discovery, particularly for pages that are deep or poorly linked, and it passes no authority. Its value depends on being accurate: fill it with redirects and dead URLs and it stops being trusted.",
  c:"Keep it to canonical, indexable, 200-returning URLs and regenerate it from the live site.",
  i:"Use it to compensate for a site that cannot be crawled from its own home page.",
  q:"Discovery improves and nothing else does. The pages are still deep, still weakly linked, and still crawled rarely."}
};

const DD = [
 {k:"Getting more from the same budget",
  do:["Make the pages a crawler fetches fast, not just the pages users land on.","Block filter and sort parameters that produce no distinct value.","Remove or consolidate near-duplicates rather than canonicalising them.","Keep important pages within three clicks."],
  dont:["Ask for a higher crawl rate before fixing what is consuming it.","Rely on canonicals to control crawling.","Leave internal search results crawlable."],
  out:"The same crawl time landing on pages that are worth having."},
 {k:"Diagnosing it",
  do:["Read server logs, not only crawl stats, and group requests by URL pattern.","Compare crawled URLs against your sitemap and find each set's remainder.","Track the share of requests hitting parameters and errors."],
  dont:["Judge crawling by index coverage alone.","Assume a crawl from your own tool resembles what actually happens.","Average response time across everything and call it fine."],
  out:"A short list of patterns eating the budget, in priority order."},
 {k:"When it actually matters",
  do:["Worry about it on large catalogues, sites with heavy faceting, and anything regenerating URLs constantly.","Fix it before a migration, not after."],
  dont:["Spend time on it for a 200-page marketing site.","Treat it as a ranking factor."],
  out:"Effort spent where crawl economics genuinely bite."}
];

const MYTHS = [
 ["Crawl budget is a number Google gives you.","It is the outcome of two things that respond to your site: what your server tolerates and how much the crawler wants. Neither is allocated, and both change based on what the last few thousand requests found."],
 ["Canonical tags fix crawl waste.","A canonical is inside the page, so the page has to be fetched before it can be read. The request is already spent. Canonicals resolve indexing; robots.txt and linking resolve crawling."],
 ["Submitting a sitemap gets everything crawled.","It helps discovery. Turn the sitemap on and off on this page and watch deep coverage change — then notice the total request count does not move at all. The budget was the same; only its order changed."],
 ["Crawl budget matters for every site.","On a few hundred clean pages it is close to irrelevant. It starts to matter with large catalogues, faceted navigation, and anything generating URLs faster than they can be crawled."]
];

/* ---------- render ---------- */
function render(){
  const r = simulate(state);
  const order = ["unique","param","dupe","error"];
  const maxDepth = Math.max(...r.byDepth.map(d => d.total), 1);

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Scheduler simulation</span>
      <h2 class="h2" style="font-size:21px">Spend a day of crawl time</h2>
      <p style="font-size:14px;color:var(--ink-2)">The crawler works shallow-first, preferring real pages over noise, and stops when the time is gone.</p>
    </div>
    <div class="sim__bd">
      <div class="stack" style="gap:14px">${CONTROLS.map(c => `<div>
        <div style="font-family:var(--display);font-weight:600;font-size:14.5px;margin-bottom:7px">${esc(c.k)}</div>
        <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(142px,1fr))">
          ${c.opts.map(([lab,val]) => `<button class="opt" type="button" data-act="set" data-c="${c.id}" data-v="${esc(String(val))}" aria-pressed="${state[c.id]===val}">
            <b style="font-size:13.5px">${esc(lab)}</b></button>`).join("")}</div></div>`).join("")}</div>

      <div class="out">
        <div class="panelrow" style="grid-template-columns:repeat(auto-fit,minmax(168px,1fr))">
          <div class="minicard" style="background:var(--surface)"><span class="lbl">Requests made</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.requests.toLocaleString()}</b>
            <span style="font-size:12px;color:var(--ink-3)">in ${(state.budget/3600).toFixed(1)} h at ${state.rt} ms each</span></div>
          <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:${r.pct>0.6?"var(--ok)":r.pct>0.3?"var(--warn)":"var(--bad)"}">Landed on something worth having</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${(r.pct*100).toFixed(0)}%</b>
            <span style="font-size:12px;color:var(--ink-3)">${r.worthwhile.toLocaleString()} unique pages</span></div>
          <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--bad)">Wasted</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.wasted.toLocaleString()}</b>
            <span style="font-size:12px;color:var(--ink-3)">requests on variants, duplicates and failures</span></div>
          <div class="minicard" style="background:var(--surface)"><span class="lbl">Days to see every page once</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.daysForAll === Infinity ? "∞" : r.daysForAll.toLocaleString()}</b>
            <span style="font-size:12px;color:var(--ink-3)">${r.uniqTotal.toLocaleString()} unique pages, ${r.allUrls.toLocaleString()} URLs in total</span></div>
        </div>

        <div class="minicard" style="background:var(--surface)">
          <span class="lbl">Where the requests went</span>
          <div style="display:flex;height:16px;border-radius:99px;overflow:hidden;background:var(--line)">
            ${order.map(k => r.totals[k] ? `<i style="width:${(r.totals[k]/r.requests*100).toFixed(2)}%;background:${KINDS[k].c};transition:width .35s var(--ease)" title="${esc(KINDS[k].k)}"></i>` : "").join("")}
          </div>
          <div class="row" style="gap:14px;margin-top:4px">${order.map(k => r.totals[k] ? `<span style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px">
            <i style="width:9px;height:9px;border-radius:3px;background:${KINDS[k].c};display:inline-block"></i>
            ${esc(KINDS[k].k)} <b style="font-variant-numeric:tabular-nums">${r.totals[k].toLocaleString()}</b>
            <span style="color:var(--ink-4)">${(r.totals[k]/r.requests*100).toFixed(1)}%</span></span>` : "").join("")}</div>
        </div>

        <div class="minicard" style="background:var(--surface)">
          <span class="lbl">Coverage of unique pages, by click depth</span>
          <div class="stack" style="gap:6px">${r.byDepth.filter(d => d.total).map(d => {
            const pct = d.total ? d.done / d.total * 100 : 0;
            return `<div style="display:flex;gap:11px;align-items:center">
              <span style="width:66px;flex:none;font-size:12.5px;color:var(--ink-2)">Depth ${d.depth}</span>
              <span style="flex:1;min-width:0;height:9px;border-radius:99px;background:var(--line);overflow:hidden">
                <i style="display:block;height:100%;width:${(d.done/maxDepth*100).toFixed(2)}%;background:${pct>90?"var(--ok)":pct>40?"var(--warn)":"var(--bad)"};transition:width .35s var(--ease)"></i></span>
              <span style="font-family:var(--mono);font-size:11.5px;width:132px;text-align:right;flex:none">${d.done.toLocaleString()} / ${d.total.toLocaleString()} · ${pct.toFixed(0)}%</span>
            </div>`;}).join("")}</div>
          <p style="font-size:12px;color:var(--ink-3)">Bars are scaled to the largest depth band, so the widths compare volume as well as share.</p>
        </div>

        ${r.pct < 0.4 ? `<div class="note warn">${ICON.info}<span><b>Most of the day went on URLs you did not want crawled.</b>
          ${(100-r.pct*100).toFixed(0)}% of requests landed on parameter variants, near-duplicates or failures. Blocking the parameters is usually the fastest single fix, because it removes the URLs rather than asking the crawler to sort them out after fetching them.</span></div>` : ""}
        ${state.sitemap === "no" && r.byDepth[4].total && r.byDepth[4].done / r.byDepth[4].total < 0.5 ? `<div class="note">${ICON.info}<span><b>Depth five is barely being reached.</b>
          Switch the sitemap on: the total number of requests will not change at all, but the order will, and deep pages get seen. That is the whole of what a sitemap does for crawling.</span></div>` : ""}

        <div class="disclaim">${ICON.info}<span><b>What this models, and what it does not.</b> A fixed time budget drained at one request per response time, scheduled shallow-first with unique pages preferred over parameters and duplicates, failures costing time plus retry overhead, and a sitemap raising the priority of deep pages. That is a reasonable account of how crawl scheduling behaves and it is not Google's scheduler, which also weighs site-level demand, freshness, change frequency and history. The depth distribution is a typical catalogue shape, not a measurement of your site. Use it to reason about where requests go; use your server logs to find out where yours actually went.</span></div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">Three things to try</h2></div>
    <div class="grid g3">
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">Turn faceted filters on</span>
        <p>Eight parameter variants per page is an ordinary ecommerce filter set. Watch the share of useful requests collapse while the number of requests stays exactly the same. Nothing got slower; the crawler simply had more worthless things to find.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--accent)">Change the response time</span>
        <p>From 1,500 ms to 200 ms is roughly seven times the requests for the same time budget. This is the lever most teams ignore because they think of speed as a user metric.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--ok)">Toggle the sitemap</span>
        <p>Total requests do not move by one. Deep coverage does. A sitemap reorders the queue and never lengthens it — which is exactly why it cannot rescue a site that is too big for its budget.</p></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Working with crawl budget</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "cb")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-internal-links.html'">${ICON.back}<span><small>Related</small><b>Internal links and where authority pools</b></span></button>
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
