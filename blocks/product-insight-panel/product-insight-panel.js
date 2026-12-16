import { events } from '@dropins/tools/event-bus.js';
import { fetchProductData, setEndpoint } from '@dropins/storefront-pdp/api.js';
import { readBlockConfig } from '../../scripts/aem.js';
import { CS_FETCH_GRAPHQL, getProductSku } from '../../scripts/commerce.js';
import { getProductCategories } from './product-insight-data.js';

const LABELS = {
  eyebrow: 'Quick insights',
  loading: 'Loading product insights…',
  notFound: 'We couldn’t find this product in the catalog.',
  error: 'We couldn’t load product insights right now.',
  retry: 'Try again',
  noProduct: 'Product insights are not available on this page.',
  scoreTitle: 'Information completeness',
  highlights: 'Key highlights',
  specs: 'Specifications',
  price: 'Current price',
  stock: 'Availability',
  from: 'From',
  noPrice: 'Price not available',
  inStock: 'In stock',
  outOfStock: 'Out of stock',
  unknownStock: 'Availability unknown',
  noDescription: 'A product description has not been provided yet.',
  noHighlights: 'No highlights are available for this product yet.',
  noSpecs: 'No technical specifications have been provided for this product yet.',
  sku: 'SKU',
  categories: 'Categories',
  categoriesLoading: 'Loading categories…',
  noCategories: 'Category information is not available for this product.',
  categoriesError: 'Category information could not be loaded right now.',
  specialPrice: 'Special price',
  regularPrice: 'Regular price',
  save: 'Save',
  notApplicable: 'Not applicable',
};

const FACTORS = [
  { key: 'images', label: 'Images' },
  { key: 'description', label: 'Description' },
  { key: 'attributes', label: 'Attributes' },
  { key: 'pricing', label: 'Pricing' },
];

const MAX_FACTOR = 25;
const MAX_SPECS = 5;
const MAX_HIGHLIGHTS = 3;
const PLACEHOLDERS = new Set([
  'n/a', 'na', 'none', 'null', 'undefined', 'nil', '-', '--', '—', '–',
  'tbd', 'tba', 'unknown', 'not available', 'not applicable', '0000-00-00',
]);

// Tracks the pdp/data subscription owned by each panel so re-decoration never duplicates it.
const subscriptions = new WeakMap();

function htmlToText(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const doc = new DOMParser().parseFromString(value, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function isPopulated(text) {
  return !!text && !PLACEHOLDERS.has(text.toLowerCase());
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatMoney(value, currency) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '';
  const locale = document.documentElement.lang || 'en-US';
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'USD' }).format(value);
  } catch {
    return String(value);
  }
}

function getPrice(product) {
  const final = product?.prices?.final;
  if (!final || product?.prices?.visible === false) return null;
  const {
    amount, minimumAmount, maximumAmount, currency,
  } = final;
  const value = typeof amount === 'number' ? amount : minimumAmount;
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  const isRange = typeof minimumAmount === 'number' && typeof maximumAmount === 'number'
    && maximumAmount > minimumAmount && typeof amount !== 'number';
  const regularAmount = product?.prices?.regular?.amount;
  const regular = typeof regularAmount === 'number' && regularAmount > value && !isRange
    ? regularAmount : undefined;
  return {
    value, currency, isRange, regular,
  };
}

/**
 * Unique shopper-facing attributes the merchant marked visible for this product.
 * The PDP drop-in payload only carries visible_in_pdp attributes; ac_* entries are Commerce
 * system payloads (tax class, inventory, options) and never count as shopper-facing.
 */
function getVisibleAttributes(product) {
  const byKey = new Map();
  const list = Array.isArray(product?.attributes) ? product.attributes : [];
  list.forEach((attribute) => {
    const id = String(attribute?.id ?? '').trim().toLowerCase();
    const label = htmlToText(String(attribute?.label ?? ''));
    if (!label || id.startsWith('ac_') || typeof attribute?.value === 'object') return;
    const value = htmlToText(String(attribute?.value ?? ''));
    const populated = isPopulated(value);
    const key = id || label.toLowerCase();
    const existing = byKey.get(key) ?? byKey.get(label.toLowerCase());
    if (existing) {
      if (!existing.populated && populated) Object.assign(existing, { value, populated });
      return;
    }
    const entry = { label, value, populated };
    byKey.set(key, entry);
    byKey.set(label.toLowerCase(), entry);
  });
  return [...new Set(byKey.values())];
}

function getRelevantAttributes(product) {
  return getVisibleAttributes(product).filter(({ populated }) => populated);
}

function getImages(product) {
  return (Array.isArray(product?.images) ? product.images : []).filter((image) => image?.url);
}

function scoreProduct(product) {
  const imageCount = getImages(product).length;
  const shortText = htmlToText(product?.shortDescription);
  const fullText = htmlToText(product?.description);
  const visibleAttributes = getVisibleAttributes(product);
  const populatedAttributes = visibleAttributes.filter(({ populated }) => populated).length;
  const price = getPrice(product);

  let images = 0;
  if (imageCount >= 2) images = MAX_FACTOR;
  else if (imageCount === 1) images = 15;

  const scores = {
    images,
    description: (isPopulated(shortText) ? 10 : 0) + (isPopulated(fullText) ? 15 : 0),
    // null = not applicable: no shopper-facing attribute is marked visible for this product.
    attributes: visibleAttributes.length
      ? Math.round((MAX_FACTOR * populatedAttributes) / visibleAttributes.length)
      : null,
    pricing: price && price.value > 0 ? MAX_FACTOR : 0,
  };
  const applicable = Object.values(scores).filter((value) => value !== null);
  const earned = applicable.reduce((sum, value) => sum + value, 0);
  const total = Math.round((earned / (applicable.length * MAX_FACTOR)) * 100);
  return { scores, total: Math.max(0, Math.min(100, total)) };
}

function getHighlights(product) {
  const candidates = [];
  [product?.shortDescription, product?.description].forEach((html) => {
    htmlToText(html)
      .split(/(?<=[.!?])\s+/)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length >= 12)
      .forEach((sentence) => candidates.push(sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence));
  });

  (Array.isArray(product?.options) ? product.options : []).forEach((option) => {
    const count = Array.isArray(option?.items) ? option.items.length : 0;
    if (count > 1 && option?.label) candidates.push(`Available in ${count} ${option.label.toLowerCase()} options`);
  });

  const imageCount = getImages(product).length;
  if (imageCount > 1) candidates.push(`${imageCount} product images to explore`);
  if (product?.inStock === true && product?.addToCartAllowed !== false) candidates.push('In stock and ready to order');

  const seen = new Set();
  return candidates.filter((text) => {
    const key = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_HIGHLIGHTS);
}

function scoreTone(total) {
  if (total >= 80) return 'Excellent';
  if (total >= 60) return 'Good';
  if (total >= 40) return 'Fair';
  return 'Needs work';
}

function card(className, index, title) {
  const section = el('section', `pip-card ${className}`);
  section.style.setProperty('--pip-index', index);
  if (title) section.append(el('h3', 'pip-card-title', title));
  return section;
}

function renderSummary(product, { scores, total }) {
  const summary = card('pip-summary', 0);

  const score = el('div', 'pip-score');
  const ring = el('div', 'pip-score-ring');
  ring.setAttribute('role', 'img');
  ring.setAttribute('aria-label', `${LABELS.scoreTitle}: ${total}%`);
  ring.style.setProperty('--pip-score', total);
  ring.append(el('span', 'pip-score-value', `${total}%`));
  const scoreText = el('div', 'pip-score-text');
  scoreText.append(
    el('p', 'pip-score-title', LABELS.scoreTitle),
    el('p', 'pip-score-tone', scoreTone(total)),
  );
  score.append(ring, scoreText);

  const breakdown = el('ul', 'pip-score-breakdown');
  FACTORS.forEach(({ key, label }) => {
    const item = el('li', 'pip-score-item');
    item.dataset.factor = key;
    if (scores[key] === null) {
      item.dataset.applicable = 'false';
      item.append(
        el('span', 'pip-score-item-label', label),
        el('span', 'pip-score-item-value pip-score-item-na', LABELS.notApplicable),
      );
      breakdown.append(item);
      return;
    }
    item.dataset.applicable = 'true';
    const bar = el('span', 'pip-score-bar');
    bar.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'pip-score-bar-fill');
    fill.style.setProperty('--pip-factor', scores[key] / MAX_FACTOR);
    bar.append(fill);
    item.append(
      el('span', 'pip-score-item-label', label),
      el('span', 'pip-score-item-value', `${scores[key]}/${MAX_FACTOR}`),
      bar,
    );
    breakdown.append(item);
  });

  const commerce = el('div', 'pip-commerce');
  const price = getPrice(product);
  const priceGroup = el('div', 'pip-commerce-item');
  priceGroup.append(el('span', 'pip-commerce-label', price?.regular ? LABELS.specialPrice : LABELS.price));
  if (price) {
    const formatted = formatMoney(price.value, price.currency);
    const priceText = el('p', 'pip-price', price.isRange ? `${LABELS.from} ${formatted}` : formatted);
    priceGroup.append(priceText);
    if (price.regular) {
      priceText.classList.add('pip-price-special');
      const regularText = formatMoney(price.regular, price.currency);
      const meta = el('p', 'pip-price-meta');
      const regular = el('s', 'pip-price-regular', regularText);
      regular.setAttribute('aria-label', `${LABELS.regularPrice} ${regularText}`);
      const saving = Math.round((1 - price.value / price.regular) * 100);
      meta.append(regular);
      if (saving > 0) meta.append(el('span', 'pip-price-badge', `${LABELS.save} ${saving}%`));
      priceGroup.append(meta);
    }
  } else {
    priceGroup.append(el('p', 'pip-price pip-price-missing', LABELS.noPrice));
  }

  const stockGroup = el('div', 'pip-commerce-item');
  stockGroup.append(el('span', 'pip-commerce-label', LABELS.stock));
  let stockText = LABELS.unknownStock;
  let stockState = 'unknown';
  if (product?.inStock === true) {
    stockText = LABELS.inStock;
    stockState = 'in';
  } else if (product?.inStock === false) {
    stockText = LABELS.outOfStock;
    stockState = 'out';
  }
  const stock = el('p', 'pip-stock', stockText);
  stock.dataset.stock = stockState;
  stockGroup.append(stock);
  commerce.append(priceGroup, stockGroup);

  summary.append(score, breakdown, commerce);
  return summary;
}

function renderDetails(product) {
  const details = el('div', 'pip-details');

  const highlightsCard = card('pip-highlights-card', 1, LABELS.highlights);
  const highlights = getHighlights(product);
  if (highlights.length) {
    const list = el('ul', 'pip-highlights');
    highlights.forEach((text) => list.append(el('li', '', text)));
    highlightsCard.append(list);
  } else {
    highlightsCard.append(el('p', 'pip-note', LABELS.noHighlights));
  }
  if (!htmlToText(product?.shortDescription) && !htmlToText(product?.description)) {
    highlightsCard.append(el('p', 'pip-note pip-description-missing', LABELS.noDescription));
  }

  const specsCard = card('pip-specs-card', 2, LABELS.specs);
  const specs = getRelevantAttributes(product).slice(0, MAX_SPECS);
  if (specs.length) {
    const list = el('ul', 'pip-specs');
    specs.forEach(({ label, value }) => {
      const item = el('li');
      item.append(el('span', 'pip-spec-label', label), el('span', 'pip-spec-value', value));
      list.append(item);
    });
    specsCard.append(list);
  } else {
    specsCard.append(el('p', 'pip-note pip-specs-missing', LABELS.noSpecs));
  }

  details.append(highlightsCard, specsCard);
  return details;
}

function setState(block, state) {
  block.dataset.insightState = state;
  if (state === 'loading') block.setAttribute('aria-busy', 'true');
  else block.removeAttribute('aria-busy');
  // Ready panels are only settled once their categories resolve (see loadCategories).
  if (['not-found', 'error', 'no-product'].includes(state)) block.dataset.pipDone = 'true';
  else delete block.dataset.pipDone;
}

function renderCategoryPaths(container, { paths }) {
  const label = el('span', 'pip-categories-label', LABELS.categories);
  if (!paths?.length) {
    container.dataset.categoriesState = 'empty';
    container.replaceChildren(label, el('p', 'pip-note pip-categories-missing', LABELS.noCategories));
    return;
  }
  container.dataset.categoriesState = 'ready';
  const lists = paths.map(({ names }) => {
    const text = names.join(' › ');
    const list = el('ol', 'pip-category-path');
    list.dataset.path = text;
    list.setAttribute('aria-label', `${LABELS.categories}: ${text}`);
    names.forEach((name) => list.append(el('li', '', name)));
    return list;
  });
  container.replaceChildren(label, ...lists);
}

function loadCategories(block, container, sku) {
  container.dataset.categoriesState = 'loading';
  container.replaceChildren(
    el('span', 'pip-categories-label', LABELS.categories),
    el('p', 'pip-note', LABELS.categoriesLoading),
  );
  getProductCategories(sku)
    .then((result) => {
      if (container.isConnected) renderCategoryPaths(container, result);
    })
    .catch((error) => {
      console.warn('product-insight-panel: categories unavailable', error);
      if (!container.isConnected) return;
      container.dataset.categoriesState = 'error';
      container.replaceChildren(
        el('span', 'pip-categories-label', LABELS.categories),
        el('p', 'pip-note pip-categories-error', LABELS.categoriesError),
      );
    })
    .finally(() => {
      if (container.isConnected) block.dataset.pipDone = 'true';
    });
}

function renderMessage(block, state, className, text, role = 'status') {
  const message = el('p', `pip-message ${className}`, text);
  message.setAttribute('role', role);
  block.replaceChildren(message);
  setState(block, state);
  return message;
}

function renderProduct(block, product) {
  if (!product?.sku && !product?.name) {
    renderMessage(block, 'not-found', 'pip-not-found', LABELS.notFound);
    return;
  }
  // PDP panels follow the current product; authored panels keep the authored SKU as their key.
  if (product.sku && (block.dataset.insightSource === 'pdp' || !block.dataset.insightSku)) {
    block.dataset.insightSku = product.sku;
  }
  if (product.variantSku) block.dataset.insightVariantSku = product.variantSku;
  else delete block.dataset.insightVariantSku;

  const header = el('div', 'pip-header');
  header.append(el('p', 'pip-eyebrow', LABELS.eyebrow));
  const title = el('h2', 'pip-title', product.name || product.sku);
  title.tabIndex = -1;
  header.append(title);
  const currentSku = product.variantSku || product.sku;
  if (currentSku) header.append(el('p', 'pip-sku', `${LABELS.sku}: ${currentSku}`));
  const categories = el('div', 'pip-categories');
  header.append(categories);

  const layout = el('div', 'pip-layout');
  layout.append(renderSummary(product, scoreProduct(product)), renderDetails(product));

  block.replaceChildren(header, layout);
  setState(block, 'ready');
  // Categories belong to the parent product, so variant changes reuse the cached result.
  loadCategories(block, categories, product.sku);
}

async function loadBySku(block, sku, { focus = false } = {}) {
  renderMessage(block, 'loading', 'pip-loading', LABELS.loading);
  try {
    setEndpoint(CS_FETCH_GRAPHQL);
    const product = await fetchProductData(sku);
    if (!product) {
      renderMessage(block, 'not-found', 'pip-not-found', LABELS.notFound);
      return;
    }
    renderProduct(block, product);
    if (focus) block.querySelector('.pip-title')?.focus();
  } catch (error) {
    console.error('product-insight-panel: failed to load product', error);
    const message = renderMessage(block, 'error', 'pip-error', LABELS.error, 'alert');
    const retry = el('button', 'pip-retry', LABELS.retry);
    retry.type = 'button';
    retry.addEventListener('click', () => loadBySku(block, sku, { focus: true }));
    message.after(retry);
  }
}

function subscribeToPdp(block) {
  subscriptions.get(block)?.off();
  let subscription;
  const handler = (payload) => {
    if (!block.isConnected) {
      subscription?.off();
      subscriptions.delete(block);
      return;
    }
    if (!payload) {
      renderMessage(block, 'not-found', 'pip-not-found', LABELS.notFound);
      return;
    }
    renderProduct(block, payload);
  };
  subscription = events.on('pdp/data', handler, { eager: true });
  subscriptions.set(block, subscription);
}

/**
 * Product Quick Insight Panel.
 * On PDPs it follows the PDP drop-in pdp/data payload (mounted by product-details);
 * an optional authored SKU is supported for preview pages.
 * @param {Element} block
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  const authoredSku = String(config.sku ?? '').trim();
  block.textContent = '';
  block.dataset.pip = '2';

  if (authoredSku) {
    block.dataset.insightSource = 'sku';
    block.dataset.insightSku = authoredSku;
    await loadBySku(block, authoredSku);
    return;
  }

  block.dataset.insightSource = 'pdp';
  const pageSku = getProductSku();
  const hasPdpBlock = !!document.querySelector('.product-details');
  const lastPayload = events.lastPayload('pdp/data');

  if (lastPayload !== undefined || hasPdpBlock) {
    if (lastPayload === undefined) renderMessage(block, 'loading', 'pip-loading', LABELS.loading);
    subscribeToPdp(block);
    return;
  }

  if (pageSku) {
    // Product page without the product-details block: fetch through the PDP drop-in API instead.
    await loadBySku(block, pageSku);
    return;
  }

  renderMessage(block, 'no-product', 'pip-empty', LABELS.noProduct);
}
