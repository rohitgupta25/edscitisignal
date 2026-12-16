import { createOptimizedPicture } from '../../scripts/aem.js';

function extractPromoHeading(promoCell) {
  if (!promoCell) return '';
  const clone = promoCell.cloneNode(true);
  clone.querySelector('a')?.remove();
  return clone.textContent.trim();
}

function parseNavItemRow(row) {
  const [labelCell, subLinksCell, promoImgCell, promoCell] = row.children;

  const labelLink = labelCell?.querySelector('a');
  const label = labelCell?.textContent.trim() ?? '';
  const labelHref = labelLink ? labelLink.href : null;

  const subLinks = subLinksCell ? [...subLinksCell.querySelectorAll('a')] : [];

  const promoImg = promoImgCell?.querySelector('img') ?? null;

  const promoCta = promoCell?.querySelector('a') ?? null;
  const promoHeading = extractPromoHeading(promoCell);

  return {
    label, labelHref, subLinks, promoImg, promoHeading, promoCta,
  };
}

export function parseRows(block) {
  return {
    navItems: [...block.children].map((row) => parseNavItemRow(row)),
  };
}

function buildPromoCard({ promoImg, promoHeading, promoCta }) {
  const card = document.createElement('div');
  card.className = 'site-header-promo-card';

  if (promoImg) {
    const picture = createOptimizedPicture(promoImg.src, promoImg.alt, false, [{ width: '750' }]);
    card.append(picture);
  }

  const content = document.createElement('div');
  content.className = 'site-header-promo-content';
  if (promoHeading) {
    const heading = document.createElement('p');
    heading.className = 'site-header-promo-heading';
    heading.textContent = promoHeading;
    content.append(heading);
  }
  if (promoCta) content.append(promoCta);
  card.append(content);

  return card;
}

function buildPrimaryItem(navItem) {
  const li = document.createElement('li');
  li.className = 'site-header-primary-item';

  const hasDropdown = navItem.subLinks.length > 0;
  if (hasDropdown) li.classList.add('has-dropdown');

  const trigger = document.createElement(navItem.labelHref && !hasDropdown ? 'a' : 'button');
  trigger.className = 'site-header-primary-link';
  trigger.textContent = navItem.label;
  if (trigger.tagName === 'A') {
    trigger.href = navItem.labelHref;
  } else {
    trigger.type = 'button';
    if (hasDropdown) {
      trigger.setAttribute('aria-haspopup', 'true');
      trigger.setAttribute('aria-expanded', 'false');
    }
  }
  li.append(trigger);

  if (hasDropdown) {
    const dropdown = document.createElement('div');
    dropdown.className = 'site-header-dropdown';
    dropdown.hidden = true;

    const subList = document.createElement('ul');
    subList.className = 'site-header-sublinks';
    navItem.subLinks.forEach((a) => {
      const subLi = document.createElement('li');
      subLi.append(a);
      subList.append(subLi);
    });
    dropdown.append(subList);

    if (navItem.promoImg || navItem.promoHeading || navItem.promoCta) {
      dropdown.append(buildPromoCard(navItem));
    }

    li.append(dropdown);
  }

  return li;
}

const isDesktop = window.matchMedia('(min-width: 992px)');

function closeDropdown(item) {
  const trigger = item.querySelector('.site-header-primary-link');
  const dropdown = item.querySelector('.site-header-dropdown');
  if (trigger.tagName === 'BUTTON') trigger.setAttribute('aria-expanded', 'false');
  if (dropdown) dropdown.hidden = true;
  item.classList.remove('is-open');
}

function openDropdown(nav, item) {
  nav.querySelectorAll('.site-header-primary-item.has-dropdown').forEach((other) => {
    if (other !== item) closeDropdown(other);
  });
  const trigger = item.querySelector('.site-header-primary-link');
  const dropdown = item.querySelector('.site-header-dropdown');
  trigger.setAttribute('aria-expanded', 'true');
  dropdown.hidden = false;
  item.classList.add('is-open');
}

function wireDropdowns(nav) {
  const items = [...nav.querySelectorAll('.site-header-primary-item.has-dropdown')];

  items.forEach((item) => {
    const trigger = item.querySelector('.site-header-primary-link');

    trigger.addEventListener('click', () => {
      const isOpen = item.classList.contains('is-open');
      if (isOpen) {
        closeDropdown(item);
      } else {
        openDropdown(nav, item);
      }
    });

    item.addEventListener('mouseenter', () => {
      if (isDesktop.matches) openDropdown(nav, item);
    });

    item.addEventListener('mouseleave', () => {
      if (isDesktop.matches) closeDropdown(item);
    });
  });

  nav.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openItem = items.find((item) => item.classList.contains('is-open'));
      if (openItem) {
        closeDropdown(openItem);
        openItem.querySelector('.site-header-primary-link').focus();
      }
    }
  });

  nav.addEventListener('focusout', (e) => {
    if (!nav.contains(e.relatedTarget)) {
      items.forEach((item) => closeDropdown(item));
    }
  });
}

function wireMobileToggle(block, nav) {
  const toggle = nav.querySelector('.site-header-toggle');

  toggle.addEventListener('click', () => {
    const isOpen = block.classList.toggle('site-header-mobile-open');
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  });

  isDesktop.addEventListener('change', () => {
    block.classList.remove('site-header-mobile-open');
    toggle.setAttribute('aria-expanded', 'false');
    nav.querySelectorAll('.site-header-primary-item.has-dropdown').forEach((item) => {
      closeDropdown(item);
    });
  });
}

export default function decorate(block) {
  const data = parseRows(block);
  block.textContent = '';

  const nav = document.createElement('nav');
  nav.className = 'site-header-nav';
  nav.setAttribute('aria-label', 'Main');

  const bar = document.createElement('div');
  bar.className = 'site-header-main-bar';

  const primaryList = document.createElement('ul');
  primaryList.className = 'site-header-primary-list';
  data.navItems
    .filter((item) => item.label.trim() || item.subLinks.length > 0)
    .forEach((item) => primaryList.append(buildPrimaryItem(item)));
  bar.append(primaryList);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'site-header-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Open menu');
  bar.append(toggle);

  nav.append(bar);
  wireDropdowns(nav);
  wireMobileToggle(block, nav);
  block.append(nav);
}
