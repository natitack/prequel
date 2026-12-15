/**
 * Where something sits, each step above it a button. Steps past `maxItems` fold into a menu at the
 * middle, so the top and the place itself stay in reach on a narrow screen.
 */

import { ChevronRight, Ellipsis } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { IconButton } from './IconButton';
import { Menu } from './Menu';
import { cn } from '../lib/cn';

export const breadcrumbsVariants = cva(
  'flex min-w-0 flex-1 items-center gap-0.5 font-sans text-sm text-neutral-11'
);

// 44px for touch, as every control in a row a thumb reaches for.
export const breadcrumbStepVariants = cva([
  'inline-flex min-h-11 max-w-40 min-w-11 items-center justify-center rounded-control px-1.5 md:min-h-8 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  'truncate transition-colors hover:bg-surface-control hover:text-neutral-12',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8',
]);

export interface BreadcrumbItem {
  id: string;
  label: string;
}

export interface BreadcrumbsProps {
  /** From the top down to where this is, which is drawn as text. */
  items: readonly BreadcrumbItem[];
  onSelect: (id: string) => void;
  /** The steps drawn before the rest fold away. At least three. */
  maxItems?: number;
  label?: string;
  className?: string;
}

function Separator() {
  return <ChevronRight aria-hidden className="size-3.5 shrink-0 text-neutral-8" />;
}

export function Breadcrumbs({
  items,
  onSelect,
  maxItems = 3,
  label = 'Breadcrumb',
  className,
}: BreadcrumbsProps) {
  const fits = items.length <= Math.max(maxItems, 3);
  const first = fits ? [] : items.slice(0, 1);
  const folded = fits ? [] : items.slice(1, -1);
  const rest = fits ? items : items.slice(-1);
  const step = (item: BreadcrumbItem, last: boolean) =>
    last ? (
      <span
        aria-current="page"
        className="min-w-0 truncate px-1.5 font-medium text-neutral-12"
        title={item.label}
      >
        {item.label}
      </span>
    ) : (
      <button
        type="button"
        title={item.label}
        onClick={() => onSelect(item.id)}
        className={breadcrumbStepVariants()}
      >
        <span className="truncate">{item.label}</span>
      </button>
    );
  return (
    <nav aria-label={label} className={cn('min-w-0 flex-1', className)}>
      <ol className={breadcrumbsVariants()}>
        {first.map((item) => (
          <li key={item.id} className="flex min-w-0 shrink-0 items-center gap-0.5">
            {step(item, false)}
            <Separator />
          </li>
        ))}
        {folded.length > 0 && (
          <li className="flex shrink-0 items-center gap-0.5">
            <Menu>
              <Menu.Trigger>
                <IconButton
                  variant="ghost"
                  color="neutral"
                  size="sm"
                  icon={Ellipsis}
                  label={`${folded.length} more`}
                />
              </Menu.Trigger>
              <Menu.Content>
                {folded.map((item) => (
                  <Menu.Item key={item.id} onClick={() => onSelect(item.id)}>
                    {item.label}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu>
            <Separator />
          </li>
        )}
        {rest.map((item, index) => (
          <li key={item.id} className="flex min-w-0 items-center gap-0.5">
            {step(item, index === rest.length - 1)}
            {index < rest.length - 1 && <Separator />}
          </li>
        ))}
      </ol>
    </nav>
  );
}
