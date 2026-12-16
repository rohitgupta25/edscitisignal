const DRAFT_PAGE = '/drafts/agents/product-feature-card';
const VALID_SKU = 'my-test-product';
const INVALID_SKU = 'does-not-exist-sku';

const cardQuery = (sku) => ({
  method: 'GET',
  url: new RegExp(`/graphql\\?.*ProductFeatureCard.*${sku}`),
});

const validCard = () => cy.get('.product-feature-card').eq(0);
const invalidCard = () => cy.get('.product-feature-card').eq(1);

describe('Verify Product Feature Card block', () => {
  it('renders the product image, name, price and PDP link for the authored SKU', () => {
    cy.intercept(cardQuery(VALID_SKU)).as('productQuery');
    cy.visit(DRAFT_PAGE);

    cy.wait('@productQuery').then(({ request, response }) => {
      expect(request.url).to.include(encodeURIComponent(VALID_SKU));
      expect(response.statusCode).to.eq(200);
      const [product] = response.body.data.products;
      expect(product.sku).to.eq(VALID_SKU);
      const amount = product.price.final.amount;
      const expectedPrice = new Intl.NumberFormat('en', { style: 'currency', currency: amount.currency })
        .format(amount.value);

      validCard().should('have.attr', 'data-state', 'ready');
      validCard().find('.product-feature-card__name').should('have.text', product.name);
      validCard().find('.product-feature-card__price').should('have.text', expectedPrice);
      validCard().find('.product-feature-card__image img')
        .should('be.visible')
        .and('have.attr', 'src', product.images[0].url)
        .and('have.attr', 'alt');
      validCard().find('a.product-feature-card__link')
        .should('have.attr', 'href', `/products/${product.urlKey}/${product.sku}`.toLowerCase());
    });

    validCard().find('a.product-feature-card__link').click();
    cy.location('pathname').should('eq', `/products/${VALID_SKU}/${VALID_SKU}`);
  });

  it('shows the loading state while the Catalog Service request is pending', () => {
    cy.intercept(cardQuery(VALID_SKU), (req) => {
      req.on('response', (res) => {
        res.setDelay(2500);
      });
    }).as('slowProductQuery');
    cy.visit(DRAFT_PAGE);

    validCard().should('have.attr', 'data-state', 'loading')
      .and('have.attr', 'aria-busy', 'true');
    validCard().find('[role="status"]').should('contain.text', 'Loading product');
    validCard().find('a.product-feature-card__link').should('not.exist');

    cy.wait('@slowProductQuery');
    validCard().should('have.attr', 'data-state', 'ready')
      .and('not.have.attr', 'aria-busy');
  });

  it('shows the unavailable message for an invalid SKU', () => {
    cy.intercept(cardQuery(INVALID_SKU)).as('invalidQuery');
    cy.visit(DRAFT_PAGE);

    cy.wait('@invalidQuery').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      expect(response.body.data.products).to.have.length(0);
    });
    invalidCard().should('have.attr', 'data-state', 'not-found');
    invalidCard().find('.product-feature-card__message')
      .should('have.text', 'This product is currently unavailable.');
    invalidCard().find('a, img').should('not.exist');
  });

  it('shows the error state and recovers on retry when the Catalog Service fails', () => {
    cy.intercept({ ...cardQuery(VALID_SKU), times: 1 }, { forceNetworkError: true }).as('failedQuery');
    cy.visit(DRAFT_PAGE);

    cy.wait('@failedQuery');
    validCard().should('have.attr', 'data-state', 'error');
    validCard().find('[role="alert"] .product-feature-card__message')
      .should('contain.text', 'couldn’t load this product');
    validCard().find('button.product-feature-card__retry')
      .should('be.visible')
      .and('have.attr', 'type', 'button');

    cy.intercept(cardQuery(VALID_SKU)).as('retryQuery');
    validCard().find('button.product-feature-card__retry').focus().click();
    cy.wait('@retryQuery').its('response.statusCode').should('eq', 200);
    validCard().should('have.attr', 'data-state', 'ready');
    validCard().find('a.product-feature-card__link').should('have.focus');
  });

  it('uses only read-only GET Catalog Service queries', () => {
    const requests = [];
    cy.intercept({ url: /\/graphql/ }, (req) => {
      if (/ProductFeatureCard/.test(decodeURIComponent(req.url)) || /ProductFeatureCard/.test(JSON.stringify(req.body || ''))) {
        requests.push(req);
      }
    });
    cy.visit(DRAFT_PAGE);

    validCard().should('have.attr', 'data-state', 'ready');
    invalidCard().should('have.attr', 'data-state', 'not-found');
    cy.then(() => {
      expect(requests).to.have.length(2);
      requests.forEach((req) => {
        const query = new URL(req.url).searchParams.get('query') || '';
        expect(req.method).to.eq('GET');
        expect(query.trim()).to.match(/^query ProductFeatureCard/);
        expect(query).not.to.match(/\bmutation\b/);
        expect(req.headers).not.to.have.property('authorization');
      });
    });
  });
});
