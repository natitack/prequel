import type { ComponentType, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import type { SettingsLinkProps } from '@workers/react-ui/settings';

interface LooseLinkProps {
  to: string;
  params?: Record<string, string>;
  className: string;
  'aria-current'?: 'page';
  children: ReactNode;
}

// `Link` accepts only the paths of the app's registered router, which this package cannot name.
const LooseLink = Link as unknown as ComponentType<LooseLinkProps>;

/** A settings-area link at `basePath`; its sub-pages are `${basePath}/$section`. */
export function createSettingsLink(basePath: string): ComponentType<SettingsLinkProps> {
  const sectionPath = `${basePath}/$section`;
  function SettingsLink({ section, children, ...rest }: SettingsLinkProps) {
    return section === null ? (
      <LooseLink to={basePath} {...rest}>
        {children}
      </LooseLink>
    ) : (
      <LooseLink to={sectionPath} params={{ section }} {...rest}>
        {children}
      </LooseLink>
    );
  }
  return SettingsLink;
}
