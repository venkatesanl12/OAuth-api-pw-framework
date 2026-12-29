import type { AuthAPI } from '../api/auth.api';

export class TokenManager {
  private accessToken?: string;
  private expiresAt = 0;
  private tokenRequest?: Promise<string>;

  constructor(
    private readonly authAPI: AuthAPI,
    private readonly expiryBufferSeconds = 5,
  ) {}

  async getAccessToken(): Promise<string> {
    const stillValid =
      this.accessToken &&
      Date.now() < this.expiresAt - this.expiryBufferSeconds * 1000;

    if (stillValid) {
      return this.accessToken!;
    }

    // If several tests/requests need a token at once, share one token request.
    if (!this.tokenRequest) {
      this.tokenRequest = this.createAndCacheToken().finally(() => {
        this.tokenRequest = undefined;
      });
    }

    return this.tokenRequest;
  }

  private async createAndCacheToken(): Promise<string> {
    const tokenResponse = await this.authAPI.requestAccessToken();
    this.accessToken = tokenResponse.access_token;
    this.expiresAt = Date.now() + tokenResponse.expires_in * 1000;
    return this.accessToken;
  }

  invalidateToken(): void {
    this.accessToken = undefined;
    this.expiresAt = 0;
  }
}
