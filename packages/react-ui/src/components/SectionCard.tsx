/**
 * A titled section of a page: a `Card` whose header holds a heading, an optional line under it,
 * and an optional action at the trailing edge.
 */

import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Card, CardContent, CardHeader } from './Card';
import { InfoTip } from './InfoTip';
import { cn } from '../lib/cn';

export const sectionCardHeaderVariants = cva('flex items-start justify-between gap-3');

export const sectionCardTitleVariants = cva('text-base font-semibold text-neutral-12');

export interface SectionCardProps {
  title: string;
  description?: ReactNode;
  /**
   * The caveats behind an ⓘ by the title: how the figures are bucketed and what they exclude.
   */
  info?: ReactNode;
  action?: ReactNode;
  headingLevel?: 2 | 3 | 4;
  children: ReactNode;
  className?: string;
}

export function SectionCard({
  title,
  description,
  info,
  action,
  headingLevel = 2,
  children,
  className,
}: SectionCardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <Card className={className}>
      <CardHeader>
        <div className={cn(sectionCardHeaderVariants())}>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <Heading className={cn(sectionCardTitleVariants())}>{title}</Heading>
              {info !== undefined && (
                // The negative margin keeps the 44px target from growing the header.
                <InfoTip label={`About ${title}`} className="-my-3">
                  {info}
                </InfoTip>
              )}
            </div>
            {description !== undefined && (
              <p className="mt-0.5 text-sm text-neutral-11">{description}</p>
            )}
          </div>
          {action !== undefined && <div className="shrink-0">{action}</div>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
