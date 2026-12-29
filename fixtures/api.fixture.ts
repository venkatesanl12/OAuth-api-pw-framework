import { test as base, request as playwrightRequest } from '@playwright/test';
import { AuthAPI } from '../api/auth.api';
import { EmployeeAPI } from '../api/employee.api';
import { PayrollAPI } from '../api/payroll.api';
import { AuthenticatedAPIClient } from '../clients/authenticated-api.client';
import { envConfig } from '../config/env';
import { TokenManager } from '../utils/token-manager';

type APIFixtures = {
  tokenManager: TokenManager;
  authenticatedClient: AuthenticatedAPIClient;
  employeeAPI: EmployeeAPI;
  payrollAPI: PayrollAPI;
};

export const test = base.extend<{}, APIFixtures>({
  // One shared framework instance per worker. Both business services depend on it.
  tokenManager: [async ({}, use) => {
    const apiContext = await playwrightRequest.newContext({
      baseURL: envConfig.baseURL,
    });

    const authAPI = new AuthAPI(apiContext, envConfig.auth);
    const tokenManager = new TokenManager(authAPI);

    await use(tokenManager);
    await apiContext.dispose();
  }, { scope: 'worker' }],

  authenticatedClient: [async ({ tokenManager }, use) => {
    const apiContext = await playwrightRequest.newContext({
      baseURL: envConfig.baseURL,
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
