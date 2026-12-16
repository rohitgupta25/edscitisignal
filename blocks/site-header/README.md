# Site Header Block (POC)

## Overview

Standalone POC block that replicates the primary mega-menu navigation from
`https://www.broadridge.com/` — just the nav item row with dropdowns and
responsive (mobile hamburger) behavior. No logo/brand, utility bar, search,
or CTA button. Not wired into this project's live header or `/nav`
fragment — author it directly as a block on a page to preview.

## Content Model

Every row is a nav item, in document order:

| Col 1 | Col 2 | Col 3 | Col 4 |
|---|---|---|---|
| label text or link | sub-links (list of links) | promo image | promo heading text + one link |

A row with an empty sub-links column (col 2) renders as a plain top-level
link instead of a dropdown trigger. Col 3/4 (promo image/heading/CTA) are
optional — a dropdown renders with just the sub-links list if they're
omitted.

## Behavior

- Primary nav: click toggles a mega-dropdown open/closed at any width; hover
  also opens it at ≥992px. Escape and focus-out close the open dropdown.
  Only one dropdown is open at a time.
- Below 992px, a hamburger toggles the primary nav open; resizing back to
  desktop width resets both the mobile-open state and any open dropdown.

## Out of scope

Logo/brand, utility bar, real search, contact modal/CTA, `/nav`
integration, design-token theming — see
`docs/superpowers/specs/2026-07-23-site-header-block-design.md` (written
for the earlier, full-header version of this POC; the content model there
is superseded by this README).

## Files

- `site-header.js` - row parsing, DOM construction, dropdown/mobile
  interactivity
- `site-header.css` - Broadridge-palette styling, responsive at 992px
