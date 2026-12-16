# site-header Block Design

## Purpose

Create a new, standalone EDS block, `blocks/site-header`, that visually and
structurally replicates the navigation from `https://www.broadridge.com/`
(`<header id="site-header">`). This is a POC: the block is authored and
tested as its own block on a page, not wired into the live `/nav` fragment
used by `blocks/header`. Integrating it into the real header is explicit
future work, out of scope here.

## Reference (Broadridge production header)

- Utility bar (`#promo-nav`): navy background, white "Client access" /
  "Careers" links, plus a search-toggle button that reveals a search input.
- Primary nav (`#main-nav`): logo, 4 top-level items (`Who we serve`,
  `Capabilities`, `Insights`, `About us`), each with `has-child` mega-dropdown
  containing a secondary link list plus one promo card (image + heading +
  CTA link). Nav also has a `Contact us` CTA button and a mobile hamburger
  (`.nav-toggle`).
- Desktop breakpoint: 992px.
- Colors pulled from Broadridge's shipped CSS:
  - Navy (utility bar bg / primary nav text): `#000C36`
  - Brand blue (buttons/hamburger bg): `#2662FC`
  - Brand blue hover: `#0F3DB5`
  - Brand blue active: `#082485`
  - Light-blue bg (secondary-nav-link / promo-bar hover): `#E7F1FC`
  - Light-blue border: `#BAD1F5`
  - White: `#FFFFFF`

## Content model (authored as a table/block in the page doc)

Rows are read via `[...block.children]`; each row's columns are
`row.children[n]`, following this project's existing block conventions (see
`blocks/accordion`, `blocks/cards`).

The first cell's text in each row is checked (case-insensitive) against three
keywords, consumed in order they're found. Any row that doesn't match a
keyword is treated as a nav item row, in document order:

| Row type | Col 1 | Col 2 | Col 3 | Col 4 |
|---|---|---|---|---|
| `brand` | `brand` | logo image (optionally wrapped in a link to `/`) | — | — |
| `utility` | `utility` | one or more `<a>` links (e.g. Client access, Careers) | — | — |
| `cta` | `cta` | one `<a>` link, rendered as the primary CTA button | — | — |
| nav item (any other row) | item label (text, or a link if the author wants the label itself clickable) | sub-links: a list of `<a>` | promo image | promo heading text + one `<a>` CTA link |

Nav items support zero or more; each becomes a `has-child` dropdown only if
column 2 (sub-links) is non-empty. A nav item with no sub-links renders as a
plain top-level link.

## Behavior

- **Utility bar**: fixed atop the block, always visible, navy background.
  Search button toggles a simple text input inline (no real search
  wiring — submit is a no-op for this POC, mirrors Broadridge's toggle
  interaction only).
- **Primary nav / mega-dropdown**: hover opens dropdown on desktop
  (`min-width: 992px`), click/tap toggles it below that breakpoint — same
  split used across `blocks/header` today. Only one dropdown open at a time.
  Dropdown lays out sub-link list (left) and promo card (right), matching
  Broadridge's `dropdown-content` grid.
  - Accessibility: `aria-expanded` on the trigger, `aria-haspopup`, Escape
    key closes the open dropdown and returns focus to its trigger, clicking
    outside / focus leaving the nav closes it. Modeled on the existing
    patterns in `blocks/header/header.js` (`toggleAllNavSections`,
    `closeOnEscape`, `closeOnFocusLost`) but implemented fresh and scoped to
    this block — no shared code with `blocks/header`.
- **CTA button**: renders as a real anchor styled as a button. No modal —
  building a contact-modal system is out of scope.
- **Mobile**: hamburger button (`.nav-toggle` equivalent) toggles an
  off-canvas/expanded nav below 992px; utility bar and CTA hide per
  Broadridge's own mobile behavior (`.site-header.toggle .promo-search,
  .nav-cta, .logo { display:none }` equivalent) when the mobile nav is open.

## Styling

Independent CSS (`site-header.css`), hard-coded to Broadridge's colors
listed above — not mapped to this project's `--color-*` / `--type-*` tokens,
since the goal is visual fidelity to the reference site for this POC.

## Explicitly out of scope

- Real search functionality/backend.
- Contact-us modal implementation.
- Wiring into `/nav` fragment or replacing `blocks/header` (deferred to a
  future task once this POC is approved).
- Design-token integration (can be revisited when/if this moves into the
  production header).

## Testing

Manual only: author a test page block with sample rows (brand, utility, cta,
2-4 nav items with sub-links and promo cards) and verify in a local dev
server across desktop and mobile breakpoints — hover/click dropdown, hamburger
toggle, Escape/focus-out close behavior, CTA button rendering.
