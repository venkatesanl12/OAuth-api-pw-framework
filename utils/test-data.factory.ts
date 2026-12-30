import type { CreateEmployeeRequest } from '../types/employee.types';
import type { CreatePayrollRequest } from '../types/payroll.types';

let sequence = 0;

function nextId(): string {
  sequence += 1;
  return `${Date.now()}-${process.pid}-${sequence}`;
}

export function buildEmployeePayload(
  overrides: Partial<CreateEmployeeRequest> = {},
): CreateEmployeeRequest {
  const unique = nextId();
  return {
    firstName: 'E2E',
    lastName: `User${sequence}`,
    email: `e2e.user.${unique}@example.test`,
    department: 'Engineering',
    ...overrides,
  };
}

export function buildPayrollPayload(
  employeeId: number,
  overrides: Partial<Omit<CreatePayrollRequest, 'employeeId'>> = {},
): CreatePayrollRequest {
  return {
    employeeId,
    payPeriod: '2026-12',
    grossPay: 6500,
    deductions: 950,
    ...overrides,
  };
}
