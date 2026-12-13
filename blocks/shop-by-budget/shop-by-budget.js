import { CS_FETCH_GRAPHQL, getProductLink } from '../../scripts/commerce.js';

const SEARCH_QUERY = `query ShopByBudget($filter: [SearchClauseInput!], $pageSize: Int) {
  productSearch(phrase: "", filter: $filter, page_size: $pageSize) {
    items {
      productView {
        __typename
        sku
        name
        urlKey
        images(roles: []) {
          url
          label
          roles
        }
        ... on SimpleProductView {
          price {
            final { amount { value currency } }
          }
        }
        ... on ComplexProductView {
          priceRange {
            minimum { final { amount { value currency } } }
          }
        }
      }
    }
  }
}`;

const LABELS = {
  heading: 'Shop by budget',
  rangesGroup: 'Budget ranges',
  loading: 'Loading products…',
  empty: 'No products match this budget yet. Try another range.',
  error: 'We couldn’t load products. Please try again.',
  retry: 'Try again',
  from: 'From',
  results: (count, label) => `${count} ${count === 1 ? 'product' : 'products'} · ${label}`,
};

const DEFAULT_LIMIT = 8;
const SEARCH_PAGE_SIZE = 100;
const IMAGE_SIZE = 360;
const SKELETON_COUNT = 4;

const getLocale = () => document.documentElement.lang || 'en-US';

function formatMoney(value, currency = 'USD', wholeUnits = false) {
  try {
    return new Intl.NumberFormat(getLocale(), {
      style: 'currency',
      currency,
      ...(wholeUnits ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
    }).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Parses an authored budget such as "0-150", "$150 – $500", "500+" or "Under 150".
 * Min is inclusive and max is exclusive so adjacent ranges never overlap.
 */
function parseRange(text) {
  const value = text.toLowerCase().replace(/[^\d.+\-–—a-z\s]/g, '').replace(/\s+/g, ' ').trim();
  const between = value.match(/^(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)$/);
  if (between) {
    const min = Number(between[1]);
    const max = Number(between[2]);
    return max > min ? { min, max } : null;
  }
  const above = value.match(/^(?:over |above )?(\d+(?:\.\d+)?)\s*(?:\+|and above|& above|or more)?$/);
  if (above && /\+|over|above|more/.test(value)) return { min: Number(above[1]), max: Infinity };
  const under = value.match(/^(?:under|below|up to|less than) (\d+(?:\.\d+)?)$/);
  if (under) return { min: 0, max: Number(under[1]) };
  return null;
}

function defaultRangeLabel({ min, max }, currency) {
  if (max === Infinity) return `${formatMoney(min, currency, true)} & above`;
  if (min === 0) return `Under ${formatMoney(max, currency, true)}`;
  return `${formatMoney(min, currency, true)} – ${formatMoney(max, currency, true)}`;
}

function readConfig(block) {
  const config = {
    heading: '',
    category: '',
    currency: 'USD',
    limit: DEFAULT_LIMIT,
    ranges: [],
  };
  const rawRanges = [];

  [...block.children].forEach((row) => {
    const [keyCell, valueCell, labelCell] = [...row.children];
    const key = keyCell?.textContent.trim().toLowerCase().replace(/\s+/g, '-');
    const value = valueCell?.textContent.trim() || '';
    if (!key || !value) return;
    if (key === 'heading' || key === 'title') config.heading = value;
    else if (key === 'category') config.category = value.replace(/^\/+|\/+$/g, '');
    else if (key === 'currency') config.currency = value.toUpperCase();
    else if (key === 'limit') {
      const limit = Number.parseInt(value, 10);
      if (limit > 0) config.limit = limit;
    } else if (key.startsWith('budget')) {
      const range = parseRange(value);
      if (range) rawRanges.push({ ...range, label: labelCell?.textContent.trim() || '' });
      else console.warn('shop-by-budget: ignoring invalid budget range', value);
    }
  });

  config.ranges = rawRanges.map((range) => ({
    ...range,
    label: range.label || defaultRangeLabel(range, config.currency),
  }));
  return config;
}

function getAmount(product) {
  return product.price?.final?.amount || product.priceRange?.minimum?.final?.amount || null;
}

function getPriceText(product) {
  const amount = getAmount(product);
  if (!amount || typeof amount.value !== 'number') return '';
  const text = formatMoney(amount.value, amount.currency || 'USD');
  return product.priceRange ? `${LABELS.from} ${text}` : text;
}

function getMainImage(images = []) {
  return images.find((image) => image.roles?.includes('image')) || images[0];
}

function normalizeImageUrl(url) {
  if (!url) return '';
  return url.startsWith('//') ? `https:${url}` : url;
}

function createCard(product) {
  const href = getProductLink(product.urlKey, product.sku);
  const item = document.createElement('li');
  item.className = 'shop-by-budget__item';

  const card = document.createElement('article');
  card.className = 'shop-by-budget__card';

  const media = document.createElement('a');
  media.className = 'shop-by-budget__media';
  media.href = href;
  // The name link below is the accessible link; this one is a duplicate mouse target.
  media.tabIndex = -1;
  media.setAttribute('aria-hidden', 'true');
  const image = getMainImage(product.images);
  if (image?.url) {
    const img = document.createElement('img');
    img.src = normalizeImageUrl(image.url);
    img.alt = image.label || product.name || '';
    img.width = IMAGE_SIZE;
    img.height = IMAGE_SIZE;
    img.loading = 'lazy';
    img.decoding = 'async';
    media.append(img);
  } else {
    media.classList.add('shop-by-budget__media--empty');
  }

  const body = document.createElement('div');
  body.className = 'shop-by-budget__body';

  const name = document.createElement('h3');
  name.className = 'shop-by-budget__name';
  const link = document.createElement('a');
  link.className = 'shop-by-budget__name-link';
  link.href = href;
  link.textContent = product.name || product.sku;
  name.append(link);
  body.append(name);

  const priceText = getPriceText(product);
  if (priceText) {
    const price = document.createElement('p');
    price.className = 'shop-by-budget__price';
    price.textContent = priceText;
    body.append(price);
  }

  card.append(media, body);
  item.append(card);
  return item;
}

function createSkeleton() {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < SKELETON_COUNT; i += 1) {
    const item = document.createElement('li');
    item.className = 'shop-by-budget__item shop-by-budget__item--skeleton';
    item.setAttribute('aria-hidden', 'true');
    const media = document.createElement('div');
    media.className = 'shop-by-budget__skeleton-media';
    const line = document.createElement('span');
    line.className = 'shop-by-budget__skeleton-line';
    const short = document.createElement('span');
    short.className = 'shop-by-budget__skeleton-line shop-by-budget__skeleton-line--short';
    item.append(media, line, short);
    fragment.append(item);
  }
  return fragment;
}

/**
 * Lets shoppers pick an authored budget range and browse matching products
 * from the authored category, using the shared Catalog Service client.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readConfig(block);
  const state = { products: [], selected: 0 };

  const heading = document.createElement('h2');
  heading.className = 'shop-by-budget__heading';
  heading.id = `shop-by-budget-${Math.random().toString(36).slice(2, 8)}`;
  heading.textContent = config.heading || LABELS.heading;

  const ranges = document.createElement('div');
  ranges.className = 'shop-by-budget__ranges';
  ranges.setAttribute('role', 'group');
  ranges.setAttribute('aria-labelledby', heading.id);

  const status = document.createElement('p');
  status.className = 'shop-by-budget__status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const grid = document.createElement('ul');
  grid.className = 'shop-by-budget__grid';

  const message = document.createElement('div');
  message.className = 'shop-by-budget__message';
  message.hidden = true;

  const buttons = config.ranges.map((range, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shop-by-budget__range';
    button.textContent = range.label;
    button.setAttribute('aria-pressed', String(index === state.selected));
    button.addEventListener('click', () => {
      if (state.selected === index) return;
      state.selected = index;
      // eslint-disable-next-line no-use-before-define
      render();
    });
    return button;
  });
  ranges.append(...buttons);

  block.replaceChildren(heading, ranges, status, grid, message);

  function showMessage(text, onRetry) {
    message.replaceChildren();
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    message.append(paragraph);
    if (onRetry) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'shop-by-budget__retry button secondary';
      retry.textContent = LABELS.retry;
      retry.addEventListener('click', onRetry);
      message.append(retry);
    }
    message.hidden = false;
  }

  function render() {
    buttons.forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === state.selected));
    });
    const range = config.ranges[state.selected];
    const matches = state.products
      .filter((product) => {
        const value = getAmount(product)?.value;
        return typeof value === 'number' && value >= range.min && value < range.max;
      })
      .sort((a, b) => getAmount(a).value - getAmount(b).value)
      .slice(0, config.limit);

    grid.replaceChildren(...matches.map(createCard));
    status.textContent = LABELS.results(matches.length, range.label);
    block.dataset.results = matches.length ? 'products' : 'empty';
    if (matches.length) message.hidden = true;
    else showMessage(LABELS.empty);
  }

  if (!config.category || !config.ranges.length) {
    console.warn('shop-by-budget: a Category and at least one Budget row are required');
    block.dataset.state = 'error';
    ranges.hidden = !config.ranges.length;
    showMessage(LABELS.empty);
    return;
  }

  async function load() {
    block.dataset.state = 'loading';
    block.setAttribute('aria-busy', 'true');
    message.hidden = true;
    status.textContent = LABELS.loading;
    grid.replaceChildren(createSkeleton());
    try {
      const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(SEARCH_QUERY, {
        method: 'GET',
        variables: {
          filter: [{ attribute: 'categoryPath', eq: config.category }],
          pageSize: SEARCH_PAGE_SIZE,
        },
      });
      if (errors?.length && !data?.productSearch) throw new Error(errors[0]?.message || 'GraphQL error');
      state.products = (data?.productSearch?.items || [])
        .map((item) => item?.productView)
        .filter(Boolean);
      block.dataset.state = 'ready';
      render();
    } catch (error) {
      console.error('shop-by-budget: failed to load products', error);
      block.dataset.state = 'error';
      grid.replaceChildren();
      status.textContent = '';
      showMessage(LABELS.error, () => load());
    } finally {
      block.removeAttribute('aria-busy');
    }
  }

  await load();
}
