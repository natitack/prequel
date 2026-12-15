import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  PageContainer,
  PageSection,
  StatGrid,
} from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
};

/**
 * The template, and the only screen that ships with the lab: the sweep renders it on every run.
 * Its layout follows packages/react-ui/docs/COMPOSING.md; `lab/ui/screens` is a token-check scope.
 */
const DAYS = [
  { day: 'Mon', activity: 'Morning run', metric: '8.2', unit: 'km', pace: '5:12 /km' },
  { day: 'Wed', activity: 'Intervals', metric: '6.0', unit: 'km', pace: '4:38 /km' },
  { day: 'Sat', activity: 'Long run', metric: '18.4', unit: 'km', pace: '5:41 /km' },
];

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <p className="text-sm text-neutral-11">{label}</p>
        <p className="mt-1 flex items-baseline gap-1.5">
          <span className="text-2xl font-bold tabular-nums text-neutral-12">{value}</span>
          <span className="text-sm text-neutral-11">{unit}</span>
        </p>
      </CardContent>
    </Card>
  );
}

export function Default() {
  return (
    // Not `as="main"`: the stage is already a `<main>`, and a second one is invalid HTML.
    <PageContainer size="md">
      <PageSection size="md">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-heading text-neutral-12">This week</h1>
          <Badge variant="outline" color="accent">
            Synced
          </Badge>
          <div className="ml-auto">
            <Button variant="outline" color="neutral" size="sm">
              Export
            </Button>
          </div>
        </div>
      </PageSection>

      <PageSection size="md">
        <StatGrid>
          <Stat label="Distance" value="32.6" unit="km" />
          <Stat label="Moving time" value="3:04" unit="h:mm" />
          <Stat label="Avg pace" value="5:21" unit="/km" />
          <Stat label="Sessions" value="3" unit="runs" />
        </StatGrid>
      </PageSection>

      <PageSection size="md">
        <div className="grid gap-4">
          {DAYS.map((entry) => (
            <Card key={entry.day}>
              <CardHeader>
                {/* CardAction needs a flex row: wrap the title and the action together. */}
                <div className="flex items-center gap-3">
                  <h3 className="text-lg font-semibold text-neutral-12">{entry.activity}</h3>
                  <Badge variant="outline" color="neutral">
                    {entry.day}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-neutral-12">
                    {entry.metric}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {entry.unit} at {entry.pace}
                  </span>
                </div>
              </CardContent>
              <CardFooter>
                <div className="flex items-center justify-end gap-3">
                  <Button variant="outline" color="neutral" size="sm">
                    Split times
                  </Button>
                  <Button variant="solid" color="accent" size="sm">
                    View activity
                  </Button>
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      </PageSection>
    </PageContainer>
  );
}
