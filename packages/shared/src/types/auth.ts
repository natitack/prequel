export interface ServiceAuthEnv {
  /** Shared secret for gateway token validation (constant-time compare) */
  GATEWAY_SECRET: string;
  WORKER_ID: string;
  /** Ed25519 pkcs8 base64url, absent until deployed; the public half keyed by worker id. */
  IDENTITY_PRIVATE_KEY?: string;
  IDENTITY_PUBLIC_KEYS?: string;
}

/** Propagated through the chain in the `X-User-Context` header. */
export interface UserContext {
  userId: string;
  email: string;
  /** User permissions. Empty for every session: no product grants any. */
  permissions: string[];
  authenticatedAt: string;
}

export interface GatewayAuthInfo {
  workerId: string;
  timestamp: string;
  userContext?: UserContext;
}
