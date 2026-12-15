/**
 * The one place that sets a collapse glyph's look: an `IconButton` with `aria-expanded`
 * and `aria-controls` while the pane is shown; `rtl:-scale-x-100` mirrors the glyph for RTL.
 */
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { IconButton, type IconButtonSize } from './IconButton';
import type { PaneSide } from './PaneHeader';

export interface PaneToggleProps {
  side: PaneSide;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /**
   * Named into the control: "Hide conversations" while shown, "Show conversations" while not.
   */
  paneLabel: string;
  controls?: string;
  size?: IconButtonSize;
  disabled?: boolean;
  className?: string;
}

/**
 * The glyph is an element so the mirror class rides on its `<svg>`, not built in a render.
 * A `const Glyph = pick(...)` in a render reads as a component to `react-hooks/static-components`.
 */
export function paneGlyph(side: PaneSide, expanded: boolean): ReactNode {
  const Glyph = expanded ? paneCollapseIcon(side) : paneExpandIcon(side);
  return <Glyph className="h-5 w-5 rtl:-scale-x-100" aria-hidden="true" />;
}

export function paneCollapseIcon(side: PaneSide): LucideIcon {
  return side === 'start' ? PanelLeftClose : PanelRightClose;
}

export function paneExpandIcon(side: PaneSide): LucideIcon {
  return side === 'start' ? PanelLeftOpen : PanelRightOpen;
}

export function PaneToggle({
  side,
  expanded,
  onExpandedChange,
  paneLabel,
  controls,
  size = 'sm',
  disabled,
  className,
}: PaneToggleProps) {
  return (
    <IconButton
      variant="ghost"
      color="neutral"
      size={size}
      label={`${expanded ? 'Hide' : 'Show'} ${paneLabel.toLowerCase()}`}
      icon={paneGlyph(side, expanded)}
      aria-expanded={expanded}
      aria-controls={controls}
      data-pane-toggle={side}
      disabled={disabled}
      onClick={() => onExpandedChange(!expanded)}
      className={className}
    />
  );
}
