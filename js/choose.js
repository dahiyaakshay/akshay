/* ===========================================================
   choose.js — Framer or WordPress
   A weighted questionnaire that shows its working. Every answer
   contributes a stated amount in a stated direction, and the
   result lists what pushed each way rather than only a verdict.
   =========================================================== */
"use strict";

const REVIEWED = "6 December 2026";

/* f = pushes toward Framer, w = pushes toward WordPress.
   hard: this answer alone is close to decisive, and says so. */
const Q = [
{id:"edit", k:"Who edits the site after launch?",
 opts:[
  {k:"Only you, or whoever designed it", f:3, w:0, why:"A visual canvas is fastest when the person editing is the person who designed it."},
  {k:"A marketing team, no code", f:2, w:2, why:"Both handle this. Framer's editing is closer to the design; WordPress has a longer-established editorial workflow with roles and revisions."},
  {k:"Developers, in version control", f:0, w:3, why:"Code-first teams want files in a repository, local environments and a deploy pipeline — which is WordPress's native shape and not Framer's."}]},

{id:"content", k:"What content repeats?",
 opts:[
  {k:"A handful of fixed pages", f:3, w:0, why:"Nothing to model. The overhead of a database-backed CMS buys you nothing."},
  {k:"A few collections — blog, case studies, services", f:2, w:1, why:"Framer CMS collections cover this cleanly, and so do custom post types. Either is fine."},
  {k:"Many types that reference each other", f:0, w:3, why:"Relationships between content types, taxonomies and query-driven listings are where WordPress's data model is genuinely deeper."}]},

{id:"sell", k:"Do you need to sell on the site?",
 opts:[
  {k:"No", f:2, w:0, why:"Nothing here constrains the choice."},
  {k:"A few products, or an external checkout", f:1, w:1, why:"A hosted checkout embedded in the page works on either platform."},
  {k:"Full catalogue — inventory, tax, subscriptions", f:0, w:5, hard:true,
   why:"This is the clearest single answer in the whole questionnaire. Commerce of that depth means WooCommerce or a dedicated platform; building it on a visual site builder means wiring up a third-party service and accepting its limits."}]},

{id:"lang", k:"How many languages?",
 opts:[
  {k:"One", f:2, w:0, why:"No constraint either way."},
  {k:"A few, translated by hand", f:2, w:1, why:"Framer has native localization, which avoids the plugin-choice problem WordPress multilingual usually starts with."},
  {k:"Many, with regional variants and a translation workflow", f:0, w:3, why:"Translation memory, external translator workflows and per-market governance are mature on WordPress and thin everywhere else."}]},

{id:"custom", k:"How much custom functionality?",
 opts:[
  {k:"None — it is a marketing site", f:3, w:0, why:"Custom code is the main reason to take on WordPress's maintenance burden. Without it, that burden is unpaid-for."},
  {k:"Forms, embeds, a calculator", f:2, w:1, why:"Framer code components handle this, and so does a small plugin or a block."},
  {k:"Logged-in areas, custom data, internal integrations", f:0, w:5, hard:true,
   why:"Accounts, permissions, server-side logic and talking to internal systems need a server you control. This answer effectively decides it."}]},

{id:"maintain", k:"Who maintains it in year two?",
 opts:[
  {k:"Nobody — it should not need attention", f:4, w:0, why:"A hosted platform patches itself. An unmaintained WordPress install becomes a security problem, not a website."},
  {k:"An agency on retainer", f:1, w:2, why:"With someone accountable for updates, WordPress's maintenance cost stops being a risk and becomes a line item."},
  {k:"An internal development team", f:0, w:3, why:"A team that can maintain it can also exploit it, which is where WordPress's extensibility starts paying for itself."}]},

{id:"own", k:"How long must it live, and who owns it?",
 opts:[
  {k:"A year or two — campaign or launch site", f:4, w:0, why:"Portability costs nothing when the site has a planned end."},
  {k:"Three to five years, normal business site", f:1, w:2, why:"Long enough that platform lock-in starts to matter, short enough that it is not decisive."},
  {k:"Indefinitely, and it must be portable and self-hostable", f:0, w:4, hard:true,
   why:"Framer sites live on Framer's hosting and do not export into something you can run elsewhere. If being able to leave is a requirement rather than a preference, that settles it."}]},

{id:"scale", k:"How many pages?",
 opts:[
  {k:"Under about thirty", f:3, w:0, why:"Small enough that hand-built beats generated, and the visual tool wins on speed."},
  {k:"Thirty to a few hundred, CMS-driven", f:2, w:2, why:"Both handle this. The deciding factor will be something else on this list."},
  {k:"Hundreds, generated from data", f:0, w:3, why:"Programmatic pages from an external source, with bulk control over templates and redirects, is well-trodden on WordPress."}]}
];

const DEFAULTS = {edit:1, content:1, sell:0, lang:0, custom:1, maintain:1, own:1, scale:0};

const LOCKIN = [
 {k:"Where it runs", f:"Framer's hosting. There is no self-hosted option, and no server to log into.",
  w:"Any PHP host you choose, moved whenever you like. You are also responsible for it."},
 {k:"Getting out", f:"Limited. You can take the content, not the site. A rebuild is the realistic exit.",
  w:"Full export of content and database. The site itself is files you already hold."},
 {k:"Shape of the cost", f:"A predictable subscription that covers hosting, CDN and updates.",
  w:"Hosting plus plugin licences plus somebody's time. Lower floor, higher variance."},
 {k:"What breaks it", f:"A platform limit you only discover once you have hit it.",
  w:"An unapplied update, a conflicting plugin, or an abandoned one."},
 {k:"Who can work on it", f:"Designers, immediately. Developers, through code components.",
  w:"Anyone who knows PHP, which is a very large pool."},
 {k:"Speed to first launch", f:"Days. Design fidelity is high because the design is the site.",
  w:"Weeks, unless you are starting from a theme you already know well."}
];

const HONEST = [
 ["Both are good at the common case.","A five-to-fifteen page marketing site with a blog works well on either. If the questionnaire comes out close, it is not being evasive — the choice genuinely does not matter much, and you should pick on who maintains it."],
 ["The deciding factors are rarely about design.","Almost everything that settles this is operational: who edits, who maintains, whether you need to leave, whether there is custom logic. Design capability is roughly even and is not usually the constraint."],
 ["“WordPress is slow” is a configuration claim, not a platform one.","A badly built WordPress site is slow. So is a Framer site stuffed with heavy embeds. Performance follows from what you put on the page and how it is hosted, not from the logo."],
 ["A third option exists and is often right.","If the content is simple and the team is technical, a static site generator or a headless CMS may beat both. This tool compares two platforms because those are the two most people are actually choosing between."]
];

const state = {ans: {...DEFAULTS}};

function score(){
  let f = 0, w = 0; const parts = [];
  Q.forEach(q => {
    const i = state.ans[q.id];
    if(i == null) return;
    const o = q.opts[i];
    f += o.f; w += o.w;
    parts.push({q: q.k, a: o.k, f: o.f, w: o.w, d: o.f - o.w, why: o.why, hard: !!o.hard});
  });
  return {f, w, parts, tilt: (f + w) ? f / (f + w) : 0.5};
}

function verdict(s){
  const hard = s.parts.filter(p => p.hard);
  if(hard.length){
    // Take the direction from the decisive answers themselves rather than
    // assuming it, so adding a Framer-decisive option later still works.
    const d = hard.reduce((a, p) => a + p.d, 0);
    return d >= 0
      ? {k:"Framer", sub: hard.length > 1 ? "and these answers settled it" : "and one answer settled it", tone:"var(--accent)"}
      : {k:"WordPress", sub: hard.length > 1 ? "and these answers settled it" : "and one answer settled it", tone:"var(--ok)"};
  }
  if(s.tilt >= 0.62) return {k:"Framer", sub:"on the answers given", tone:"var(--accent)"};
  if(s.tilt <= 0.38) return {k:"WordPress", sub:"on the answers given", tone:"var(--ok)"};
  return {k:"Genuinely close", sub:"pick on who maintains it", tone:"var(--warn)"};
}

function render(){
  const s = score();
  const v = verdict(s);
  const toF = s.parts.filter(p => p.d > 0).sort((a,b) => b.d - a.d);
  const toW = s.parts.filter(p => p.d < 0).sort((a,b) => a.d - b.d);
  const answered = Object.values(state.ans).filter(x => x != null).length;
  const pct = Math.round(s.tilt * 100);

  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Trade-off engine</span>
      <h2 class="h2" style="font-size:21px">Eight questions that actually decide it</h2>
      <p style="font-size:14px;color:var(--ink-2)">Pre-filled with a typical small marketing site. Change any answer and watch which way it pushes, and by how much.</p>
    </div>
    <div class="sim__bd">
      <div class="stack" style="gap:16px">
        ${Q.map(q => `<div>
          <div style="font-family:var(--display);font-weight:600;font-size:15px;margin-bottom:8px">${esc(q.k)}</div>
          <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(215px,1fr))">
            ${q.opts.map((o,i) => `<button class="opt" type="button" data-act="pick" data-q="${q.id}" data-i="${i}" aria-pressed="${state.ans[q.id]===i}">
              <b style="font-size:13.5px">${esc(o.k)}</b>
              <span style="font-family:var(--mono);font-size:11px;color:${o.f>o.w?"var(--accent)":o.w>o.f?"var(--ok)":"var(--ink-3)"}">
                ${o.f===o.w ? "neutral" : (o.f>o.w ? "Framer +"+(o.f-o.w) : "WordPress +"+(o.w-o.f))}${o.hard?" · decisive":""}</span>
            </button>`).join("")}
          </div></div>`).join("")}
      </div>

      <div class="out">
        <div class="minicard" style="background:var(--surface)">
          <span class="lbl">Where the answers point</span>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <span style="font-family:var(--display);font-size:26px;font-weight:800;letter-spacing:-.03em;color:${v.tone}">${esc(v.k)}</span>
            <span style="font-size:13.5px;color:var(--ink-3)">${esc(v.sub)}</span>
          </div>
          <div style="height:9px;border-radius:99px;background:var(--ok);overflow:hidden;position:relative;margin-top:4px">
            <i style="position:absolute;inset:0 auto 0 0;width:${pct}%;background:var(--accent);transition:width .3s var(--ease)"></i>
          </div>
          <div class="meter__cap"><span style="color:var(--accent)">Framer ${s.f}</span><span style="color:var(--ok)">WordPress ${s.w}</span></div>
          <p style="font-size:12px;color:var(--ink-3)">${answered} of ${Q.length} answered. The bar is the weighted sum of exactly the answers above — nothing else is in it, and the weights are the numbers printed on each option.</p>
        </div>

        ${s.parts.some(p=>p.hard) ? (() => { const h = s.parts.filter(p=>p.hard);
          return `<div class="note warn">${ICON.info}<span><b>${h.length>1?"These answers decided this.":"One answer decided this."}</b>
            <span class="stack" style="gap:7px;margin-top:7px;display:flex">${h.map(p=>`<span><b style="font-family:var(--display);font-size:13px">${esc(p.a)}</b> \u2014 ${esc(p.why)}</span>`).join("")}</span></span></div>`;})() : ""}

        <div class="panelrow">
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:var(--accent)">What pushed toward Framer</span>
            ${toF.length ? `<div class="stack" style="gap:9px">${toF.slice(0,3).map(p=>`<div>
              <b style="font-family:var(--display);font-size:13px;display:block">${esc(p.a)} <span style="font-family:var(--mono);font-weight:400;color:var(--ink-4)">+${p.d}</span></b>
              <span style="font-size:12.5px;color:var(--ink-2)">${esc(p.why)}</span></div>`).join("")}</div>`
              : `<p>Nothing in these answers favours it.</p>`}
          </div>
          <div class="minicard" style="background:var(--surface)">
            <span class="lbl" style="color:var(--ok)">What pushed toward WordPress</span>
            ${toW.length ? `<div class="stack" style="gap:9px">${toW.slice(0,3).map(p=>`<div>
              <b style="font-family:var(--display);font-size:13px;display:block">${esc(p.a)} <span style="font-family:var(--mono);font-weight:400;color:var(--ink-4)">+${-p.d}</span></b>
              <span style="font-size:12.5px;color:var(--ink-2)">${esc(p.why)}</span></div>`).join("")}</div>`
              : `<p>Nothing in these answers favours it.</p>`}
          </div>
        </div>

        <div class="minicard" style="background:var(--surface-2)">
          <span class="lbl" style="color:var(--warn)">What you give up by going that way</span>
          <p>${v.k === "Framer"
            ? "A site you can move. Framer hosts it, and the exit is a rebuild rather than a migration. You also give up the plugin ecosystem, which matters the first time a client asks for something the platform does not do."
            : v.k === "WordPress"
            ? "Speed to launch, and a maintenance bill. Someone has to apply updates, watch for plugin conflicts and own security. If no one is accountable for that in year two, the saving is theoretical."
            : "Nothing decisive either way. When it is this close, the cost of the wrong choice is small — so choose on who is going to maintain it, and stop deliberating."}</p>
        </div>

        <div class="disclaim">${ICON.info}<span><b>What this is.</b> A weighted sum of eight answers, with the weights visible on every option and the reasoning printed beside the result. It is a way of making a trade-off explicit, not a verdict, and it does not know your client, your budget or what you are already good at. Platform capabilities were last reviewed ${esc(REVIEWED)}; check current limits and pricing with each vendor before committing.</span></div>
        <div class="row">
          <button class="ig-banner__btn" type="button" data-act="reset">Reset to the default profile</button>
          <button class="ig-banner__btn" type="button" data-act="allf">Answer as a campaign microsite</button>
          <button class="ig-banner__btn" type="button" data-act="allw">Answer as a membership site</button>
        </div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">What you are actually choosing between</h2></div>
    <p class="prose" style="margin-bottom:14px">Stated at the level that stays true. Feature lists move; these are architectural facts about each platform, and they are what the questions above are really testing.</p>
    <div class="tbl"><table>
      <thead><tr><th>&nbsp;</th><th>Framer</th><th>WordPress</th></tr></thead>
      <tbody>${LOCKIN.map(r=>`<tr><td>${esc(r.k)}</td><td>${esc(r.f)}</td><td>${esc(r.w)}</td></tr>`).join("")}</tbody>
    </table></div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">Four things worth saying plainly</h2></div>
    <div class="grid g2">${HONEST.map(([k,d])=>`<div class="minicard" style="background:var(--surface)">
      <span class="lbl">${esc(k)}</span><p>${esc(d)}</p></div>`).join("")}</div>
  </div>

  <div class="sec">
    <div class="keynote">${ICON.key}<div><b>The question behind the question</b>
      <p>Almost nobody is choosing a platform. They are choosing who will be able to change the site in eighteen months, and what happens if that person leaves. Answer that and the platform usually picks itself.</p></div></div>
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='work.html'">${ICON.back}<span><small>See it applied</small><b>Client website builds</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
}

on("pick", b => { state.ans[b.dataset.q] = +b.dataset.i; render(); });
on("reset", () => { state.ans = {...DEFAULTS}; render(); });
on("allf", () => { state.ans = {edit:0, content:0, sell:0, lang:0, custom:0, maintain:0, own:0, scale:0}; render(); });
on("allw", () => { state.ans = {edit:2, content:2, sell:1, lang:1, custom:2, maintain:2, own:2, scale:1}; render(); });

render();
