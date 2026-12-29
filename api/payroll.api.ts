import type { APIResponse } from '@playwright/test';
import type { AuthenticatedAPIClient } from '../clients/authenticated-api.client';
import type {
  CreatePayrollRequest,
  PatchPayrollRequest,
  UpdatePayrollRequest,
} from '../types/payroll.types';

export class PayrollAPI {
  constructor(private readonly client: AuthenticatedAPIClient) {}

  getPayrollRecords(): Promise<APIResponse> {
    return this.client.get('/api/payroll');
  }

  getPayrollByEmployeeId(employeeId: number): Promise<APIResponse> {
    return this.client.get(`/api/payroll?employeeId=${employeeId}`);
  }

  getPayrollById(payrollId: number): Promise<APIResponse> {
    return this.client.get(`/api/payroll/${payrollId}`);
  }

  createPayroll(payload: CreatePayrollRequest): Promise<APIResponse> {
    return this.client.post('/api/payroll', payload);
  }

  updatePayroll(
    payrollId: number,
    payload: UpdatePayrollRequest,
  ): Promise<APIResponse> {
    return this.client.put(`/api/payroll/${payrollId}`, payload);
  }

  patchPayroll(
    payrollId: number,
    payload: PatchPayrollRequest,
  ): Promise<APIResponse> {
    return this.client.patch(`/api/payroll/${payrollId}`, payload);
  }

  deletePayroll(payrollId: number): Promise<APIResponse> {
    return this.client.delete(`/api/payroll/${payrollId}`);
  }
}
