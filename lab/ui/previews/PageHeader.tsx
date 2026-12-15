import { Button, PageHeader } from '@workers/react-ui';

/** The canonical use: the title, what the page answers, and its controls. */
export function Default() {
  return (
    <PageHeader
      title="CI"
      summary="Is CI keeping up, and where did the time go?"
      actions={
        <Button variant="outline" color="neutral" size="sm">
          Last 24 hours
        </Button>
      }
    />
  );
}

/** An identifier as the title, in mono. Long ones wrap rather than overflow. */
export function Identifier() {
  return (
    <PageHeader
      title="4bf92f3577b34da6a3ce929d0e0e4736"
      titleClassName="font-mono"
      summary="One request across 3 workers"
    />
  );
}
