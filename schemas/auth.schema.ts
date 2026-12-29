import type { JSONSchemaType } from 'ajv';
import type { TokenResponse } from '../types/auth.types';

export const tokenResponseSchema: JSONSchemaType<TokenResponse> = {
  type: 'object',
  properties: {
    access_token: { type: 'string', minLength: 1 },
    token_type: { type: 'string', const: 'Bearer' },
    expires_in: { type: 'integer', minimum: 1 },
    scope: { type: 'string', nullable: true },
  },
  required: ['access_token', 'token_type', 'expires_in'],
  additionalProperties: false,
};
