# Shop by Budget

Lets shoppers pick a budget range and browse products from an authored category. Each product card shows the product image, name, price and a link to its product detail page.

## Authoring

Create a block table named **Shop by Budget**. Rows are key/value pairs; the key is in the first column.

| Shop by Budget | | |
| --- | --- | --- |
| Heading | Shop by budget | |
| Category | phones | |
| Budget | 0-150 | |
| Budget | 150-500 | |
| Budget | 500+ | Premium picks |
| Limit | 8 | |

| Row | Required | Description |
| --- | --- | --- |
| Heading | No | Block heading. Defaults to "Shop by budget". |
| Category | Yes | Catalog category URL path (`categoryPath`), for example `phones` or `gear/bags`. |
| Budget | Yes (one or more) | One row per range button, in display order. Accepts `0-150`, `$150 – $500`, `500+`, `Under 150`. An optional third column overrides the generated label ("Under $150", "$150 – $500", "$500 & above"). |
| Currency | No | ISO currency code for generated labels. Defaults to `USD`. |
| Limit | No | Maximum products shown per range. Defaults to `8`. |

The first budget range is selected by default. Ranges include the minimum and exclude the maximum, so adjacent ranges (`0-150`, `150-500`) never overlap.

## Behavior

- Data comes from Catalog Service `productSearch` (filtered by `categoryPath`) through the shared `CS_FETCH_GRAPHQL` client, with GET requests so responses are cacheable. Product links use `getProductLink` from `scripts/commerce.js`.
- Budget filtering is done in the browser on the category's results (up to 100 products, sorted by price) because the price range search filter is not available on every backend. Use focused categories for large catalogs.
- Price is the final price for simple products and the minimum final price ("From …") for complex products.
- Loading skeleton, empty-range message, and an error message with a **Try again** button are provided.
- Budget buttons use `aria-pressed`; result counts are announced through a polite live region.

## Layout

Two product columns on mobile, three from 600px and four from 900px.
