import { Thumbnail } from '@workers/react-ui';
import FileText from 'lucide-react/dist/esm/icons/file-text.mjs';

const CHART =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 60'%3E%3Crect width='120' height='60' fill='%23dbeafe'/%3E%3Cpath d='M0 50 30 30 60 38 90 12 120 20' fill='none' stroke='%232563eb' stroke-width='3'/%3E%3C/svg%3E";

/** The frame takes the caller's size; `cover` crops to fill it. */
export function Default() {
  return <Thumbnail src={CHART} className="size-16" />;
}

/** `contain` for a chart or a page, whose edges carry meaning. */
export function Contain() {
  return <Thumbnail src={CHART} fit="contain" className="size-16" />;
}

/** No picture, or one that will not load, draws the fallback glyph. */
export function Fallback() {
  return (
    <div className="flex gap-2">
      <Thumbnail src={undefined} className="size-16" />
      <Thumbnail src="/missing.png" fallback={FileText} className="size-16" />
    </div>
  );
}

/** With `onClick` the whole frame is a button, named by `label`. */
export function Button() {
  return (
    <div className="grid w-64 grid-cols-3 gap-2">
      {[1, 2, 3].map((n) => (
        <Thumbnail
          key={n}
          src={CHART}
          fit="contain"
          onClick={() => {}}
          label={`Open chart ${n}`}
          className="aspect-square w-full"
        />
      ))}
    </div>
  );
}
