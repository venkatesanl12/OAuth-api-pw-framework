import { test as base, request as playwrightRequest } from '@playwright/test';
import { AuthAPI } from '../api/auth.api';
import { EmployeeAPI } from '../api/employee.api';
import { PayrollAPI } from '../api/payroll.api';
import { AuthenticatedAPIClient } from '../clients/authenticated-api.client';
import { TokenManager } from '../utils/token-manager';
import type { AuthConfig } from '../types/auth.types';

type APIFixtures = {
  tokenManager: TokenManager;
  authenticatedClient: AuthenticatedAPIClient;
  employeeAPI: EmployeeAPI;
  payrollAPI: PayrollAPI;
};

const authConfig: AuthConfig = {
  tokenUrl: process.env.TOKEN_URL ?? 'http://127.0.0.1:4010/oauth/token',
  clientId: process.env.CLIENT_ID ?? 'learning-test-client',
  clientSecret: process.env.CLIENT_SECRET ?? 'learning-test-secret',
  scope:
    process.env.SCOPE ??
    'employee.read employee.write payroll.read payroll.write',
};

export const test = base.extend<{}, APIFixtures>({
  // One shared framework instance per worker. Both business services depend on it.
  tokenManager: [async ({}, use) => {
    const apiContext = await playwrightRequest.newContext({
      baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:4010',
    });

    const authAPI = new AuthAPI(apiContext, authConfig);
    const tokenManager = new TokenManager(authAPI);

    await use(tokenManager);
    await apiContext.dispose();
  }, { scope: 'worker' }],

  authenticatedClient: [async ({ tokenManager }, use) => {
    const apiContext = await playwrightRequest.newContext({
      baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:4010',
    });

    const client = new AuthenticatedAPIClient(apiContext, tokenManager);
    await use(client);
    await apiContext.dispose();
  }, { scope: 'worker' }],

  employeeAPI: [async ({ authenticatedClient }, use) => {
    await use(new EmployeeAPI(authenticatedClient));
  }, { scope: 'worker' }],

  payrollAPI: [async ({ authenticatedClient }, use) => {
    await use(new PayrollAPI(authenticatedClient));
  }, { scope: 'worker' }],
});

export { expect } from '@playwright/test';
