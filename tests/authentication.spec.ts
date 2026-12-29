import { AuthAPI } from '../api/auth.api';
import { loadEnvConfig } from '../config/env';
import { test, expect } from '../fixtures/api.fixture';
import { tokenResponseSchema } from '../schemas/auth.schema';
import { errorResponseSchema } from '../schemas/common.schema';
import { employeeSchema } from '../schemas/employee.schema';
import { assertMatchesSchema } from '../utils/schema-validator';

test.describe('Authentication — positive and negative flows', () => {
  test('TokenManager obtains and reuses an access token', async ({ tokenManager }) => {
    const firstToken = await tokenManager.getAccessToken();
    const secondToken = await tokenManager.getAccessToken();

    expect(firstToken).toBeTruthy();
    expect(secondToken).toBe(firstToken);
  });

  test('TokenManager fetches a token again after invalidation', async ({ tokenManager }) => {
    const firstToken = await tokenManager.getAccessToken();
    tokenManager.invalidateToken();
    const refreshedToken = await tokenManager.getAccessToken();

    expect(refreshedToken).toBeTruthy();
    expect(refreshedToken).toBe(firstToken);
  });

  test('AuthAPI throws on invalid client credentials', async ({ request }) => {
    const invalidAuthAPI = new AuthAPI(request, {
      tokenUrl: '/oauth/token',
      clientId: 'learning-test-client',
      clientSecret: 'wrong-secret',
      scope: 'employee.read',
    });

    await expect(invalidAuthAPI.requestAccessToken()).rejects.toThrow(
      /Token request failed: HTTP 401/,
    );
  });

  test('token endpoint rejects unsupported grant_type', async ({ request }) => {
    const response = await request.post('/oauth/token', {
      form: {
        grant_type: 'password',
        client_id: 'learning-test-client',
        client_secret: 'learning-test-secret',
      },
    });

    expect(response.status()).toBe(401);
    const body = await response.json();
    assertMatchesSchema(errorResponseSchema, body, 'Invalid grant_type error');
    expect(body).toEqual({ error: 'invalid_client' });
  });

  test('token endpoint response matches TokenResponse JSON schema', async ({ request }) => {
    const response = await request.post('/oauth/token', {
      form: {
        grant_type: 'client_credentials',
        client_id: 'learning-test-client',
        client_secret: 'learning-test-secret',
        scope: 'employee.read',
      },
    });

    expect(response.status()).toBe(200);
    const body = await response.json();
    assertMatchesSchema(tokenResponseSchema, body, 'POST /oauth/token response');
  });

  test('protected endpoints reject missing or invalid Bearer tokens', async ({ request }) => {
    const missingTokenRes = await request.get('/api/employees');
    expect(missingTokenRes.status()).toBe(401);
    const missingBody = await missingTokenRes.json();
    assertMatchesSchema(errorResponseSchema, missingBody, 'Missing token error');
    expect(missingBody).toEqual({ error: 'unauthorized' });

    const invalidTokenRes = await request.get('/api/payroll', {
      headers: { Authorization: 'Bearer invalid-token' },
    });
    expect(invalidTokenRes.status()).toBe(401);
    const invalidBody = await invalidTokenRes.json();
    assertMatchesSchema(errorResponseSchema, invalidBody, 'Invalid token error');
    expect(invalidBody).toEqual({ error: 'unauthorized' });
  });

  test('schema validator rejects malformed payloads with field-level errors', () => {
    const malformedEmployee = {
      id: 'not-a-number',
      firstName: '',
      email: 'not-an-email',
      status: 'UNKNOWN',
    };

    expect(() =>
      assertMatchesSchema(employeeSchema, malformedEmployee, 'Malformed employee'),
    ).toThrow(/Malformed employee failed JSON schema validation/);
  });

  test('loadEnvConfig uses local mock defaults for localhost and fails fast for non-local URLs', () => {
    const localConfig = loadEnvConfig({});
    expect(localConfig.isLocal).toBe(true);
    expect(localConfig.baseURL).toBe('http://127.0.0.1:4010');
    expect(localConfig.auth.clientId).toBe('learning-test-client');

    expect(() =>
      loadEnvConfig({
        BASE_URL: 'https://api.staging.example.com',
      }),
    ).toThrow(/Missing required environment variable\(s\).*TOKEN_URL, CLIENT_ID, CLIENT_SECRET, SCOPE/);

    const remoteConfig = loadEnvConfig({
      BASE_URL: 'https://api.staging.example.com',
      TOKEN_URL: 'https://auth.staging.example.com/oauth/token',
      CLIENT_ID: 'staging-client',
      CLIENT_SECRET: 'staging-secret',
      SCOPE: 'employee.read payroll.read',
    });
    expect(remoteConfig.isLocal).toBe(false);
    expect(remoteConfig.auth.clientId).toBe('staging-client');
  });
});
