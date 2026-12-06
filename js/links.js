/* ===========================================================
   links.js — internal links and where authority pools
   PageRank is a real power iteration over the graph the toggles
   build, with damping 0.85 and dangling mass redistributed.
   Click depth is a breadth-first search from the home page.
   =========================================================== */
"use strict";

const BASE = ["home","cat-a","cat-b","cat-c","a1","a2","a3","b1","b2","b3","c1","c2","c3",
              "blog","post-1","post-2","post-3","about","contact"];
const LABEL = {
 home:"Home", "cat-a":"Category A", "cat-b":"Category B", "cat-c":"Category C",
 a1:"Product A1", a2:"Product A2", a3:"Product A3",
 b1:"Product B1", b2:"Product B2", b3:"Product B3",
 c1:"Product C1", c2:"Product C2", c3:"Product C3",
 blog:"Blog index", "post-1":"Post 1", "post-2":"Post 2", "post-3":"Post 3",
 about:"About", contact:"Contact",
 "cat-a-p2":"Category A, page 2", "cat-b-p2":"Category B, page 2", "cat-c-p2":"Category C, page 2",
 "all-products":"View all products"
};
const CAT = {a1:"cat-a",a2:"cat-a",a3:"cat-a",b1:"cat-b",b2:"cat-b",b3:"cat-b",c1:"cat-c",c2:"cat-c",c3:"cat-c"};
const PRODUCTS = Object.keys(CAT);
const POSTS = ["post-1","post-2","post-3"];
const CATS = ["cat-a","cat-b","cat-c"];
const KIND = p => PRODUCTS.includes(p) ? "product"
  : CATS.includes(p) || p.endsWith("-p2") ? "category"
  : POSTS.includes(p) || p === "blog" ? "editorial"
  : p === "home" || p === "all-products" ? "hub" : "utility";

const TOGGLES = [
 {id:"navcats", k:"Nav links to categories and the blog", d:"The usual primary navigation, on every page.", on:true},
 {id:"footer", k:"Footer links to About and Contact", d:"Also on every page. Two links × every page.", on:true},
 {id:"crumbs", k:"Breadcrumbs on products", d:"Each product links back up to its category.", on:true},
 {id:"navall", k:"Mega nav listing every product", d:"Every product reachable from every page.", on:false},
 {id:"paginate", k:"Paginate categories", d:"Only the first product on page one; the rest move to page two.", on:false},
 {id:"siblings", k:"Products cross-link to a sibling", d:"A “you may also like” link within the category.", on:false},
 {id:"blog2product", k:"Posts link to a product", d:"One contextual link from each post into the catalogue.", on:false},
 {id:"hub", k:"A view-all hub linked from the nav", d:"One page that lists all nine products.", on:false},
 {id:"orphan", k:"Orphan product C3", d:"Remove every internal link pointing at it.", on:false}
];

const state = {opt: Object.fromEntries(TOGGLES.map(t => [t.id, t.on])), prev: null, sel: null};

function buildGraph(o){
  const e = {}; BASE.forEach(p => e[p] = new Set());
  const nav = ["home"];
  if(o.navcats) nav.push("cat-a","cat-b","cat-c","blog");
  if(o.navall) nav.push(...PRODUCTS);
  if(o.hub){ e["all-products"] = new Set(); nav.push("all-products"); }
  Object.keys(e).forEach(p => nav.forEach(t => { if(t !== p && e[t]) e[p].add(t); }));

  if(o.footer) Object.keys(e).forEach(p => ["about","contact"].forEach(t => { if(t !== p) e[p].add(t); }));

  CATS.forEach(c => {
    const kids = PRODUCTS.filter(k => CAT[k] === c);
    if(o.paginate){
      const p2 = c + "-p2";
      e[p2] = e[p2] || new Set();
      e[c].add(kids[0]); e[c].add(p2);
      kids.slice(1).forEach(k => e[p2].add(k));
      e[p2].add(c);
      // the second page is in the nav's reach only through its category
      Object.keys(e).forEach(p => { if(e[p].has(c) && p !== p2) {} });
    } else kids.forEach(k => e[c].add(k));
  });

  if(o.crumbs) PRODUCTS.forEach(p => e[p].add(CAT[p]));
  if(o.siblings) CATS.forEach(c => {
    const kids = PRODUCTS.filter(k => CAT[k] === c);
    kids.forEach((k,i) => e[k].add(kids[(i+1) % kids.length]));
  });

  POSTS.forEach((p,i) => { e.blog.add(p); e[p].add("blog"); if(o.blog2product) e[p].add(PRODUCTS[i*3]); });
  if(o.hub){ PRODUCTS.forEach(p => e["all-products"].add(p)); e["all-products"].add("home"); }
  if(o.orphan) Object.keys(e).forEach(p => e[p].delete("c3"));
  return e;
}

function pagerank(e, d = 0.85, iters = 120, tol = 1e-11){
  const nodes = Object.keys(e), n = nodes.length;
  let pr = {}; nodes.forEach(p => pr[p] = 1 / n);
  for(let it = 0; it < iters; it++){
    let dangling = 0;
    nodes.forEach(p => { if(e[p].size === 0) dangling += pr[p]; });
    const nxt = {};
    nodes.forEach(p => nxt[p] = (1 - d) / n + d * dangling / n);
    nodes.forEach(p => {
      if(!e[p].size) return;
      const share = pr[p] / e[p].size;
      e[p].forEach(t => { if(t in nxt) nxt[t] += d * share; });
    });
    let diff = 0; nodes.forEach(p => diff += Math.abs(nxt[p] - pr[p]));
    pr = nxt;
    if(diff < tol) break;
  }
  return pr;
}
function depths(e, start = "home"){
  const d = {[start]: 0}, q = [start];
  while(q.length){ const u = q.shift(); (e[u] || new Set()).forEach(v => { if(!(v in d)){ d[v] = d[u] + 1; q.push(v); } }); }
  return d;
}
function inlinks(e){
  const i = {}; Object.keys(e).forEach(p => i[p] = []);
  Object.entries(e).forEach(([p, outs]) => outs.forEach(t => { if(i[t]) i[t].push(p); }));
  return i;
}

const TERMDEFS = {
 pagerank:{n:"PageRank",
  s:"A score for how much link authority a page ends up holding.",
  t:"Modelled as a random surfer: they follow a link at random, and now and then jump to a random page instead. PageRank is the long-run share of time spent on each page. It is computed by repeating one step until the numbers stop moving — which is exactly what runs on this page.",
  e:"Damping 0.85 means the surfer follows a link 85% of the time and teleports 15% of the time.",
  c:"Use it to reason about where link emphasis goes, and check that your important pages are receiving it.",
  i:"Treat the original 2000s toolbar PageRank number as a current Google ranking signal.",
  q:"The published metric is long gone. Link-based authority still exists inside search engines, but no public number represents it, and the model here is the academic algorithm rather than anything Google runs."},
 damping:{n:"Damping factor",
  s:"How often the model assumes someone follows a link rather than starting somewhere new.",
  t:"The constant, conventionally 0.85, that splits the score between link-following and teleportation. The teleport term is why no page can reach zero, even with no inlinks at all, and why the scores always sum to one.",
  e:"Orphan C3 on this page: its score falls to the teleport floor, not to nothing."},
 dangling:{n:"Dangling page",
  s:"A page with no outgoing internal links.",
  t:"It absorbs authority and passes none on. Standard practice, used here, is to redistribute its share across every page so the totals still sum to one — modelling a surfer who gives up and jumps elsewhere.",
  e:"A PDF, or a thank-you page with the navigation stripped out."},
 depth:{n:"Click depth",
  s:"The fewest clicks from the home page to reach a page.",
  t:"Breadth-first distance through the internal link graph. It is a separate idea from PageRank: a page can be shallow and weak, or deep and strong. Depth tends to track discovery and crawl frequency; PageRank tracks emphasis.",
  e:"Paginating a category moves the products behind it from depth 2 to depth 3.",
  c:"Keep pages that matter commercially within about three clicks.",
  i:"Treat depth as the whole story and ignore how many links actually point at a page.",
  q:"A page one click from home, linked only once from a mega menu, is shallow and still carries very little emphasis."},
 orphan:{n:"Orphan page",
  s:"A page with no internal links pointing at it.",
  t:"It can still be in a sitemap, still be crawled, and still rank. What it cannot do is receive internal authority or be discovered by following links, which usually means it is crawled less often and treated as less important.",
  e:"Switch on the orphan toggle here and watch C3 become unreachable while its score drops to the teleport floor.",
  c:"Audit for orphans against your sitemap and your crawl — they are invisible in a crawl that starts from the home page.",
  i:"Assume that if a page is in the sitemap, internal linking does not matter.",
  q:"The page keeps existing and quietly stops competing."},
 nofollow:{n:"nofollow",
  s:"An attribute saying a link should not pass endorsement.",
  t:"On internal links it is almost never useful. The old practice of sculpting PageRank by nofollowing links to low-value pages stopped working when the share taken by a nofollowed link began being dropped rather than redistributed.",
  c:"Use it for untrusted user-generated links, and leave internal links alone.",
  i:"Nofollow internal links to concentrate authority.",
  q:"The authority is not redirected anywhere. It is simply lost."},
 anchor:{n:"Anchor text",
  s:"The words someone clicks.",
  t:"It describes what the destination is about, which is a separate signal from how much authority the link carries. This page models quantity and structure only; it has nothing to say about anchor text, which matters and is not captured here.",
  c:"Write anchors that describe the destination.",
  i:"Use the same anchor everywhere, or “click here”.",
  q:"The link still passes authority and tells the engine nothing about what it points at."}
};

const DD = [
 {k:"Structure",
  do:["Link to the pages that matter commercially from somewhere that appears on every page.","Keep important pages within about three clicks of home.","Give every page at least one inlink from a relevant page.","Check what paginating a listing does to the pages behind page one."],
  dont:["Treat a sitemap as a substitute for internal links.","Bury products behind filters and pagination only.","Add a mega nav listing everything and call it done."],
  out:"Emphasis that matches what the business actually cares about."},
 {k:"Measuring it",
  do:["Crawl from the home page and compare the result against your sitemap.","List pages by inlink count and look at the bottom of that list.","Check depth and inlink count together, not one of them."],
  dont:["Judge internal linking by how the navigation looks.","Assume a page is fine because it exists.","Use any single public metric as authority."],
  out:"Orphans and starved pages found before they cost you anything."},
 {k:"Common fixes",
  do:["Link from high-authority editorial pages into commercial ones.","Replace deep pagination with filtered hubs that are themselves linked.","Give near-orphans a home in a relevant listing."],
  dont:["Nofollow internal links to sculpt authority.","Add reciprocal links everywhere to flatten the site.","Link every page to every page."],
  out:"Fewer starved pages, without flattening the structure that gave the site meaning."}
];

const MYTHS = [
 ["Flatter is always better.","Try the mega nav toggle. Products go from holding about 17% of the site's authority to over half — but every hub page drops, and the structure that told a search engine which pages were important is gone. Flattening redistributes emphasis; it does not create any."],
 ["A page in the sitemap does not need internal links.","A sitemap helps with discovery. It passes no authority and conveys no relative importance. Orphan C3 here stays in the model and still collapses to the floor."],
 ["You can sculpt PageRank by nofollowing internal links.","The share taken by a nofollowed link is dropped, not redistributed to the other links on the page. The practice stopped working a long time ago and the main effect now is losing the authority entirely."],
 ["More internal links to a page is always better.","Authority passed by a page is divided among its outgoing links, so every link you add dilutes the others. The mega nav toggle shows both sides of that at once."]
];

/* ---------- rendering ---------- */
function compute(){
  const e = buildGraph(state.opt);
  return {e, pr: pagerank(e), dp: depths(e), inl: inlinks(e)};
}
const COLOR = {product:"var(--accent)", category:"var(--ok)", editorial:"var(--info)", hub:"var(--warn)", utility:"var(--ink-4)"};

function render(){
  const {e, pr, dp, inl} = compute();
  const pages = Object.keys(pr).sort((a, b) => pr[b] - pr[a]);
  const top = pr[pages[0]];
  const prodShare = PRODUCTS.reduce((a, p) => a + (pr[p] || 0), 0);
  const orphans = pages.filter(p => inl[p].length === 0);
  const unreachable = pages.filter(p => !(p in dp));
  const avgDepth = (pages.filter(p => p in dp).reduce((a, p) => a + dp[p], 0) / pages.filter(p => p in dp).length);

  let movers = "";
  if(state.prev){
    const d = pages.filter(p => state.prev[p] != null)
      .map(p => ({p, d: pr[p] - state.prev[p]}))
      .filter(x => Math.abs(x.d) > 0.0005)
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 4);
    if(d.length) movers = `<div class="note">${ICON.info}<span><b>What that change did.</b> ${d.map(x =>
      `${esc(LABEL[x.p] || x.p)} ${x.d > 0 ? "+" : "−"}${Math.abs(x.d * 100).toFixed(2)} points`).join(" · ")}</span></div>`;
  }

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Editable graph</span>
      <h2 class="h2" style="font-size:21px">A nineteen-page site, and the links between it</h2>
      <p style="font-size:14px;color:var(--ink-2)">Three categories of three products, a blog, two utility pages. Change the link pattern and the distribution recomputes.</p>
    </div>
    <div class="sim__bd">
      <div class="checks">${TOGGLES.map(t => `<label class="chk"><input type="checkbox" data-act="tog" data-i="${t.id}" ${state.opt[t.id] ? "checked" : ""}>
        <span>${esc(t.k)}<small>${esc(t.d)}</small></span></label>`).join("")}</div>

      ${movers}

      <div class="panelrow" style="grid-template-columns:repeat(auto-fit,minmax(168px,1fr))">
        <div class="minicard" style="background:var(--surface)"><span class="lbl">Products hold</span>
          ${meter(prodShare * 100, "var(--accent)", "of all authority", (prodShare * 100).toFixed(1) + "%")}</div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl">Average click depth</span>
          <b style="font-family:var(--display);font-size:24px;font-weight:800">${avgDepth.toFixed(2)}</b>
          <span style="font-size:12px;color:var(--ink-3)">from the home page</span></div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:${orphans.length ? "var(--bad)" : "var(--ok)"}">Orphans</span>
          <b style="font-family:var(--display);font-size:24px;font-weight:800">${orphans.length}</b>
          <span style="font-size:12px;color:var(--ink-3)">${orphans.length ? esc(orphans.map(p => LABEL[p] || p).join(", ")) : "every page has an inlink"}</span></div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:${unreachable.length ? "var(--bad)" : "var(--ok)"}">Unreachable from home</span>
          <b style="font-family:var(--display);font-size:24px;font-weight:800">${unreachable.length}</b>
          <span style="font-size:12px;color:var(--ink-3)">${unreachable.length ? esc(unreachable.map(p => LABEL[p] || p).join(", ")) : "a crawl from home finds everything"}</span></div>
      </div>

      <div>
        <span class="lbl" style="font-size:10.5px;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--ink-3)">Authority per page · select one for its links</span>
        <div class="stack" style="gap:5px;margin-top:9px">${pages.map(p => {
          const k = KIND(p), d = p in dp ? dp[p] : null;
          return `<button type="button" data-act="page" data-p="${esc(p)}" style="display:flex;gap:11px;align-items:center;border:1px solid ${state.sel === p ? "var(--accent)" : "transparent"};background:${state.sel === p ? "var(--accent-soft)" : "transparent"};border-radius:var(--r-sm);padding:5px 8px;cursor:pointer;text-align:left;width:100%">
            <span style="width:128px;flex:none;font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(LABEL[p] || p)}</span>
            <span style="flex:1;min-width:0;height:9px;border-radius:99px;background:var(--line);overflow:hidden">
              <i style="display:block;height:100%;border-radius:99px;width:${(pr[p] / top * 100).toFixed(1)}%;background:${COLOR[k]};transition:width .35s var(--ease)"></i></span>
            <span style="font-family:var(--mono);font-size:11px;width:46px;text-align:right;flex:none">${(pr[p] * 100).toFixed(2)}</span>
            <span class="doc__pill ${d === null ? "p-bad" : d <= 2 ? "p-ok" : "p-warn"}" style="padding:2px 7px;flex:none;width:64px;text-align:center">${d === null ? "no path" : "depth " + d}</span>
            <span style="font-family:var(--mono);font-size:11px;color:var(--ink-4);width:62px;text-align:right;flex:none">${inl[p].length} in</span>
          </button>`;}).join("")}</div>
      </div>

      ${state.sel ? (() => { const p = state.sel; return `<div class="panelrow">
        <div class="minicard" style="background:var(--surface)"><span class="lbl">${esc(LABEL[p] || p)} · linked from (${inl[p].length})</span>
          <p>${inl[p].length ? esc(inl[p].map(x => LABEL[x] || x).join(", ")) : "Nothing links here."}</p></div>
        <div class="minicard" style="background:var(--surface)"><span class="lbl">Links out to (${e[p].size})</span>
          <p>${e[p].size ? esc([...e[p]].map(x => LABEL[x] || x).join(", ")) : "Nothing. This page is dangling, and its share is redistributed."}</p>
          <p style="font-size:12px;color:var(--ink-3)">Each outgoing link carries ${e[p].size ? (pr[p] / e[p].size * 100).toFixed(3) : "0"} points. Adding another link divides the same amount further.</p></div>
      </div>`;})() : ""}

      <div class="disclaim">${ICON.info}<span><b>What is being computed.</b> PageRank by power iteration with damping 0.85, dangling mass redistributed evenly, run to convergence on every change — the algorithm from the original paper, in your browser. Click depth is a breadth-first search from the home page. What this is not: Google's ranking system. It models link structure only, and ignores anchor text, external links, content quality, nofollow handling and everything else. Use it to reason about structure, not to predict positions.</span></div>
      <div class="row"><button class="ig-banner__btn" type="button" data-act="reset">Reset to the default pattern</button></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">Three things the toggles show</h2></div>
    <div class="grid g3">
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--accent)">Flattening is a trade</span>
        <p>Switch on the mega nav. Products go from roughly 17% of the site's authority to over half — and every hub page drops to compensate. Nothing was created. The emphasis moved, and the structure that said which pages mattered went with it.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">Pagination costs a click and a chunk</span>
        <p>Paginate the categories and the products behind page one fall to depth 3 while their share drops by roughly a third. This is the single most common way a catalogue starves itself without anyone noticing.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--ok)">A hub on its own does less than you expect</span>
        <p>Adding a view-all page linked from the nav barely moves the products. One extra link each, divided across nine destinations, from a page that is itself new and weak. Hubs work when they are linked from strong pages and link to few things.</p></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Working with internal links</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "il")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-crawl-budget.html'">${ICON.back}<span><small>Related</small><b>How a crawler spends its budget</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

setTerms(TERMDEFS);
on("tog", b => { state.prev = compute().pr; state.opt[b.dataset.i] = b.checked; state.sel = null; render(); });
on("page", b => { state.sel = state.sel === b.dataset.p ? null : b.dataset.p; render(); });
on("reset", () => { state.prev = compute().pr; state.opt = Object.fromEntries(TOGGLES.map(t => [t.id, t.on])); state.sel = null; render(); });
render();
