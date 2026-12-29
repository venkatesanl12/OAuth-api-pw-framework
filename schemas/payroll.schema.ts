import type { JSONSchemaType } from 'ajv';
import type { PayrollRecord } from '../types/payroll.types';

export const payrollRecordSchema: JSONSchemaType<PayrollRecord> = {
  type: 'object',
  properties: {
    id: { type: 'integer', minimum: 1 },
    employeeId: { type: 'integer', minimum: 1 },
    payPeriod: { type: 'string', pattern: '^\\d{4}-\\d{2}$' },
    grossPay: { type: 'number', minimum: 0 },
    deductions: { type: 'number', minimum: 0 },
    netPay: { type: 'number', minimum: 0 },
    currency: { type: 'string', enum: ['USD'] },
  },
  required: [
    'id',
    'employeeId',
    'payPeriod',
    'grossPay',
    'deductions',
    'netPay',
    'currency',
  ],
  additionalProperties: false,
};

export const payrollListSchema: JSONSchemaType<PayrollRecord[]> = {
  type: 'array',
  items: payrollRecordSchema,
};
