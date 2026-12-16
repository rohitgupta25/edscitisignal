const DRAFT_PAGE = '/drafts/agents/shop-by-budget';
const BLOCK = '.shop-by-budget';
const searchQuery = { method: 'GET', url: /\/graphql\?.*ShopByBudget/ };

const rangeButton = (label) => cy.contains(`${BLOCK} .shop-by-budget__range`, label);

const expectProducts = (products) => {
  cy.get(`${BLOCK} .shop-by-budget__item`).should('have.length', products.length);
  products.forEach(({ name, price, href }, index) => {
    cy.get(`${BLOCK} .shop-by-budget__item`).eq(index).within(() => {
      cy.get('.shop-by-budget__name').should('have.text', name);
      cy.get('.shop-by-budget__price').should('have.text', price);
      cy.get('img').should('have.attr', 'src').and('match', /^https:\/\//);
      cy.get('a.shop-by-budget__name-link').should('have.attr', 'href', href);
    });
  });
};

describe('Verify Shop by Budget block', () => {
  beforeEach(() => {
    cy.clearAllSessionStorage();
  });

  it('selecting a budget range shows matching products with image, price and PDP link', () => {
    cy.intercept(searchQuery).as('search');
    cy.visit(DRAFT_PAGE);
    cy.wait('@search');
    cy.get(`${BLOCK}[data-state="ready"]`).should('exist');

    rangeButton('Under $150').should('have.attr', 'aria-pressed', 'true');
    expectProducts([
      { name: 'my-test-product', price: '$100.00', href: '/products/my-test-product/my-test-product' },
    ]);

    rangeButton('$150 – $500').click();
    rangeButton('$150 – $500').should('have.attr', 'aria-pressed', 'true');
    rangeButton('Under $150').should('have.attr', 'aria-pressed', 'false');
    cy.get(`${BLOCK} .shop-by-budget__status`).should('contain.text', '2 products');
    cy.get(`${BLOCK} .shop-by-budget__item .shop-by-budget__price`).each(($price) => {
      expect($price.text()).to.equal('$200.00');
    });
    cy.get(`${BLOCK} .shop-by-budget__item .shop-by-budget__name`)
      .then(($names) => [...$names].map((el) => el.textContent).sort())
      .should('deep.equal', ['Test', 'my-test-product-1']);

    rangeButton('$500 & above').click();
    expectProducts([
      { name: 'Iphone 17 Pro', price: 'From $134,000.00', href: '/products/iphone-17-pro/iphone-17-pro' },
    ]);

    cy.get(`${BLOCK} .shop-by-budget__name-link`).click();
    cy.location('pathname').should('eq', '/products/iphone-17-pro/iphone-17-pro');
  });

  it('requests products from the authored category', () => {
    cy.intercept(searchQuery).as('search');
    cy.visit(DRAFT_PAGE);
    cy.wait('@search').then(({ request, response }) => {
      const variables = JSON.parse(new URL(request.url).searchParams.get('variables'));
      expect(variables.filter).to.deep.include({ attribute: 'categoryPath', eq: 'phones' });
      expect(response.statusCode).to.equal(200);
      expect(response.body.data.productSearch.items.length).to.be.greaterThan(0);
    });
    cy.get(`${BLOCK} .shop-by-budget__heading`).should('have.text', 'Shop by budget');
  });
});
