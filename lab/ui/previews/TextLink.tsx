import { TextLink } from '@workers/react-ui';

/** An underlined link in running text or beside a control. */
export function Default() {
  return <TextLink href="#model">Claude Sonnet</TextLink>;
}

/** Opening elsewhere says so in the accessible name, not with extra text. */
export function External() {
  return (
    <TextLink
      href="https://openrouter.ai/"
      target="_blank"
      rel="noreferrer"
      aria-label="Claude Sonnet on OpenRouter, in a new tab"
    >
      Claude Sonnet
    </TextLink>
  );
}

/**
 * A link the reader has been to turns `--link-visited`, the brand muted; the second
 * is forced to show it, since a browser colours only what it has seen clicked. A router's `Link`
 * takes `textLinkVariants()` and keeps its colour.
 */
export function Visited() {
  return (
    <div className="flex items-center gap-4">
      <TextLink href="#model">Claude Sonnet</TextLink>
      <TextLink href="#model" className="text-link-visited">
        Claude Sonnet, visited
      </TextLink>
    </div>
  );
}

/** In a tight row the link truncates rather than pushing its neighbours out. */
export function Truncated() {
  return (
    <div className="flex w-40 items-center gap-2 border border-border-structural p-2">
      <TextLink href="#model" className="shrink" title="A very long model name indeed">
        <span className="truncate">A very long model name indeed</span>
      </TextLink>
    </div>
  );
}
