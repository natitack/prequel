import { Listings, type Listing } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  minHeight: 760,
};

// Things to buy, book or visit, one card each: a link to its page, an optional
// thumbnail, a price, and any facts the caller compares them by. `facts` picks
// the labels and their order; without it, every label the items carry shows.

/** A stand-in photo: a tinted square, so the lab loads nothing remote. */
function swatch(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="hsl(${hue} 30% 70%)"/><rect x="1" y="1.4" width="2" height="1.2" rx=".2" fill="hsl(${hue} 20% 30%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const MINI_PCS: Listing[] = [
  {
    title: 'Lenovo ThinkCentre M75q Gen 2 Tiny, Ryzen 5 PRO 5650GE, 16 GB, 256 GB SSD',
    href: 'https://www.ebay.com/itm/1',
    image: swatch(220),
    price: '$259.99',
    facts: { Seller: 'munimetal', Format: 'Buy It Now / Offer', Why: 'Refurbished, 156 sold' },
  },
  {
    title: 'Lenovo M75q Gen 2 Tiny, Ryzen 7 PRO 5750GE',
    href: 'https://www.ebay.com/itm/2',
    image: swatch(30),
    price: '$279.99',
    facts: { Seller: 'munimetal', Format: 'Offer', Why: 'Free 2-day shipping' },
  },
  {
    title: 'ThinkCentre M75q-2 5750GE, no drive',
    href: 'https://www.ebay.com/itm/3',
    price: '$249.99',
    facts: { Seller: 'cmlbrunet', Format: 'Offer', Why: '15 sold, returns accepted' },
  },
  {
    title: 'Lenovo M75q Gen 2 (5750GE)',
    href: 'https://www.ebay.com/itm/4',
    image: swatch(140),
    price: '$299.99',
    facts: { Seller: 'primetimebuys', Format: 'Buy It Now', Why: 'Marked down from $599.99' },
  },
];

/** The canonical use: listings with photos, a price, and facts to compare. */
export function Default() {
  return <Listings label="Mini PCs on eBay" items={MINI_PCS} />;
}

/** Without photos there is no thumbnail column; the cards start at the title. */
export function TextOnly() {
  return (
    <Listings
      label="Small bags of urea"
      facts={['Size', 'Per lb N']}
      items={[
        {
          title: 'Urea (NH₂)₂CO, fine prill 46-0-0',
          href: 'https://www.amazon.com/dp/1',
          price: '~$9.99',
          facts: { Size: '1 lb', 'Per lb N': '~$0.22' },
        },
        {
          title: 'The Dirty Librarian Urea',
          href: 'https://www.amazon.com/dp/2',
          price: '~$12.99–19',
          facts: { Size: '5 lb', 'Per lb N': '~$0.06–0.08' },
        },
        {
          title: 'Urea 46-0-0, 5 lb',
          href: 'https://www.ebay.com/itm/5',
          price: '~$29.99',
          facts: { Size: '5 lb', 'Per lb N': '~$0.13' },
        },
        {
          title: 'Walmart (online)',
          price: '~$15–20',
          facts: { Size: '5 lb', 'Per lb N': '~$0.07–0.09' },
        },
      ]}
    />
  );
}

/** A listing with no link reads as text; one with nothing but a title is still a card. */
export function Sparse() {
  return (
    <Listings
      items={[
        { title: 'A listing with only its title' },
        { title: 'Linked, no price', href: 'https://example.com/item' },
        { title: 'A broken photo falls back to the square', image: 'data:,', price: '$5' },
      ]}
    />
  );
}

/** Eight cards with real marketplace titles: the list a reader actually scans,
 *  and what the card's height is judged on. */
export function Dense() {
  const sellers = ['munimetal', 'cmlbrunet', 'primetimebuys', 'techsalvage'];
  const items: Listing[] = Array.from({ length: 8 }, (_, i) => ({
    title: [
      'Lenovo ThinkCentre M75q Gen 2 Tiny Desktop, AMD Ryzen 7 PRO 5750GE, 16 GB DDR4, 256 GB NVMe SSD, Windows 11 Pro',
      'HP EliteDesk 800 G6 Mini PC i5-10500T 16GB RAM 512GB SSD WiFi BT Win11 Pro — Refurbished Grade A',
      'Dell OptiPlex 7090 Micro Form Factor, Core i7-10700T, 32 GB, 1 TB SSD',
      'Beelink SER5 MAX Mini PC, Ryzen 7 5800H, 32GB DDR4 500GB NVMe',
    ][i % 4],
    href: `https://www.ebay.com/itm/${i + 1}`,
    image: i % 3 === 2 ? undefined : swatch(200 + i * 22),
    price: ['$259.99', '$189.00', '$1,299.99–$1,499.99', '$349.95'][i % 4],
    facts: {
      Seller: sellers[i % 4],
      Format: i % 2 === 0 ? 'Buy It Now / Offer' : 'Auction',
      Why: i % 2 === 0 ? 'Refurbished, 156 sold' : 'Free returns within 30 days',
    },
  }));
  return <Listings label="Mini PCs on eBay" facts={['Seller', 'Format', 'Why']} items={items} />;
}

/** The two things that stretch a card: a title with nowhere to break, and a
 *  price that is a range rather than a number. */
export function LongTitles() {
  return (
    <Listings
      label="Hard cases"
      facts={['Seller']}
      items={[
        {
          title:
            'Lenovo ThinkCentre M75q Gen 2 Tiny Desktop Computer AMD Ryzen 7 PRO 5750GE 16GB DDR4 256GB NVMe SSD Windows 11 Professional Wi-Fi 6 Bluetooth 5.2',
          href: 'https://www.ebay.com/itm/1',
          image: swatch(220),
          price: '$259.99',
          facts: { Seller: 'munimetal' },
        },
        {
          title: 'MODEL-M75Q-GEN2-5750GE-16GB-256GB-W11P-REFURBISHED-GRADE-A-WARRANTY',
          href: 'https://www.ebay.com/itm/2',
          image: swatch(30),
          price: '$1,299.99–$1,499.99',
          facts: { Seller: 'a-seller-with-a-rather-long-account-name' },
        },
      ]}
    />
  );
}

/** The shortest card there is: a title, a price and a host. */
export function Minimal() {
  return (
    <Listings
      label="Minimal"
      items={[
        { title: 'Urea 46-0-0, 5 lb', href: 'https://www.ebay.com/itm/5', price: '$29.99' },
        { title: 'Urea 46-0-0, 1 lb', href: 'https://www.amazon.com/dp/1', price: '$9.99' },
        { title: 'Urea 46-0-0, 50 lb', href: 'https://www.walmart.com/ip/3', price: '$41.00' },
      ]}
    />
  );
}
