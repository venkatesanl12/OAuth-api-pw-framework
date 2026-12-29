import type { APIResponse } from '@playwright/test';
import type { AuthenticatedAPIClient } from '../clients/authenticated-api.client';
import type {
  CreateEmployeeRequest,
  PatchEmployeeRequest,
  UpdateEmployeeRequest,
} from '../types/employee.types';

export class EmployeeAPI {
  constructor(private readonly client: AuthenticatedAPIClient) {}

  getEmployees(): Promise<APIResponse> {
    return this.client.get('/api/employees');
  }

  getEmployeeById(employeeId: number): Promise<APIResponse> {
    return this.client.get(`/api/employees/${employeeId}`);
  }

  createEmployee(payload: CreateEmployeeRequest): Promise<APIResponse> {
    return this.client.post('/api/employees', payload);
  }

  updateEmployee(
    employeeId: number,
    payload: UpdateEmployeeRequest,
  ): Promise<APIResponse> {
    return this.client.put(`/api/employees/${employeeId}`, payload);
  }

  patchEmployee(
    employeeId: number,
    payload: PatchEmployeeRequest,
  ): Promise<APIResponse> {
    return this.client.patch(`/api/employees/${employeeId}`, payload);
  }

  deleteEmployee(employeeId: number): Promise<APIResponse> {
    return this.client.delete(`/api/employees/${employeeId}`);
  }
}
