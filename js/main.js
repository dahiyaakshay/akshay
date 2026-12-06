/* ===========================================================
   main.js — interaction layer
   1 theme · 2 mobile nav · 3 marquee · 4 scrollspy
   5 reveal · 6 counters · 7 search · 8 copy & form · 9 misc
   =========================================================== */

(function () {
  'use strict';

  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  // ?raw disables entrance animations and the marquee so a full-page
  // screenshot captures every section in its final state.
  const RAW = new URLSearchParams(location.search).has('raw');
  const reduced = RAW || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (RAW) document.documentElement.classList.add('is-raw');

  /* ---------- 1. THEME ---------- */
  const root = document.documentElement;
  const STORE_KEY = 'am-theme';

  function readStoredTheme() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function storeTheme(value) {
    try { localStorage.setItem(STORE_KEY, value); } catch (e) { /* private mode */ }
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    $$('[data-theme-set]').forEach(btn => {
      btn.classList.toggle('is-on', btn.dataset.themeSet === theme);
    });
  }

  const saved = readStoredTheme();
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (systemDark ? 'dark' : 'light'));

  $$('[data-theme-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.themeSet);
      storeTheme(btn.dataset.themeSet);
    });
  });

  const mobileToggle = $('#themeToggleMobile');
  if (mobileToggle) {
    mobileToggle.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      storeTheme(next);
    });
  }

  /* ---------- 2. MOBILE NAV ---------- */
  const sidebar = $('#sidebar');
  const scrim   = $('#scrim');
  const menuBtn = $('#menuToggle');

  function setMenu(open) {
    sidebar.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      scrim.hidden = false;
      requestAnimationFrame(() => scrim.classList.add('is-open'));
      document.body.style.overflow = 'hidden';
    } else {
      scrim.classList.remove('is-open');
      document.body.style.overflow = '';
      setTimeout(() => { scrim.hidden = true; }, 260);
    }
  }

  menuBtn.addEventListener('click', () => setMenu(!sidebar.classList.contains('is-open')));
  scrim.addEventListener('click', () => setMenu(false));
  $$('.nav__link').forEach(link => {
    link.addEventListener('click', () => {
      if (window.innerWidth <= 900) setMenu(false);
    });
  });

  /* ---------- 3. MARQUEE ---------- */
  const track = $('#logoTrack');
  if (track && !reduced) {
    const clone = track.cloneNode(true);
    clone.removeAttribute('id');
    clone.setAttribute('aria-hidden', 'true');
    // Duplicate the items inside the same track so translateX(-50%) loops seamlessly.
    Array.from(clone.children).forEach(item => track.appendChild(item));
  }

  /* ---------- 4. SCROLLSPY ---------- */
  const spyLinks = $$('.nav__link[data-spy]');
  const sections = spyLinks
    .map(link => document.getElementById(link.dataset.spy))
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    const visible = new Set();

    const spy = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) visible.add(entry.target.id);
        else visible.delete(entry.target.id);
      });

      // Pick the first section (in document order) currently in view.
      const current = sections.find(sec => visible.has(sec.id));
      if (!current) return;
      spyLinks.forEach(link => link.classList.toggle('is-active', link.dataset.spy === current.id));
    }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });

    sections.forEach(sec => spy.observe(sec));
  }

  /* ---------- 5. REVEAL ---------- */
  const revealTargets = $$('.section, .hero__grid, .stats, .marquee');
  if ('IntersectionObserver' in window && !reduced) {
    revealTargets.forEach(el => el.classList.add('reveal'));
    const io = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        obs.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    revealTargets.forEach(el => io.observe(el));
  }

  /* ---------- 6. COUNTERS ---------- */
  const figures = $$('[data-count]');
  if (RAW) {
    figures.forEach(el => { el.textContent = el.dataset.count + (el.dataset.suffix || ''); });
  }
  if ('IntersectionObserver' in window && !reduced && figures.length) {
    const countIO = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const target = Number(el.dataset.count);
        const suffix = el.dataset.suffix || '';
        const duration = 900;
        const start = performance.now();

        function step(now) {
          const p = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased) + suffix;
          if (p < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
        obs.unobserve(el);
      });
    }, { threshold: 0.6 });
    figures.forEach(el => countIO.observe(el));
  }

  /* ---------- 7. SEARCH ---------- */
  const modal   = $('#searchModal');
  const input   = $('#searchInput');
  const results = $('#searchResults');

  const index = [
    { label: 'Home',             hint: 'Page', href: 'index.html' },
    { label: 'About',            hint: 'Page', href: 'about.html' },
    { label: 'Work',             hint: 'Page', href: 'work.html' },
    { label: 'Research',         hint: 'Page', href: 'research.html' },
    { label: 'Tech stack',       hint: 'Section', href: 'index.html#stack' },
    { label: 'Approach',         hint: 'Page', href: 'approach.html' },
    { label: 'Blog',             hint: 'Page', href: 'blog.html' },
    { label: 'Interactive',      hint: 'Page', href: 'interactive.html' },
    { label: 'Contact',          hint: 'Page', href: 'index.html#contact' },

    { label: 'Searchbench',      hint: 'Project', href: 'project-searchbench.html' },
    { label: 'AI Spider',        hint: 'Project', href: 'project-ai-spider.html' },
    { label: 'Workbench',        hint: 'Project', href: 'project-workbench.html' },
    { label: 'Movers & packers', hint: 'Website', href: 'project-movers-packers.html' },
    { label: 'Commercial EV charging', hint: 'Website', href: 'project-ev-charging.html' },
    { label: 'Holiday home management', hint: 'Website', href: 'project-holiday-lets.html' },
    { label: 'Architecture & interiors', hint: 'Website', href: 'project-architecture-studio.html' },
    { label: 'Finance & tech recruitment', hint: 'Website', href: 'project-recruitment.html' },
    { label: 'Revenue operations', hint: 'Website', href: 'project-revenue-operations.html' },
    { label: 'Employment law', hint: 'Website', href: 'project-employment-law.html' },
    { label: 'MarAI',            hint: 'Project', href: 'project-marai.html' },

    { label: 'SEO',                     hint: 'Service', href: 'approach.html#services' },
    { label: 'GEO',                     hint: 'Service', href: 'approach.html#services' },
    { label: 'Website Development',     hint: 'Service', href: 'approach.html#services' },
    { label: 'Organic Growth Hacking',  hint: 'Service', href: 'approach.html#services' },
    { label: 'GEO signal chain',        hint: 'Approach', href: 'approach.html#signal-chain' },
    { label: 'Process',                 hint: 'Approach', href: 'approach.html#process' },

    { label: 'AI Retrieval Rewards Specificity, Not Word Count', hint: 'Article', href: 'blog-ai-retrieval-rewards-specificity.html' },
    { label: 'Citation Is the New Click',                        hint: 'Article', href: 'blog-citation-is-the-new-click.html' },
    { label: 'AI Doesn’t Read Web Pages, It Retrieves Chunks',   hint: 'Article', href: 'blog-ai-retrieves-chunks-not-web-pages.html' },
    { label: 'Retrieval Is Becoming More Important Than Ranking',hint: 'Article', href: 'blog-retrieval-over-ranking.html' },
    { label: 'Crawl Budget vs Retrieval Readiness',              hint: 'Article', href: 'blog-crawl-budget-vs-retrieval-readiness.html' },
    { label: 'Entity Clarity Beats Keyword Density',             hint: 'Article', href: 'blog-entity-clarity-beats-keyword-density.html' },
    { label: 'Structured Data Is the New Backlink?',             hint: 'Article', href: 'blog-structured-data-vs-backlinks.html' },
    { label: 'What llms.txt Actually Changes for AI Crawlers',   hint: 'Article', href: 'blog-what-llms-txt-changes.html' },

    { label: 'Crawl freshness versus AI visibility',   hint: 'R_WP001', href: 'research-crawl-freshness-vs-ai-visibility.html' },
    { label: 'Multi-hop citation paths in AI retrieval', hint: 'R_WP002', href: 'research-multi-hop-citation-paths-in-ai-retrieval.html' },
    { label: 'What AI actually reads on your webpage',   hint: 'R_WP003', href: 'research-what-ai-actually-reads-on-your-webpage.html' },
    { label: 'How LLMs recommend local businesses',      hint: 'R_WP004', href: 'research-how-llms-recommend-local-businesses.html' },

    { label: 'The RAG Field Guide',              hint: 'Field guide', href: 'interactive-rag-field-guide.html' },
    { label: 'Keyword index vs vector index',     hint: 'Explainer',   href: 'interactive-index-comparison.html' },
    { label: 'Framer or WordPress?',              hint: 'Tool',        href: 'interactive-framer-vs-wordpress.html' },
    { label: 'Which signal wins?',                hint: 'Tool',        href: 'interactive-signal-conflicts.html' },
    { label: 'Internal links and authority',      hint: 'Explainer',   href: 'interactive-internal-links.html' },
    { label: 'How a crawler spends its budget',   hint: 'Explainer',   href: 'interactive-crawl-budget.html' },
    { label: 'What the crawler sees',             hint: 'Explainer',   href: 'interactive-crawler-view.html' },
    { label: 'Search Console vs GA4',             hint: 'Explainer',   href: 'interactive-gsc-vs-ga4.html' },
    { label: 'When to stop an A/B test',          hint: 'Explainer',   href: 'interactive-ab-test.html' }
  ];

  let cursor = 0;

  function render(query) {
    const q = query.trim().toLowerCase();
    const matches = q
      ? index.filter(item => item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q))
      : index.filter(item => item.hint === 'Page');

    cursor = 0;

    if (!matches.length) {
      results.innerHTML = '<li><span class="is-empty">No matches. Try “GEO”, “crawl budget” or “Framer”.</span></li>';
      return;
    }

    results.innerHTML = matches.map((item, i) => `
      <li><a href="${item.href}" class="${i === 0 ? 'is-cursor' : ''}">
        ${item.label}<small>${item.hint}</small>
      </a></li>`).join('');
  }

  function openSearch() {
    modal.hidden = false;
    render('');
    input.value = '';
    input.focus();
    document.body.style.overflow = 'hidden';
  }

  function closeSearch() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  $('#searchTrigger').addEventListener('click', openSearch);
  $$('[data-close-search]').forEach(el => el.addEventListener('click', closeSearch));
  input.addEventListener('input', () => render(input.value));

  results.addEventListener('click', e => {
    if (e.target.closest('a')) closeSearch();
  });

  document.addEventListener('keydown', e => {
    const isK = e.key.toLowerCase() === 'k';
    if ((e.metaKey || e.ctrlKey) && isK) {
      e.preventDefault();
      modal.hidden ? openSearch() : closeSearch();
      return;
    }
    if (modal.hidden) return;

    if (e.key === 'Escape') { closeSearch(); return; }

    const links = $$('a', results);
    if (!links.length) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      links[cursor].classList.remove('is-cursor');
      cursor = e.key === 'ArrowDown'
        ? (cursor + 1) % links.length
        : (cursor - 1 + links.length) % links.length;
      links[cursor].classList.add('is-cursor');
      links[cursor].scrollIntoView({ block: 'nearest' });
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      links[cursor].click();
    }
  });

  /* ---------- 8. COPY EMAIL & SUBSCRIBE ---------- */
  const toast = $('#toast');
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2400);
  }

  const copyBtn = $('#copyEmail');
  copyBtn.addEventListener('click', async () => {
    const email = copyBtn.dataset.email;
    try {
      await navigator.clipboard.writeText(email);
      showToast(`Copied ${email}`);
    } catch (err) {
      // Clipboard API needs a secure context; fall back to a selectable prompt.
      window.prompt('Copy this email address:', email);
    }
  });

  const form = $('#subscribeForm');
  const note = $('#subscribeNote');
  const noteDefault = note ? note.innerHTML : '';

  if (form) form.addEventListener('submit', e => {
    e.preventDefault();
    const field = $('#email');
    const value = field.value.trim();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

    note.classList.remove('is-ok', 'is-err');

    if (!valid) {
      field.setAttribute('aria-invalid', 'true');
      note.textContent = 'Enter a full email address, like you@email.com.';
      note.classList.add('is-err');
      field.focus();
      return;
    }

    field.removeAttribute('aria-invalid');
    field.value = '';
    note.textContent = 'You’re on the list. Check your inbox to confirm.';
    note.classList.add('is-ok');
    showToast('Subscribed');

    setTimeout(() => {
      note.innerHTML = noteDefault;
      note.classList.remove('is-ok');
    }, 6000);
  });

  /* ---------- 9. MISC ---------- */
  $('#toTop').addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });


  /* ---------- 10. WORK PAGE: filter + view ---------- */
  const grid = $('#projectGrid') || $('#articleGrid');
  if (grid) {
    const cards = $$('.project, .article-card', grid);

    $$('[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const want = btn.dataset.filter;
        $$('[data-filter]').forEach(b => {
          const on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-selected', String(on));
        });
        let shown = 0;
        cards.forEach(card => {
          // A card can carry a data-category of one or more disciplines, which
          // lets the visible label stay readable. Fall back to the label.
          const el = card.querySelector('.work__name span') || card.querySelector('.tag');
          const label = el ? el.textContent.replace('·', '').trim() : '';
          const cats = (card.dataset.category || label).split(/\s+/).filter(Boolean);
          const hit = want === 'all' || cats.includes(want) || label === want;
          card.classList.toggle('is-hidden', !hit);
          if (hit) shown++;
        });
        showToast(shown + (shown === 1 ? ' project' : ' projects'));
      });
    });

    $$('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('[data-view]').forEach(b => b.classList.toggle('is-on', b === btn));
        grid.classList.toggle('is-list', btn.dataset.view === 'list');
      });
    });
  }

  // Drag-to-scroll for the testimonial rail (pointer devices).
  const rail = $('[data-rail]');
  let down = false, startX = 0, startLeft = 0;

  if (!rail) return;

  rail.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    down = true;
    startX = e.clientX;
    startLeft = rail.scrollLeft;
    rail.setPointerCapture(e.pointerId);
    rail.style.cursor = 'grabbing';
  });

  rail.addEventListener('pointermove', e => {
    if (!down) return;
    rail.scrollLeft = startLeft - (e.clientX - startX);
  });

  ['pointerup', 'pointercancel'].forEach(evt => {
    rail.addEventListener(evt, () => { down = false; rail.style.cursor = ''; });
  });


})();

/* ---- interactive data figures ------------------------------------ */
(function () {
  const all = sel => [...document.querySelectorAll(sel)];
  const raw = new URLSearchParams(location.search).has('raw');
  const vizzes = all('[data-viz]');
  if (!vizzes.length) return;

  vizzes.forEach(v => {
    v.querySelectorAll('.viz__row, .viz__step').forEach((el, i) => el.style.setProperty('--i', i));
  });

  const reveal = v => v.classList.add('is-in');
  if (raw || !('IntersectionObserver' in window)) {
    vizzes.forEach(reveal);
  } else {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
    vizzes.forEach(v => io.observe(v));
  }

  // arrow keys walk the rows of a figure
  vizzes.forEach(v => {
    const items = [...v.querySelectorAll('.viz__row, .viz__step')];
    v.addEventListener('keydown', e => {
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      let n = null;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = items[i + 1];
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = items[i - 1];
      if (e.key === 'Home') n = items[0];
      if (e.key === 'End') n = items[items.length - 1];
      if (n) { e.preventDefault(); n.focus(); }
    });
  });
})();
