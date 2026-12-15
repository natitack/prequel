import { useState } from 'react';
import { SearchField } from '@workers/react-ui';

/** Empty: the glyph inside the field, the label as its placeholder. */
export function Default() {
  const [query, setQuery] = useState('');
  return (
    <div className="w-full max-w-xs">
      <SearchField label="Filter conversations" value={query} onValueChange={setQuery} />
    </div>
  );
}

/** With text: the clear button appears, and Escape does the same. */
export function Filled() {
  const [query, setQuery] = useState('sourdough');
  return (
    <div className="w-full max-w-xs">
      <SearchField label="Filter conversations" value={query} onValueChange={setQuery} />
    </div>
  );
}

/** Disabled: dimmed, and no clear button however much it holds. */
export function Disabled() {
  return (
    <div className="w-full max-w-xs">
      <SearchField label="Search zones" value="Europe" onValueChange={() => {}} disabled />
    </div>
  );
}
