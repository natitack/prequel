/**
 * A listing a reader may buy, book or visit: a card that stretches its link to the item's page,
 * with an optional thumbnail, a price and comparison facts. One card at every width, since a table
 * cuts columns off on a phone.
 */
import { ExternalLink } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { visitedLinkClass } from './TextLink';
import { Thumbnail } from './Thumbnail';
import { safeHref } from '../markdown/inline';

export type ListingFact = string | number | boolean | null | undefined;

export interface Listing {
  title: string;
  /** Its page. Only an absolute http(s) link is followed; else the title is plain text. */
  href?: string;
  image?: string;
  price?: string;
  facts?: Readonly<Record<string, ListingFact>>;
}

export interface ListingsProps {
  items: readonly Listing[];
  facts?: readonly string[];
  label?: string;
  className?: string;
}

export const listingsVariants = cva(
  'flex min-w-0 flex-col divide-y divide-neutral-4 border-y border-neutral-4'
);

export const listingCardVariants = cva(
  // A focus ring on the card, not on the title: the card is what the link covers.
  'relative flex min-w-0 gap-2 py-2 sm:gap-3 sm:py-3 has-[a:focus-visible]:rounded-control has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary-8 has-[a:hover]:bg-surface-chrome'
);

function factText(value: ListingFact): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const text = String(value).trim();
  return text === '' ? null : text;
}

function factLabels(items: readonly Listing[]): string[] {
  const labels = new Set<string>();
  for (const item of items) for (const label of Object.keys(item.facts ?? {})) labels.add(label);
  return [...labels];
}

function hostOf(href: string): string {
  return new URL(href).hostname.replace(/^www\./, '');
}

function ListingCard({
  item,
  labels,
  thumbnails,
}: {
  item: Listing;
  labels: readonly string[];
  thumbnails: boolean;
}) {
  const href = item.href === undefined ? null : safeHref(item.href);
  const facts = labels.flatMap((label) => {
    const text = factText(item.facts?.[label]);
    return text === null ? [] : [{ label, text }];
  });
  return (
    <li className={listingCardVariants()}>
      {/* The title names the listing; the picture repeats it. */}
      {thumbnails && <Thumbnail src={item.image} className="size-12 shrink-0 sm:size-16" />}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* The title has the card's whole width: beside a range price it wraps to a dozen lines.
            It is not clamped, since clamping cost the end of every long specification. */}
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'min-w-0 font-medium text-neutral-12 underline-offset-2 [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline focus-visible:outline-none',
              visitedLinkClass
            )}
          >
            {item.title}
          </a>
        ) : (
          <span className="min-w-0 font-medium text-neutral-12 [overflow-wrap:anywhere]">
            {item.title}
          </span>
        )}
        {/* The price leads the line under the title, and cannot squeeze it. */}
        {(item.price !== undefined && item.price !== '') || href ? (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs text-neutral-11">
            {item.price !== undefined && item.price !== '' && (
              <span className="text-sm font-semibold tabular-nums text-neutral-12">
                {item.price}
              </span>
            )}
            {href && (
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate">{hostOf(href)}</span>
                <ExternalLink className="size-3 shrink-0" aria-hidden />
              </span>
            )}
          </span>
        ) : null}
        {facts.length > 0 && (
          <dl className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm tabular-nums">
            {facts.map(({ label, text }) => (
              <div key={label} className="flex min-w-0 gap-1.5">
                <dt className="shrink-0 text-neutral-11">{label}</dt>
                <dd className="min-w-0 text-neutral-12 [overflow-wrap:anywhere]">{text}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
}

export function Listings({ items, facts, label, className }: ListingsProps) {
  const labels = facts ?? factLabels(items);
  // A column with no picture keeps its square, so the titles still line up.
  const thumbnails = items.some((item) => item.image !== undefined && item.image !== '');
  return (
    <ul aria-label={label} className={cn(listingsVariants(), className)}>
      {items.map((item, index) => (
        // Listings have no ids, and a caller's list does not reorder: position is identity.
        // eslint-disable-next-line @eslint-react/no-array-index-key
        <ListingCard key={index} item={item} labels={labels} thumbnails={thumbnails} />
      ))}
    </ul>
  );
}
