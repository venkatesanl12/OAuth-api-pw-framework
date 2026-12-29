import type { JSONSchemaType } from 'ajv';

export interface ErrorResponse {
  error: string;
}

export const errorResponseSchema: JSONSchemaType<ErrorResponse> = {
  type: 'object',
  properties: {
    error: { type: 'string', minLength: 1 },
  },
  required: ['error'],
  additionalProperties: false,
};
