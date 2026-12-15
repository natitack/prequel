/**
 * Types for the plain-JS lucide geometry loader.
 *
 * A `.d.mts` beside the `.mjs` rather than converting it to TypeScript: it is
 * imported by `gen-app-icons.mjs`, which runs under plain `node` with no
 * compiler, AND by a vitest test that wants types. This is the only shape that
 * serves both — same call as `scripts/gen/route-fixture.d.mts`.
 */

/** Mirrors `IconPathNode` in packages/product-manifest/src/icons/types.ts. */
export type IconPathNode = readonly [tag: string, attrs: Readonly<Record<string, string>>];

/** `HeartPulse` -> `heart-pulse`. */
export declare function lucideFileName(pascalName: string): string;

/** Every icon name lucide ships, in kebab-case. */
export declare function listIconNames(): string[];

/** Resolve a PascalCase lucide name to its geometry; throws with near-miss hints. */
export declare function loadIconNode(pascalName: string): Promise<IconPathNode[]>;
