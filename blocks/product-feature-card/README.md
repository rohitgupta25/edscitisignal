# Product Feature Card Block

## Overview

The Product Feature Card block highlights a single catalog product chosen by the author. It reads a SKU from the block table, retrieves live product data from the configured Adobe Commerce Catalog Service, and renders the product image, name, price and a link to the product detail page (PDP).

## Authoring (Document Authoring)

Add a block table with one `SKU` row:

| Product Feature Card |                 |
|----------------------|-----------------|
| SKU                  | my-test-product |

Add one block per featured product. The SKU is matched exactly as it exists in the catalog.

## Integration

### Block Configuration

| Configuration Key | Type   | Default   | Description                          | Required | Side Effects |
|-------------------|--------|-----------|--------------------------------------|----------|--------------|
| `sku`             | string | undefined | Catalog SKU of the product to feature | Yes      | Triggers one Catalog Service `products` query |

### Commerce API

- Uses the shared `CS_FETCH_GRAPHQL` instance from `scripts/commerce.js`, so the request uses the `commerce-endpoint` and Catalog Service headers configured in `config.json`.
- Sends a single read-only `query ProductFeatureCard` (`products(skus: [$sku])`) with HTTP `GET`; no mutations and no credentials.
- Simple products show `price.final`; complex products show `priceRange.minimum.final`, prefixed with "From" when the range varies.
- PDP links are built with `getProductLink(urlKey, sku)` from `scripts/commerce.js`.

### URL Parameters

None.

### Local Storage

None.

### Events

None emitted or consumed.

## Behavior Patterns

### States

The block exposes its state on `data-state`:

| State       | Trigger                                   | Rendering |
|-------------|-------------------------------------------|-----------|
| `loading`   | Request in flight                         | Skeleton, `aria-busy="true"`, screen-reader "Loading product…" status |
| `ready`     | Product returned                          | Image, name (link to PDP), price |
| `not-found` | Empty SKU or SKU not in the catalog       | "This product is currently unavailable." |
| `error`     | Network failure or GraphQL error          | Error alert with a **Try again** button that re-runs the query |

### Layout

- Mobile (< 600px): image stacked above the product details.
- Tablet/desktop (≥ 600px): two-column layout with the image on the left.

### Accessibility

- The product name is the only focusable link; it is stretched over the whole card so the card is clickable, and the card shows a focus ring when the link has keyboard focus.
- Image `alt` uses the catalog image label, falling back to the product name.
- After a retry, focus moves to the product link (or stays on the Retry button if the request fails again).

## Error Handling

- Missing SKU and unknown SKUs render the `not-found` state.
- Request failures are logged to the console and render the `error` state with a retry.

## Testing

- Local example page: `drafts/agents/product-feature-card.html`.
- Cypress spec: `cypress/src/tests/e2eTests/verifyProductFeatureCard.spec.js`.
