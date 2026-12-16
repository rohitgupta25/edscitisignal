import { Button, provider as UI } from '@dropins/tools/components.js';
import { addProductsToCart } from '@dropins/storefront-cart/api.js';
import { readBlockConfig } from '../../scripts/aem.js';
import { CS_FETCH_GRAPHQL, fetchPlaceholders, getProductLink } from '../../scripts/commerce.js';

const MAX_PRODUCTS = 3;

const PRODUCTS_QUERY = `query ProductCompare($skus: [String]) {
  products(skus: $skus) {
    __typename
    sku
    name
    urlKey
    inStock
    addToCartAllowed
    images(roles: []) {
      url
      label
      roles
    }
    attributes(roles: []) {
      name
      label
      value
    }
    ... on SimpleProductView {
      price {
        final { amount { value currency } }
      }
    }
    ... on ComplexProductView {
      priceRange {
        minimum { final { amount { value currency } } }
        maximum { final { amount { value currency } } }
      }
    }
  }
}`;

const TEXT = {
  title: 'Compare products',
  pickerLegend: 'Choose up to 3 products to compare',
  limitReached: 'You can compare up to 3 products. Remove one to add another.',
  noneSelected: 'Select at least one product to compare.',
  loading: 'Loading products…',
  empty: 'No products available to compare.',
  error: 'We couldn’t load the products. Please try again.',
  retry: 'Try again',
  image: 'Image',
  price: 'Price',
  availability: 'Availability',
  actions: 'Actions',
  inStock: 'In stock',
  outOfStock: 'Out of stock',
  remove: 'Remove',
  addToCart: 'Add to cart',
  selectOptions: 'Select options',
  added: 'added to your cart.',
  addFailed: 'couldn’t be added to your cart. Please try again.',
  from: 'From',
  scrollLabel: 'Product comparison table',
};

function splitList(value) {
  return String(value || '')
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatAmount(amount) {
  if (!amount || typeof amount.value !== 'number') return '';
  try {
    return new Intl.NumberFormat(document.documentElement.lang || 'en-US', {
      style: 'currency',
      currency: amount.currency || 'USD',
    }).format(amount.value);
  } catch {
    return String(amount.value);
  }
}

function getPriceText(product) {
  if (product.price) return formatAmount(product.price.final?.amount);
  const min = product.priceRange?.minimum?.final?.amount;
  const max = product.priceRange?.maximum?.final?.amount;
  const minText = formatAmount(min);
  if (minText && max && max.value !== min.value) return `${TEXT.from} ${minText}`;
  return minText;
}

function getAttributeValue(product, code) {
  const attribute = product.attributes?.find((item) => item.name === code);
  if (!attribute) return '';
  const { value } = attribute;
  if (Array.isArray(value)) return value.join(', ');
  return value === null || value === undefined ? '' : String(value);
}

function getAttributeRows(products, codes) {
  if (codes.length) {
    return codes.map((code) => {
      const label = products
        .map((p) => p.attributes?.find((a) => a.name === code)?.label)
        .find(Boolean);
      return { code, label: label || code };
    });
  }
  const rows = new Map();
  products.forEach((product) => {
    product.attributes?.forEach((attribute) => {
      if (!rows.has(attribute.name) && getAttributeValue(product, attribute.name)) {
        const label = attribute.label || attribute.name;
        rows.set(attribute.name, { code: attribute.name, label });
      }
    });
  });
  return [...rows.values()];
}

function getMainImage(images = []) {
  return images.find((image) => image.roles?.includes('image')) || images[0];
}

function storageKey(skus) {
  return `product-compare:${skus.join('|').toLowerCase()}`;
}

function readSelection(key, available) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (Array.isArray(saved)) {
      return saved.filter((sku) => available.includes(sku)).slice(0, MAX_PRODUCTS);
    }
  } catch {
    // Ignore unreadable storage and fall back to the default selection.
  }
  return available.slice(0, MAX_PRODUCTS);
}

function writeSelection(key, selection) {
  try {
    sessionStorage.setItem(key, JSON.stringify(selection));
  } catch {
    // Storage can be unavailable (private mode); selection then lasts for this page view.
  }
}

function setState(block, state) {
  block.dataset.state = state;
  if (state === 'loading') block.setAttribute('aria-busy', 'true');
  else block.removeAttribute('aria-busy');
}

function renderLoading(block) {
  setState(block, 'loading');
  const skeleton = el('div', 'product-compare__skeleton');
  skeleton.setAttribute('role', 'status');
  for (let i = 0; i < MAX_PRODUCTS; i += 1) skeleton.append(el('span', 'product-compare__skeleton-column'));
  skeleton.append(el('span', 'product-compare__sr-only', TEXT.loading));
  block.replaceChildren(skeleton);
}

function renderMessage(block, state, message, onRetry) {
  setState(block, state);
  const wrapper = el('div', 'product-compare__state');
  wrapper.setAttribute('role', state === 'error' ? 'alert' : 'status');
  wrapper.append(el('p', 'product-compare__message', message));
  if (onRetry) {
    const retry = el('button', 'product-compare__retry button secondary', TEXT.retry);
    retry.type = 'button';
    retry.addEventListener('click', onRetry);
    wrapper.append(retry);
  }
  block.replaceChildren(wrapper);
}

async function handleAddToCart(product, status, labels) {
  status.textContent = '';
  try {
    // Loaded on demand so pages only initialize the cart drop-in when a shopper adds a product.
    await import('../../scripts/initializers/cart.js');
    await addProductsToCart([{ sku: product.sku, quantity: 1 }]);
    status.dataset.status = 'success';
    status.textContent = `${product.name} ${labels.added}`;
  } catch (error) {
    console.error('product-compare: add to cart failed', product.sku, error);
    status.dataset.status = 'error';
    status.textContent = `${product.name} ${labels.addFailed}`;
  }
}

function renderActions(cell, product, labels, status, onRemove) {
  const actions = el('div', 'product-compare__actions');
  const cartSlot = el('div', 'product-compare__add-to-cart');
  actions.append(cartSlot);

  const canAddToCart = product.__typename === 'SimpleProductView'
    && product.addToCartAllowed !== false && product.inStock !== false;

  if (canAddToCart) {
    UI.render(Button, {
      children: labels.addToCart,
      variant: 'primary',
      'aria-label': `${labels.addToCart}: ${product.name}`,
      onClick: () => handleAddToCart(product, status, labels),
    })(cartSlot);
  } else {
    UI.render(Button, {
      children: labels.selectOptions,
      variant: 'tertiary',
      href: getProductLink(product.urlKey, product.sku),
      'aria-label': `${labels.selectOptions}: ${product.name}`,
    })(cartSlot);
  }

  const remove = el('button', 'product-compare__remove', labels.remove);
  remove.type = 'button';
  remove.setAttribute('aria-label', `${labels.remove} ${product.name}`);
  remove.addEventListener('click', () => onRemove(product.sku));
  actions.append(remove);

  cell.append(actions);
}

function buildRow(rowId, heading, products, fill) {
  const row = el('tr');
  row.dataset.row = rowId;
  const th = el('th', '', heading);
  th.scope = 'row';
  row.append(th);
  products.forEach((product) => {
    const cell = el('td');
    cell.dataset.sku = product.sku;
    fill(cell, product);
    row.append(cell);
  });
  return row;
}

function buildTable(products, attributeCodes, labels, status, onRemove, headingId) {
  const table = el('table', 'product-compare__table');
  if (headingId) table.setAttribute('aria-labelledby', headingId);
  else table.setAttribute('aria-label', labels.title);

  const head = el('thead');
  const headRow = el('tr');
  headRow.append(el('td', 'product-compare__corner'));
  products.forEach((product) => {
    const th = el('th');
    th.scope = 'col';
    th.dataset.sku = product.sku;
    const link = el('a', 'product-compare__name', product.name || product.sku);
    link.href = getProductLink(product.urlKey, product.sku);
    th.append(link);
    headRow.append(th);
  });
  head.append(headRow);

  const body = el('tbody');
  body.append(buildRow('image', labels.image, products, (cell, product) => {
    cell.classList.add('product-compare__image');
    const image = getMainImage(product.images);
    if (!image?.url) return;
    const img = el('img');
    img.src = image.url.startsWith('//') ? `https:${image.url}` : image.url;
    img.alt = image.label || product.name || '';
    img.width = 240;
    img.height = 240;
    img.loading = 'lazy';
    img.decoding = 'async';
    cell.append(img);
  }));
  body.append(buildRow('price', labels.price, products, (cell, product) => {
    cell.classList.add('product-compare__price');
    cell.textContent = getPriceText(product) || '—';
  }));
  body.append(buildRow('availability', labels.availability, products, (cell, product) => {
    const inStock = product.inStock !== false;
    cell.textContent = inStock ? labels.inStock : labels.outOfStock;
    cell.classList.add(inStock ? 'product-compare__stock--in' : 'product-compare__stock--out');
  }));
  getAttributeRows(products, attributeCodes).forEach(({ code, label }) => {
    body.append(buildRow(`attribute-${code}`, label, products, (cell, product) => {
      cell.textContent = getAttributeValue(product, code) || '—';
    }));
  });
  body.append(buildRow('actions', labels.actions, products, (cell, product) => {
    renderActions(cell, product, labels, status, onRemove);
  }));

  table.append(head, body);
  return table;
}

/**
 * The page title is authored in DA; reuse the nearest heading before the block as the table name.
 * @returns {string|null} id of that heading, or null when none is authored
 */
function authoredHeadingId(block) {
  const section = block.closest('.section') ?? block.parentElement;
  const headings = [...(section?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? [])]
    .filter((heading) => !block.contains(heading)
      // eslint-disable-next-line no-bitwise
      && (heading.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING));
  const heading = headings.at(-1);
  if (!heading?.textContent.trim()) return null;
  if (!heading.id) heading.id = `${block.dataset.blockName || 'product-compare'}-heading`;
  return heading.id;
}

function renderCompare(block, products, attributeCodes, labels) {
  setState(block, 'ready');
  const available = products.map((product) => product.sku);
  const key = storageKey(available);
  let selection = readSelection(key, available);

  const picker = el('fieldset', 'product-compare__picker');
  picker.append(el('legend', 'product-compare__legend', labels.pickerLegend));
  const options = el('div', 'product-compare__options');
  const notice = el('p', 'product-compare__notice');
  notice.setAttribute('aria-live', 'polite');
  picker.append(options, notice);

  const status = el('p', 'product-compare__status');
  status.setAttribute('role', 'status');

  const scroll = el('div', 'product-compare__scroll');
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', labels.scrollLabel);
  scroll.tabIndex = 0;

  const checkboxIdPrefix = `product-compare-${Math.random().toString(36).slice(2, 8)}`;
  const checkboxes = products.map((product, index) => {
    const id = `${checkboxIdPrefix}-${index}`;
    const option = el('div', 'product-compare__option');
    const input = el('input');
    input.type = 'checkbox';
    input.id = id;
    input.value = product.sku;
    const label = el('label', '', product.name || product.sku);
    label.htmlFor = id;
    option.append(input, label);
    options.append(option);
    return input;
  });

  const headingId = authoredHeadingId(block);

  const syncPicker = () => {
    writeSelection(key, selection);
    const atLimit = selection.length >= MAX_PRODUCTS;
    checkboxes.forEach((input) => {
      input.checked = selection.includes(input.value);
      input.disabled = atLimit && !input.checked;
    });
    notice.textContent = atLimit && products.length > MAX_PRODUCTS ? labels.limitReached : '';
    block.dataset.count = String(selection.length);
  };

  const showNoneSelected = () => {
    scroll.replaceChildren(el('p', 'product-compare__message', labels.noneSelected));
  };

  let onRemove;
  const update = () => {
    syncPicker();
    const selected = selection
      .map((sku) => products.find((product) => product.sku === sku))
      .filter(Boolean);
    if (!selected.length) {
      showNoneSelected();
      return;
    }
    scroll.replaceChildren(
      buildTable(selected, attributeCodes, labels, status, onRemove, headingId),
    );
  };

  onRemove = (sku) => {
    selection = selection.filter((item) => item !== sku);
    syncPicker();
    // Removed after the click finishes, and only for this column, so other controls stay in place.
    setTimeout(() => {
      if (!selection.length) {
        showNoneSelected();
      } else {
        scroll.querySelectorAll('[data-sku]').forEach((cell) => {
          if (cell.dataset.sku === sku) cell.remove();
        });
      }
      checkboxes.find((input) => input.value === sku)?.focus();
    });
  };

  checkboxes.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked && !selection.includes(input.value) && selection.length < MAX_PRODUCTS) {
        selection = [...selection, input.value];
      } else if (!input.checked) {
        selection = selection.filter((sku) => sku !== input.value);
      }
      update();
    });
  });

  block.replaceChildren(picker, scroll, status);
  update();
}

async function getLabels() {
  let placeholders = {};
  try {
    placeholders = await fetchPlaceholders();
  } catch {
    // Fall back to the built-in English labels.
  }
  return {
    ...TEXT,
    addToCart: placeholders?.Global?.AddProductToCart || TEXT.addToCart,
    selectOptions: placeholders?.Global?.SelectProductOptions || TEXT.selectOptions,
  };
}

async function load(block, skus, attributeCodes) {
  renderLoading(block);
  try {
    const [{ data, errors }, labels] = await Promise.all([
      CS_FETCH_GRAPHQL.fetchGraphQl(PRODUCTS_QUERY, { method: 'GET', variables: { skus } }),
      getLabels(),
    ]);
    if (errors?.length && !data?.products) throw new Error(errors[0]?.message || 'GraphQL error');

    // Keep the authored order and drop SKUs that are not in the catalog.
    const products = skus
      .map((sku) => data?.products?.find((p) => p?.sku?.toLowerCase() === sku.toLowerCase()))
      .filter(Boolean);
    if (!products.length) {
      renderMessage(block, 'empty', TEXT.empty);
      return;
    }
    renderCompare(block, products, attributeCodes, labels);
  } catch (error) {
    console.error('product-compare: failed to load products', error);
    renderMessage(block, 'error', TEXT.error, () => load(block, skus, attributeCodes));
  }
}

/**
 * Lets shoppers compare up to three authored products side by side.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  const skus = [...new Set(splitList(config.skus))];
  const attributeCodes = splitList(config.attributes);

  if (!skus.length) {
    renderMessage(block, 'empty', TEXT.empty);
    return;
  }

  // Not awaited so the section renders while products load.
  load(block, skus, attributeCodes);
}
