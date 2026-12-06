/* ===========================================================
   signals.js — which signal wins
   A deterministic rules engine. Every outcome below follows
   from one stated rule, and the rule is shown beside it.
   =========================================================== */
"use strict";

const FIELDS = [
 {id:"status", k:"HTTP status", opts:[
   ["200 OK","200"], ["301 to another URL","301"], ["404 Not Found","404"], ["410 Gone","410"], ["503 Service Unavailable","503"]], def:0},
 {id:"robots", k:"robots.txt", opts:[["Allowed","allow"], ["Disallowed","disallow"]], def:0},
 {id:"meta", k:"Meta robots tag", opts:[["None","none"], ["noindex","noindex"], ["noindex, nofollow","noindexnofollow"], ["nofollow","nofollow"]], def:0},
 {id:"header", k:"X-Robots-Tag header", opts:[["None","none"], ["noindex","noindex"]], def:0},
 {id:"canon", k:"Canonical tag", opts:[["Self-referencing","self"], ["Points elsewhere, crawlable","other"], ["Points into a disallowed path","blocked"], ["Missing","none"]], def:0},
 {id:"hreflang", k:"hreflang", opts:[["None","none"], ["Cluster with return links","reciprocal"], ["No return links","oneway"], ["Points at a noindexed page","tonoindex"]], def:0},
 {id:"sitemap", k:"In the XML sitemap", opts:[["Yes","yes"], ["No","no"]], def:0},
 {id:"links", k:"External links point here", opts:[["Yes","yes"], ["No","no"]], def:0}
];

const PRESETS = [
 {k:"Everything correct", s:{status:"200",robots:"allow",meta:"none",header:"none",canon:"self",hreflang:"reciprocal",sitemap:"yes",links:"yes"}},
 {k:"Blocked and noindexed", s:{status:"200",robots:"disallow",meta:"noindex",header:"none",canon:"self",hreflang:"none",sitemap:"no",links:"yes"}},
 {k:"Canonical into a blocked path", s:{status:"200",robots:"allow",meta:"none",header:"none",canon:"blocked",hreflang:"none",sitemap:"yes",links:"yes"}},
 {k:"Noindex, but in the sitemap", s:{status:"200",robots:"allow",meta:"noindex",header:"none",canon:"self",hreflang:"none",sitemap:"yes",links:"no"}},
 {k:"hreflang with no return links", s:{status:"200",robots:"allow",meta:"none",header:"none",canon:"self",hreflang:"oneway",sitemap:"yes",links:"no"}},
 {k:"Canonical and noindex together", s:{status:"200",robots:"allow",meta:"none",header:"noindex",canon:"other",hreflang:"none",sitemap:"yes",links:"no"}},
 {k:"Redirect that still has a canonical", s:{status:"301",robots:"allow",meta:"none",header:"none",canon:"self",hreflang:"none",sitemap:"yes",links:"yes"}},
 {k:"Gone, and still submitted", s:{status:"410",robots:"allow",meta:"none",header:"none",canon:"none",hreflang:"none",sitemap:"yes",links:"no"}}
];

const state = {...PRESETS[1].s, preset: 1};

/* ---------- the engine ---------- */
function evaluate(s){
  const out = {notes: [], flags: []};
  const note = (sev, k, d) => out.notes.push({sev, k, d});

  const blocked = s.robots === "disallow";
  const fetched = !blocked && s.status !== "503";

  // 1. crawling
  if(blocked){
    out.crawl = {v:"bad", k:"Not fetched",
      d:"robots.txt disallows this path, so the page is never requested."};
  } else if(s.status === "503"){
    out.crawl = {v:"warn", k:"Fetch failed",
      d:"503 is treated as temporary. The crawler backs off and retries; sustained 5xx eventually drops the URL."};
  } else {
    out.crawl = {v:"ok", k:"Fetched",
      d:"robots.txt allows the path and the server responded, so the page body and headers are read."};
  }

  // 2. which on-page signals were ever read
  const read = fetched && s.status === "200";
  if(blocked){
    const ignored = [];
    if(s.meta !== "none") ignored.push("the meta robots tag");
    if(s.header !== "none") ignored.push("the X-Robots-Tag header");
    if(s.canon !== "none" && s.canon !== "self") ignored.push("the canonical");
    if(s.hreflang !== "none") ignored.push("hreflang");
    if(ignored.length)
      note("bad", "Signals inside the page are never read",
        `robots.txt stops the fetch, so ${ignored.join(", ")} ${ignored.length > 1 ? "are" : "is"} never seen. Directives only work on pages a crawler is allowed to open.`);
  }

  // 3. indexing
  const noindex = read && (s.meta === "noindex" || s.meta === "noindexnofollow" || s.header === "noindex");
  if(s.status === "404" || s.status === "410"){
    out.index = {v:"bad", k:"Dropped",
      d:`${s.status} removes the URL from the index. 410 is acted on a little faster than 404; neither needs anything else from you.`};
  } else if(s.status === "301"){
    out.index = {v:"warn", k:"Replaced by the target",
      d:"A 301 consolidates this URL into its destination. The destination's own signals are what matter from here."};
  } else if(blocked){
    out.index = s.links === "yes"
      ? {v:"warn", k:"Can still be indexed, URL only",
         d:"Blocked pages can be indexed from external links alone, with no description, because the crawler could not read the page to find out it was not wanted."}
      : {v:"warn", k:"Probably not indexed",
         d:"Nothing links here externally, so there is little to index. This is accidental rather than controlled — a link from anywhere would change it."};
  } else if(noindex){
    out.index = {v:"bad", k:"Removed from the index",
      d:"noindex was read and will be obeyed. The page keeps being crawled for a while so the directive can be re-confirmed."};
  } else {
    out.index = {v:"ok", k:"Eligible for indexing",
      d:"Nothing prevents it. Eligible is not the same as indexed — quality and duplication still decide."};
  }

  // 4. canonical
  if(s.status === "301"){
    out.canon = {v:"warn", k:"Moot",
      d:"The redirect already decides which URL survives. A canonical tag on a redirecting URL is never read."};
  } else if(blocked){
    out.canon = {v:"bad", k:"Not read",
      d:"The page was never fetched, so whatever the canonical says has no effect."};
  } else if(s.canon === "none"){
    out.canon = {v:"warn", k:"Chosen for you",
      d:"With no canonical, a search engine picks one itself from duplicates, internal links and the sitemap. It will not always pick the one you wanted."};
  } else if(s.canon === "blocked"){
    out.canon = {v:"bad", k:"Likely ignored",
      d:"The canonical points into a disallowed path, so the target cannot be fetched and confirmed. An unverifiable canonical is treated as a hint and usually dropped."};
  } else if(s.canon === "other"){
    out.canon = {v:"ok", k:"Points elsewhere",
      d:"The target is crawlable, so the hint can be confirmed. It remains a hint: a canonical to a page with different content is routinely overruled."};
  } else {
    out.canon = {v:"ok", k:"Self-referencing",
      d:"The page nominates itself, which is the sensible default and protects against parameter variants being treated as the original."};
  }

  // 5. hreflang
  if(s.hreflang === "none"){
    out.href = {v:"ok", k:"Not in use", d:"No international signals on this page."};
  } else if(blocked || !read){
    out.href = {v:"bad", k:"Not read", d:"hreflang lives in the page, and the page was not read."};
  } else if(s.hreflang === "oneway"){
    out.href = {v:"bad", k:"Ignored",
      d:"hreflang has to be reciprocal. If page A names B and B does not name A, the annotation is discarded — silently, and for the whole cluster."};
  } else if(s.hreflang === "tonoindex"){
    out.href = {v:"warn", k:"Partly broken",
      d:"An hreflang entry pointing at a noindexed page drops out of the cluster, because a page that cannot be indexed cannot be served as an alternate."};
  } else if(noindex){
    out.href = {v:"bad", k:"Self-defeating",
      d:"This page is both an hreflang alternate and noindexed, so it cannot be served to anyone. The rest of the cluster loses this language."};
  } else {
    out.href = {v:"ok", k:"Valid", d:"Reciprocal links, all members indexable. This is what a working cluster looks like."};
  }

  // 6. conflicts worth naming
  if(blocked && s.meta !== "none")
    note("bad", "Disallow and noindex together",
      "This is the most common mistake in the list. The two look like they reinforce each other and they cancel: the disallow prevents the noindex from ever being read. If you want a page out of the index, allow it to be crawled and let the noindex be seen.");
  if(blocked && s.sitemap === "yes")
    note("warn", "Blocked and submitted",
      "The sitemap asks for the URL to be crawled while robots.txt refuses. Pick one.");
  if(noindex && s.sitemap === "yes")
    note("warn", "Noindex and submitted",
      "The sitemap nominates this URL for indexing and the page says not to index it. Not fatal, but it is a contradiction and it shows up as coverage noise.");
  if(noindex && s.canon === "other")
    note("bad", "Canonical and noindex on the same page",
      "A canonical says “treat these as one page”; noindex says “drop this one”. Combined, the noindex can end up being applied to the whole cluster, including the page you wanted to keep. Use one or the other.");
  if(s.canon === "blocked")
    note("bad", "Canonical target is blocked",
      "The nominated URL cannot be fetched, so it cannot be verified or indexed. The consolidation you intended does not happen, and both URLs lose.");
  if(s.status === "301" && s.sitemap === "yes")
    note("warn", "Redirecting URL in the sitemap",
      "Sitemaps should list the destination. Listing the redirect wastes crawl requests and muddies coverage reporting.");
  if((s.status === "404" || s.status === "410") && s.sitemap === "yes")
    note("bad", "Dead URL in the sitemap",
      "You are asking for a URL that returns nothing. It is a reliable way to have your sitemap treated as unreliable.");
  if(s.meta === "nofollow" || s.meta === "noindexnofollow")
    note("warn", "nofollow on the page",
      "This affects the links out of the page, not whether the page itself is indexed. It stops this page passing authority to anything it links to, including your own pages.");
  if(s.status === "503" && s.sitemap === "yes")
    note("warn", "Submitted while unavailable",
      "503 is the right status for genuine downtime. Sustained 503s do eventually cost you indexing, so it is a holding position, not a strategy.");
  if(!out.notes.length)
    note("ok", "No conflicts", "Every directive here can be obeyed, and none of them cancels another.");

  return out;
}

const TERMDEFS = {
 robotstxt:{n:"robots.txt",
  s:"A file at the root of a domain saying which paths a crawler may request.",
  t:"It controls crawling, not indexing. A disallowed URL is never fetched, which means nothing inside the page — noindex, canonical, hreflang — can be read. It can still be indexed from external links, with no snippet.",
  e:"Disallow: /checkout/ stops the fetch. It does not remove anything already indexed.",
  c:"Use it to keep crawlers out of places that waste requests: internal search, infinite filters, session parameters.",
  i:"Use it to remove a page from the index.",
  q:"The page stays indexed and you have removed your own ability to tell the engine otherwise."},
 noindex:{n:"noindex",
  s:"A directive telling a search engine not to keep this page in its index.",
  t:"Delivered as a meta tag in the HTML or an X-Robots-Tag HTTP header. The header version works for files with no HTML, such as PDFs. Either way the page must be crawlable for the directive to be read at all.",
  e:'<meta name="robots" content="noindex">  or  X-Robots-Tag: noindex',
  c:"Allow crawling, serve the noindex, and leave it in place until the page has dropped out.",
  i:"Add noindex and disallow the path at the same time.",
  q:"The crawler stops fetching, never sees the directive, and the page can stay indexed indefinitely."},
 canonical:{n:"Canonical tag",
  s:"A pointer saying which URL should represent a set of near-identical pages.",
  t:"A hint, not an instruction. It is weighed against internal links, sitemaps, redirects and how similar the pages actually are. A canonical pointing at substantially different content is routinely overruled, and so is one whose target cannot be fetched.",
  e:'<link rel="canonical" href="https://example.com/product">',
  c:"Self-reference by default, and point elsewhere only when the pages really are the same thing.",
  i:"Point a canonical at a page that is blocked, noindexed, or about something else.",
  q:"The hint is dropped and the engine picks its own canonical, which may be a parameter variant you never wanted ranking."},
 hreflang:{n:"hreflang",
  s:"Annotations saying which language or region version of a page to serve.",
  t:"It must be reciprocal: every page in a cluster has to name every other, including itself. A single missing return link invalidates the annotation. Members must also be indexable, since an alternate that cannot be served is not an alternate.",
  e:'<link rel="alternate" hreflang="en-gb" href="...">',
  c:"Generate the cluster from one source so the reciprocity cannot drift, and validate it after every release.",
  i:"Add hreflang on the pages you remember and assume it works.",
  q:"The whole cluster is discarded with no error anywhere, and the wrong regional page keeps being served."},
 xrobots:{n:"X-Robots-Tag",
  s:"The same directives as the meta robots tag, delivered as an HTTP header.",
  t:"Because it is a header it applies to any file type, not just HTML, which makes it the only way to noindex a PDF or an image. It is also easy to set globally and forget, which is how whole staging environments end up noindexed in production.",
  e:"X-Robots-Tag: noindex, nofollow",
  c:"Check response headers, not just page source, when auditing why something is missing.",
  i:"Audit only the HTML.",
  q:"A noindex in a header is invisible in view-source and can go unnoticed for months."},
 status:{n:"Status codes that matter here",
  s:"200 exists, 301 moved, 404 missing, 410 deliberately gone, 503 temporarily unavailable.",
  t:"301 consolidates signals into the destination. 410 is a stronger, faster statement than 404 but the end state is the same. 503 is the correct response during genuine downtime and is treated as temporary — for a while.",
  c:"Use 410 when you meant it, 503 during planned maintenance, and 301 only to a genuinely equivalent page.",
  i:"Redirect everything removed to the home page.",
  q:"Those redirects tend to be treated as soft 404s, so you get neither the consolidation nor the clean removal."},
 sitemap:{n:"XML sitemap",
  s:"A list of URLs you are nominating for crawling.",
  t:"A discovery aid and a statement of intent. It passes no authority and overrides nothing. Its value depends on being accurate, so URLs that redirect, 404 or carry noindex devalue the whole file as a signal.",
  c:"List canonical, indexable, 200-returning URLs only, and regenerate it from the live site.",
  i:"Dump every URL the CMS knows about into it.",
  q:"The file stops being treated as a reliable signal, which costs you on the pages that needed the help."}
};

const DD = [
 {k:"Removing a page properly",
  do:["Allow crawling and serve noindex, then wait for it to drop out.","Use 410 when the page is deliberately gone for good.","Remove it from the sitemap once it is out of the index."],
  dont:["Disallow it in robots.txt and add noindex at the same time.","Delete it and leave a soft 404.","Redirect it to the home page because something had to be done."],
  out:"A page that actually leaves the index, on a timetable you can observe."},
 {k:"Using robots.txt",
  do:["Block places that waste requests: internal search, session parameters, endless filter combinations.","Check nothing you need rendered is blocked, including CSS and JS.","Treat it as a crawl-budget tool."],
  dont:["Use it to hide content, which it does not do.","Block a URL you have also canonicalised to.","Block a URL you want removed from the index."],
  out:"Requests spent where they are worth spending, and directives that can still be read."},
 {k:"Canonicals and hreflang",
  do:["Self-reference canonicals by default.","Generate hreflang clusters from a single source of truth.","Validate reciprocity automatically after each release."],
  dont:["Combine a cross-domain canonical with noindex.","Point canonicals at blocked or noindexed URLs.","Hand-maintain hreflang across more than about three locales."],
  out:"Signals that are consistent enough to be believed."}
];

const MYTHS = [
 ["robots.txt removes pages from Google.","It prevents crawling. A blocked URL with external links pointing at it can stay indexed with no description, and by blocking it you have removed the only way to tell the engine to drop it. Try the second preset on this page."],
 ["noindex and disallow together are belt and braces.","They cancel. The disallow stops the fetch, so the noindex is never read. It is the single most common way a page that was supposed to be removed stays indexed for months."],
 ["A canonical tag is an instruction.","It is a hint, weighed against internal links, sitemaps, redirects and actual page similarity. Point one at a blocked or substantially different page and it is routinely ignored."],
 ["hreflang works as long as you add it to the important pages.","It only works reciprocally. One missing return link discards the annotation for the cluster, with no error raised anywhere and no change in the interface to tell you."]
];

/* ---------- render ---------- */
const PILL = {ok:"p-ok", warn:"p-warn", bad:"p-bad"};
function verdictCard(k, r){
  return `<div class="minicard" style="background:var(--surface)">
    <span class="lbl">${esc(k)}</span>
    <span class="doc__pill ${PILL[r.v]}" style="align-self:flex-start;padding:4px 10px">${esc(r.k)}</span>
    <p>${esc(r.d)}</p></div>`;
}

function render(){
  const r = evaluate(state);
  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Rules engine</span>
      <h2 class="h2" style="font-size:21px">Set each directive and see what survives</h2>
      <p style="font-size:14px;color:var(--ink-2)">Eight inputs, one URL. Start from a common mistake or set them yourself.</p>
    </div>
    <div class="sim__bd">
      <div>
        <div style="font-family:var(--display);font-weight:600;font-size:14.5px;margin-bottom:8px">Common situations</div>
        <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(192px,1fr))">
          ${PRESETS.map((p,i)=>`<button class="opt" type="button" data-act="preset" data-i="${i}" aria-pressed="${state.preset===i}">
            <b style="font-size:13.5px">${esc(p.k)}</b></button>`).join("")}
        </div>
      </div>

      <div class="grid g2" style="gap:13px">${FIELDS.map(f => `<div class="minicard" style="background:var(--surface-2)">
        <span class="lbl">${esc(f.k)}</span>
        <div class="stack" style="gap:5px">${f.opts.map(([lab,val]) => `<button type="button" data-act="field" data-f="${f.id}" data-v="${esc(val)}"
          style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;cursor:pointer;font:inherit;font-size:13px;
                 border:1px solid ${state[f.id]===val ? "var(--accent)" : "var(--line)"};border-radius:var(--r-sm);padding:7px 10px;
                 background:${state[f.id]===val ? "var(--accent-soft)" : "var(--surface)"};color:${state[f.id]===val ? "var(--accent-ink)" : "var(--ink-2)"};
                 font-weight:${state[f.id]===val ? "600" : "400"}">
          <i style="width:7px;height:7px;border-radius:99px;flex:none;background:${state[f.id]===val ? "var(--accent)" : "var(--line-2)"}"></i>${esc(lab)}</button>`).join("")}</div>
      </div>`).join("")}</div>

      <div class="out">
        <div class="panelrow">
          ${verdictCard("Will it be crawled?", r.crawl)}
          ${verdictCard("Will it be indexed?", r.index)}
          ${verdictCard("Which URL represents it?", r.canon)}
          ${verdictCard("Is hreflang working?", r.href)}
        </div>
        <div>
          <span class="lbl" style="font-size:10.5px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-3)">Conflicts and consequences</span>
          <div class="stack" style="gap:8px;margin-top:8px">${r.notes.map(n => `<div class="doc">
            <span class="doc__pill ${PILL[n.sev]}">${n.sev === "ok" ? "Clear" : n.sev === "warn" ? "Caution" : "Conflict"}</span>
            <span class="min0"><b style="font-family:var(--display);font-size:13.5px;display:block">${esc(n.k)}</b>
            <span style="font-size:13px;color:var(--ink-2)">${esc(n.d)}</span></span></div>`).join("")}</div>
        </div>
        <div class="disclaim">${ICON.info}<span><b>How this works.</b> Every outcome above is produced by a rule, and the rule is written out beside it — there is no scoring and no estimate anywhere on this page. The rules follow documented behaviour for crawling and indexing directives. What no rules engine can tell you is timing: dropping out of an index takes days to weeks, a canonical can be reassessed at any point, and "eligible for indexing" is not the same as indexed.</span></div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">The one that catches everyone</h2></div>
    <div class="keynote">${ICON.key}<div><b>Disallow plus noindex cancel each other</b>
      <p>They read like reinforcement and they are a contradiction. robots.txt stops the request, so the noindex inside the page is never fetched, never read, and never obeyed. If external links point at the URL it can sit in the index indefinitely with no description — and you have removed your own ability to say otherwise. To remove a page: allow the crawl, serve the noindex, wait.</p></div></div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Handling directives</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "sg")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-crawler-view.html'">${ICON.back}<span><small>Related</small><b>What the crawler sees</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

setTerms(TERMDEFS);
on("preset", b => { const i = +b.dataset.i; Object.assign(state, PRESETS[i].s, {preset: i}); render(); });
on("field", b => {
  state[b.dataset.f] = b.dataset.v;
  const hit = PRESETS.findIndex(p => Object.entries(p.s).every(([k, v]) => state[k] === v));
  state.preset = hit >= 0 ? hit : null;
  render();
});
render();
