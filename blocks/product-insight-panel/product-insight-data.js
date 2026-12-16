import { CS_FETCH_GRAPHQL } from '../../scripts/commerce.js';

const PRODUCT_CATEGORIES_QUERY = `query PRODUCT_INSIGHT_CATEGORIES($skus: [String]) {
  products(skus: $skus) {
    sku
    categories {
      name
      slug
      level
      parents { name slug level }
    }
  }
}`;

const CATEGORY_TREE_QUERY = `query PRODUCT_INSIGHT_CATEGORY_TREE {
  categories { id name urlPath level parentId }
}`;

// Cap for the SKU-scoped membership fallback; larger trees report categories as unavailable.
export const MAX_CATEGORY_CHECKS = 30;
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_PREFIX = 'pip:v1';

const inFlight = new Map();
let treeRequest;

function storeKey() {
  const { endpoint, fetchGraphQlHeaders: headers = {} } = CS_FETCH_GRAPHQL.getConfig?.() ?? {};
  const view = headers['Magento-Store-View-Code'] || headers.Store || 'default';
  let base = 'cs';
  try {
    const url = new URL(endpoint);
    base = `${url.origin}${url.pathname}`;
  } catch {
    // Keep the fallback key when the endpoint is not configured yet.
  }
  return `${base}|${view}`;
}

function readCache(key) {
  try {
    const entry = JSON.parse(sessionStorage.getItem(key));
    if (entry && Date.now() - entry.t < CACHE_TTL_MS) return entry.v;
  } catch {
    // Ignore unavailable or corrupt storage.
  }
  return undefined;
}

function writeCache(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v: value }));
  } catch {
    // Storage full or disabled: the in-memory map still deduplicates.
  }
}

async function query(operation, variables) {
  const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(operation, { method: 'GET', variables });
  if (errors?.length) throw new Error(errors.map((error) => error.message).join('; '));
  return data;
}

/** Keeps only the deepest paths, so "POC Store" is dropped when "POC Store › Home" exists. */
function deepestPaths(paths) {
  const keys = paths.map((path) => path.slugs.join('/'));
  return paths.filter((path, index) => !keys.some((other, otherIndex) => otherIndex !== index
    && other.startsWith(`${keys[index]}/`)));
}

function pathsFromProductView(categories) {
  const unique = new Map();
  (categories ?? []).forEach((category) => {
    if (!category?.name || !category?.slug) return;
    const chain = [...(category.parents ?? []), category]
      .filter((node) => node?.name && node?.slug && (node.level ?? 2) > 1)
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
    if (!chain.length) return;
    const path = { names: chain.map((node) => node.name), slugs: chain.map((node) => node.slug) };
    unique.set(path.slugs.join('/'), path);
  });
  return deepestPaths([...unique.values()]);
}

async function getCategoryTree() {
  const key = `${CACHE_PREFIX}:tree:${storeKey()}`;
  const cached = readCache(key);
  if (cached) return cached;
  if (!treeRequest) {
    treeRequest = query(CATEGORY_TREE_QUERY)
      .then((data) => {
        const tree = (data?.categories ?? []).filter((node) => node?.id && node?.name);
        writeCache(key, tree);
        return tree;
      })
      .finally(() => { treeRequest = undefined; });
  }
  return treeRequest;
}

async function pathsFromMembership(sku) {
  const tree = await getCategoryTree();
  const candidates = tree.filter((node) => node.urlPath);
  if (!candidates.length) return { paths: [], complete: true };
  if (candidates.length > MAX_CATEGORY_CHECKS) return { paths: [], complete: false };

  const definitions = ['$sku: String!'];
  const fields = [];
  const variables = { sku };
  candidates.forEach((node, index) => {
    definitions.push(`$p${index}: String!`);
    variables[`p${index}`] = node.urlPath;
    fields.push(`c${index}: productSearch(phrase: "", page_size: 1, filter: [{ attribute: "sku", eq: $sku }, { attribute: "categoryPath", eq: $p${index} }]) { total_count }`);
  });
  const membershipQuery = `query PRODUCT_INSIGHT_CATEGORY_MEMBERSHIP(${definitions.join(', ')}) {\n  ${fields.join('\n  ')}\n}`;
  const data = await query(membershipQuery, variables);

  const byId = new Map(tree.map((node) => [String(node.id), node]));
  const paths = candidates
    .filter((node, index) => data?.[`c${index}`]?.total_count > 0)
    .map((node) => {
      const chain = [];
      let current = node;
      while (current && current.urlPath) {
        chain.unshift(current);
        current = byId.get(String(current.parentId));
      }
      return {
        names: chain.map((item) => item.name),
        slugs: chain.map((item) => item.urlPath.split('/').pop()),
      };
    });
  return { paths: deepestPaths(paths), complete: true };
}

/**
 * Resolves the category hierarchy of one product (parent SKU for configurables).
 * In-flight requests are shared and successful results are cached per SKU in sessionStorage.
 * @param {string} sku
 * @returns {Promise<{ paths: { names: string[], slugs: string[] }[], complete: boolean }>}
 */
export function getProductCategories(sku) {
  const normalized = String(sku ?? '').trim();
  if (!normalized) return Promise.resolve({ paths: [], complete: true });
  const key = `${CACHE_PREFIX}:categories:${storeKey()}:${normalized.toLowerCase()}`;
  const cached = readCache(key);
  if (cached) return Promise.resolve(cached);
  if (inFlight.has(key)) return inFlight.get(key);

  const request = (async () => {
    const data = await query(PRODUCT_CATEGORIES_QUERY, { skus: [normalized] });
    const viewPaths = pathsFromProductView(data?.products?.[0]?.categories);
    const result = viewPaths.length
      ? { paths: viewPaths, complete: true }
      : await pathsFromMembership(normalized);
    writeCache(key, result);
    return result;
  })().finally(() => inFlight.delete(key));

  inFlight.set(key, request);
  return request;
}
