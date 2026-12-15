import { Skeleton, Card, CardContent, CardHeader } from '@workers/react-ui';

/** The canonical use: bars standing in for text that has not arrived. */
export function Default() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  );
}

/** The three radius tiers — a skeleton takes the tier of what it stands in for. */
export function RadiusTiers() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skeleton radius="full" className="h-10 w-10" />
        <span className="text-xs text-neutral-11">
          <code>full</code> — avatar, status dot
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-24" />
        <span className="text-xs text-neutral-11">
          <code>control</code> — button, input, text bar (default)
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Skeleton radius="surface" className="h-16 w-24" />
        <span className="text-xs text-neutral-11">
          <code>surface</code> — card, panel, chart figure
        </span>
      </div>
    </div>
  );
}

/**
 * The case a skeleton exists to pass: its geometry matches the loaded card's,
 * so nothing jumps when the data lands.
 */
export function CardPlaceholder() {
  return (
    <div className="grid w-full gap-4 sm:grid-cols-2">
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-28" />
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-4 w-36" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <h3 className="text-sm font-medium text-neutral-12">Morning run</h3>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <span className="text-3xl font-bold tabular-nums text-neutral-12">8.2</span>
            <span className="text-sm text-neutral-11">km at 5:12 /km</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
