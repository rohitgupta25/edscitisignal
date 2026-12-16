# site-header Block Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a new, standalone EDS block `blocks/site-header` that visually and structurally replicates Broadridge.com's mega-menu navigation, as a POC not wired into the live site nav.

**Architecture:** A single `decorate(block)` in `site-header.js` reads authored table rows (`brand`/`utility`/`cta` keyword rows, then any number of nav-item rows), builds a DOM tree (utility bar, primary nav, mega-dropdowns with sub-links + promo card, mobile hamburger), and wires up hover/click/keyboard interactions scoped entirely to this block (no shared code with `blocks/header`). Styling lives in `site-header.css`, hard-coded to Broadridge's color palette.

**Tech Stack:** Vanilla JS (ES modules, `airbnb-base` ESLint), plain CSS (stylelint), this project's `scripts/aem.js` helper (`createOptimizedPicture`) for images — same conventions as `blocks/cards` and `blocks/accordion`.

## Global Constraints

- Desktop breakpoint: `992px` (matches Broadridge, not this project's usual `900px`).
- Colors (exact, from Broadridge's shipped CSS): navy `#000C36`, brand blue `#2662FC`, blue hover `#0F3DB5`, blue active `#082485`, light-blue bg `#E7F1FC`, light-blue border `#BAD1F5`, white `#FFFFFF`.
- No real search backend, no contact modal, no `/nav` fragment wiring — CTA and search are UI-only per the approved spec (`docs/superpowers/specs/2026-07-23-site-header-block-design.md`).
- Follow existing repo conventions: block folder gets `.js` + `.css` + `README.md` (see `blocks/header/README.md`, `blocks/accordion/accordion.js`, `blocks/cards/cards.js`).
- `npm run lint` (ESLint `airbnb-base` + stylelint) must pass for every task touching `.js`/`.css`.
- No block config JSON (`_site-header.json`) — this is a POC block authored ad hoc via a table, not registered in the Universal Editor component model.

---

### Task 1: Scaffold block + row-parsing (brand, utility, cta, nav items)

**Files:**
- Create: `blocks/site-header/site-header.js`
- Create: `blocks/site-header/site-header.css` (empty file, populated in later tasks)
- Test: manual, via a scratch fixture (see Step 5)

**Interfaces:**
- Produces: `export default function decorate(block)` — the block entry point EDS calls automatically.
- Produces (internal, used by Task 2/3): `parseRows(block)` returning
  `{ brand: HTMLElement|null, utilityLinks: HTMLAnchorElement[], ctaLink: HTMLAnchorElement|null, navItems: Array<{ label: string, labelHref: string|null, subLinks: HTMLAnchorElement[], promoImg: HTMLImageElement|null, promoHeading: string, promoCta: HTMLAnchorElement|null }> }`.

- [ ] **Step 1: Write `parseRows` and `decorate` skeleton**

Create `blocks/site-header/site-header.js`:

```js
const KEYWORDS = ['brand', 'utility', 'cta'];

function rowKeyword(row) {
  const key = row.children[0]?.textContent.trim().toLowerCase();
  return KEYWORDS.includes(key) ? key : null;
}

function parseNavItemRow(row) {
  const [labelCell, subLinksCell, promoImgCell, promoCell] = row.children;

  const labelLink = labelCell?.querySelector('a');
  const label = labelCell?.textContent.trim() ?? '';
  const labelHref = labelLink ? labelLink.href : null;

  const subLinks = subLinksCell ? [...subLinksCell.querySelectorAll('a')] : [];

  const promoImg = promoImgCell?.querySelector('img') ?? null;

  const promoCta = promoCell?.querySelector('a') ?? null;
  const promoHeading = promoCell
    ? [...promoCell.childNodes]
      .filter((node) => node !== promoCta && node.textContent.trim())
      .map((node) => node.textContent.trim())
      .join(' ')
      .trim()
    : '';

  return {
    label, labelHref, subLinks, promoImg, promoHeading, promoCta,
  };
}

export function parseRows(block) {
  const result = {
    brand: null, utilityLinks: [], ctaLink: null, navItems: [],
  };

  [...block.children].forEach((row) => {
    const keyword = rowKeyword(row);
    if (keyword === 'brand') {
      result.brand = row.children[1] ?? null;
    } else if (keyword === 'utility') {
      result.utilityLinks = [...(row.children[1]?.querySelectorAll('a') ?? [])];
    } else if (keyword === 'cta') {
      result.ctaLink = row.children[1]?.querySelector('a') ?? null;
    } else {
      result.navItems.push(parseNavItemRow(row));
    }
  });

  return result;
}

export default function decorate(block) {
  const data = parseRows(block);
  block.textContent = '';
  block.dataset.parsed = JSON.stringify({
    utilityLinks: data.utilityLinks.length,
    navItems: data.navItems.length,
    hasCta: !!data.ctaLink,
    hasBrand: !!data.brand,
  });
}
```

Create empty `blocks/site-header/site-header.css`:

```css
/* populated in Task 2+ */
```

- [ ] **Step 2: Lint**

Run: `npx eslint blocks/site-header/site-header.js`
Expected: no errors.

Run: `npx stylelint "blocks/site-header/*.css"`
Expected: no errors (empty file with a comment is valid CSS).

- [ ] **Step 3: Manual verification of parsing**

Create a scratch fixture (not committed) at `/private/tmp/claude-503/-Users-rohigupt-projects-edscommerce-ue-edscitisignal/6b595521-8922-4f9f-b7c8-c58f01d3a155/scratchpad/site-header-fixture.html` — this must live in a directory served alongside the repo so the module import path resolves. Simplest: copy it to repo root temporarily as `_fixture-site-header.html` (gitignored by nothing, so remember to `git status` and remove it before your final commit of this task, or add `_fixture-site-header.html` to `.git/info/exclude` locally instead of `.gitignore`):

```html
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
  <div class="site-header block">
    <div><div>brand</div><div><a href="/">Home</a></div></div>
    <div><div>utility</div><div><a href="/client-access">Client access</a><a href="/careers">Careers</a></div></div>
    <div><div>cta</div><div><a href="/contact">Contact us</a></div></div>
    <div>
      <div>Who we serve</div>
      <div><a href="/a">Asset Management</a><a href="/b">Capital Markets</a></div>
      <div><img src="https://via.placeholder.com/400x300" alt=""></div>
      <div>Reveal the study highlights <a href="/study">Read more</a></div>
    </div>
  </div>
  <script type="module">
    import decorate from './blocks/site-header/site-header.js';
    decorate(document.querySelector('.site-header'));
    console.log(document.querySelector('.site-header').dataset.parsed);
  </script>
</body>
</html>
```

Run: `python3 -m http.server 8181` from repo root, then use the chrome-devtools MCP tools (`new_page` → `http://localhost:8181/_fixture-site-header.html`, `list_console_messages`) to confirm the logged JSON shows `utilityLinks: 2, navItems: 1, hasCta: true, hasBrand: true`.

Expected console output: `{"utilityLinks":2,"navItems":1,"hasCta":true,"hasBrand":true}`

Stop the http server, delete `_fixture-site-header.html` from repo root.

- [ ] **Step 4: Commit**

```bash
git add blocks/site-header/site-header.js blocks/site-header/site-header.css
git commit -m "Scaffold site-header block with row parsing"
```

---

### Task 2: Static desktop layout — utility bar, logo, primary nav, CTA (no interactivity yet)

**Files:**
- Modify: `blocks/site-header/site-header.js`
- Modify: `blocks/site-header/site-header.css`

**Interfaces:**
- Consumes: `parseRows(block)` from Task 1, `createOptimizedPicture` from `../../scripts/aem.js` (signature: `createOptimizedPicture(src, alt = '', eager = false, breakpoints)`).
- Produces: DOM built by `decorate` with these classes for Task 3/4 to hook into: `.site-header-utility-bar`, `.site-header-utility-links`, `.site-header-search-toggle`, `.site-header-search-panel`, `.site-header-nav` (the `<nav>`), `.site-header-brand`, `.site-header-primary-list`, `.site-header-primary-item` (has `.has-dropdown` modifier when it has sub-links), `.site-header-primary-link`, `.site-header-dropdown`, `.site-header-sublinks`, `.site-header-promo-card`, `.site-header-cta`, `.site-header-toggle` (hamburger button).

- [ ] **Step 1: Replace `decorate` to build the full static DOM**

Replace the `decorate` function in `blocks/site-header/site-header.js` (keep `parseRows`/`parseNavItemRow`/`rowKeyword` as-is):

```js
import { createOptimizedPicture } from '../../scripts/aem.js';

function buildUtilityBar(utilityLinks) {
  const bar = document.createElement('div');
  bar.className = 'site-header-utility-bar';

  const links = document.createElement('ul');
  links.className = 'site-header-utility-links';
  utilityLinks.forEach((a) => {
    const li = document.createElement('li');
    li.append(a);
    links.append(li);
  });

  const searchToggle = document.createElement('button');
  searchToggle.type = 'button';
  searchToggle.className = 'site-header-search-toggle';
  searchToggle.setAttribute('aria-expanded', 'false');
  searchToggle.setAttribute('aria-controls', 'site-header-search-panel');
  searchToggle.setAttribute('aria-label', 'Open search');
  searchToggle.textContent = 'Search';

  const searchPanel = document.createElement('div');
  searchPanel.className = 'site-header-search-panel';
  searchPanel.id = 'site-header-search-panel';
  searchPanel.hidden = true;
  searchPanel.innerHTML = '<form><input type="text" placeholder="Search..." aria-label="Search"></form>';

  bar.append(links, searchToggle, searchPanel);
  return bar;
}

function buildBrand(brandCell) {
  const brand = document.createElement('div');
  brand.className = 'site-header-brand';
  if (brandCell) brand.append(...brandCell.childNodes);
  return brand;
}

function buildPromoCard({ promoImg, promoHeading, promoCta }) {
  const card = document.createElement('div');
  card.className = 'site-header-promo-card';

  if (promoImg) {
    const picture = createOptimizedPicture(promoImg.src, promoImg.alt, false, [{ width: '750' }]);
    card.append(picture);
  }

  const content = document.createElement('div');
  content.className = 'site-header-promo-content';
  if (promoHeading) {
    const heading = document.createElement('p');
    heading.className = 'site-header-promo-heading';
    heading.textContent = promoHeading;
    content.append(heading);
  }
  if (promoCta) content.append(promoCta);
  card.append(content);

  return card;
}

function buildPrimaryItem(navItem) {
  const li = document.createElement('li');
  li.className = 'site-header-primary-item';

  const hasDropdown = navItem.subLinks.length > 0;
  if (hasDropdown) li.classList.add('has-dropdown');

  const trigger = document.createElement(navItem.labelHref && !hasDropdown ? 'a' : 'button');
  trigger.className = 'site-header-primary-link';
  trigger.textContent = navItem.label;
  if (trigger.tagName === 'A') {
    trigger.href = navItem.labelHref;
  } else {
    trigger.type = 'button';
    if (hasDropdown) {
      trigger.setAttribute('aria-haspopup', 'true');
      trigger.setAttribute('aria-expanded', 'false');
    }
  }
  li.append(trigger);

  if (hasDropdown) {
    const dropdown = document.createElement('div');
    dropdown.className = 'site-header-dropdown';
    dropdown.hidden = true;

    const subList = document.createElement('ul');
    subList.className = 'site-header-sublinks';
    navItem.subLinks.forEach((a) => {
      const subLi = document.createElement('li');
      subLi.append(a);
      subList.append(subLi);
    });
    dropdown.append(subList);

    if (navItem.promoImg || navItem.promoHeading || navItem.promoCta) {
      dropdown.append(buildPromoCard(navItem));
    }

    li.append(dropdown);
  }

  return li;
}

export default function decorate(block) {
  const data = parseRows(block);
  block.textContent = '';

  const nav = document.createElement('nav');
  nav.className = 'site-header-nav';
  nav.setAttribute('aria-label', 'Main');

  nav.append(buildUtilityBar(data.utilityLinks));

  const bar = document.createElement('div');
  bar.className = 'site-header-main-bar';

  bar.append(buildBrand(data.brand));

  const primaryList = document.createElement('ul');
  primaryList.className = 'site-header-primary-list';
  data.navItems.forEach((item) => primaryList.append(buildPrimaryItem(item)));
  bar.append(primaryList);

  if (data.ctaLink) {
    data.ctaLink.classList.add('site-header-cta');
    bar.append(data.ctaLink);
  }

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'site-header-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Open menu');
  bar.append(toggle);

  nav.append(bar);
  block.append(nav);
}
```

- [ ] **Step 2: Write the desktop styles**

Replace `blocks/site-header/site-header.css`:

```css
.site-header-nav {
  font-family: ui-sans-serif, system-ui, sans-serif;
  background-color: #fff;
}

/* Utility bar */
.site-header-utility-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 24px;
  height: 40px;
  padding: 0 24px;
  background-color: #000c36;
  color: #fff;
}

.site-header-utility-links {
  display: flex;
  gap: 24px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.site-header-utility-links a {
  color: #fff;
  text-decoration: none;
  font-size: 14px;
}

.site-header-utility-links a:hover {
  text-decoration: underline;
}

.site-header-search-toggle {
  background: transparent;
  border: 0;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  padding: 0;
}

.site-header-search-panel {
  position: absolute;
  top: 40px;
  right: 24px;
  background: #fff;
  box-shadow: 0 8px 16px rgb(0 12 54 / 15%);
  padding: 16px;
  z-index: 10;
}

.site-header-search-panel input {
  border: 1px solid #bad1f5;
  padding: 8px 12px;
  font-size: 16px;
  width: 260px;
}

/* Main bar */
.site-header-main-bar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 32px;
  max-width: 1312px;
  margin: 0 auto;
  padding: 16px 24px;
}

.site-header-brand img {
  height: 40px;
  width: auto;
}

.site-header-primary-list {
  display: none;
  list-style: none;
  margin: 0;
  padding: 0;
  gap: 24px;
  flex: 1;
}

.site-header-primary-item {
  position: relative;
}

.site-header-primary-link {
  background: transparent;
  border: 0;
  padding: 8px 0;
  font-size: 16px;
  font-weight: 500;
  color: #000c36;
  cursor: pointer;
  text-decoration: none;
}

.site-header-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background-color: #2662fc;
  color: #fff;
  border: 2px solid #2662fc;
  border-radius: 4px;
  padding: 12px 24px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.site-header-cta:hover {
  background-color: #0f3db5;
  border-color: #0f3db5;
}

.site-header-cta:active {
  background-color: #082485;
  border-color: #082485;
}

.site-header-toggle {
  display: inline-flex;
  width: 40px;
  height: 40px;
  background-color: #2662fc;
  border: 0;
  border-radius: 2px;
  margin-left: auto;
  cursor: pointer;
}

/* Dropdown (structure only, opened state comes in Task 3) */
.site-header-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  min-width: 600px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  background-color: #fff;
  box-shadow: 0 8px 16px rgb(0 12 54 / 15%);
  padding: 24px;
}

.site-header-sublinks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.site-header-sublinks a {
  display: block;
  padding: 12px;
  background-color: #e7f1fc;
  color: #082485;
  text-decoration: none;
  border-radius: 4px;
}

.site-header-promo-card img {
  width: 100%;
  height: auto;
  display: block;
}

.site-header-promo-heading {
  font-weight: 600;
  color: #000c36;
  margin: 12px 0;
}

@media (min-width: 992px) {
  .site-header-primary-list {
    display: flex;
  }

  .site-header-toggle {
    display: none;
  }
}
```

- [ ] **Step 3: Lint**

Run: `npx eslint blocks/site-header/site-header.js && npx stylelint "blocks/site-header/*.css"`
Expected: no errors.

- [ ] **Step 4: Manual visual check (desktop width)**

Recreate the scratch fixture from Task 1 Step 3 (same file/steps), but add a `<link rel="stylesheet" href="./blocks/site-header/site-header.css">` in `<head>`, and richer content (2 nav items, one with no sub-links to confirm the plain-link path). Serve with `python3 -m http.server 8181`, use chrome-devtools MCP: `new_page` → `http://localhost:8181/_fixture-site-header.html`, `resize_page` to `1400x900`, `take_screenshot`.

Expected: navy utility bar on top with white "Client access"/"Careers" links right-aligned; white main bar below with logo (or placeholder text) on the left, nav item labels in a row, blue "Contact us" CTA button, no hamburger visible at this width. Delete the fixture file afterward.

- [ ] **Step 5: Commit**

```bash
git add blocks/site-header/site-header.js blocks/site-header/site-header.css
git commit -m "Add static desktop layout for site-header block"
```

---

### Task 3: Mega-dropdown interactivity (hover/click, keyboard, promo card)

**Files:**
- Modify: `blocks/site-header/site-header.js`

**Interfaces:**
- Consumes: DOM/classes from Task 2 (`.site-header-primary-item.has-dropdown`, `.site-header-primary-link`, `.site-header-dropdown`).
- Produces: `wireDropdowns(nav)` — called from `decorate`, no external consumers.

- [ ] **Step 1: Add dropdown wiring**

In `blocks/site-header/site-header.js`, add this function (near the bottom, above `decorate`) and call it from `decorate` right before the closing `block.append(nav);` line (i.e. add `wireDropdowns(nav);` immediately after building `primaryList`/before appending `nav` to `block`):

```js
const isDesktop = window.matchMedia('(min-width: 992px)');

function closeDropdown(item) {
  const trigger = item.querySelector('.site-header-primary-link');
  const dropdown = item.querySelector('.site-header-dropdown');
  if (trigger.tagName === 'BUTTON') trigger.setAttribute('aria-expanded', 'false');
  if (dropdown) dropdown.hidden = true;
  item.classList.remove('is-open');
}

function openDropdown(nav, item) {
  nav.querySelectorAll('.site-header-primary-item.has-dropdown').forEach((other) => {
    if (other !== item) closeDropdown(other);
  });
  const trigger = item.querySelector('.site-header-primary-link');
  const dropdown = item.querySelector('.site-header-dropdown');
  trigger.setAttribute('aria-expanded', 'true');
  dropdown.hidden = false;
  item.classList.add('is-open');
}

function wireDropdowns(nav) {
  const items = [...nav.querySelectorAll('.site-header-primary-item.has-dropdown')];

  items.forEach((item) => {
    const trigger = item.querySelector('.site-header-primary-link');

    trigger.addEventListener('click', () => {
      const isOpen = item.classList.contains('is-open');
      if (isOpen) {
        closeDropdown(item);
      } else {
        openDropdown(nav, item);
      }
    });

    item.addEventListener('mouseenter', () => {
      if (isDesktop.matches) openDropdown(nav, item);
    });

    item.addEventListener('mouseleave', () => {
      if (isDesktop.matches) closeDropdown(item);
    });
  });

  nav.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openItem = items.find((item) => item.classList.contains('is-open'));
      if (openItem) {
        closeDropdown(openItem);
        openItem.querySelector('.site-header-primary-link').focus();
      }
    }
  });

  nav.addEventListener('focusout', (e) => {
    if (!nav.contains(e.relatedTarget)) {
      items.forEach((item) => closeDropdown(item));
    }
  });
}
```

Also add the search-toggle wiring (append to the same function area, call `wireSearch(nav)` from `decorate` alongside `wireDropdowns(nav)`):

```js
function wireSearch(nav) {
  const toggle = nav.querySelector('.site-header-search-toggle');
  const panel = nav.querySelector('.site-header-search-panel');

  toggle.addEventListener('click', () => {
    const isOpen = !panel.hidden;
    panel.hidden = isOpen;
    toggle.setAttribute('aria-expanded', String(!isOpen));
  });

  panel.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
  });
}
```

In `decorate`, right before `nav.append(bar);`, add:

```js
  wireDropdowns(nav);
  wireSearch(nav);
```

- [ ] **Step 2: Add open-state styling**

Append to `blocks/site-header/site-header.css`:

```css
.site-header-primary-item.has-dropdown.is-open .site-header-dropdown {
  display: grid;
}

.site-header-primary-item.has-dropdown .site-header-primary-link[aria-expanded='true'] {
  color: #2662fc;
}
```

- [ ] **Step 3: Lint**

Run: `npx eslint blocks/site-header/site-header.js && npx stylelint "blocks/site-header/*.css"`
Expected: no errors.

- [ ] **Step 4: Manual verification**

Recreate the fixture (as in Task 2 Step 4) with at least 2 nav items with sub-links + promo card content, and one plain link item. Serve on `localhost:8181`, use chrome-devtools MCP at `1400x900`:
- `hover` over a nav item with a dropdown → `take_screenshot`: dropdown should be visible with sub-links (light-blue background) on the left and promo card image/heading/link on the right.
- `press_key` Escape while dropdown open → `take_screenshot`: dropdown should be hidden again.
- `click` the search toggle → `take_screenshot`: search input panel appears below the utility bar.

Expected: each interaction matches the description above with no console errors (`list_console_messages`). Delete the fixture file afterward.

- [ ] **Step 5: Commit**

```bash
git add blocks/site-header/site-header.js blocks/site-header/site-header.css
git commit -m "Wire up mega-dropdown and search interactivity for site-header block"
```

---

### Task 4: Mobile hamburger + responsive behavior below 992px

**Files:**
- Modify: `blocks/site-header/site-header.js`
- Modify: `blocks/site-header/site-header.css`

**Interfaces:**
- Consumes: `.site-header-toggle`, `.site-header-primary-list`, `.site-header-main-bar` from Task 2, `isDesktop` media query from Task 3.
- Produces: none consumed by later tasks (this is the last behavioral task).

- [ ] **Step 1: Add mobile toggle wiring**

In `blocks/site-header/site-header.js`, add (near `wireDropdowns`/`wireSearch`):

```js
function wireMobileToggle(block, nav) {
  const toggle = nav.querySelector('.site-header-toggle');

  toggle.addEventListener('click', () => {
    const isOpen = block.classList.toggle('site-header-mobile-open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  isDesktop.addEventListener('change', () => {
    block.classList.remove('site-header-mobile-open');
    toggle.setAttribute('aria-expanded', 'false');
  });
}
```

In `decorate`, add `wireMobileToggle(block, nav);` alongside the other `wire*` calls before `nav.append(bar);`.

- [ ] **Step 2: Add mobile styles**

Append to `blocks/site-header/site-header.css`:

```css
@media (max-width: 991px) {
  .site-header-primary-list {
    display: none;
    flex-direction: column;
    gap: 0;
    width: 100%;
  }

  .site-header.site-header-mobile-open .site-header-primary-list {
    display: flex;
  }

  .site-header.site-header-mobile-open .site-header-utility-links,
  .site-header.site-header-mobile-open .site-header-search-toggle,
  .site-header.site-header-mobile-open .site-header-cta {
    display: none;
  }

  .site-header-main-bar {
    flex-wrap: wrap;
  }

  .site-header-primary-item {
    width: 100%;
    border-bottom: 1px solid #bad1f5;
  }

  .site-header-dropdown {
    position: static;
    min-width: 0;
    grid-template-columns: 1fr;
    box-shadow: none;
  }
}
```

- [ ] **Step 3: Lint**

Run: `npx eslint blocks/site-header/site-header.js && npx stylelint "blocks/site-header/*.css"`
Expected: no errors.

- [ ] **Step 4: Manual verification at mobile width**

Recreate the fixture, serve on `localhost:8181`, use chrome-devtools MCP: `resize_page` to `390x844`, `take_screenshot` (hamburger visible, nav list/utility links/CTA hidden), `click` the hamburger, `take_screenshot` (nav list visible, utility links/search/CTA hidden per the mobile-open rule), `click` a nav item with a dropdown, `take_screenshot` (dropdown expands inline, stacked). Delete the fixture file afterward.

- [ ] **Step 5: Commit**

```bash
git add blocks/site-header/site-header.js blocks/site-header/site-header.css
git commit -m "Add mobile hamburger and responsive behavior to site-header block"
```

---

### Task 5: README documenting the content model

**Files:**
- Create: `blocks/site-header/README.md`

**Interfaces:** none (documentation only).

- [ ] **Step 1: Write the README**

Create `blocks/site-header/README.md`:

```markdown
# Site Header Block (POC)

## Overview

Standalone POC block that replicates the mega-menu navigation from
`https://www.broadridge.com/`. Not wired into this project's live header or
`/nav` fragment — author it directly as a block on a page to preview.

## Content Model

Each row's first column is checked against three keywords. Rows that don't
match become nav items, in document order.

| Row | Col 1 | Col 2 | Col 3 | Col 4 |
|---|---|---|---|---|
| Brand | `brand` | logo image (optionally linked) | — | — |
| Utility | `utility` | one or more links | — | — |
| CTA | `cta` | one link (rendered as the blue button) | — | — |
| Nav item | label text or link | sub-links (list of links) | promo image | promo heading text + one link |

A nav item row with an empty sub-links column (col 2) renders as a plain
top-level link instead of a dropdown trigger.

## Behavior

- Utility bar (navy) with links + a search toggle (UI only, no real search).
- Primary nav: hover opens a mega-dropdown at ≥992px, click toggles it below
  that width. Escape and focus-out close the open dropdown.
- CTA renders as a styled link/button — no modal.
- Below 992px, a hamburger toggles the primary nav open; utility links,
  search, and CTA hide while the mobile nav is open.

## Out of scope

Real search, contact modal, `/nav` integration, design-token theming — see
`docs/superpowers/specs/2026-07-23-site-header-block-design.md`.

## Files

- `site-header.js` - row parsing, DOM construction, dropdown/search/mobile
  interactivity
- `site-header.css` - Broadridge-palette styling, responsive at 992px
```

- [ ] **Step 2: Commit**

```bash
git add blocks/site-header/README.md
git commit -m "Add README for site-header block"
```

---

## Final check (after all tasks)

Run `npm run lint` from repo root once more to confirm the whole block passes both ESLint and stylelint together (not just per-file), then confirm no scratch fixture files (`_fixture-site-header.html` or similar) remain in the repo root via `git status`.
