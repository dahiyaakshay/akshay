/* ===========================================================
   render.js — what the crawler sees versus what the visitor sees
   Five prepared fixtures. Each declares what is in the served
   HTML, what JavaScript adds, and what is in the HTML but
   hidden by CSS. The toggles decide which layers survive.
   =========================================================== */
"use strict";

const FIXTURES = [
{id:"spa", k:"A visually built marketing page", tag:"Framer, Webflow, React",
 what:"The kind of page a visual builder or a React app produces: the served HTML is a shell, and everything readable arrives after the bundle runs.",
 server:{words:38, headings:[], links:4, sd:0},
 client:{words:742, headings:["H1 Managed infrastructure for research teams","H2 What is included","H2 How onboarding works","H2 Pricing"], links:18, sd:2},
 hidden:{words:0, headings:[]},
 fix:"Server-render or pre-render the content. Check the served HTML with JavaScript disabled, not the rendered DOM in devtools — they are different documents and only one of them is guaranteed to be read.",
 verdict:"Everything that matters depends on rendering happening."},

{id:"consent", k:"An article behind a cookie wall", tag:"WordPress, consent plugin",
 what:"The served HTML contains the consent notice. The article is injected only after someone accepts, so it is behind an interaction rather than behind JavaScript alone.",
 server:{words:124, headings:["H1 Before you continue"], links:3, sd:0},
 client:{words:868, headings:["H1 Choosing a supplier","H2 What to ask","H2 Red flags","H2 Contracts"], links:11, sd:1},
 hidden:{words:0, headings:[]},
 consent:true,
 fix:"Serve the content and apply the consent gate to tracking rather than to the article. A wall that blocks content for an unauthenticated visitor blocks it for every crawler, whether or not it renders.",
 verdict:"Rendering does not help. Nobody clicks accept."},

{id:"tabs", k:"A tabbed FAQ", tag:"Any platform",
 what:"All twelve answers are in the served HTML. Eleven of them are hidden by CSS until a tab is clicked.",
 server:{words:338, headings:["H1 Frequently asked questions","H2 Delivery"], links:9, sd:1},
 client:{words:0, headings:[], links:0, sd:0},
 hidden:{words:614, headings:["H2 Returns","H2 Warranty","H2 International","H2 Business accounts"]},
 fine:true,
 fix:"Nothing. This pattern is fine. Content hidden by CSS is in the HTML and gets indexed — the common advice that it is penalised has not matched behaviour for years. Keep the panels in the markup rather than fetching them on click.",
 verdict:"The one that looks risky and is not."},

{id:"scroll", k:"An infinite-scroll listing", tag:"Ecommerce, directories",
 what:"Twelve products in the served HTML and forty-eight more appended as you scroll. There are no pagination links anywhere.",
 server:{words:286, headings:["H1 All products"], links:12, sd:12},
 client:{words:1140, headings:[], links:48, sd:48},
 scrollGated:true,
 hidden:{words:0, headings:[]},
 fix:"Add real paginated URLs that work without JavaScript, and keep the infinite scroll as an enhancement on top. The problem here is discovery, not text: those forty-eight products have no crawlable path to them at all.",
 verdict:"The text is fine. The links are the casualty."},

{id:"hero", k:"A hero image carrying the headline", tag:"Design-led sites",
 what:"The main headline is set inside the hero image. The alt attribute is empty, which is correct for a decorative image and wrong for this one.",
 server:{words:312, headings:["H2 How it works","H2 Case studies"], links:14, sd:1},
 client:{words:0, headings:[], links:0, sd:0},
 hidden:{words:0, headings:[]},
 noH1:true,
 fix:"Set the headline as live text and let the image sit behind it. If it genuinely has to be an image, the alt text must carry the words — an empty alt on an image carrying the page's only headline deletes the headline.",
 verdict:"Renders perfectly. Arrives with no headline."}
];

const MODES = [
 {id:"modern", k:"Renders JavaScript", d:"Fetches, runs the page, then indexes the result.", js:true},
 {id:"classic", k:"Does not render", d:"Indexes the HTML as served. Most crawlers that are not a major search engine work this way.", js:false}
];

const state = {fx: 0, mode: "modern", css: true};

function analyse(f, mode){
  const js = MODES.find(m => m.id === mode).js;
  const jsApplies = js && !f.consent;              // a consent wall is never accepted
  const linksApply = js && !f.consent;             // scroll-gated links still need the scroll
  const crawler = {
    words: f.server.words + (jsApplies ? f.client.words : 0) + f.hidden.words,
    headings: [...f.server.headings, ...(jsApplies ? f.client.headings : []), ...f.hidden.headings],
    links: f.server.links + (linksApply && !f.scrollGated ? f.client.links : 0),
    sd: f.server.sd + (jsApplies && !f.scrollGated ? f.client.sd : 0)
  };
  const visitor = {
    words: f.server.words + (f.consent ? f.client.words : f.client.words) + f.hidden.words,
    headings: [...f.server.headings, ...f.client.headings, ...f.hidden.headings],
    links: f.server.links + f.client.links,
    sd: f.server.sd + f.client.sd
  };
  const lost = Math.max(0, visitor.words - crawler.words);
  // The headline loss is whichever signal fares worst, not words alone — the
  // scroll fixture loses no text at all and still loses 80% of its links.
  const sigs = [
    {k:"of the text", a:visitor.words, b:crawler.words},
    {k:"of the headings", a:visitor.headings.length, b:crawler.headings.length},
    {k:"of the links", a:visitor.links, b:crawler.links},
    {k:"of the structured data", a:visitor.sd, b:crawler.sd}
  ].filter(x => x.a > 0).map(x => ({...x, r: x.b / x.a}));
  const worst = sigs.reduce((m, x) => x.r < m.r ? x : m, sigs[0] || {k:"", a:0, b:0, r:1});
  return {crawler, visitor, lost, worst, pct: visitor.words ? crawler.words / visitor.words : 1, js};
}

const TERMDEFS = {
 rendering:{n:"Rendering",
  s:"Running a page's JavaScript so that whatever it builds becomes part of the document.",
  t:"A major search engine fetches the HTML, queues the page, runs it in a headless browser, and indexes what results. The queue is the important part: rendering is deferred and the delay is not guaranteed. Most other crawlers — smaller engines, monitoring tools, the majority of AI crawlers — do not render at all.",
  e:"Disable JavaScript in your browser and reload. That document, not the one in devtools, is what every non-rendering crawler receives.",
  c:"Put anything that must be found into the served HTML.",
  i:"Verify content by inspecting the rendered DOM.",
  q:"Devtools shows the page after rendering, so the check passes while the served HTML is empty."},
 ssr:{n:"Server-side rendering",
  s:"Building the HTML on the server so it arrives complete.",
  t:"The page is assembled before it is sent, so the first response already contains the text, headings and links. Pre-rendering and static generation achieve the same result at build time instead of per request. All three remove the dependency on anything running in the client.",
  c:"Use it for anything that has to be discovered or indexed.",
  i:"Treat a client-rendered page as equivalent because one search engine can usually render it.",
  q:"You are relying on a rendering queue you cannot observe, and on every other crawler behaving like that one."},
 csshidden:{n:"Content hidden by CSS",
  s:"Text that is in the HTML but not visible until someone interacts.",
  t:"Tabs, accordions and collapsed sections. The text is in the document, so it is available to be indexed. The long-standing belief that hidden text is penalised does not match observed behaviour — the thing that matters is whether the text is in the HTML at all.",
  e:"The tabbed FAQ on this page: eleven of twelve answers are hidden and all twelve are in the document.",
  c:"Keep panel content in the markup rather than fetching it when the tab is clicked.",
  i:"Fetch each tab's content on click to keep the page light.",
  q:"Now it is not in the document, and the distinction between hidden and absent is the one that counts."},
 discovery:{n:"Discovery",
  s:"How a crawler finds a URL in the first place.",
  t:"Through links in documents it has already fetched, and through sitemaps. A URL that exists but has no crawlable path to it is not going to be found by crawling, however good the page is. This is a separate problem from whether the page can be read once reached.",
  e:"The infinite-scroll listing here: forty-eight products exist and twelve are reachable.",
  c:"Give every page at least one real href that works with JavaScript disabled.",
  i:"Rely on a scroll handler or an onclick to reach a page.",
  q:"The pages are invisible to crawling, and a sitemap alone will not give them internal link support."},
 structured:{n:"Structured data",
  s:"Machine-readable markup describing what a page contains.",
  t:"Usually JSON-LD. Injected by JavaScript it depends on rendering like everything else, so a non-rendering crawler receives none of it. It can enable specific search features; it does not guarantee any of them, and markup describing something not present on the page is a policy problem.",
  c:"Emit it server-side alongside the content it describes.",
  i:"Inject it with a tag manager.",
  q:"Any crawler that does not render sees a page with no markup at all."},
 alt:{n:"Alt text",
  s:"The text alternative for an image.",
  t:"It serves two jobs: describing the image to anyone who cannot see it, and carrying any words that exist only inside the image. An empty alt is correct for a purely decorative image and destructive for one carrying a headline.",
  e:"The hero fixture here: a headline rendered into a JPEG, with alt=\"\".",
  c:"Set headlines as live text and reserve images for pictures.",
  i:"Export a styled headline as an image because the font was easier that way.",
  q:"The page loses its heading entirely, for search engines and for screen readers alike."}
};

const DD = [
 {k:"Checking a page properly",
  do:["View the served HTML, not the rendered DOM — disable JavaScript, or fetch the URL with curl.","Check headings, links and structured data separately; they fail independently.","Test the templates that matter, not just the home page."],
  dont:["Inspect the DOM in devtools and conclude the content is there.","Assume one search engine's rendering covers every crawler.","Check once at launch and never again."],
  out:"You find out what is actually served before something depends on it."},
 {k:"Building pages that survive",
  do:["Server-render or pre-render anything that must be found.","Give every destination a real href.","Emit structured data server-side.","Keep tab and accordion content in the markup."],
  dont:["Gate content behind consent, a scroll handler or a click.","Render headlines into images.","Inject structured data from a tag manager."],
  out:"A page whose content does not depend on anything running successfully."},
 {k:"When it is already broken",
  do:["Fix discovery first — unreachable pages cost more than unreadable ones.","Add paginated URLs beneath infinite scroll.","Move the consent gate onto tracking rather than content."],
  dont:["Add a sitemap and consider discovery solved.","Patch it by asking for more crawling."],
  out:"Pages that can be reached, then read, in that order."}
];

const MYTHS = [
 ["Google renders JavaScript, so it does not matter.","It usually does, on a deferred queue you cannot observe. Everything else mostly does not: smaller search engines, monitoring tools and the majority of AI crawlers index what was served. Switch the crawler on this page to the non-rendering mode to see what that costs."],
 ["Content hidden behind tabs gets devalued.","It is in the HTML, which is the thing that decides. The tabbed fixture here loses nothing in either mode. What does lose content is fetching the panel when the tab is clicked, because then it is not in the document at all."],
 ["If it looks right in devtools, it is fine.","Devtools shows the rendered DOM. The served HTML is a different document, and for non-rendering crawlers it is the only one. Disable JavaScript and reload to see what the second group receives."],
 ["A sitemap fixes infinite scroll.","It helps a crawler find the URLs. It gives them no internal links, so they get no authority and little crawl priority. The products are discovered and then treated as unimportant, which is a quieter version of the same problem."]
];

/* ---------- render ---------- */
function barRow(label, a, b, color){
  const max = Math.max(a, b, 1);
  return `<div style="display:flex;gap:10px;align-items:center;font-size:12.5px">
    <span style="width:118px;flex:none;color:var(--ink-2)">${esc(label)}</span>
    <span style="flex:1;min-width:0;height:9px;border-radius:99px;background:var(--line);overflow:hidden">
      <i style="display:block;height:100%;width:${(b/max*100).toFixed(1)}%;background:${color};transition:width .35s var(--ease)"></i></span>
    <span style="font-family:var(--mono);font-size:11.5px;width:94px;text-align:right;flex:none">${b.toLocaleString()} / ${a.toLocaleString()}</span>
  </div>`;
}

function render(){
  const f = FIXTURES[state.fx];
  const r = analyse(f, state.mode);
  const mode = MODES.find(m => m.id === state.mode);

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Five fixtures</span>
      <h2 class="h2" style="font-size:21px">Turn rendering off and see what is left</h2>
      <p style="font-size:14px;color:var(--ink-2)">Each page here loses its content a different way. One of them loses nothing, and it is the one people worry about most.</p>
    </div>
    <div class="sim__bd">
      <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(192px,1fr))">
        ${FIXTURES.map((x,i)=>`<button class="opt" type="button" data-act="fx" data-i="${i}" aria-pressed="${state.fx===i}">
          <b style="font-size:13.5px">${esc(x.k)}</b><span>${esc(x.tag)}</span></button>`).join("")}
      </div>

      <div>
        <div style="font-family:var(--display);font-weight:600;font-size:14.5px;margin-bottom:7px">Which kind of crawler</div>
        <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">
          ${MODES.map(m=>`<button class="opt" type="button" data-act="mode" data-m="${m.id}" aria-pressed="${state.mode===m.id}">
            <b style="font-size:13.5px">${esc(m.k)}</b><span>${esc(m.d)}</span></button>`).join("")}
        </div>
      </div>

      <div class="note">${ICON.info}<span>${esc(f.what)}</span></div>

      <div class="out">
        <div class="panelrow">
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:var(--ok)">What the visitor gets</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.visitor.words.toLocaleString()} words</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${r.visitor.headings.length} heading${r.visitor.headings.length === 1 ? "" : "s"} · ${r.visitor.links} links · ${r.visitor.sd} structured-data items</span>
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:${r.pct > 0.9 ? "var(--ok)" : r.pct > 0.5 ? "var(--warn)" : "var(--bad)"}">What the crawler gets</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.crawler.words.toLocaleString()} words</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${r.crawler.headings.length} heading${r.crawler.headings.length === 1 ? "" : "s"} · ${r.crawler.links} links · ${r.crawler.sd} structured-data items</span>
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:${r.worst.r < 0.99 ? "var(--bad)" : f.noH1 ? "var(--warn)" : "var(--ok)"}">Worst loss</span>
            <b style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em">${r.worst.r < 0.99 ? (100 - r.worst.r * 100).toFixed(0) + "%" : f.noH1 ? "no H1" : "nothing"}</b>
            <span style="font-size:12.5px;color:var(--ink-2)">${r.worst.r < 0.99
              ? esc(r.worst.k) + " \u2014 " + r.worst.b.toLocaleString() + " of " + r.worst.a.toLocaleString() + " arrives"
              : f.noH1 ? "nothing is lost in transit; the headline was never in the document"
              : "every signal survives intact"}</span>
          </div>
        </div>

        <div class="minicard" style="background:var(--surface)">
          <span class="lbl">Crawler versus visitor, by signal</span>
          <div class="stack" style="gap:7px">
            ${barRow("Words", r.visitor.words, r.crawler.words, r.crawler.words < r.visitor.words ? "var(--bad)" : "var(--ok)")}
            ${barRow("Headings", r.visitor.headings.length, r.crawler.headings.length, r.crawler.headings.length < r.visitor.headings.length ? "var(--bad)" : "var(--ok)")}
            ${barRow("Links discovered", r.visitor.links, r.crawler.links, r.crawler.links < r.visitor.links ? "var(--bad)" : "var(--ok)")}
            ${barRow("Structured data", r.visitor.sd, r.crawler.sd, r.crawler.sd < r.visitor.sd ? "var(--bad)" : "var(--ok)")}
          </div>
        </div>

        <div class="panelrow">
          <div class="minicard" style="background:var(--surface-2)">
            <span class="lbl">Heading outline the crawler receives</span>
            ${r.crawler.headings.length
              ? `<div class="stack" style="gap:4px">${r.crawler.headings.map(h=>`<span style="font-family:var(--mono);font-size:12px">${esc(h)}</span>`).join("")}</div>`
              : `<p style="color:var(--bad)">No headings at all. ${f.noH1 ? "The page's only headline is pixels inside an image with an empty alt attribute." : "Everything structural arrives with the bundle."}</p>`}
            ${f.noH1 ? `<p style="font-size:12px;color:var(--warn)">No H1. The crawler has no idea what this page is called — see ${term("alt","alt text")}.</p>` : ""}
          </div>
          <div class="minicard" style="background:var(--surface-2)">
            <span class="lbl" style="color:${f.fine ? "var(--ok)" : "var(--warn)"}">Verdict</span>
            <p style="font-size:14.5px;font-family:var(--display);font-weight:600">${esc(f.verdict)}</p>
            <p>${esc(f.fix)}</p>
          </div>
        </div>

        ${f.consent && r.js ? `<div class="note warn">${ICON.info}<span><b>Rendering is switched on and it changed nothing.</b> The article is behind an interaction, not behind JavaScript. A crawler does not click accept, so the only document that exists for it is the consent notice — a 124-word page where an 868-word article was supposed to be.</span></div>` : ""}
        ${f.scrollGated && r.js ? `<div class="note warn">${ICON.info}<span><b>The text rendered and the links still did not.</b> Appending products on scroll means the crawler, which does not scroll, finds twelve of sixty. This is a ${term("discovery","discovery")} failure, and it is more expensive than an indexing one: those pages have no crawlable path at all.</span></div>` : ""}
        ${f.fine ? `<div class="note">${ICON.info}<span><b>This one is fine in both modes.</b> All twelve answers are in the served HTML; eleven are hidden by CSS until a tab is clicked. ${term("csshidden","Content hidden by CSS")} is still in the document, and being in the document is what counts.</span></div>` : ""}

        <div class="disclaim">${ICON.info}<span><b>About these fixtures.</b> Five constructed examples, not measurements of a real site — the word counts are representative of pages built each way rather than taken from any one page. What is not constructed is the model: a non-rendering crawler receives the served HTML and nothing else, a consent wall blocks content for anyone who does not accept, scroll-appended links have no crawlable path, and an empty alt on an image removes whatever words were inside it. To check your own page, disable JavaScript and reload, or fetch the URL with curl, and read what comes back.</span></div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">Four different ways to lose a page</h2></div>
    <div class="grid g2">
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--bad)">Lost to rendering</span>
        <p>The content exists and arrives too late for anything that does not run JavaScript. Fixable by rendering on the server, and the fix is usually a build configuration rather than a rewrite.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--bad)">Lost to an interaction</span>
        <p>Consent walls, "load more" buttons, anything requiring a click. Rendering does not help, because the blocker is not JavaScript — it is that nobody is there to press the button.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">Lost to discovery</span>
        <p>The page is perfectly readable and nothing links to it in a way a crawler can follow. More expensive than the other kinds, because the page is not merely misunderstood — it is never requested.</p></div>
      <div class="minicard" style="background:var(--surface)"><span class="lbl" style="color:var(--warn)">Lost to a design decision</span>
        <p>Headlines in images, text baked into graphics, key specifications only in a PDF screenshot. Renders beautifully, carries nothing, and nobody notices because the page looks finished.</p></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Checking and building</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "cv")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Terminology</h2></div>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-signal-conflicts.html'">${ICON.back}<span><small>Related</small><b>Which signal wins</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

setTerms(TERMDEFS);
on("fx", b => { state.fx = +b.dataset.i; render(); });
on("mode", b => { state.mode = b.dataset.m; render(); });
render();
