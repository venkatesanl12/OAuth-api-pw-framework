// SAMPLE CONTRACT ONLY — replace these fields with your real API contract.
export interface PayrollRecord {
  id: number;
  employeeId: number;
  payPeriod: string;
  grossPay: number;
  deductions: number;
  netPay: number;
  currency: 'USD';
}

export interface CreatePayrollRequest {
  employeeId: number;
  payPeriod: string;
  grossPay: number;
  deductions: number;
}

export interface UpdatePayrollRequest {
  employeeId: number;
  payPeriod: string;
  grossPay: number;
  deductions: number;
}

export type PatchPayrollRequest = Partial<UpdatePayrollRequest>;
