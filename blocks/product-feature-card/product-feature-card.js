import { readBlockConfig } from '../../scripts/aem.js';
import { CS_FETCH_GRAPHQL, getProductLink } from '../../scripts/commerce.js';

const PRODUCT_QUERY = `query ProductFeatureCard($skus: [String]) {
  products(skus: $skus) {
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
        maximum { final { amount { value currency } } }
      }
    }
  }
}`;

const LABELS = {
  loading: 'Loading product…',
  notFound: 'This product is currently unavailable.',
  error: 'We couldn’t load this product. Please try again.',
  retry: 'Try again',
  from: 'From',
};

const IMAGE_SIZE = 480;

function formatPrice(amount) {
  if (!amount || typeof amount.value !== 'number') return '';
  const locale = document.documentElement.lang || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: amount.currency || 'USD',
    }).format(amount.value);
  } catch {
    return String(amount.value);
  }
}

function getPriceText(product) {
  if (product.price) return formatPrice(product.price.final?.amount);
  const min = product.priceRange?.minimum?.final?.amount;
  const max = product.priceRange?.maximum?.final?.amount;
  const minText = formatPrice(min);
  if (minText && max && max.value !== min.value) return `${LABELS.from} ${minText}`;
  return minText;
}

function getMainImage(images = []) {
  return images.find((image) => image.roles?.includes('image')) || images[0];
}

function normalizeImageUrl(url) {
  if (!url) return '';
  return url.startsWith('//') ? `https:${url}` : url;
}

function setState(block, state) {
  block.dataset.state = state;
  if (state === 'loading') {
    block.setAttribute('aria-busy', 'true');
  } else {
    block.removeAttribute('aria-busy');
  }
}

function renderLoading(block) {
  setState(block, 'loading');
  const skeleton = document.createElement('div');
  skeleton.className = 'product-feature-card__skeleton';
  skeleton.setAttribute('role', 'status');

  const media = document.createElement('div');
  media.className = 'product-feature-card__skeleton-media';
  const lines = document.createElement('div');
  lines.className = 'product-feature-card__skeleton-lines';
  ['name', 'price'].forEach((name) => {
    const line = document.createElement('span');
    line.className = `product-feature-card__skeleton-line product-feature-card__skeleton-line--${name}`;
    lines.append(line);
  });

  const text = document.createElement('span');
  text.className = 'product-feature-card__sr-only';
  text.textContent = LABELS.loading;

  skeleton.append(media, lines, text);
  block.replaceChildren(skeleton);
}

function renderMessage(block, state, message, onRetry) {
  setState(block, state);
  const wrapper = document.createElement('div');
  wrapper.className = 'product-feature-card__state';
  wrapper.setAttribute('role', state === 'error' ? 'alert' : 'status');

  const text = document.createElement('p');
  text.className = 'product-feature-card__message';
  text.textContent = message;
  wrapper.append(text);

  if (onRetry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'product-feature-card__retry button secondary';
    button.textContent = LABELS.retry;
    button.addEventListener('click', onRetry);
    wrapper.append(button);
  }

  block.replaceChildren(wrapper);
}

function renderProduct(block, product) {
  setState(block, 'ready');
  const card = document.createElement('article');
  card.className = 'product-feature-card__card';

  const href = getProductLink(product.urlKey, product.sku);

  const media = document.createElement('div');
  media.className = 'product-feature-card__image';
  const mainImage = getMainImage(product.images);
  if (mainImage?.url) {
    const img = document.createElement('img');
    img.src = normalizeImageUrl(mainImage.url);
    img.alt = mainImage.label || product.name || '';
    img.width = IMAGE_SIZE;
    img.height = IMAGE_SIZE;
    img.loading = 'lazy';
    img.decoding = 'async';
    media.append(img);
  } else {
    media.classList.add('product-feature-card__image--empty');
  }

  const content = document.createElement('div');
  content.className = 'product-feature-card__content';

  const heading = document.createElement('h3');
  heading.className = 'product-feature-card__name';
  const link = document.createElement('a');
  link.className = 'product-feature-card__link';
  link.href = href;
  link.textContent = product.name || product.sku;
  heading.append(link);
  content.append(heading);

  const priceText = getPriceText(product);
  if (priceText) {
    const price = document.createElement('p');
    price.className = 'product-feature-card__price';
    price.textContent = priceText;
    content.append(price);
  }

  card.append(media, content);
  block.replaceChildren(card);
}

async function loadProduct(block, sku, { isRetry = false } = {}) {
  renderLoading(block);
  try {
    const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(PRODUCT_QUERY, {
      method: 'GET',
      variables: { skus: [sku] },
    });
    if (errors?.length && !data?.products) throw new Error(errors[0]?.message || 'GraphQL error');

    const product = data?.products?.find((item) => item?.sku?.toLowerCase() === sku.toLowerCase())
      || data?.products?.[0];
    if (!product) {
      renderMessage(block, 'not-found', LABELS.notFound);
      return;
    }
    renderProduct(block, product);
    // Keep keyboard focus inside the card after the Retry button is replaced.
    if (isRetry) block.querySelector('.product-feature-card__link')?.focus({ preventScroll: true });
  } catch (error) {
    console.error('product-feature-card: failed to load product', sku, error);
    renderMessage(block, 'error', LABELS.error, () => loadProduct(block, sku, { isRetry: true }));
    if (isRetry) block.querySelector('.product-feature-card__retry')?.focus({ preventScroll: true });
  }
}

/**
 * Renders a featured product card for the SKU configured by authors.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  const sku = (config.sku || '').trim();

  if (!sku) {
    renderMessage(block, 'not-found', LABELS.notFound);
    return;
  }

  // Not awaited so the section can render while the card shows its loading state.
  loadProduct(block, sku);
}
