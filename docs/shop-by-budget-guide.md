# Shop by Budget: How It Was Built and How to Use It

This guide explains, in plain language, what the **Shop by Budget** block is, how it was built, how it connects to Document Authoring (DA), and how an author can put it on a page. You don't need to be a developer to follow most of it. The technical bits are labelled so you can skip them.

---

## 1. What is the Shop by Budget block?

It's a section you can drop onto any storefront page. It shows:

- A **heading**, for example "Shop by budget".
- A row of **budget buttons**, for example "Under $150", "$150 – $500" and "$500 & above".
- A **grid of products** that fit the selected budget. Each product shows its image, name and price, and clicking it opens the product's detail page.

When the page loads, the first budget button is already selected, so shoppers see products straight away. Clicking another button instantly swaps the products shown.

It works on phones and desktops: two products per row on mobile, three on tablets and four on large screens.

![Desktop view](../.commerceflow/evidence/session/tasks/3e779224888b620c/desktop.png)

![Mobile view](../.commerceflow/evidence/session/tasks/3e779224888b620c/mobile.png)

> The screenshots above are local files from the validation run. If they don't show up for you, open the live preview link in section 6 instead.

---

## 2. What authors can change (without touching code)

Everything a merchandiser would want to change is controlled from the page in DA:

| What you want to change | Where you change it |
|---|---|
| The heading text | The **Heading** row |
| Which products are shown | The **Category** row (the category's URL path, for example `phones`) |
| The budget buttons | One **Budget** row per button |
| How many products appear per budget (optional) | The **Limit** row (default is 8) |
| The currency used in button labels (optional) | The **Currency** row (default is USD) |

No developer is needed to change any of these.

---

## 3. How to author the block in DA

### Step 1: Open or create a page in DA

Go to [da.live](https://da.live), open the site `rohitgupta25/edscitisignal`, and open (or create) the page where you want the block.

### Step 2: Add a table named "Shop by Budget"

In DA, blocks are written as simple tables. The first row is the block name, and every row after that is a setting, with the setting name on the left and its value on the right.

| Shop by Budget | |
|---|---|
| Heading | Shop by budget |
| Category | phones |
| Budget | 0-150 |
| Budget | 150-500 |
| Budget | 500+ |

### Step 3: Write the budget ranges

Each **Budget** row becomes one button, in the same order you write them. You can type ranges in whatever way feels natural:

| You type | Button shows |
|---|---|
| `0-150` | Under $150 |
| `150-500` or `$150 – $500` | $150 – $500 |
| `500+` | $500 & above |
| `Under 150` | Under $150 |

**Want your own button text?** Add a third column to that row, for example `| Budget | 500+ | Premium picks |`. The button then says "Premium picks" instead of "$500 & above".

**How edges work:** a range includes its lowest price but not its highest. A $150 product therefore appears under "$150 – $500", not under "Under $150", so a product never shows up in two buttons at once.

### Step 4: Preview the page

Use the **Preview** button in DA. Your page appears on the `.aem.page` preview site, where you can check that everything looks right before publishing.

### Tips for authors

- If a budget has no products, shoppers see a friendly "No products match this budget yet" message. That's not an error.
- If the block shows nothing at all, check that the **Category** row is filled in and at least one **Budget** row is valid.
- For very large categories, choose a narrower category. The block looks at up to 100 products in the category, sorted from cheapest to most expensive.

---

## 4. How it connects to DA and to Commerce

Here is the journey from an author's table to what a shopper sees:

```
 Author writes a table in DA
            │
            ▼
 DA saves the page  ──►  Preview / publish on Edge Delivery (aem.page / aem.live)
            │
            ▼
 The shopper's browser loads the page and finds the "shop-by-budget" block
            │
            ▼
 The block's code reads the table (heading, category, budgets)
            │
            ▼
 It asks Adobe Commerce (Catalog Service) for the products in that category
            │
            ▼
 It keeps only the products whose price fits the selected budget,
 and draws the product cards (image, name, price, link)
```

The important idea: **DA holds the settings, the code holds the behaviour, and Commerce holds the product data.** Authors change settings in DA; prices and images always come live from Commerce, so they're never out of date.

### Technical details (for developers)

- **Code location:** `blocks/shop-by-budget/` (`shop-by-budget.js`, `shop-by-budget.css`, `README.md`).
- **Commerce API:** Catalog Service `productSearch`, filtered by `categoryPath`. It is sent through the storefront's existing shared client, `CS_FETCH_GRAPHQL` from `scripts/commerce.js`, so it uses the same endpoint and headers as the rest of the store. Requests are read-only and use GET, so they can be cached.
- **Product links:** built with the existing `getProductLink(urlKey, sku)` helper, so they match the store's normal product URLs (for example `/products/my-test-product/my-test-product`).
- **Prices:** simple products use their final price. Products with options (for example colour or size) show "From" plus their lowest final price.
- **Why budget filtering happens in the browser:** while testing, we found that this Commerce backend returns no results when asked to filter by price on the server. So the block fetches the category's products once and filters them by budget in the browser. Switching budgets is instant and needs no extra network calls.
- **No new dependencies:** plain JavaScript and CSS only, using the store's existing design tokens (colours, spacing, fonts).
- **States:** loading placeholders, an empty-budget message, and an error message with a "Try again" button.
- **Accessibility:** budget buttons announce whether they're selected (`aria-pressed`), the product count is announced to screen readers, everything works with the keyboard, and colour contrast passed automated checks.

---

## 5. What we did, step by step

This is the full story of the task, in order.

### Step 1: Understood the request and the project

- Confirmed the work was storefront-only, which is in scope for this project.
- Ran the EDS Commerce Accelerator `prepare` step. It confirmed the store runs on **Adobe Commerce as a Cloud Service (SaaS)** and found the Commerce endpoint from `config.json`.
- Looked at existing blocks. `product-feature-card` shows a single product and `product-list-page` is a full search page, so neither offered an author-friendly budget picker. We decided to build a new block that **reuses** the existing Commerce client and link helper.

### Step 2: Researched the Commerce API

- Searched the Adobe Commerce docs and the product-discovery drop-in's GraphQL queries to confirm how `productSearch` works and how to filter by category.
- Tested the live catalog. The `phones` category has 4 products ($100, $200, $200 and $134,000), which makes a good test set. We also found the server-side price filter doesn't return results here, which led to filtering in the browser.

### Step 3: Turned the request into clear, testable goals

The original request was short, so we broke it into specific checks: one button per budget, the first one selected, products matching the budget, an image, price and link on every product, no sideways scrolling on mobile or desktop, heading/budgets/category coming from DA, and desktop and mobile screenshots.

### Step 4: Got your approval

We shared the plan (block design, DA table format, data approach and testing) and you approved:

- implementing directly,
- the DA allowlist update,
- creating, committing and pushing a feature branch.

### Step 5: Built the block

- Wrote the block code, styles and README.
- Created a local test page (`drafts/agents/shop-by-budget.html`) to try it on the local server.
- Wrote an automated Cypress test (`cypress/src/tests/e2eTests/verifyShopByBudget.spec.js`) that clicks each budget button and checks the products, prices and links.

### Step 6: Tested and fixed

The Accelerator `validate` step ran lint, real-browser checks at mobile and desktop sizes, accessibility checks and the Cypress tests.

- **First run:** an accessibility check flagged low colour contrast on mobile. The buttons faded between colours, and the check caught them halfway through. We made the colour change instant.
- **Second run:** a small CSS lint formatting issue from a new comment. Fixed.
- **Third run:** all code checks passed.

### Step 7: Allowed the new DA page (prerequisite)

For safety, the Accelerator may only write DA pages that are listed in `.github/eds-commerce-da.json`. We added `/drafts/shop-by-budget.html` to that list and committed it through the Accelerator's prerequisite command, using your authorization.

### Step 8: Released the code

The Accelerator created the branch **`feature/shop-by-budget`** from the latest `origin/main`, added two commits (the DA allowlist update and the block code plus test), and pushed it to GitHub. Your other local work and unrelated local commits were left untouched and were not pushed.

### Step 9: Created and previewed the DA page

- **`da-apply`** wrote the page `/drafts/shop-by-budget` into DA with the Shop by Budget table, then read it back to confirm it was saved correctly.
- **`da-preview`** previewed it on the feature branch.

### Step 10: Final check

The final `validate` checked the live DA preview at mobile and desktop sizes and returned **PASS**, with no blockers.

---

## 6. Where to find everything

| What | Where |
|---|---|
| Live preview | https://feature-shop-by-budget--edscitisignal--rohitgupta25.aem.page/drafts/shop-by-budget |
| Code branch | `feature/shop-by-budget` on GitHub (`rohitgupta25/edscitisignal`) |
| Block code | `blocks/shop-by-budget/` |
| Block author guide | `blocks/shop-by-budget/README.md` |
| Automated test | `cypress/src/tests/e2eTests/verifyShopByBudget.spec.js` |
| DA page | `/drafts/shop-by-budget` on da.live |
| Test report and screenshots | `.commerceflow/evidence/session/tasks/3e779224888b620c/` (local machine only) |

---

## 7. What's left to do

1. **Open a pull request** from `feature/shop-by-budget` to `main` and have someone review it.
2. **Merge** the pull request on GitHub. This is done by a person, not by the tools.
3. After merging, **re-check the DA page** on the main branch. The Accelerator does this with `prepare --task`, `da-apply`, `da-preview` and `validate`.
4. **Publish** the page only when you're ready. Publishing is never done automatically.

### Things to keep in mind

- The test page in `drafts/agents/` is for local testing only. Don't commit it, or it would become a real page on the site.
- The page already scrolled sideways slightly before this change (on mobile and desktop). This was not caused by the new block, but it may be worth looking at separately.
- The automated checks are thorough, but they don't replace a human look, especially for accessibility.
