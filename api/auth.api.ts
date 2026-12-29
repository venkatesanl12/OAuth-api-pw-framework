import type { APIRequestContext } from '@playwright/test';
import type { AuthConfig, TokenResponse } from '../types/auth.types';

export class AuthAPI {
  constructor(
    private readonly request: APIRequestContext,
    private readonly config: AuthConfig,
  ) {}

  async requestAccessToken(): Promise<TokenResponse> {
    const response = await this.request.post(this.config.tokenUrl, {
      form: {
        grant_type: 'client_credentials',
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        scope: this.config.scope,
      },
    });

    if (!response.ok()) {
      throw new Error(
        `Token request failed: HTTP ${response.status()} - ${await response.text()}`,
      );
    }

    const token = (await response.json()) as TokenResponse;

    if (!token.access_token || !token.expires_in) {
      throw new Error('Token response is missing access_token or expires_in');
    }

    return token;
  }
}
