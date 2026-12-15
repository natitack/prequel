export interface OpenApiSpecConfig {
  title: string;
  version: string;
  description?: string;
  specPath?: string;
}

export const DEFAULT_OPENAPI_CONFIG = {
  specVersion: '3.0.0',
  specPath: '/openapi.json',
} as const;

/** Any app with `openapi()` route registration, even after method chaining. */
interface OpenApiDocCapable {
  doc: (
    path: string,
    config: { openapi: string; info: { title: string; version: string; description?: string } }
  ) => void;
}

/** Serves the spec as JSON; `title`, `version` and `description` fill its info block. */
export function registerOpenApiSpec(app: OpenApiDocCapable, config: OpenApiSpecConfig): void {
  const specPath = config.specPath ?? DEFAULT_OPENAPI_CONFIG.specPath;

  app.doc(specPath, {
    openapi: DEFAULT_OPENAPI_CONFIG.specVersion,
    info: {
      title: config.title,
      version: config.version,
      ...(config.description && { description: config.description }),
    },
  });
}
