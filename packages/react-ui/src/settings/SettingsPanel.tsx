// A group of settings: a subtle card with an optional heading, an action and divided rows.
// `tone="destructive"` takes the destructive scale on the edge and icon, so harm reads first.

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Card, CardContent, CardHeader } from '../components/Card';
import { cn } from '../lib/cn';

export const settingsPanelHeaderVariants = cva('flex items-center justify-between gap-3');

// One size with or without an icon, so a tile never promotes the title to the `<h2>` size.
export const settingsPanelTitleVariants = cva('text-base font-semibold text-neutral-12');

// Edges are structural borders, on step 6 of the scale the tone names.
export const settingsPanelVariants = cva('', {
  variants: {
    tone: {
      default: '',
      destructive: 'border-destructive-6',
    },
  },
  defaultVariants: { tone: 'default' },
});

export const settingsPanelBodyVariants = cva('', {
  variants: {
    divided: {
      true: 'divide-y divide-border-structural',
      false: '',
    },
  },
  defaultVariants: { divided: true },
});

type SettingsPanelTone = NonNullable<VariantProps<typeof settingsPanelVariants>['tone']>;

export interface SettingsPanelProps {
  title?: string;
  description?: ReactNode;
  /** The title's level in the page outline. Default 3, under a section's `<h2>`. */
  headingLevel?: 3 | 4;
  action?: ReactNode;
  icon?: LucideIcon;
  tone?: SettingsPanelTone;
  divided?: boolean;
  children: ReactNode;
  className?: string;
}

export function SettingsPanel({
  title,
  description,
  headingLevel = 3,
  action,
  icon,
  tone = 'default',
  divided = true,
  children,
  className,
}: SettingsPanelProps) {
  const Heading = `h${headingLevel}` as const;
  const hasHeader =
    title !== undefined || description !== undefined || action !== undefined || icon !== undefined;
  return (
    <Card variant="subtle" className={cn(settingsPanelVariants({ tone }), className)}>
      {hasHeader && (
        <CardHeader icon={icon} iconColor={tone === 'destructive' ? 'error' : 'accent'}>
          <div className={cn(settingsPanelHeaderVariants())}>
            <div className="min-w-0">
              {title !== undefined && (
                <Heading className={cn(settingsPanelTitleVariants())}>{title}</Heading>
              )}
              {description !== undefined && (
                <p className={cn('text-sm text-neutral-11', title !== undefined && 'mt-0.5')}>
                  {description}
                </p>
              )}
            </div>
            {action !== undefined && <div className="shrink-0">{action}</div>}
          </div>
        </CardHeader>
      )}
      <CardContent className={cn(settingsPanelBodyVariants({ divided }))}>{children}</CardContent>
    </Card>
  );
}

export type { SettingsPanelTone };
