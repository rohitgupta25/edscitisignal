const DRAFT_PAGE = '/drafts/agents/product-compare';
const COMPARE = '.product-compare';
const CART_ID = 'cypress-compare-cart';

const catalogQuery = { method: 'GET', url: /\/graphql\?.*ProductCompare/ };

const money = { value: 100, currency: 'USD' };

// Every cart mutation is answered here, so the test never writes to the real Commerce backend.
const stubCartMutations = (addedSkus) => {
  cy.intercept({ method: 'POST', url: /\/graphql/ }, (req) => {
    const query = String(req.body?.query || '');
    if (!/\bmutation\b/.test(query)) return;
    if (/createGuestCart|createEmptyCart/.test(query)) {
      req.alias = 'createCart';
      req.reply({ data: { createGuestCart: { cart: { id: CART_ID } }, createEmptyCart: CART_ID } });
      return;
    }
    if (/addProductsToCart/.test(query)) {
      req.alias = 'addToCart';
      const items = req.body.variables?.cartItems || [];
      items.forEach((item) => addedSkus.push(item.sku));
      req.reply({
        data: {
          addProductsToCart: {
            cart: {
              id: CART_ID,
              total_quantity: items.length,
              is_virtual: false,
              itemsV2: { items: [], total_count: items.length },
              prices: {
                grand_total: money,
                grand_total_excluding_tax: money,
                subtotal_excluding_tax: money,
                subtotal_including_tax: money,
                subtotal_with_discount_excluding_tax: money,
                applied_taxes: [],
                discounts: [],
              },
              applied_coupons: [],
              shipping_addresses: [],
            },
            user_errors: [],
          },
        },
      });
      return;
    }
    req.reply({ statusCode: 500, body: { errors: [{ message: 'Mutation blocked by test' }] } });
  });
};

describe('Verify Product Compare block', () => {
  beforeEach(() => {
    cy.clearAllSessionStorage();
  });

  it('compares up to three products with images, prices, attributes and availability', () => {
    cy.intercept(catalogQuery).as('catalog');
    cy.visit(DRAFT_PAGE);

    cy.wait('@catalog').then(({ request, response }) => {
      const query = new URL(request.url).searchParams.get('query');
      expect(query.trim()).to.match(/^query ProductCompare/);
      expect(response.statusCode).to.eq(200);

      const bySku = Object.fromEntries(response.body.data.products.map((p) => [p.sku, p]));
      const expected = ['my-test-product', 'my-test-product-1', 'test'].map((sku) => bySku[sku]);

      cy.get(COMPARE).should('have.attr', 'data-state', 'ready').and('have.attr', 'data-count', '3');
      cy.get(`${COMPARE} thead th[scope="col"]`).should('have.length', 3).each(($th, index) => {
        expect($th.text().trim()).to.eq(expected[index].name);
        expect($th.find('a').attr('href')).to.eq(`/products/${expected[index].urlKey}/${expected[index].sku}`);
      });
      cy.get(`${COMPARE} tr[data-row="image"] img`).should('have.length', 3).each(($img, index) => {
        expect($img.attr('src')).to.eq(expected[index].images[0].url);
      });
      cy.get(`${COMPARE} tr[data-row="price"] td`).each(($td, index) => {
        const { amount } = expected[index].price.final;
        const formatted = new Intl.NumberFormat('en-US', { style: 'currency', currency: amount.currency })
          .format(amount.value);
        expect($td.text()).to.eq(formatted);
      });
      cy.get(`${COMPARE} tr[data-row="availability"] td`).each(($td, index) => {
        expect($td.text()).to.eq(expected[index].inStock ? 'In stock' : 'Out of stock');
      });
      cy.get(`${COMPARE} tr[data-row="attribute-weight"] th`).should('have.text', 'Weight');
      cy.get(`${COMPARE} tr[data-row="attribute-weight"] td`).eq(2).should('have.text', '11');
    });
  });

  it('renders no title of its own and names the table with the DA authored heading', () => {
    cy.visit(DRAFT_PAGE);
    cy.get(COMPARE).should('have.attr', 'data-state', 'ready');
    cy.get(`${COMPARE} h1, ${COMPARE} h2, ${COMPARE} .product-compare__title`).should('not.exist');
    cy.get('main h1').should('have.length', 1).and('have.text', 'Compare products');
    cy.get('main h1').invoke('attr', 'id').then((id) => {
      expect(id, 'authored heading id').to.match(/\S+/);
      cy.get(`${COMPARE} table`).should('have.attr', 'aria-labelledby', id);
    });
  });

  it('limits the selection to three products and removes products', () => {
    cy.visit(DRAFT_PAGE);
    cy.get(COMPARE).should('have.attr', 'data-state', 'ready');

    cy.get(`${COMPARE} .product-compare__picker input:checked`).should('have.length', 3);
    cy.get(`${COMPARE} .product-compare__picker input[value="iphone-17-Pro"]`).should('be.disabled');
    cy.get(`${COMPARE} .product-compare__notice`).should('contain.text', 'up to 3 products');

    cy.get(`${COMPARE} button.product-compare__remove`).first().click();
    cy.get(`${COMPARE} thead th[scope="col"]`).should('have.length', 2);
    cy.get(`${COMPARE} .product-compare__picker input[value="my-test-product"]`)
      .should('not.be.checked')
      .and('have.focus');
    cy.get(`${COMPARE} .product-compare__picker input[value="iphone-17-Pro"]`).should('be.enabled').check();
    cy.get(`${COMPARE} thead th[scope="col"]`).should('have.length', 3).last()
      .should('contain.text', 'Iphone 17 Pro');
    // Complex products link to the PDP to choose options instead of adding directly.
    cy.get(`${COMPARE} tr[data-row="actions"] td`).last().find('a')
      .should('have.attr', 'href', '/products/iphone-17-pro/iphone-17-pro');

    cy.reload();
    cy.get(COMPARE).should('have.attr', 'data-state', 'ready');
    cy.get(`${COMPARE} .product-compare__picker input[value="my-test-product"]`).should('not.be.checked');
    cy.get(`${COMPARE} .product-compare__picker input[value="iphone-17-Pro"]`).should('be.checked');
  });

  it('adds a compared product to the cart', () => {
    const addedSkus = [];
    stubCartMutations(addedSkus);
    cy.visit(DRAFT_PAGE);
    cy.get(COMPARE).should('have.attr', 'data-state', 'ready');

    cy.get(`${COMPARE} tr[data-row="actions"] td`).first()
      .find('.product-compare__add-to-cart button')
      .click();

    cy.wait('@addToCart').then(({ request }) => {
      expect(request.body.variables.cartItems).to.deep.equal([{ sku: 'my-test-product', quantity: 1 }]);
    });
    cy.then(() => expect(addedSkus).to.deep.equal(['my-test-product']));
    cy.get(`${COMPARE} .product-compare__status`)
      .should('have.attr', 'data-status', 'success')
      .and('contain.text', 'my-test-product added to your cart.');
  });

  it('shows the error state and recovers on retry when the catalog request fails', () => {
    cy.intercept({ ...catalogQuery, times: 1 }, { forceNetworkError: true }).as('failedCatalog');
    cy.visit(DRAFT_PAGE);

    cy.wait('@failedCatalog');
    cy.get(COMPARE).should('have.attr', 'data-state', 'error');
    cy.get(`${COMPARE} [role="alert"]`).should('contain.text', 'couldn’t load the products');

    cy.intercept(catalogQuery).as('retryCatalog');
    cy.get(`${COMPARE} button.product-compare__retry`).click();
    cy.wait('@retryCatalog').its('response.statusCode').should('eq', 200);
    cy.get(COMPARE).should('have.attr', 'data-state', 'ready');
    cy.get(`${COMPARE} thead th[scope="col"]`).should('have.length', 3);
  });
});
