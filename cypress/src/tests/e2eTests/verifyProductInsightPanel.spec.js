const DRAFT_PAGE = '/drafts/agents/product-insight-panel.html';
const PDP_PAGE = '/drafts/agents/pdp-insight-panel.html';
const STUB_SKU = 'my-test-product';
const AUTHORED_SKUS = ['iphone-17-pro', 'POC-GIFTBOX', 'my-test-product', 'does-not-exist-sku'];

const panel = (sku) => cy.get(`.product-insight-panel[data-insight-sku="${sku}"]`);
const factor = (sku, key) => panel(sku).find(`.pip-score-item[data-factor="${key}"] .pip-score-item-value`);

const productRequest = (sku) => ({
  method: 'GET',
  url: /\/graphql\?.*GET_PRODUCT_DATA/,
  query: { variables: JSON.stringify({ skus: [sku] }) },
});

const money = (value) => ({ amount: { value, currency: 'USD' } });

function productView(overrides = {}) {
  const { price = 25, ...rest } = overrides;
  return {
    __typename: 'SimpleProductView',
    id: 'stub-id',
    sku: STUB_SKU,
    name: 'Stubbed product',
    shortDescription: '',
    metaDescription: '',
    metaKeyword: '',
    metaTitle: '',
    description: '',
    inStock: true,
    addToCartAllowed: true,
    url: '',
    urlKey: STUB_SKU,
    externalId: '1',
    images: [],
    videos: [],
    attributes: [],
    price: {
      roles: ['visible'], regular: money(price), final: money(price), tiers: [],
    },
    ...rest,
  };
}

const images = (count) => Array.from({ length: count }, (_, i) => ({
  url: `https://example.com/image-${i}.jpg`, label: `Image ${i}`, roles: ['image'],
}));

const attribute = (name, label, value) => ({
  name, label, value, roles: ['visible_in_pdp'],
});

function visitWithStub(product) {
  cy.intercept(productRequest(STUB_SKU), {
    statusCode: 200,
    body: { data: { products: product ? [product] : [] } },
  }).as('stubbedProduct');
  cy.visit(DRAFT_PAGE);
  cy.wait('@stubbedProduct');
  panel(STUB_SKU).should('have.attr', 'data-insight-state', 'ready');
}

describe('Verify Product Quick Insight Panel block', () => {
  it('uses no new APIs or backend customisation and requests only the PDP drop-in GET_PRODUCT_DATA read-only query from the configured Catalog Service endpoint', () => {
    const productRequests = [];
    const insightRequests = [];
    cy.intercept({ url: /\/graphql/ }, (req) => {
      const url = new URL(req.url);
      const variables = url.searchParams.get('variables') || JSON.stringify(req.body?.variables || '');
      const query = url.searchParams.get('query') || '';
      if (/^\s*query PRODUCT_INSIGHT_/.test(query)) insightRequests.push(req);
      else if (AUTHORED_SKUS.some((sku) => variables.includes(`"${sku}"`))) productRequests.push(req);
    });
    cy.request('/config.json').its('body.public.default.commerce-endpoint').as('endpoint');

    cy.visit(DRAFT_PAGE);
    panel('iphone-17-pro').should('have.attr', 'data-insight-state', 'ready');
    panel('POC-GIFTBOX').should('have.attr', 'data-insight-state', 'ready');
    panel(STUB_SKU).should('have.attr', 'data-insight-state', 'ready');
    panel('does-not-exist-sku').should('have.attr', 'data-insight-state', 'not-found');

    cy.get('@endpoint').then((endpoint) => {
      const configured = new URL(endpoint);
      expect(productRequests, 'one existing product API request per authored SKU, no new APIs')
        .to.have.length(AUTHORED_SKUS.length);
      productRequests.forEach((req) => {
        const url = new URL(req.url);
        const query = url.searchParams.get('query') || '';
        expect(req.method).to.eq('GET');
        expect(`${url.origin}${url.pathname}`, 'configured Catalog Service backend, no custom backend')
          .to.eq(`${configured.origin}${configured.pathname}`);
        expect(query.trim(), 'existing PDP drop-in query, no new APIs').to.match(/^query GET_PRODUCT_DATA\(/);
        expect(query).not.to.match(/\bmutation\b/);
        expect(req.headers).not.to.have.property('authorization');
      });
      const requestedSkus = productRequests
        .map((req) => JSON.parse(new URL(req.url).searchParams.get('variables')).skus[0]);
      expect(requestedSkus).to.have.members(AUTHORED_SKUS);
      insightRequests.forEach((req) => {
        const url = new URL(req.url);
        expect(req.method).to.eq('GET');
        expect(`${url.origin}${url.pathname}`, 'category queries use the same Catalog Service backend')
          .to.eq(`${configured.origin}${configured.pathname}`);
      });
    });
  });

  it('reuses the PDP drop-in pdp/data payload without sending another product request', () => {
    const productRequests = [];
    cy.intercept({ url: /\/graphql\?.*GET_PRODUCT_DATA/ }, (req) => {
      productRequests.push(req);
    });

    cy.visit(PDP_PAGE);
    cy.get('.product-insight-panel')
      .should('have.attr', 'data-insight-source', 'pdp')
      .and('have.attr', 'data-insight-state', 'ready');
    cy.get('.product-insight-panel .pip-title').should('have.text', 'Iphone 17 Pro');
    cy.get('.product-insight-panel .pip-score-value').should('have.text', '100%');
    cy.get('.product-insight-panel .pip-highlights li').should('have.length', 3);
    cy.get('.product-details').should('contain.text', 'Iphone 17 Pro');

    // Give any late block request a chance to fire before counting.
    cy.wait(1500).then(() => {
      expect(productRequests, 'GET_PRODUCT_DATA requests (PDP drop-in only)').to.have.length(1);
    });
  });

  it('scores images 0, 15 or 25 points from the image count', () => {
    [[0, '0/25'], [1, '15/25'], [3, '25/25']].forEach(([count, expected]) => {
      visitWithStub(productView({ images: images(count) }));
      factor(STUB_SKU, 'images').should('have.text', expected);
    });
  });

  it('scores the short description 10 points and the full description 15 points', () => {
    [
      // No visible attributes: totals are rescaled over images, description and pricing (75).
      [{ shortDescription: 'A compact everyday product.' }, '10/25', '47%'],
      [{ description: '<p>Detailed description of the product.</p>' }, '15/25', '53%'],
      [{ shortDescription: 'Short copy.', description: '<p>Full copy here.</p>' }, '25/25', '67%'],
      [{ shortDescription: '<p> </p>', description: '<div><br></div>' }, '0/25', '33%'],
    ].forEach(([fields, expected, total]) => {
      visitWithStub(productView(fields));
      factor(STUB_SKU, 'description').should('have.text', expected);
      panel(STUB_SKU).find('.pip-score-value').should('have.text', total);
    });
    panel(STUB_SKU).find('.pip-description-missing')
      .should('have.text', 'A product description has not been provided yet.');
  });

  it('scores attribute completeness from populated visible shopper-facing attributes only', () => {
    visitWithStub(productView({
      attributes: [
        attribute('material', 'Material', 'Cotton'),
        attribute('color', 'Color', 'Blue'),
        attribute('size', 'Size', ''),
        attribute('finish', 'Finish', 'N/A'),
        attribute('pattern', 'Pattern', 'null'),
        attribute('care', 'Care', '   '),
        attribute('material', 'Material', 'Wool'),
        attribute('ac_tax_class', 'AC Tax Class', 'Taxable Goods'),
      ],
    }));
    // 6 unique shopper-facing visible attributes (no duplicate, no ac_*), 2 populated: 25×2/6 = 8.
    factor(STUB_SKU, 'attributes').should('have.text', '8/25');
    panel(STUB_SKU).find('.pip-score-item[data-factor="attributes"]')
      .should('have.attr', 'data-applicable', 'true');
    panel(STUB_SKU).find('.pip-score-value').should('have.text', '33%');
    panel(STUB_SKU).find('.pip-specs li').should('have.length', 2);
    panel(STUB_SKU).find('.pip-spec-label').then(($labels) => {
      expect([...$labels].map((node) => node.textContent)).to.deep.eq(['Material', 'Color']);
    });
    panel(STUB_SKU).find('.pip-spec-value').first().should('have.text', 'Cotton');
  });

  it('shows Not applicable and rescales the remaining completeness factors to 100% when no shopper-facing attribute is visible', () => {
    [
      ['only Commerce system attributes', [
        attribute('ac_tax_class', 'AC Tax Class', 'Taxable Goods'),
        attribute('ac_attribute_set', 'AC Attribute Set', 'Default'),
      ]],
      ['no attributes at all', []],
    ].forEach(([, attributes]) => {
      visitWithStub(productView({ images: images(1), attributes }));
      panel(STUB_SKU).find('.pip-score-item[data-factor="attributes"]')
        .should('have.attr', 'data-applicable', 'false');
      factor(STUB_SKU, 'attributes').should('have.text', 'Not applicable');
      panel(STUB_SKU).find('.pip-score-item[data-factor="attributes"] .pip-score-bar').should('not.exist');
      // Images 15 + description 0 + pricing 25 = 40 of 75 → 53%.
      panel(STUB_SKU).find('.pip-score-value').should('have.text', '53%');
      panel(STUB_SKU).find('.pip-specs-missing').should('exist');
    });

    visitWithStub(productView({
      images: images(2),
      shortDescription: 'Short copy.',
      description: '<p>Full copy here.</p>',
      attributes: [attribute('ac_tax_class', 'AC Tax Class', 'Taxable Goods')],
    }));
    factor(STUB_SKU, 'attributes').should('have.text', 'Not applicable');
    panel(STUB_SKU).find('.pip-score-value').should('have.text', '100%');
  });

  it('shows only the top 5 populated relevant attributes as specifications', () => {
    const labels = ['Material', 'Color', 'Width', 'Height', 'Depth', 'Weight', 'Origin'];
    visitWithStub(productView({
      attributes: labels.map((label) => attribute(label.toLowerCase(), label, `${label} value`)),
    }));
    panel(STUB_SKU).find('.pip-specs li').should('have.length', 5);
    panel(STUB_SKU).find('.pip-spec-label').then(($labels) => {
      expect([...$labels].map((node) => node.textContent)).to.deep.eq(labels.slice(0, 5));
    });
    factor(STUB_SKU, 'attributes').should('have.text', '25/25');
  });

  it('scores pricing 25 points only for a final price greater than zero', () => {
    visitWithStub(productView({ price: 0 }));
    factor(STUB_SKU, 'pricing').should('have.text', '0/25');

    visitWithStub(productView({ price: 19.99 }));
    factor(STUB_SKU, 'pricing').should('have.text', '25/25');
    panel(STUB_SKU).find('.pip-price').should('have.text', '$19.99');
    panel(STUB_SKU).find('.pip-stock').should('have.text', 'In stock');
  });

  it('distinguishes loading, not-found and API failure states', () => {
    cy.intercept(productRequest(STUB_SKU), (req) => {
      req.on('response', (res) => { res.setDelay(2000); });
    }).as('slowProduct');
    cy.visit(DRAFT_PAGE);
    panel(STUB_SKU).should('have.attr', 'data-insight-state', 'loading')
      .and('have.attr', 'aria-busy', 'true');
    panel(STUB_SKU).find('[role="status"]').should('have.text', 'Loading product insights…');
    cy.wait('@slowProduct');
    panel(STUB_SKU).should('have.attr', 'data-insight-state', 'ready').and('not.have.attr', 'aria-busy');

    panel('does-not-exist-sku').should('have.attr', 'data-insight-state', 'not-found');
    panel('does-not-exist-sku').find('[role="status"]')
      .should('have.text', 'We couldn’t find this product in the catalog.');
    panel('does-not-exist-sku').find('.pip-card').should('not.exist');

    cy.intercept(productRequest(STUB_SKU), { forceNetworkError: true }).as('failedProduct');
    cy.visit(DRAFT_PAGE);
    cy.wait('@failedProduct');
    panel(STUB_SKU).should('have.attr', 'data-insight-state', 'error');
    panel(STUB_SKU).find('[role="alert"]').should('have.text', 'We couldn’t load product insights right now.');
    panel(STUB_SKU).find('.pip-card').should('not.exist');

    // Later intercepts take precedence: let the retry reach Catalog Service.
    cy.intercept(productRequest(STUB_SKU), (req) => req.continue()).as('retryProduct');
    panel(STUB_SKU).find('button.pip-retry').should('have.attr', 'type', 'button').click();
    cy.wait('@retryProduct').its('response.statusCode').should('eq', 200);
    panel(STUB_SKU).should('have.attr', 'data-insight-state', 'ready');
    panel(STUB_SKU).find('.pip-title').should('have.focus');
  });

  it('disables the entrance animation when reduced motion is preferred', () => {
    const emulate = (value) => Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-reduced-motion', value }] },
    });

    cy.then(() => emulate('no-preference'));
    cy.visit(DRAFT_PAGE);
    panel('iphone-17-pro').find('.pip-card').first()
      .should('have.css', 'animation-name', 'pip-rise');

    cy.then(() => emulate('reduce'));
    cy.visit(DRAFT_PAGE);
    panel('iphone-17-pro').find('.pip-card').each(($card) => {
      expect(getComputedStyle($card[0]).animationName).to.eq('none');
    });
    panel('iphone-17-pro').find('.pip-score-ring').should('have.css', 'animation-name', 'none');
    cy.then(() => emulate('no-preference'));
  });
});

const PDP_ROUTES = [
  { path: '/products/poc-mug/poc-mug', sku: 'POC-MUG', category: 'POC Store › Home' },
  { path: '/products/poc-cap/poc-cap', sku: 'POC-CAP', category: 'POC Store › Accessories' },
  { path: '/products/poc-hoodie/poc-hoodie', sku: 'POC-HOODIE', category: 'POC Store › Apparel' },
  { path: '/products/iphone-17-pro/iphone-17-pro', sku: 'iphone-17-Pro', category: 'Phones' },
  { path: '/products/poc-starter-kit/poc-starter-kit', sku: 'POC-STARTER-KIT', category: 'POC Store › Gifts' },
];
const MUG = PDP_ROUTES[0];
const HOODIE = PDP_ROUTES[2];

const pdpPanel = () => cy.get('.product-details .product-insight-panel');
const operationOf = (req) => {
  const query = new URL(req.url).searchParams.get('query') || '';
  return (query.match(/^\s*query\s+([A-Z_]+)/) || [])[1];
};
const variablesOf = (req) => JSON.parse(new URL(req.url).searchParams.get('variables') || '{}');

function recordGraphql() {
  const requests = [];
  cy.intercept({ url: /\/graphql/ }, (req) => {
    const entry = { req, operation: operationOf(req) };
    requests.push(entry);
    req.on('response', (res) => { entry.res = res; });
  });
  return requests;
}

const settledPanel = () => pdpPanel().should('have.attr', 'data-pip-done', 'true');

function chooseColor(label) {
  cy.get('.product-details__options select[name="color"]').then(($select) => {
    const option = [...$select[0].options].find((item) => item.text.trim() === label);
    cy.wrap($select).select(option.value);
  });
}

describe('Verify Product Insight Panel on real PDP routes', () => {
  it('mounts exactly one insight panel on every PDP route without product or category configuration', () => {
    PDP_ROUTES.forEach(({ path, sku, category }) => {
      cy.request(path).its('body').then((html) => {
        const main = (html.match(/<main>([\s\S]*?)<\/main>/) || [])[1] || '';
        expect(main, `${path} content has no authored insight panel, SKU or category`)
          .not.to.match(/class="product-insight-panel/);
      });
      cy.visit(path);
      settledPanel();
      cy.get('.product-insight-panel').should('have.length', 1);
      cy.get('.product-details__right-column .product-insight-panel').should('have.length', 1);
      pdpPanel().should('have.attr', 'data-insight-source', 'pdp');
      pdpPanel().find('.pip-sku').should('have.text', `SKU: ${sku}`);
      pdpPanel().find('.pip-category-path').should('have.attr', 'data-path', category);
      pdpPanel().find('.pip-score-value').invoke('text').should('match', /^\d{1,3}%$/);
    });
  });

  it('uses the existing GET_PRODUCT_DATA payload and creates the PRODUCT_INSIGHT_CATEGORIES GraphQL query only where required', () => {
    const requests = recordGraphql();
    cy.visit(MUG.path);
    settledPanel();
    cy.then(() => {
      const byOperation = (name) => requests.filter((entry) => entry.operation === name);
      expect(byOperation('GET_PRODUCT_DATA'), 'single existing product query from the PDP drop-in').to.have.length(1);

      const insight = requests.filter((entry) => /^PRODUCT_INSIGHT_/.test(entry.operation || ''));
      expect(insight.map((entry) => entry.operation)).to.include('PRODUCT_INSIGHT_CATEGORIES');
      insight.forEach(({ req, operation }) => {
        const query = new URL(req.url).searchParams.get('query');
        expect(req.method).to.eq('GET');
        expect(query).not.to.match(/\bmutation\b/);
        expect(['PRODUCT_INSIGHT_CATEGORIES', 'PRODUCT_INSIGHT_CATEGORY_TREE', 'PRODUCT_INSIGHT_CATEGORY_MEMBERSHIP'])
          .to.include(operation);
      });

      const [categories] = byOperation('PRODUCT_INSIGHT_CATEGORIES');
      expect(variablesOf(categories.req).skus, 'categories requested for the current SKU only').to.deep.eq([MUG.sku]);

      byOperation('PRODUCT_INSIGHT_CATEGORY_TREE').forEach(({ req }) => {
        expect(new URL(req.url).searchParams.get('query'), 'tree query returns categories, never products')
          .not.to.match(/products|productSearch/);
      });
      byOperation('PRODUCT_INSIGHT_CATEGORY_MEMBERSHIP').forEach(({ req }) => {
        const query = new URL(req.url).searchParams.get('query');
        const searches = (query.match(/productSearch\(/g) || []).length;
        const skuFilters = (query.match(/\{ ?attribute: "sku", eq: \$sku ?\}/g) || []).length;
        expect(variablesOf(req).sku).to.eq(MUG.sku);
        expect(searches).to.be.greaterThan(0).and.to.be.at.most(30);
        expect(skuFilters, 'every membership search is filtered to the current SKU').to.eq(searches);
        expect(query).to.match(/page_size: 1/);
        expect(query).not.to.match(/items|productView/);
      });
    });
  });

  it('inspects the existing GraphQL schema: the category queries for the current product return no GraphQL errors', () => {
    const requests = recordGraphql();
    cy.visit(MUG.path);
    settledPanel();
    cy.then(() => {
      const insight = requests.filter((entry) => /^PRODUCT_INSIGHT_/.test(entry.operation || ''));
      expect(insight.length).to.be.greaterThan(0);
      insight.forEach(({ operation, res }) => {
        expect(res, `${operation} response`).to.not.equal(undefined);
        expect(res.statusCode).to.eq(200);
        expect(res.body.errors, `${operation} is valid against the schema`).to.equal(undefined);
        expect(res.body.data).to.be.an('object');
      });
    });
    pdpPanel().find('.pip-categories').should('have.attr', 'data-categories-state', 'ready');
  });

  it('deduplicates in-flight category requests and caches them per SKU', () => {
    const requests = recordGraphql();
    cy.intercept({ url: /PRODUCT_INSIGHT_CATEGORIES/ }, (req) => {
      req.on('response', (res) => { res.setDelay(2500); });
    });
    cy.visit(HOODIE.path);
    pdpPanel().find('.pip-categories').should('have.attr', 'data-categories-state', 'loading');
    // A variant change re-renders the panel while the category request is still in flight.
    chooseColor('Black');
    pdpPanel().should('have.attr', 'data-insight-variant-sku', 'POC-HOODIE-Black');
    settledPanel();
    pdpPanel().find('.pip-category-path').should('have.attr', 'data-path', HOODIE.category);
    cy.then(() => {
      const count = requests.filter((entry) => entry.operation === 'PRODUCT_INSIGHT_CATEGORIES').length;
      expect(count, 'one in-flight category request shared by both renders').to.eq(1);
    });
    cy.window().then((win) => {
      const keys = Object.keys(win.sessionStorage).filter((key) => key.startsWith('pip:v1:categories:'));
      expect(keys.some((key) => key.endsWith(':poc-hoodie')), 'SKU-keyed sessionStorage cache').to.eq(true);
    });

    cy.reload();
    settledPanel();
    pdpPanel().find('.pip-category-path').should('have.attr', 'data-path', HOODIE.category);
    cy.then(() => {
      const insight = requests.filter((entry) => /^PRODUCT_INSIGHT_/.test(entry.operation || ''));
      const categoryRequests = insight.filter((entry) => entry.operation === 'PRODUCT_INSIGHT_CATEGORIES');
      expect(categoryRequests, 'reload served from the SKU cache').to.have.length(1);
    });
  });

  it('recalculates insights when a configurable variant changes without a new category request', () => {
    const requests = recordGraphql();
    cy.visit(HOODIE.path);
    settledPanel();
    pdpPanel().find('.pip-sku').should('have.text', 'SKU: POC-HOODIE');
    pdpPanel().find('.pip-price').should('have.text', 'From $40.00');
    cy.then(() => requests.filter((entry) => /^PRODUCT_INSIGHT_/.test(entry.operation || '')).length)
      .as('insightBefore');

    chooseColor('Black');
    pdpPanel().should('have.attr', 'data-insight-variant-sku', 'POC-HOODIE-Black');
    pdpPanel().find('.pip-sku').should('have.text', 'SKU: POC-HOODIE-Black');
    pdpPanel().find('.pip-price').should('have.text', '$40.00');
    pdpPanel().find('.pip-stock').should('have.text', 'In stock');

    chooseColor('Blue');
    pdpPanel().should('have.attr', 'data-insight-variant-sku', 'POC-HOODIE-Blue');
    pdpPanel().find('.pip-price').should('have.text', '$42.00');
    settledPanel();
    pdpPanel().find('.pip-category-path').should('have.attr', 'data-path', HOODIE.category);
    pdpPanel().find('.pip-score-value').invoke('text').should('match', /^\d{1,3}%$/);

    cy.get('@insightBefore').then((before) => {
      const after = requests.filter((entry) => /^PRODUCT_INSIGHT_/.test(entry.operation || '')).length;
      expect(after, 'variant changes send no category request').to.eq(before);
    });
  });

  it('shows the special price with the regular price struck through', () => {
    cy.intercept({ url: /\/graphql\?.*GET_PRODUCT_DATA/ }, (req) => {
      req.continue((res) => {
        const product = res.body?.data?.products?.[0];
        if (product?.price) {
          product.price.regular.amount.value = 20;
          product.price.final.amount.value = 15;
        }
      });
    });
    cy.visit(MUG.path);
    settledPanel();
    pdpPanel().find('.pip-commerce-label').first().should('have.text', 'Special price');
    pdpPanel().find('.pip-price').should('have.text', '$15.00').and('have.class', 'pip-price-special');
    pdpPanel().find('s.pip-price-regular').should('have.text', '$20.00')
      .and('have.attr', 'aria-label', 'Regular price $20.00');
    pdpPanel().find('.pip-price-badge').should('have.text', 'Save 25%');
  });

  it('gracefully handles missing category data, unavailable attributes and category GraphQL errors', () => {
    cy.intercept({ url: /PRODUCT_INSIGHT_CATEGORIES/ }, {
      statusCode: 200, body: { data: { products: [{ sku: MUG.sku, categories: [] }] } },
    });
    cy.intercept({ url: /PRODUCT_INSIGHT_CATEGORY_MEMBERSHIP/ }, { statusCode: 200, body: { data: {} } });
    cy.visit(MUG.path);
    settledPanel();
    pdpPanel().should('have.attr', 'data-insight-state', 'ready');
    pdpPanel().find('.pip-categories').should('have.attr', 'data-categories-state', 'empty');
    pdpPanel().find('.pip-categories-missing')
      .should('have.text', 'Category information is not available for this product.');
    pdpPanel().find('.pip-score-value').should('not.be.empty');

    cy.intercept({ url: /PRODUCT_INSIGHT_CATEGORIES/ }, {
      statusCode: 200, body: { errors: [{ message: 'Simulated GraphQL error' }], data: null },
    }).as('categoryError');
    cy.visit(PDP_ROUTES[3].path);
    cy.wait('@categoryError');
    settledPanel();
    pdpPanel().should('have.attr', 'data-insight-state', 'ready');
    pdpPanel().find('.pip-categories').should('have.attr', 'data-categories-state', 'error');
    pdpPanel().find('.pip-categories-error')
      .should('have.text', 'Category information could not be loaded right now.');
    pdpPanel().find('.pip-price').should('have.text', '$134,000.00');
    pdpPanel().find('.pip-specs-missing')
      .should('have.text', 'No technical specifications have been provided for this product yet.');

    cy.intercept({ url: /PRODUCT_INSIGHT_CATEGORIES/ }, { forceNetworkError: true });
    cy.visit(PDP_ROUTES[1].path);
    settledPanel();
    pdpPanel().find('.pip-categories').should('have.attr', 'data-categories-state', 'error');
    pdpPanel().find('.pip-sku').should('have.text', `SKU: ${PDP_ROUTES[1].sku}`);
  });
});
