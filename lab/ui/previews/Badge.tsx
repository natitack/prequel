import { Badge } from '@workers/react-ui';
import Check from 'lucide-react/dist/esm/icons/check.mjs';

// Deep per-icon import — never the `lucide-react` barrel (see lab/ui/README.md).
// Badge's colour names differ from Button's: `error` here, `danger` there.

/** The canonical use: a status label beside its subject. */
export function Default() {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-neutral-12">Coaching report</span>
      <Badge variant="solid" color="accent">
        Ready
      </Badge>
    </div>
  );
}

/** The primary variant axis: filled, bordered, and the leading-dot form. */
export function Variants() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge variant="solid" color="accent">
        Solid
      </Badge>
      <Badge variant="outline" color="accent">
        Outline
      </Badge>
      <Badge variant="dot" color="accent">
        Dot
      </Badge>
    </div>
  );
}

/** Semantic colours. One intent, one scale — the same scale in every component. */
export function Colors() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge variant="solid" color="accent">
        Accent
      </Badge>
      <Badge variant="solid" color="neutral">
        Neutral
      </Badge>
      <Badge variant="solid" color="draft">
        Draft
      </Badge>
      <Badge variant="solid" color="info">
        Info
      </Badge>
      <Badge variant="solid" color="warning">
        Warning
      </Badge>
      <Badge variant="solid" color="error">
        Error
      </Badge>
    </div>
  );
}

/** Sizes and an optional leading icon. */
export function SizesAndIcon() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Badge variant="solid" color="accent" size="sm">
        Small
      </Badge>
      <Badge variant="solid" color="accent" size="md">
        Medium
      </Badge>
      <Badge variant="outline" color="accent" icon={Check}>
        Verified
      </Badge>
    </div>
  );
}

/** A realistic status column, the way a list or table would use it. */
export function StatusColumn() {
  return (
    <div className="flex max-w-xs flex-col gap-2">
      {[
        { label: 'Morning run', status: 'Synced', color: 'accent' as const },
        { label: 'Trail run', status: 'Pending', color: 'warning' as const },
        { label: 'Cycle commute', status: 'Failed', color: 'error' as const },
      ].map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-12">{row.label}</span>
          <Badge variant="dot" color={row.color}>
            {row.status}
          </Badge>
        </div>
      ))}
    </div>
  );
}
