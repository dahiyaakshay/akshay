/* ===========================================================
   interactive.js — shared pieces for the Interactive section
   Diagrams, do/don't cards, myth cards, the terminology drawer
   and a small delegation registry. Each piece supplies its own
   data and renderers on top of this.
   =========================================================== */
"use strict";

const $ = s => document.querySelector(s);
function esc(s){
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

const ICON = {
  tick:'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg>',
  dot:'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/></svg>',
  info:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>',
  q:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  arr:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
  key:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4Z"/><path d="m9 12 2 2 4-4"/></svg>'
};

function meter(pct, color, left, right){
  return `<div class="meter"><div class="meter__bar"><div class="meter__fill" style="width:${Math.max(0,Math.min(100,pct))}%;background:${color}"></div></div>
    <div class="meter__cap"><span>${esc(left)}</span><b>${esc(String(right))}</b></div></div>`;
}

/* ---------- diagrams ---------- */
function wrapText(s, max){
  const w = String(s).split(" "); const out = []; let cur = "";
  for(const x of w){ if((cur+" "+x).trim().length > max && cur){ out.push(cur); cur = x; } else cur = (cur?cur+" ":"")+x; }
  if(cur) out.push(cur); return out.slice(0,2);
}
function flow(steps, name, active){
  const n = steps.length, W = 1080, gap = 24, pad = 6;
  const bw = (W - pad*2 - gap*(n-1))/n, y = 16;
  const kw = Math.floor((bw - 30) / 7.1), sw = Math.floor((bw - 30) / 5.7);
  const wrapped = steps.map(st => ({ k: wrapText(st.k, kw), s: wrapText(st.s || "", sw) }));
  const bh = Math.max(...wrapped.map(w => 42 + w.k.length * 15 + 5 + w.s.length * 12 + 9));
  let s = `<div class="flow"><svg viewBox="0 0 ${W} ${y+bh+18}" role="img" style="min-width:${Math.max(700,n*132)}px" aria-label="${esc(name)} diagram, ${n} stages">`;
  steps.forEach((st,i)=>{
    const x = pad + i*(bw+gap), on = active === i;
    s += `<g class="nd" data-act="flow" data-f="${esc(name)}" data-i="${i}" tabindex="0" role="button" aria-label="${esc(st.k)}">
      <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="11" fill="${on?"var(--accent-soft)":"var(--surface-2)"}" stroke="${on?"var(--accent)":"var(--line)"}" stroke-width="${on?1.8:1}"/>
      <circle cx="${x+17}" cy="${y+17}" r="9.5" fill="${on?"var(--accent)":"var(--line)"}"/>
      <text class="fl-n" x="${x+17}" y="${y+21}" text-anchor="middle" font-size="10" fill="${on?"#fff":"var(--ink-2)"}">${i+1}</text>`;
    wrapped[i].k.forEach((ln,j)=>{
      s += `<text class="fl-k" x="${x+14}" y="${y+42+j*15}" font-size="12.5" font-weight="700" fill="${on?"var(--accent-ink)":"var(--ink)"}">${esc(ln)}</text>`;
    });
    const sy = y + 42 + wrapped[i].k.length * 15 + 5;
    wrapped[i].s.forEach((ln,j)=>{
      s += `<text class="fl-s" x="${x+14}" y="${sy+j*12}" font-size="10.5" fill="var(--ink-2)">${esc(ln)}</text>`;
    });
    s += `</g>`;
    if(i < n-1){
      const ax = x+bw+3, ay = y+bh/2;
      s += `<path d="M${ax} ${ay}h${gap-10}" stroke="var(--line-2)" stroke-width="1.5"/>
            <path d="m${ax+gap-14} ${ay-3.5} 4 3.5-4 3.5" fill="none" stroke="var(--line-2)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
  });
  s += `</svg></div><div class="flowlist">`;
  steps.forEach((st,i)=>{
    s += `<div class="fl${active===i?" on":""}"><div class="fl__rail"><div class="fl__dot">${i+1}</div><div class="fl__line"></div></div>
      <button class="fl__btn" type="button" data-act="flow" data-f="${esc(name)}" data-i="${i}"><b>${esc(st.k)}</b><span>${esc(st.s||"")}</span></button></div>`;
  });
  return s + `</div>`;
}
const FLOWSEL = {};
function flowBlock(steps, name, label){
  const i = Math.min(FLOWSEL[name] ?? 0, steps.length-1);
  return `${flow(steps, name, i)}
    <div class="stage" style="margin-top:14px">
      <div class="stage__hd" style="padding-bottom:12px">
        <div class="stage__kick">${esc(label||"Step")} ${i+1} of ${steps.length}</div>
        <h3 class="h3">${esc(steps[i].k)}</h3>
      </div>
      <div class="stage__bd"><p style="font-size:14.5px;color:var(--ink-2);max-width:66ch">${esc(steps[i].d||"")}</p></div>
    </div>`;
}

/* ---------- repeated card patterns ---------- */
function correctIncorrect(c, i, r){
  return `<div class="ci">
    <div class="ci__c ok"><span class="lbl">${ICON.tick} Correct approach</span><p>${esc(c)}</p></div>
    <div class="ci__c bad"><span class="lbl">${ICON.dot} Incorrect approach</span><p>${esc(i)}</p></div>
    <div class="ci__r"><b>Result</b><span>${esc(r)}</span></div></div>`;
}
const OPEN_DD = new Set(), OPEN_MYTH = new Set();
function ddCards(list){
  return list.map((d,i)=>`<div class="dd">
    <button class="dd__head" type="button" data-act="dd" data-i="${i}" aria-expanded="${OPEN_DD.has(i)}">
      <span class="h3">${esc(d.k)}</span>
      <span class="dd__k">${OPEN_DD.has(i)?"Hide":"Compare"} ${ICON.arr}</span></button>
    ${OPEN_DD.has(i)?`<div class="dd__body">
      <div class="dd__col do"><span class="dd__tag do">${ICON.tick} Do this</span><ul class="dd__list">${d.do.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>
      <div class="dd__col dont"><span class="dd__tag dont">${ICON.dot} Don't do this</span><ul class="dd__list">${d.dont.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>
      <div class="dd__out"><b>Expected result</b><span>${esc(d.out)}</span></div></div>`:""}
  </div>`).join("");
}
function mythCards(list, key){
  return list.map(([m,f],i)=>`<button class="myth${OPEN_MYTH.has(key+i)?" open":""}" type="button" data-act="myth" data-k="${key}${i}" aria-expanded="${OPEN_MYTH.has(key+i)}">
    <span class="myth__t">${ICON.dot} Myth</span>
    <span class="myth__q">${esc(m)}</span>
    <span class="myth__hint">Tap to see what is actually the case</span>
    <span class="myth__f"><span class="myth__ft">${ICON.tick} Fact</span><span class="myth__a">${esc(f)}</span></span></button>`).join("");
}

/* ---------- terminology drawer ---------- */
let TERMS = {};
const SEEN = new Set();
function setTerms(o){ TERMS = o; }
function term(id, label){
  const t = TERMS[id]; if(!t) return esc(label||id);
  return `<button class="term${SEEN.has(id)?" seen":""}" type="button" data-act="term" data-t="${id}">${esc(label||t.n)}</button>`;
}
function chips(ids, label){
  return `<div class="termrow"><span class="lbl">${esc(label||"Terminology")}</span>` +
    ids.map(id=>`<button class="tchip${SEEN.has(id)?" seen":""}" type="button" data-act="term" data-t="${id}"><i></i>${esc(TERMS[id].n)}</button>`).join("") + `</div>`;
}
function openDrawer(html, title, kick){
  $("#igDrawerTitle").textContent = title;
  $("#igDrawerKick").textContent = kick || "Terminology";
  $("#igDrawerBody").innerHTML = html;
  $("#igDrawerBody").scrollTop = 0;
  $("#igDrawer").classList.add("is-on"); $("#igDrawer").setAttribute("aria-hidden","false");
  $("#igScrim").classList.add("is-on");
  $("#igDrawerClose").focus();
}
function closeDrawer(){
  $("#igDrawer").classList.remove("is-on"); $("#igDrawer").setAttribute("aria-hidden","true");
  $("#igScrim").classList.remove("is-on");
}
function showTerm(id){
  const t = TERMS[id]; if(!t) return;
  const first = !SEEN.has(id); SEEN.add(id);
  openDrawer(`
    <div class="def plain"><span class="lbl">${ICON.info} In plain terms</span><p>${esc(t.s)}</p></div>
    <div class="def info"><span class="lbl">Technical explanation</span><p>${esc(t.t)}</p></div>
    ${t.e?`<div class="def ex"><span class="lbl">Practical example</span><p>${esc(t.e)}</p></div>`:""}
    ${t.c?`<div class="def ok"><span class="lbl">${ICON.tick} Correct implementation</span><p>${esc(t.c)}</p></div>`:""}
    ${t.i?`<div class="def bad"><span class="lbl">${ICON.dot} Incorrect implementation</span><p>${esc(t.i)}</p></div>`:""}
    ${t.q?`<div class="def warn"><span class="lbl">Expected consequences</span><p>${esc(t.q)}</p></div>`:""}`, t.n, "Terminology");
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMS).length + " terms opened";
  if(first && typeof render === "function") render();
}
function showAllTerms(){
  const ids = Object.keys(TERMS).sort((a,b)=>TERMS[a].n.localeCompare(TERMS[b].n));
  openDrawer(`<p style="font-size:13.5px;color:var(--ink-2)">Every term on this page. Opened terms are marked.</p>
    <div class="stack" style="gap:7px">${ids.map(id=>`<button class="doc" type="button" data-act="term" data-t="${id}" style="cursor:pointer;text-align:left">
      <span class="doc__pill ${SEEN.has(id)?"p-ok":"p-info"}">${SEEN.has(id)?"Opened":"New"}</span>
      <span class="min0"><b style="font-family:var(--display);font-size:14px;display:block">${esc(TERMS[id].n)}</b>${esc(TERMS[id].s)}</span></button>`).join("")}</div>`,
    "All terminology", "Glossary");
}

/* ---------- delegation ---------- */
const ACTS = {};
function on(act, fn){ ACTS[act] = fn; }
on("term", b => showTerm(b.dataset.t));
on("allterms", () => showAllTerms());
on("flow", b => { FLOWSEL[b.dataset.f] = +b.dataset.i; if(typeof render === "function") render(); });
on("dd", b => { const i = +b.dataset.i; OPEN_DD.has(i) ? OPEN_DD.delete(i) : OPEN_DD.add(i); if(typeof render === "function") render(); });
on("myth", b => { const k = b.dataset.k; OPEN_MYTH.has(k) ? OPEN_MYTH.delete(k) : OPEN_MYTH.add(k); if(typeof render === "function") render(); });

document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if(!b) return;
  const fn = ACTS[b.dataset.act]; if(fn) fn(b, e);
});
document.addEventListener("change", e => {
  const b = e.target.closest("[data-act]"); if(!b) return;
  const fn = ACTS[b.dataset.act]; if(fn) fn(b, e);
});
document.addEventListener("keydown", e => {
  if(e.key === "Escape" && $("#igDrawer") && $("#igDrawer").classList.contains("is-on")) closeDrawer();
  const n = e.target.closest && e.target.closest("g.nd");
  if(n && (e.key === "Enter" || e.key === " ")){ e.preventDefault(); n.click(); }
});
document.addEventListener("DOMContentLoaded", () => {
  const c = $("#igDrawerClose"), s = $("#igScrim"), a = $("#igDrawerAll");
  if(c) c.addEventListener("click", closeDrawer);
  if(s) s.addEventListener("click", closeDrawer);
  if(a) a.addEventListener("click", showAllTerms);
});
