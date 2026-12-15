/**
 * Class strings of react-ui's own elements, in document order. Icons are left out because
 * their `<svg>` markup changes with a dependency, and that would move a snapshot.
 */
export function ownClasses(root: Element): string[] {
  return [root, ...root.querySelectorAll('*')]
    .filter((el) => el instanceof HTMLElement)
    .map((el) => el.className);
}
