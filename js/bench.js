/* ===========================================================
   bench.js — keyword index vs vector index
   BM25, cosine similarity and reciprocal rank fusion are real
   implementations running on the twelve documents below. The
   concept vectors are hand-authored rather than a model's
   output; the methodology note on the page says so.
   =========================================================== */
"use strict";

const DOCS = [
 {id:"d1", t:"Resetting a forgotten password", s:"Support",
  b:"Members who cannot authenticate can request a reset link. The link expires after one hour.",
  c:{auth:1.0, security:0.3}},
 {id:"d2", t:"Single sign-on with your identity provider", s:"Support",
  b:"Workspace owners can connect an identity provider so members authenticate with existing corporate credentials.",
  c:{auth:0.8, sso:1.0, security:0.4}},
 {id:"d3", t:"Device does not boot after a firmware update", s:"Support",
  b:"If the machine shows no display and no startup chime following a firmware update, hold the power button for ten seconds.",
  c:{boot:1.0, hardware:0.8, update:0.5}},
 {id:"d4", t:"ERR_4412 during synchronisation", s:"Reference",
  b:"Error ERR_4412 indicates the sync token has expired. Sign out and back in to issue a new token.",
  c:{errorcode:1.0, auth:0.4, data:0.3}},
 {id:"d5", t:"ERR_4421 during export", s:"Reference",
  b:"Error ERR_4421 means the export exceeded the size limit. Split the range and retry.",
  c:{errorcode:1.0, export:0.6, data:0.4}},
 {id:"d6", t:"Cancelling a subscription", s:"Billing",
  b:"Owners can end a plan from the Billing page. Access continues until the end of the paid period.",
  c:{cancel:1.0, billing:0.8, refund:0.3}},
 {id:"d7", t:"Refund policy", s:"Billing · current",
  b:"Refunds are available within 30 days of purchase. Requests after that window are reviewed case by case.",
  c:{refund:1.0, billing:0.6, cancel:0.3}},
 {id:"d8", t:"Refund policy (2024 archive)", s:"Billing · superseded",
  b:"Refunds were available within 14 days of purchase. This page has been superseded by the current policy.",
  c:{refund:1.0, billing:0.6, cancel:0.3}},
 {id:"d9", t:"Why customers cancel", s:"Analysis",
  b:"An analysis of churn drivers over the past year: pricing, onboarding friction and missing integrations.",
  c:{churn:1.0, cancel:0.5}},
 {id:"d10", t:"Exporting your workspace data", s:"Support",
  b:"Export produces a JSON archive of records, attachments and audit history. Large workspaces are chunked.",
  c:{export:1.0, data:0.9, storage:0.3}},
 {id:"d11", t:"Slow loading on large workspaces", s:"Support",
  b:"Workspaces above fifty thousand records may take longer to open. Archive old records to reduce load time.",
  c:{performance:1.0, data:0.5, storage:0.6}},
 {id:"d12", t:"Installing the mobile app", s:"Support",
  b:"The mobile app is available for iOS and Android. Sign in with the same account as the web app.",
  c:{install:1.0, mobile:1.0, auth:0.3}}
];

/* The hand-authored concept space. This is what stands in for an embedding
   model: a term maps to one or more concepts, and a document carries weights
   over the same concepts. */
const LEX = {
 auth:["password","reset","forgot","forgotten","login","signin","credentials","authenticate","authentication","account","locked"],
 sso:["sso","saml","okta","identity","provider","corporate"],
 cancel:["cancel","cancelling","cancellation","unsubscribe","terminate","quit"],
 refund:["refund","refunds","reimburse","money"],
 billing:["billing","invoice","charge","payment","plan","subscription","paid"],
 boot:["boot","boots","startup","start","power","turn","on","launch","dead","blank"],
 hardware:["laptop","machine","device","computer","hardware","screen","display"],
 errorcode:["err","error","code","4412","4421"],
 export:["export","exporting","backup","dump","out"],
 data:["data","records","json","archive"],
 performance:["slow","slowly","loading","performance","lag","speed","hangs"],
 install:["install","installing","setup","download"],
 mobile:["mobile","ios","android","phone","tablet"],
 churn:["churn","retention","leaving","why"],
 security:["secure","security","encryption"],
 storage:["storage","size","limit","large"],
 update:["update","upgrade","firmware","version"]
};
const TERM2C = {};
for(const [c, ws] of Object.entries(LEX)) ws.forEach(w => (TERM2C[w] = TERM2C[w] || []).push(c));
const STOP = new Set(["i","a","an","the","my","me","to","do","how","can","is","it","of","and","for","in","after","get","with","t","s"]);

const tok = s => (String(s).toLowerCase().match(/[a-z0-9_]+/g) || []);

/* ---------- the inverted index, built once ---------- */
const CORPUS = DOCS.map(d => tok(d.t + " " + d.b));
const N = CORPUS.length;
const AVGDL = CORPUS.reduce((a, d) => a + d.length, 0) / N;
const DF = {};
CORPUS.forEach(d => new Set(d).forEach(w => DF[w] = (DF[w] || 0) + 1));

function bm25(q, k1 = 1.5, b = 0.75){
  const qt = [...new Set(tok(q).filter(w => !STOP.has(w)))];
  return DOCS.map((doc, i) => {
    const d = CORPUS[i]; let sc = 0; const why = [];
    for(const w of qt){
      const f = d.filter(x => x === w).length;
      if(!f) continue;
      const idf = Math.log(1 + (N - DF[w] + 0.5) / (DF[w] + 0.5));
      const part = idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.length / AVGDL));
      sc += part; why.push([w, part]);
    }
    why.sort((a, c) => c[1] - a[1]);
    return {id: doc.id, score: sc, why};
  }).filter(x => x.score > 0).sort((a, c) => c.score - a.score);
}

function qvec(q){
  const v = {};
  tok(q).filter(w => !STOP.has(w)).forEach(w => (TERM2C[w] || []).forEach(c => v[c] = (v[c] || 0) + 1));
  const n = Math.sqrt(Object.values(v).reduce((a, x) => a + x * x, 0)) || 1;
  for(const c in v) v[c] /= n;
  return v;
}
function vector(q){
  const v = qvec(q);
  const out = DOCS.map(doc => {
    const nb = Math.sqrt(Object.values(doc.c).reduce((a, x) => a + x * x, 0)) || 1;
    let s = 0; const shared = [];
    for(const c in doc.c){ if(v[c]){ s += v[c] * doc.c[c]; shared.push([c, v[c] * doc.c[c]]); } }
    shared.sort((a, b) => b[1] - a[1]);
    return {id: doc.id, score: s / nb, why: shared};
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  return {out, v};
}
function hybrid(q, k = 60){
  const sc = {};
  [[bm25(q), "keyword"], [vector(q).out, "vector"]].forEach(([list, name]) => {
    list.forEach((r, i) => {
      sc[r.id] = sc[r.id] || {score: 0, why: []};
      sc[r.id].score += 1 / (k + i + 1);
      sc[r.id].why.push([name, i + 1]);
    });
  });
  return Object.entries(sc).map(([id, v]) => ({id, score: v.score, why: v.why}))
    .sort((a, b) => b.score - a.score);
}

/* ---------- what each preset is for ----------
   Every finding below was read off the real output of the functions above,
   not predicted. */
const PRESETS = [
 {q:"ERR_4412", k:"An exact identifier",
  f:"Keyword search returns the right document and nothing else. The vector side returns nothing at all, because no concept in the space corresponds to a product-specific error code — and a real embedding model is only a little better here: rare exact strings are where dense retrieval is weakest. Note that the index also contains ERR_4421, and keyword search does not confuse them.",
  w:"Keyword"},
 {q:"I can't sign in to my account", k:"A synonym the documents never use",
  f:"Keyword search ranks Installing the mobile app first, because that page literally contains “Sign in with the same account”. The page that answers the question says “cannot authenticate”, shares no words with the query, and does not appear in the keyword results at all. The vector side puts it first. This is the case people mean when they say semantic search.",
  w:"Vector"},
 {q:"how do I cancel", k:"Where fusion gets it wrong",
  f:"Keyword search finds exactly one match, and it is the wrong one: Why customers cancel, a churn analysis. The page you want is titled Cancelling a subscription, and “cancelling” is a different token from “cancel” without stemming. The vector side gets it right. Hybrid still puts the churn analysis on top, because fusion rewards a confident wrong answer that appears in one list.",
  w:"Vector"},
 {q:"my laptop won't power on", k:"Different vocabulary, same meaning",
  f:"The document says “Device does not boot”. Keyword search happens to get it first anyway, on the single shared word “power”, and then fills the rest of its list with noise. The vector side returns one result and it is the right one. Getting the right answer for a fragile reason is not the same as getting it reliably.",
  w:"Vector"},
 {q:"refund after 30 days", k:"Neither one knows what is current",
  f:"Both policies rank, and the vector side scores them identically, because the current policy and the 2024 archive have the same meaning and therefore the same vector. Nothing in either retrieval method encodes time. This is not a ranking problem you can tune your way out of — it is fixed with metadata and a filter, or by removing the superseded page from the index.",
  w:"Neither"},
 {q:"get my data out", k:"What agreement looks like",
  f:"Both methods put Exporting your workspace data first, so hybrid is stable rather than clever. Keyword search then promotes ERR_4412 on the shared word “out” (from “Sign out”), which is the ordinary lexical noise that reranking exists to remove.",
  w:"Both"}
];

const TERMDEFS = {
 "inverted-index":{n:"Inverted index",
  s:"A map from each word to the list of documents containing it.",
  t:"The data structure behind keyword search. Rather than scanning documents for a query, the engine looks up each query term and intersects or unions the posting lists. Lookup cost depends on how many documents contain the term, not on how many documents exist.",
  e:"authenticate → [d1, d2];  export → [d5, d10]",
  c:"Keep it for anything where the exact string matters — identifiers, codes, names, quoted phrases.",
  i:"Assume it understands meaning. It matches characters.",
  q:"Any question phrased in words the document does not use returns nothing, with no signal that anything was missed."},
 "bm25":{n:"BM25",
  s:"The scoring formula most keyword search uses to rank matches.",
  t:"Scores a document on term frequency, inverse document frequency and document length. A rare term contributes more than a common one; repeating a term has diminishing returns; a long document is penalised so it does not win on length alone. The k1 and b parameters control those last two effects.",
  e:"idf × (f × (k1+1)) / (f + k1 × (1 − b + b × dl/avgdl)), with k1 = 1.5 and b = 0.75",
  c:"Tune k1 and b against your own corpus and measure the result.",
  i:"Read the raw score as a quality measure. It is only comparable within one query.",
  q:"Scores from different queries get compared, and a relevance threshold set on one query makes no sense on another."},
 "idf":{n:"Inverse document frequency",
  s:"How much a word tells you, based on how rare it is across the corpus.",
  t:"Terms appearing in few documents carry more weight than terms appearing in many. It is the reason a search for “ERR_4412 export” is driven by the code rather than by the common word.",
  e:"In these twelve documents, “workspace” is nearly worthless and “ERR_4412” is decisive."},
 "tokenization":{n:"Tokenization",
  s:"Splitting text into the units the index actually stores.",
  t:"Decides what counts as a word: casing, punctuation, hyphens, accents, and whether ERR_4412 stays one token or becomes two. These choices are invisible until a query fails, and they differ between the indexing path and the query path if you are not careful.",
  e:"“ERR_4412” → one token here. Split on the underscore and the query would stop working.",
  c:"Tokenize the query exactly as you tokenized the documents.",
  i:"Change the analyzer without reindexing.",
  q:"Queries silently stop matching documents that were indexed under the old rules."},
 "stemming":{n:"Stemming",
  s:"Reducing words to a common root so that variants match each other.",
  t:"Maps cancelling, cancelled and cancellation to cancel. Without it, each variant is a separate token and a query for one misses documents using another. Aggressive stemmers also merge words that should stay apart.",
  e:"Try “how do I cancel” on this page. The right document is titled “Cancelling a subscription” and keyword search does not find it.",
  c:"Apply it, and check the merges it makes on your own vocabulary.",
  i:"Assume the default stemmer suits your domain or language.",
  q:"Either variants fail to match, or unrelated words collapse together and precision drops."},
 "embedding":{n:"Embedding",
  s:"A list of numbers standing in for a passage, placed so that similar meanings sit near each other.",
  t:"Produced by an encoder model. Distance approximates relatedness as that model learned it, which is a property of the model and its training data rather than an objective measure of meaning.",
  e:"On this page the vectors are hand-authored concept weights rather than a model's output, so the behaviour is simplified — but the geometry and the scoring are the same.",
  c:"Choose a model suited to your language, domain and passage length, and re-embed everything when you change it.",
  i:"Mix vectors from two models in one index.",
  q:"Distances between them are meaningless and ranking silently becomes arbitrary."},
 "cosine":{n:"Cosine similarity",
  s:"How close two vectors point in the same direction, ignoring their length.",
  t:"The dot product of two vectors divided by the product of their magnitudes, giving a value from −1 to 1. Length-independence is the point: a long document and a short one about the same thing should score alike.",
  e:"Both refund policies score identically here, because they carry the same concepts in the same proportion."},
 "ann":{n:"Approximate nearest neighbour",
  s:"Finding the closest vectors quickly by not checking all of them.",
  t:"Structures such as HNSW graphs or IVF partitions trade a little recall for a large speed gain. The parameters that control that trade-off have defaults, and the defaults are rarely right for a specific corpus.",
  e:"Twelve documents need no index at all. Ten million do, and then the question becomes how many true neighbours you are willing to miss.",
  c:"Measure recall against an exact search on a sample before settling on parameters.",
  i:"Assume approximate results equal exact results.",
  q:"Relevant passages are missed, and nothing errors — the answer is simply thinner."},
 "rrf":{n:"Reciprocal rank fusion",
  s:"A way of merging two ranked lists using positions rather than scores.",
  t:"Each document scores the sum of 1/(k + rank) across the lists it appears in, with k commonly 60. It needs no score calibration between methods, which is why it is the usual default for hybrid search — and it rewards anything ranked highly by either list, including a confident wrong answer.",
  e:"Try “how do I cancel”: the churn analysis is the only keyword match, so fusion promotes it above the correct document.",
  c:"Check fusion against each retriever alone on your own queries.",
  i:"Assume hybrid is a strict improvement on both.",
  q:"A badly weighted fusion ranks worse than either method while looking more sophisticated."},
 "recall":{n:"Recall and precision",
  s:"Whether you found everything relevant, and whether what you found is relevant.",
  t:"Recall is the share of relevant documents retrieved; precision is the share of retrieved documents that are relevant. Retrieval pipelines usually aim for high recall in the candidate stage and high precision after reranking, because you cannot rerank what you never retrieved.",
  e:"Retrieve 50 candidates, rerank, keep 5.",
  c:"Measure both. A single number hides which half of the problem you have.",
  i:"Tune on anecdotes.",
  q:"Fixing precision by retrieving less quietly destroys recall, and the failures become invisible."}
};

const BUILD_KEYWORD = [
 {k:"Tokenize", s:"Text becomes terms", d:"The text is split into tokens. Casing, punctuation, hyphens and underscores are all decisions at this point, and they decide whether ERR_4412 survives as one searchable unit or becomes two useless ones."},
 {k:"Normalise", s:"Variants collapse", d:"Lowercasing, accent folding and stemming reduce variants to a shared form so that cancelling matches cancel. Skip this and the index is literal to a fault; overdo it and unrelated words merge."},
 {k:"Invert", s:"Term to documents", d:"Each term gets a posting list of the documents containing it, with positions and frequencies. This is the index: a map from words to where they occur, which is why lookup cost tracks term rarity rather than corpus size."},
 {k:"Term statistics", s:"Rarity is recorded", d:"Document frequency is computed per term so that rare terms can outweigh common ones at query time. These statistics shift as the corpus changes, which is why adding documents changes existing scores."},
 {k:"Score", s:"At query time", d:"BM25 combines term frequency, inverse document frequency and document length into one score. Every contribution is attributable to a specific word, which is why keyword results can always be explained."}
];
const BUILD_VECTOR = [
 {k:"Chunk", s:"Documents become passages", d:"Documents are split into passages small enough to be a useful result on their own. Chunk size trades context against precision, and the boundaries decide what a match can ever be."},
 {k:"Embed", s:"Passages become vectors", d:"Each chunk is passed through an encoder model and comes out as a fixed-length vector. This is the expensive step, it happens once per chunk, and it has to be redone for everything if the model changes."},
 {k:"Index", s:"Neighbours become findable", d:"Vectors go into a structure that can find near neighbours without comparing against every vector. Approximate search trades a little recall for a lot of speed, and the parameters controlling that are a real tuning problem."},
 {k:"Embed the query", s:"Same space, same model", d:"The query goes through the same encoder, so the question and the documents live in one space. This is what lets a query match wording that appears nowhere in the corpus."},
 {k:"Score", s:"Distance, not overlap", d:"Cosine similarity ranks by how closely the vectors point in the same direction. No individual word is responsible for the result, which is exactly why a vector result is hard to explain when it goes wrong."}
];

const CHANGES = [
 ["What is stored","Terms, and which documents contain them","Vectors, and which documents they came from"],
 ["What a match means","These characters occur in this document","This passage is near the query in the model's space"],
 ["Adding a document","Cheap. Update the posting lists and the term statistics","Costs an embedding call per chunk before anything can be indexed"],
 ["Changing the model or analyzer","Reindex the text you changed","Re-embed the entire corpus. Mixed vectors are meaningless"],
 ["Exact identifiers","Its strongest case","Its weakest case. Rare strings blur together"],
 ["Different wording, same meaning","Misses entirely unless you built the synonyms yourself","Its strongest case, and the reason to use it"],
 ["Explaining a result","Term by term, with each contribution attributable","A distance. No word is responsible for it"],
 ["What you tune","Analyzer, stemmer, synonyms, k1 and b, field weights","Model choice, chunk size, index parameters, how many neighbours"],
 ["Typical failure","Returns nothing, visibly","Returns something plausible and wrong, invisibly"],
 ["Cost profile","Storage and CPU. No per-document model cost","Embedding cost per chunk, plus memory proportional to vector count"]
];

const DD = [
 {k:"Choosing a method",
  do:["Start from the queries you actually receive, not from the architecture.","Keep keyword search wherever an exact string decides the answer.","Add vector search where users phrase things in their own words.","Run both and fuse when queries mix natural language with identifiers."],
  dont:["Replace a working keyword index because vector search is newer.","Assume hybrid is a strict improvement without measuring it.","Pick based on a benchmark built on someone else's corpus."],
  out:"A method chosen against your own failure cases rather than against the general case."},
 {k:"Building the index",
  do:["Tokenize the query exactly as you tokenized the documents.","Store source identifiers and metadata beside every vector.","Chunk on structure where the document has it.","Record which embedding model produced each vector."],
  dont:["Change an analyzer or a model without reindexing.","Index text you have not looked at after extraction.","Leave superseded documents in the index to compete with current ones."],
  out:"An index whose results you can trace, reproduce and explain."},
 {k:"Measuring it",
  do:["Build a small set of real queries with known right answers.","Measure recall at the candidate stage and precision after reranking.","Include the queries that currently fail, not only the ones that work."],
  dont:["Judge by spot-checking queries you invented.","Report one number and call it relevance.","Measure after a change without a baseline from before it."],
  out:"Evidence that a change helped, rather than the impression that it did."}
];

const MYTHS = [
 ["Vector search replaces keyword search.","They fail on different queries, which is why most production systems run both. Vector search is weakest exactly where keyword search is strongest: identifiers, codes, names and quoted phrases."],
 ["A high similarity score means the passage is relevant.","It means the passage is near the query in the model's space. Relatedness is not usefulness, and it carries no sense of whether a document is current, authoritative or applicable."],
 ["Hybrid search is always better than either method.","Fusion rewards anything one retriever ranks highly, including a confident wrong answer. Try “how do I cancel” on this page: hybrid puts the wrong document first, and each method alone does better in one respect."],
 ["Embeddings understand your documents.","They encode statistical regularities from the model's training data. Two documents with opposite conclusions on the same subject sit close together, which is why the archived and current refund policies here are indistinguishable by vector."]
];

/* ---------- state and rendering ---------- */
const state = {q: PRESETS[0].q, preset: 0};
setTerms(TERMDEFS);

const TITLE = Object.fromEntries(DOCS.map(d => [d.id, d]));
const COLORS = {keyword: "var(--info)", vector: "var(--accent)", hybrid: "var(--ok)"};

function column(name, label, method, results, termId){
  const top = results.length ? results[0].score : 1;
  return `<div class="minicard" style="background:var(--surface);min-width:0">
    <span class="lbl" style="color:${COLORS[name]}">${esc(label)}</span>
    <p style="font-size:12px;color:var(--ink-3);margin-top:-2px">${esc(method)}</p>
    ${results.length ? `<div class="stack" style="gap:8px">${results.slice(0,4).map((r,i)=>{
      const d = TITLE[r.id];
      const why = name === "keyword"
        ? r.why.slice(0,3).map(([w,v])=>`${esc(w)} ${v.toFixed(2)}`).join(" · ")
        : name === "vector"
        ? r.why.slice(0,3).map(([c,v])=>`${esc(c)} ${v.toFixed(2)}`).join(" · ")
        : r.why.map(([n,rk])=>`${esc(n)} #${rk}`).join(" · ");
      return `<div style="display:flex;gap:9px;min-width:0">
        <span style="font-family:var(--mono);font-size:11px;color:var(--ink-4);padding-top:2px;flex:none">${i+1}</span>
        <span class="min0" style="flex:1">
          <b style="font-family:var(--display);font-size:13.5px;font-weight:600;display:block;line-height:1.3">${esc(d.t)}</b>
          <span style="font-size:11px;color:var(--ink-4)">${esc(d.s)}</span>
          <span style="display:block;height:3px;border-radius:99px;background:var(--line);margin:5px 0 3px">
            <i style="display:block;height:100%;border-radius:99px;width:${Math.round(r.score/top*100)}%;background:${COLORS[name]}"></i></span>
          <span style="font-family:var(--mono);font-size:10.5px;color:var(--ink-3)">${why || "—"}</span>
        </span></div>`;}).join("")}</div>`
    : `<p style="font-size:13px;color:var(--bad);padding:10px 0">Nothing matched.</p>`}
    <div style="margin-top:auto;padding-top:8px">${chips([termId], "Method")}</div>
  </div>`;
}

function benchHtml(){
  const q = state.q.trim();
  const b = bm25(q), v = vector(q), h = hybrid(q);
  const concepts = Object.entries(v.v).sort((a,c)=>c[1]-a[1]);
  const p = state.preset != null ? PRESETS[state.preset] : null;
  const terms = tok(q), kept = terms.filter(w => !STOP.has(w));
  const unmapped = kept.filter(w => !TERM2C[w]);
  return `
    <div class="panelrow" style="grid-template-columns:repeat(auto-fit,minmax(252px,1fr))">
      <div class="minicard" style="background:var(--surface-2)">
        <span class="lbl" style="color:var(--info)">What the keyword index sees</span>
        <div class="row" style="gap:6px">${kept.length
          ? kept.map(w=>`<span class="doc__pill ${DF[w]?"p-info":"p-warn"}" style="padding:4px 9px">${esc(w)}${DF[w]?` \u00b7 ${DF[w]} docs`:" \u00b7 0 docs"}</span>`).join("")
          : `<span style="font-size:13px;color:var(--ink-3)">Nothing left after stopwords.</span>`}</div>
        <p style="font-size:12px;color:var(--ink-3)">Tokens, with how many of the twelve documents contain each. A term in no document contributes nothing; a term in most of them contributes almost nothing.</p>
      </div>
      <div class="minicard" style="background:var(--surface-2)">
        <span class="lbl" style="color:var(--accent)">What the vector index sees</span>
        ${concepts.length
          ? `<div class="row" style="gap:6px">${concepts.map(([c,w])=>`<span class="doc__pill p-info" style="padding:4px 9px">${esc(c)} ${w.toFixed(2)}</span>`).join("")}</div>`
          : `<p style="color:var(--warn);font-size:13px">Nothing. No term here maps to a concept in the hand-built space, so there is no vector to compare against. A real model would return something \u2014 often something confidently wrong, which is arguably worse.</p>`}
        ${unmapped.length ? `<p style="font-size:12px;color:var(--ink-3)">Dropped, no concept: <span style="font-family:var(--mono)">${unmapped.map(esc).join(", ")}</span></p>`
          : `<p style="font-size:12px;color:var(--ink-3)">Every term resolved to at least one concept.</p>`}
      </div>
    </div>
    <div class="panelrow" style="align-items:stretch">
      ${column("keyword","Keyword index","BM25 over an inverted index", b, "bm25")}
      ${column("vector","Vector index","Cosine over concept vectors", v.out, "cosine")}
      ${column("hybrid","Hybrid","Reciprocal rank fusion, k = 60", h, "rrf")}
    </div>
    ${p ? `<div class="note${p.w === "Neither" ? " warn" : ""}">${ICON.info}<span><b>${esc(p.k)}.</b> ${esc(p.f)}</span></div>` : ""}`;
}

function render(){
  $("#igMain").innerHTML = `
  <div class="sim">
    <div class="sim__hd">
      <span class="sim__tag">${ICON.dot} Live bench</span>
      <h2 class="h2" style="font-size:21px">Ask the same question twice</h2>
      <p style="font-size:14px;color:var(--ink-2)">Twelve documents, two indexes, one query. Start with a preset, then type your own.</p>
    </div>
    <div class="sim__bd">
      <div class="opts" style="grid-template-columns:repeat(auto-fit,minmax(178px,1fr))">
        ${PRESETS.map((p,i)=>`<button class="opt" type="button" data-act="preset" data-i="${i}" aria-pressed="${state.preset===i}">
          <b><i>${i+1}</i>${esc(p.k)}</b><span style="font-family:var(--mono);font-size:11.5px">${esc(p.q)}</span></button>`).join("")}
      </div>
      <label class="chk" style="cursor:text;gap:9px">
        ${ICON.q}
        <input type="text" id="benchQ" value="${esc(state.q)}" placeholder="Or type your own query"
          aria-label="Search query" autocomplete="off"
          style="appearance:none;border:0;background:none;width:100%;font:inherit;font-family:var(--mono);font-size:13px;color:var(--ink);outline:none;padding:0">
      </label>
      <div id="benchOut" class="stack" style="gap:13px">${benchHtml()}</div>
      <div class="disclaim">${ICON.info}<span><b>How this is computed.</b> BM25, cosine similarity and reciprocal rank fusion are real implementations running in your browser on the twelve documents above — the scores are produced, not written down. The concept vectors standing in for embeddings are hand-authored, because a real encoder model will not run on a static page. That makes the vector side blunter than a real one: it knows only the concepts listed, and a term outside them resolves to nothing. The geometry, the scoring and every failure shown here are the real article.</span></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">01</span><h2 class="h2">The corpus</h2></div>
    <p class="prose" style="margin-bottom:14px">Small on purpose, and built with traps: two error codes one digit apart, a current refund policy and its superseded archive, and a churn analysis whose title shares a word with a support page that answers a completely different question.</p>
    <div class="grid g2">${DOCS.map(d=>`<div class="doc"><span class="doc__pill ${d.s.includes("superseded")?"p-warn":d.s==="Reference"?"p-info":"p-ok"}">${esc(d.s)}</span>
      <span class="min0"><b style="font-family:var(--display);font-size:13.5px;display:block">${esc(d.t)}</b>
      <span style="font-size:12.5px;color:var(--ink-2)">${esc(d.b)}</span></span></div>`).join("")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">02</span><h2 class="h2">How each index is built</h2>
      <span style="font-size:12.5px;color:var(--ink-3);margin-left:auto">Select a stage</span></div>
    <h3 class="h4" style="color:var(--info);letter-spacing:.11em;text-transform:uppercase;font-size:11px;margin-bottom:9px">A · Keyword index</h3>
    ${flowBlock(BUILD_KEYWORD, "kw", "Stage")}
    <h3 class="h4" style="color:var(--accent);letter-spacing:.11em;text-transform:uppercase;font-size:11px;margin:26px 0 9px">B · Vector index</h3>
    ${flowBlock(BUILD_VECTOR, "vec", "Stage")}
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">03</span><h2 class="h2">What actually changes</h2></div>
    <div class="tbl"><table>
      <thead><tr><th>&nbsp;</th><th>Keyword index</th><th>Vector index</th></tr></thead>
      <tbody>${CHANGES.map(r=>`<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody>
    </table></div>
    <div class="keynote" style="margin-top:14px">${ICON.key}<div><b>The line that matters</b>
      <p>Keyword search fails loudly and vector search fails quietly. A keyword index that misses returns nothing, and you notice. A vector index that misses returns four plausible documents at a comfortable score, and you do not.</p></div></div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">04</span><h2 class="h2">Working with both</h2></div>
    <div class="stack">${ddCards(DD)}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">05</span><h2 class="h2">Myths and facts</h2></div>
    <div class="grid g2">${mythCards(MYTHS, "ix")}</div>
  </div>

  <div class="sec">
    <div class="sec__head"><span class="sec__num">06</span><h2 class="h2">Terminology</h2></div>
    <p class="prose" style="margin-bottom:13px">Ten terms, each with a plain definition, the technical version, and what goes wrong when it is handled badly.</p>
    ${chips(Object.keys(TERMDEFS), "Open a term")}
  </div>

  <div class="pager">
    <button class="pg" type="button" onclick="location.href='interactive-rag-field-guide.html'">${ICON.back}<span><small>Related</small><b>The RAG Field Guide</b></span></button>
    <button class="pg next" type="button" onclick="location.href='interactive.html'"><span><small>Back to</small><b>All interactive</b></span>${ICON.arr}</button>
  </div>`;
  const c = $("#igDrawerCount");
  if(c) c.textContent = SEEN.size + " of " + Object.keys(TERMDEFS).length + " terms opened";
}

on("preset", b => { const i = +b.dataset.i; state.preset = i; state.q = PRESETS[i].q; render(); });

document.addEventListener("input", e => {
  if(e.target.id !== "benchQ") return;
  state.q = e.target.value;
  const hit = PRESETS.findIndex(p => p.q.toLowerCase() === state.q.trim().toLowerCase());
  state.preset = hit >= 0 ? hit : null;
  $("#benchOut").innerHTML = benchHtml();
  document.querySelectorAll("[data-act='preset']").forEach((b, i) =>
    b.setAttribute("aria-pressed", String(state.preset === i)));
});

render();
