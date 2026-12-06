# Akshay Dahiya — portfolio site

A static multi-page site: fixed sidebar navigation, eleven project pages, four
research whitepapers, eight long-form posts, nine interactive explainers and an
approach page. No build step, no dependencies.

## Run it

**Option 1 — just open it.** Double-click `index.html`. Everything works,
including the theme toggle, search and the animated banners.

**Option 2 — local server** (recommended, closer to production):

```bash
cd akshay-dahiya-site
python3 -m http.server 8080
# then open http://localhost:8080
```

Or with Node: `npx serve .`

## Pages

| Page | What it holds |
| --- | --- |
| `index.html` | hero, stats, client marquee, selected work, services, stack, research, blog, contact |
| `about.html` | experience, tools built, tools used, education |
| `work.html` + `project-*.html` | eleven case studies, one detail page each |
| `research.html` + `research-*.html` | four whitepapers, R_WP001 to R_WP004 |
| `blog.html` + `blog-*.html` | eight posts on search and retrieval |
| `interactive.html` + `interactive-*.html` | nine explainers that run a real model in the browser |
| `approach.html` | services, process, platforms, signal chain |
| `404.html` | not-found page, `noindex`, links to all six sections |

## Files

```
akshay-dahiya-site/
├── *.html                  39 pages + 404.html, no shared template engine
├── sitemap.xml             every indexable URL, with lastmod and share image
├── robots.txt              all search and AI crawlers allowed; points at the sitemap
├── llms.txt                plain-text map of the site for LLMs (llmstxt.org format)
├── css/
│   ├── reset.css           normalisation, focus styles, reduced-motion
│   └── style.css           design tokens, layout, dark theme, breakpoints
├── js/
│   ├── main.js             theme, mobile nav, search, filters, chart reveal, banners
│   └── interactive.js + 7  the models behind the interactive explainers
├── assets/
│   ├── icons/              product marks, client logos, favicon
│   └── img/
│       ├── banners/        one animated banner per post, paper and explainer
│       ├── charts/         45 recoloured research charts, by paper
│       └── og/             1200x630 share card per page, rendered from the banners
└── README.md
```

## Artwork

**Charts** (45) are inlined into the article markup so they read the page's CSS
custom properties and follow the theme toggle. Source copies live in
`assets/img/charts/`, named `r_wpNNN-*.svg` and `blog-*.svg` so each one is
traceable to its paper.

**Banners** (12) exist twice: inlined on the article page, where they animate and
follow the theme; and as a standalone file in `assets/img/banners/` for the
listing cards, which carries its own tokens and animation because an
`<img>`-loaded SVG cannot see the page's CSS.

Both reset `stroke` at their root. The global `svg { stroke: currentColor }` rule
is meant for interface icons, and without the reset it paints an outline around
every glyph and fill-only shape.

## What's interactive

| Feature | Where | Notes |
| --- | --- | --- |
| Light / dark theme | sidebar footer, mobile top bar | follows your OS setting first, then remembers your choice |
| Search | sidebar, or <kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> | pages, projects, papers, posts and tools |
| Filters and grid/list | work, research, blog | by category, with a layout toggle |
| Data figures | research and blog articles | bars grow on scroll; hover a row or step to isolate it; arrow keys move between them |
| Banners | article heads and cards | 8 second loop, no hover needed |
| Stat counters | home, paper heads | count up once when scrolled into view |
| Client marquee | home | pauses on hover |
| Copy address | contact card | falls back to a prompt when the clipboard is blocked |

## Search and AI retrieval

Everything a crawler needs is on the page, not injected by JavaScript.

| What | Where |
| --- | --- |
| Title, meta description | unique on all 40 pages; titles under 60 characters, descriptions 80-160 |
| `rel="canonical"` | self-referencing, absolute, on every indexable page |
| `robots` meta | `index, follow, max-snippet:-1, max-image-preview:large`; `noindex, follow` on `404.html` |
| Open Graph + Twitter | full set, with a rendered 1200x630 card per page in `assets/img/og/` |
| JSON-LD | one `@graph` per page: `WebSite`, `Person`, plus `BlogPosting`, `Article`, `WebApplication`+`LearningResource`, `CreativeWork`, `CollectionPage` or `ProfilePage` by page type, and a `BreadcrumbList` |
| `sitemap.xml` | 39 URLs with `lastmod` and an `image:image` entry each |
| `robots.txt` | every search and AI crawler allowed by name, including GPTBot, ClaudeBot, PerplexityBot and OAI-SearchBot |
| `llms.txt` | the whole site as linked, described Markdown, in the llmstxt.org shape |
| Images | every `<img>` carries `alt`, intrinsic `width`/`height` (no layout shift) and `loading="lazy"` below the fold |
| Headings | exactly one `<h1>` per page, no skipped levels |
| Icons | SVG favicon, 32px PNG fallback, 180px apple-touch-icon, `site.webmanifest` |
| Internal linking | every detail page has at least two inbound links; the interactive pages carry a "Keep exploring" strip, the articles a "Keep reading" one |

`llms.txt`, `sitemap.xml` and `robots.txt` are linked from the footer of every
page. `404.html` is reached by hitting a bad URL, so it is deliberately not
linked and not in the sitemap.

`404.html` is picked up automatically by Netlify, Vercel, Cloudflare Pages and
GitHub Pages. On Apache add `ErrorDocument 404 /404.html`; on nginx add
`error_page 404 /404.html;`.

Two things are deliberately **not** here. There is no `SearchAction` in the
`WebSite` schema, because the site's search is a client-side modal with no
query URL to hand a search engine — claiming one would be false. And
`dateModified` equals `datePublished` on every page, because nothing has been
revised since publication; bump it only when the content actually changes.

**If you deploy to a different domain,** the absolute URLs are the only thing to
change. They all read `https://akshaydahiya.site`:

```bash
grep -rl 'https://akshaydahiya.site' *.html sitemap.xml robots.txt llms.txt \
  | xargs sed -i 's|https://akshaydahiya\.site|https://your-domain.example|g'
```

Nothing else is environment-specific; every in-page link is relative.

## Editing

**Colours and spacing** are CSS custom properties at the top of `style.css`.
Change them in `:root` for light mode and in `[data-theme="dark"]` for dark mode;
the rest of the sheet follows. Charts read `--chart-*`, banners read `--banner-*`.

**Layout width** is `--shell` and `--sidebar-w`. `--topbar-h` (55px, set inside
the 900px query) is shared by the mobile topbar and the drawer's top padding —
change one and the drawer slides back under the bar.

**Breakpoints that matter.** The sidebar keeps its full 292px down to 900px, so
columns get squeezed well before the mobile layout kicks in. The hero stacks at
1100px and the work grid drops to one column at 1340px for that reason, not
because of the device. Single-column collapses use `minmax(0, 1fr)`, never
`1fr`: a bare `1fr` floors at the item's min-content width and pushes the page
wider than the screen.

**Search entries** are the `index` array in `main.js` — add a row when you add a
page. Entries tagged `hint: 'Page'` are also what the search box shows before
you type, so that set should match the sidebar nav.

**The homepage** carries one teaser section per content type, in this order:
work, services, stack, research, interactive, blog, contact. Each teaser is a
hand-written copy of the newest cards from that section's index page, so when
you publish something new, update the teaser too — newest first.

**When you add a page**, it also needs: a row in `sitemap.xml`, a line under the
right heading in `llms.txt`, a share card in `assets/img/og/`, and the same head
block the other pages carry (canonical, Open Graph, Twitter, JSON-LD).

## Browser support

Modern Chrome, Edge, Firefox and Safari. Uses CSS custom properties,
`IntersectionObserver`, `:has()` and `transform-box`. Respects
`prefers-reduced-motion` and `prefers-color-scheme`.
