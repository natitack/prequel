/** The host contract: `className` merges with the own classes, and other props reach the host. */
import { createRef, type ReactElement, type Ref } from 'react';
import { it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

export interface HostProps<E extends HTMLElement> {
  className?: string;
  'data-testid': string;
  title?: string;
  ref?: Ref<E>;
}

export interface HostContract<E extends HTMLElement> {
  /** The component with `props` spread onto it, and whatever else it needs to render. */
  render: (props: HostProps<E>) => ReactElement;
  /** The element the props must reach; by default the one carrying `data-testid="host"`. */
  host?: () => HTMLElement;
  /** The host's element class, to check a ref reaches it; left out for no ref. */
  ref?: abstract new () => E;
}

export function itForwardsHostProps<E extends HTMLElement>({
  render: ui,
  host = () => screen.getByTestId('host'),
  ref,
}: HostContract<E>): void {
  it('merges className with its own classes and passes other props to its host', () => {
    const plain = render(ui({ 'data-testid': 'host' }));
    const own = [...host().classList];
    plain.unmount();

    render(ui({ className: 'conformance-class', 'data-testid': 'host', title: 'Conformance' }));
    expect([...host().classList].sort()).toEqual([...own, 'conformance-class'].sort());
    expect(host()).toHaveAttribute('title', 'Conformance');
  });

  if (ref) {
    it('forwards a ref to its host element', () => {
      const hostRef = createRef<E>();
      render(ui({ 'data-testid': 'host', ref: hostRef }));
      expect(hostRef.current).toBeInstanceOf(ref);
      expect(hostRef.current).toBe(host());
    });
  }
}
