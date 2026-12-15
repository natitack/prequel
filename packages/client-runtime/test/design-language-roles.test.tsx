import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { PasskeyManager, SignIn } from '../src/auth-ui/index.js';
import type { PasskeyClient, PasskeyRecord, SignInClient } from '../src/auth-ui/index.js';

/**
 * The design-language sweep of `auth-ui/` rests on `bg-surface-chrome` = `bg-neutral-2`, one paint.
 * `tokens.css` is read because a DOM cascade proves the alias in light mode only.
 */
const TOKENS_CSS = path.join(import.meta.dirname, '../../react-ui/src/styles/tokens.css');
const tokensCss = readFileSync(TOKENS_CSS, 'utf8');

/** Derived with the regex of `deriveNeutralRoleMap()`, so a repointed role cannot go stale. */
const ROLE_TO_STEP = new Map(
  [...tokensCss.matchAll(/^\s*--(surface-[a-z]+|border-[a-z]+):\s*var\(--neutral-(\d+)\)/gm)].map(
    ([, role, step]) => [role, Number(step)]
  )
);

const SWAPS = [
  {
    role: 'border-structural',
    step: 6,
    utility: 'border-border-structural',
    prefixes: ['border', 'divide', 'ring'],
  },
  { role: 'surface-chrome', step: 2, utility: 'bg-surface-chrome', prefixes: ['bg', 'text'] },
  { role: 'surface-control', step: 3, utility: 'bg-surface-control', prefixes: ['bg', 'text'] },
] as const;

const LAPTOP: PasskeyRecord = { id: 'pk-1', name: 'Laptop', createdAt: '2026-01-01T00:00:00.000Z' };

/** The passkey manager once its list has loaded: the empty state, or a row per passkey. */
async function renderManager(passkeys: PasskeyRecord[]) {
  const auth = {
    passkey: {
      listUserPasskeys: vi.fn().mockResolvedValue({ data: passkeys }),
      addPasskey: vi.fn(),
      updatePasskey: vi.fn(),
      deletePasskey: vi.fn(),
    },
  };
  const view = render(<PasskeyManager auth={auth as unknown as PasskeyClient} isAuthenticated />);
  await screen.findAllByText(passkeys[0]?.name ?? 'No passkeys registered');
  return view;
}

function renderSignIn() {
  const auth = { signIn: { passkey: vi.fn(), magicLink: vi.fn() } };
  return render(
    <SignIn
      auth={auth as unknown as SignInClient}
      config={{ realm: 'notes', productName: 'Notes', methods: ['passkey', 'magic-link'] }}
    />
  );
}

const classesOf = (element: Element | null | undefined): string[] =>
  (element?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

beforeEach(() => {
  // `SignIn` asks the gateway for its config even when given one, and copes with a refusal.
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no network in tests')));
});
afterEach(() => vi.unstubAllGlobals());

describe('design-language roles that auth-ui depends on', () => {
  it('parses the role map out of the real tokens.css', () => {
    expect(ROLE_TO_STEP.size, `no surface/border roles parsed from ${TOKENS_CSS}`).toBeGreaterThan(
      0
    );
  });

  it.each(SWAPS)('$utility resolves to the neutral-$step it replaced', ({ role, step }) => {
    expect(ROLE_TO_STEP.get(role), `--${role} should be declared as var(--neutral-${step})`).toBe(
      step
    );
  });

  it.each(SWAPS)('--$role is declared exactly once, so no mode can repoint it', ({ role }) => {
    // Mode-independent by construction: the role is a static `var(--neutral-N)` reference.
    // A second declaration, in a .dark or [data-theme] block, would give one mode another value.
    const declarations = tokensCss.match(new RegExp(`^\\s*--${role}:`, 'gm')) ?? [];
    expect(declarations, `--${role} is declared ${declarations.length} times`).toHaveLength(1);
  });

  it.each(SWAPS)('$utility is generated — --color-$role is in @theme', ({ role }) => {
    expect(tokensCss).toMatch(new RegExp(`^\\s*--color-${role}:`, 'm'));
  });
});

describe('auth-ui painted through the roles', () => {
  it('paints an empty passkey list as chrome, its key on a control tile', async () => {
    await renderManager([]);
    const empty = screen.getByText('No passkeys registered').closest('[role="status"]');

    expect(classesOf(empty)).toEqual(
      expect.arrayContaining(['bg-surface-chrome', 'border-border-structural'])
    );
    expect(classesOf(empty?.firstElementChild)).toContain('bg-surface-control');
  });

  it('paints a passkey row as chrome, and rules the register section off', async () => {
    await renderManager([LAPTOP]);

    expect(classesOf(screen.getByRole('listitem'))).toEqual(
      expect.arrayContaining(['bg-surface-chrome', 'border-border-structural'])
    );
    expect(classesOf(screen.getByText('Register a new passkey').parentElement)).toContain(
      'border-border-structural'
    );
  });

  it.each(SWAPS)(
    'names neutral-$step through $utility, never outright, in what auth-ui renders',
    async ({ step, utility, prefixes }) => {
      // Catches a partial sweep: a swapped step back on a governed prefix means it is unfinished.
      const raw = new RegExp(`^(?:[a-z-]+:)*(?:${prefixes.join('|')})-neutral-${step}$`);
      const views = [await renderManager([]), await renderManager([LAPTOP]), renderSignIn()];
      const tokens = views.flatMap(({ container }) =>
        [...container.querySelectorAll('[class]')].flatMap((element) => classesOf(element))
      );

      expect(tokens.filter((token) => raw.test(token))).toEqual([]);
      expect(tokens.filter((token) => token.endsWith(utility)).length).toBeGreaterThan(0);
    }
  );
});
