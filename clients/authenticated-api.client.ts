import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { TokenManager } from '../utils/token-manager';

export class AuthenticatedAPIClient {
  constructor(
    private readonly request: APIRequestContext,
    private readonly tokenManager: TokenManager,
  ) {}

  async get(path: string): Promise<APIResponse> {
    return this.sendWithBearerToken('GET', path);
  }

  async post(path: string, data: unknown): Promise<APIResponse> {
    return this.sendWithBearerToken('POST', path, data);
  }

  async put(path: string, data: unknown): Promise<APIResponse> {
    return this.sendWithBearerToken('PUT', path, data);
  }

  async patch(path: string, data: unknown): Promise<APIResponse> {
    return this.sendWithBearerToken('PATCH', path, data);
  }

  async delete(path: string): Promise<APIResponse> {
    return this.sendWithBearerToken('DELETE', path);
  }

  private async sendWithBearerToken(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    data?: unknown,
  ): Promise<APIResponse> {
    const token = await this.tokenManager.getAccessToken();

    const response = await this.request.fetch(path, {
      method,
      data,
      headers: { Authorization: `Bearer ${token}` },
    });

    // Simplified teaching example: retry once after a 401.
    // In production, make invalidation concurrency-safe and follow the API's
    // documented authentication/error contract before retrying.
    if (response.status() === 401) {
      this.tokenManager.invalidateToken();
      const freshToken = await this.tokenManager.getAccessToken();

      return this.request.fetch(path, {
        method,
        data,
        headers: { Authorization: `Bearer ${freshToken}` },
      });
    }

    return response;
  }
}
