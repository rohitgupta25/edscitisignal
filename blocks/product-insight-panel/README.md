# Product Insight Panel

## Overview

The Product Insight Panel is a reusable PDP component. It shows a compact summary of the current product:

- product name, SKU (the variant SKU once one is selected) and category hierarchy
- three key highlights
- the current price, with any special price
- stock availability
- up to five relevant specifications
- a Product Information Completeness Score (0–100%)

It is plain vanilla JavaScript and needs no product-specific authoring.

## PDP integration (no authoring)

The shared `product-details` block mounts the panel once on every PDP. This covers every `/products/{urlKey}/{sku}` route and the `/products/default` template. The block appends a `product-insight-panel` block to `.product-details__right-column`, after the attributes, and loads it without awaiting, so LCP is not delayed. If the page already authors a `product-insight-panel`, the block doesn't add another one.

The panel identifies the product from the PDP drop-in `pdp/data` event (`eager: true`). Authors don't add a SKU, category or block to individual products.

### Optional authored SKU (preview and non-PDP pages)

| Product Insight Panel |                 |
| --------------------- | --------------- |
| SKU                   | `iphone-17-pro` |

With a SKU, the panel loads the product through the PDP drop-in API `fetchProductData(sku)`. This mode is used by the preview page `/drafts/agents/product-insight-panel.html`.

## Data and GraphQL queries

| Data | Source |
| ---- | ------ |
| Name, SKU, variant SKU, images, description, attributes, stock, regular and final price | Existing PDP drop-in `GET_PRODUCT_DATA` payload (`pdp/data`), reused with no extra request |
| Categories and hierarchy | New `PRODUCT_INSIGHT_CATEGORIES` query in [`product-insight-data.js`](./product-insight-data.js) |

All queries are read-only `GET` requests through the shared `CS_FETCH_GRAPHQL` instance from `scripts/commerce.js`.

1. `PRODUCT_INSIGHT_CATEGORIES`: `products(skus: [currentSku]) { categories { name slug level parents { … } } }`.
2. If Catalog Service returns no `ProductView.categories` (the case on the current instance), the module runs a fallback:
   - `PRODUCT_INSIGHT_CATEGORY_TREE` fetches the category tree (`categories { id name urlPath level parentId }`) once per session and store view.
   - `PRODUCT_INSIGHT_CATEGORY_MEMBERSHIP` sends one request with an alias per category: `productSearch(phrase: "", page_size: 1, filter: [sku eq currentSku, categoryPath eq path]) { total_count }`. Only counts come back, never product data. The fallback covers up to `MAX_CATEGORY_CHECKS` (30) categories; above that, categories are shown as unavailable.

Matches are reduced to the deepest paths and shown as breadcrumbs, for example `POC Store › Home` (`ol.pip-category-path[data-path]`).

### Deduplication and caching

- Concurrent requests for the same store view and SKU share one in-flight promise.
- Successful category results are cached in `sessionStorage` for 30 minutes under `pip:v1:categories:<endpoint>|<store view>:<sku>`. The tree is cached under `pip:v1:tree:…`. Errors are not cached.
- Configurable products: categories are keyed by the parent SKU. Each refined `pdp/data` payload after a variant change re-renders the SKU, price, special price, stock, highlights, specifications and score from the cache, so it sends no category request.

## Content

- **Highlights** (up to 3): sentences from the short and full descriptions, then facts from the product data.
- **Price**: `prices.final`. When the final price is lower than the regular price, the panel shows *Special price*, the regular price in `<s>` and a *Save n%* badge. Price ranges show "From …".
- **Stock**: *In stock*, *Out of stock* or *Availability unknown*.
- **Specifications** (up to 5): populated, shopper-facing `visible_in_pdp` attributes. Commerce system attributes (`ac_*`), empty and placeholder values, and duplicates are skipped.

## Completeness score

| Factor      | Points                                                 |
| ----------- | ------------------------------------------------------ |
| Images      | none = 0, one = 15, two or more = 25                   |
| Description | short description = 10, full description = 15 (max 25) |
| Attributes  | 25 × populated ÷ visible shopper-facing attributes, rounded; *Not applicable* when none are visible |
| Pricing     | 25 when the final price is greater than zero           |

### Attribute completeness

The score uses only the attributes the merchant marked visible for the product: the `visible_in_pdp` attributes in the PDP drop-in payload. Commerce system attributes (`ac_*`) are never counted as shopper-facing, and each attribute counts once. An attribute is *populated* when it has a real value; empty, whitespace-only and placeholder values such as `N/A`, `-` or `null` don't count.

- **Visible attributes exist:** `round(25 × populated ÷ visible)`. For example, 1 of 1 → 25/25 and 2 of 6 → 8/25.
- **No visible shopper-facing attributes:** the row shows **Not applicable** (`data-applicable="false"`, no bar). The overall score is rescaled over the other three factors: `round((images + description + pricing) ÷ 75 × 100)`.

No configuration or backend change is involved. To change the result, update the attributes and their storefront visibility in Commerce Admin.

## States

| Attribute | Values |
| --------- | ------ |
| `data-insight-state` | `loading`, `ready`, `not-found`, `error` (with **Try again** in SKU mode), `no-product` |
| `.pip-categories[data-categories-state]` | `loading`, `ready`, `empty` (note shown), `error` (note shown; the rest of the panel stays usable) |
| `data-pip-done` | Set once the panel is final, including its categories |
| `data-insight-source` | `pdp` or `sku` |
| `data-insight-sku` / `data-insight-variant-sku` | Parent SKU and selected variant SKU |

## Layout

- The block is a CSS container (`container: pip-panel / inline-size`). When the panel itself is narrower than 720px, it stacks as a single-column sidebar (as in the PDP right column). From 720px wide it uses two columns (summary | details), as on the preview page.
- Cards rise into view and the score ring and bars fill in. All animation is turned off under `prefers-reduced-motion: reduce`.

## Testing

- Real PDP routes, which need no configuration: `/products/poc-mug/poc-mug` (Home), `/products/poc-cap/poc-cap` (Accessories), `/products/poc-hoodie/poc-hoodie` (Apparel, configurable), `/products/iphone-17-pro/iphone-17-pro` (Phones, configurable) and `/products/poc-starter-kit/poc-starter-kit` (Gifts).
- Preview pages: `/drafts/agents/product-insight-panel.html` (authored SKUs) and `/drafts/agents/pdp-insight-panel.html` (product page with `product-details` only).
- E2E: `cypress/src/tests/e2eTests/verifyProductInsightPanel.spec.js`.
