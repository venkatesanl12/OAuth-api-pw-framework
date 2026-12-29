// SAMPLE CONTRACT ONLY — replace these fields with your real API contract.
export interface Employee {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface CreateEmployeeRequest {
  firstName: string;
  lastName: string;
  email: string;
  department: string;
}

export interface UpdateEmployeeRequest {
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  status?: 'ACTIVE' | 'INACTIVE';
}

export type PatchEmployeeRequest = Partial<UpdateEmployeeRequest>;
