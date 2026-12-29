import Ajv, { type JSONSchemaType, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';

const ajv = new Ajv({
  allErrors: true,
  strict: true,
});
addFormats(ajv);

const validatorCache = new WeakMap<object, ValidateFunction>();

function getValidator<T>(schema: JSONSchemaType<T>): ValidateFunction<T> {
  let validate = validatorCache.get(schema);
  if (!validate) {
    validate = ajv.compile(schema);
    validatorCache.set(schema, validate);
  }
  return validate as ValidateFunction<T>;
}

/**
 * Validates `data` against an Ajv JSON Schema and narrows its TypeScript type to `T`.
 * Throws a readable error listing all schema violations if validation fails.
 */
export function assertMatchesSchema<T>(
  schema: JSONSchemaType<T>,
  data: unknown,
  label = 'Response payload',
): asserts data is T {
  const validate = getValidator(schema);
  if (!validate(data)) {
    const details = (validate.errors ?? [])
      .map((err) => `  - ${err.instancePath || '/'} ${err.message ?? 'invalid'}`)
      .join('\n');
    throw new Error(`${label} failed JSON schema validation:\n${details}`);
  }
}
