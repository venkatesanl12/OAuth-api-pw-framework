import type { JSONSchemaType } from 'ajv';
import type { Employee } from '../types/employee.types';

export const employeeSchema: JSONSchemaType<Employee> = {
  type: 'object',
  properties: {
    id: { type: 'integer', minimum: 1 },
    firstName: { type: 'string', minLength: 1 },
    lastName: { type: 'string', minLength: 1 },
    email: { type: 'string', format: 'email' },
    department: { type: 'string', minLength: 1 },
    status: { type: 'string', enum: ['ACTIVE', 'INACTIVE'] },
  },
  required: ['id', 'firstName', 'lastName', 'email', 'department', 'status'],
  additionalProperties: false,
};

export const employeeListSchema: JSONSchemaType<Employee[]> = {
  type: 'array',
  items: employeeSchema,
};
