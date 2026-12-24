import { createHash } from 'node:crypto';

/**
 * Production secrets have no fallback values. If one is missing, weak or already
 * published, the server refuses to start instead of running with a guessable one.
 */
export interface ServerConfig {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
  host: string;
  corsOrigin: string | false;
  logLevel: string;
}

export type ServerEnv = Record<string, string | undefined>;

export const MIN_JWT_SECRET_LENGTH = 32;

/** SHA-256 of values that were committed to this repository and must never be used again. */
const REVOKED_SHA256 = new Set([
  'be120ac5ba085c5f3acc6709e3e2e8a77e919c931f9038b417014199f5266645',
  'cd8955a05b77ca947abe0f1644520d0433571451c502a0f3008aa4045a80b9e3',
]);

const isRevoked = (value: string): boolean =>
  REVOKED_SHA256.has(createHash('sha256').update(value).digest('hex'));

const passwordOf = (databaseUrl: string): string | null => {
  try {
    return decodeURIComponent(new URL(databaseUrl).password);
  } catch {
    return null;
  }
};

export function loadServerConfig(env: ServerEnv): ServerConfig {
  const problems: string[] = [];

  const databaseUrl = env.DATABASE_URL?.trim() ?? '';
  if (!databaseUrl) {
    problems.push('DATABASE_URL is not set');
  } else {
    const password = passwordOf(databaseUrl);
    if (password === null) problems.push('DATABASE_URL is not a valid URL');
    else if (isRevoked(password)) problems.push('DATABASE_URL uses a revoked password; rotate it first');
  }

  const jwtSecret = env.JWT_SECRET?.trim() ?? '';
  if (!jwtSecret) problems.push('JWT_SECRET is not set');
  else if (isRevoked(jwtSecret)) problems.push('JWT_SECRET is a revoked value; generate a new one');
  else if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }

  const port = Number(env.PORT ?? '3100');
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT is not a valid port number');

  if (problems.length > 0) {
    throw new Error(`Server configuration refused:\n- ${problems.join('\n- ')}`);
  }

  return {
    databaseUrl,
    jwtSecret,
    port,
    // The public site reaches this service through the reverse proxy on the same host.
    host: env.HOST?.trim() || '127.0.0.1',
    // The bundled UI is same-origin, so cross-origin access is off unless it is named.
    corsOrigin: env.CORS_ORIGIN?.trim() || false,
    logLevel: env.LOG_LEVEL?.trim() || 'info',
  };
}
