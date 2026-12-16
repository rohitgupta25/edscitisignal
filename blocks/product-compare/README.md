# Product Compare Block

## Overview

The Product Compare block lets shoppers compare up to three products side by side. Authors list the candidate products; shoppers choose which ones to compare, remove products, and add simple products to the cart. Product data (image, name, price, availability and attributes) comes live from the configured Adobe Commerce Catalog Service.

## Authoring (Document Authoring)

| Product Compare |                                                     |
|-----------------|-----------------------------------------------------|
| SKUs            | my-test-product, my-test-product-1, test, iphone-17-Pro |
| Attributes      | weight                                              |

- **SKUs** (required): comma-separated candidate products, in display order. SKUs that are not in the catalog are skipped.
- **Attributes** (optional): comma-separated attribute codes to compare. When omitted, every attribute with a value on any compared product is shown.

## Integration

### Block Configuration

| Configuration Key | Type   | Default   | Description | Required | Side Effects |
|-------------------|--------|-----------|-------------|----------|--------------|
| `skus`            | string | undefined | Comma-separated candidate SKUs | Yes | One Catalog Service `products` query |
| `attributes`      | string | all attributes with a value | Comma-separated attribute codes to compare | No | Controls the attribute rows |

### Commerce APIs

- Catalog data: a single read-only `query ProductCompare` (`products(skus)`) sent with HTTP `GET` through the shared `CS_FETCH_GRAPHQL` instance from `scripts/commerce.js`.
- Add to cart: `addProductsToCart([{ sku, quantity: 1 }])` from `@dropins/storefront-cart/api.js`. The cart initializer (`scripts/initializers/cart.js`) is loaded on the first click.
- Product links: `getProductLink(urlKey, sku)`.
- Buttons use the shared `Button` component from `@dropins/tools/components.js`; labels use the `Global.AddProductToCart` and `Global.SelectProductOptions` placeholders with English fallbacks.

### Local Storage

- `sessionStorage['product-compare:<skus>']`: the shopper's current selection for this block.

### Events

- No events are emitted directly. `addProductsToCart` triggers the cart drop-in's `cart/data` and `cart/product/added` events, so the mini cart updates.

## Behavior Patterns

- The first three candidates are selected initially; once three are selected, the other checkboxes are disabled and a polite notice explains the limit.
- **Remove** clears a product from the comparison and moves focus to its checkbox.
- Simple, in-stock products show **Add to cart**; complex products (configurable, bundle, grouped) and out-of-stock products show **Select options**, linking to the PDP.
- Responsive: the three product columns fit the viewport from 320px upward (compact cells and wrapping buttons on mobile, larger spacing from 600px and 900px), so neither the block nor the page scrolls sideways. The table sits in a labelled, focusable region as a fallback for very long values.

### States (`data-state`)

| State     | Trigger | Rendering |
|-----------|---------|-----------|
| `loading` | Request in flight | Skeleton, `aria-busy="true"` |
| `ready`   | Products returned | Picker and comparison table |
| `empty`   | No SKUs authored or none found | "No products available to compare." |
| `error`   | Network or GraphQL failure | Alert with **Try again** |

## Testing

- Local example: `drafts/agents/product-compare.html`.
- Cypress: `cypress/src/tests/e2eTests/verifyProductCompare.spec.js`.
