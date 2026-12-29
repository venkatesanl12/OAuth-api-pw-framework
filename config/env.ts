import dotenv from 'dotenv';
import type { AuthConfig } from '../types/auth.types';

dotenv.config();

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1']);
const DEFAULT_BASE_URL = 'http://127.0.0.1:4010';
const DEFAULT_TOKEN_URL = 'http://127.0.0.1:4010/oauth/token';
const DEFAULT_CLIENT_ID = 'learning-test-client';
const DEFAULT_CLIENT_SECRET = 'learning-test-secret';
const DEFAULT_SCOPE = 'employee.read employee.write payroll.read payroll.write';

export interface AppEnvConfig {
  baseURL: string;
  isLocal: boolean;
  auth: AuthConfig;
}

export function isLocalUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL in environment configuration: "${rawUrl}"`);
  }
  return LOCAL_HOSTNAMES.has(parsed.hostname);
}

export function loadEnvConfig(env: NodeJS.ProcessEnv = process.env): AppEnvConfig {
  const baseURL = (env.BASE_URL ?? '').trim() || DEFAULT_BASE_URL;
  const local = isLocalUrl(baseURL);

  if (!local) {
    const requiredKeys = ['TOKEN_URL', 'CLIENT_ID', 'CLIENT_SECRET', 'SCOPE'] as const;
    const missing = requiredKeys.filter((key) => !(env[key] ?? '').trim());

    if (missing.length > 0) {
      throw new Error(
        `Missing required environment variable(s) for non-local BASE_URL (${baseURL}): ${missing.join(', ')}. ` +
          'Define them in .env or your CI secret store.',
      );
    }
  }

  const tokenUrl = (env.TOKEN_URL ?? '').trim() || DEFAULT_TOKEN_URL;
  // Validate TOKEN_URL syntax upfront
  isLocalUrl(tokenUrl);

  return {
    baseURL,
    isLocal: local,
    auth: {
      tokenUrl,
      clientId: (env.CLIENT_ID ?? '').trim() || DEFAULT_CLIENT_ID,
      clientSecret: (env.CLIENT_SECRET ?? '').trim() || DEFAULT_CLIENT_SECRET,
      scope: (env.SCOPE ?? '').trim() || DEFAULT_SCOPE,
    },
  };
}

export const envConfig: AppEnvConfig = loadEnvConfig();
