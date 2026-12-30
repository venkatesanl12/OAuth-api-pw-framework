import { test, expect } from '../fixtures/api.fixture';
import { errorResponseSchema } from '../schemas/common.schema';
import { employeeSchema } from '../schemas/employee.schema';
import { payrollListSchema, payrollRecordSchema } from '../schemas/payroll.schema';
import { assertMatchesSchema } from '../utils/schema-validator';
import { buildEmployeePayload, buildPayrollPayload } from '../utils/test-data.factory';

test.describe('Cross-Domain E2E Workflow — Employee + Payroll (Shared Auth Session)', () => {
  test('createEmployee -> createPayroll -> parallel verify -> cleanup using one shared OAuth token', async ({
    tokenManager,
    employeeAPI,
    payrollAPI,
  }) => {
    const tokenBefore = await tokenManager.getAccessToken();
    expect(tokenBefore).toBeTruthy();

    let employeeId: number | undefined;
    let payrollId: number | undefined;

    try {
      // 1. Create Employee
      const empPayload = buildEmployeePayload({ department: 'Platform' });
      const createEmpRes = await employeeAPI.createEmployee(empPayload);
      expect(createEmpRes.status()).toBe(201);
      const employee = await createEmpRes.json();
      assertMatchesSchema(employeeSchema, employee, 'E2E POST /api/employees');
      employeeId = employee.id;

      // 2. Create Payroll for the newly created Employee (same shared auth session)
      const payPayload = buildPayrollPayload(employee.id, {
        payPeriod: '2027-01',
        grossPay: 8000,
        deductions: 1200,
      });
      const createPayRes = await payrollAPI.createPayroll(payPayload);
      expect(createPayRes.status()).toBe(201);
      const payroll = await createPayRes.json();
      assertMatchesSchema(payrollRecordSchema, payroll, 'E2E POST /api/payroll');
      expect(payroll.employeeId).toBe(employee.id);
      expect(payroll.netPay).toBe(6800);
      payrollId = payroll.id;

      // 3. Parallel cross-domain verification (1 round-trip instead of sequential awaits)
      const [getEmpRes, getByEmpRes] = await Promise.all([
        employeeAPI.getEmployeeById(employee.id),
        payrollAPI.getPayrollByEmployeeId(employee.id),
      ]);

      expect(getEmpRes.status()).toBe(200);
      expect(getByEmpRes.status()).toBe(200);

      const [fetchedEmp, empPayrolls] = await Promise.all([
        getEmpRes.json(),
        getByEmpRes.json(),
      ]);

      assertMatchesSchema(employeeSchema, fetchedEmp, 'E2E GET /api/employees/:id');
      assertMatchesSchema(payrollListSchema, empPayrolls, 'E2E GET /api/payroll?employeeId');

      expect(fetchedEmp.email).toBe(empPayload.email);
      expect(empPayrolls).toHaveLength(1);
      expect(empPayrolls[0]).toEqual(payroll);

      // 4. Prove EmployeeAPI and PayrollAPI reused the exact same cached OAuth token
      const tokenAfter = await tokenManager.getAccessToken();
      expect(tokenAfter).toBe(tokenBefore);
    } finally {
      // 5. Parallel cleanup of created resources
      const cleanupCalls: Promise<unknown>[] = [];
      if (payrollId !== undefined) cleanupCalls.push(payrollAPI.deletePayroll(payrollId));
      if (employeeId !== undefined) cleanupCalls.push(employeeAPI.deleteEmployee(employeeId));
      await Promise.all(cleanupCalls);
    }

    // 6. Parallel post-cleanup verification (both resources return 404)
    const [deletedPayRes, deletedEmpRes] = await Promise.all([
      payrollAPI.getPayrollById(payrollId!),
      employeeAPI.getEmployeeById(employeeId!),
    ]);
    expect(deletedPayRes.status()).toBe(404);
    expect(deletedEmpRes.status()).toBe(404);
  });

  test('high-throughput parallel payroll batch for one employee with single filtered read and parallel cleanup', async ({
    tokenManager,
    employeeAPI,
    payrollAPI,
  }) => {
    const tokenBefore = await tokenManager.getAccessToken();
    const payPeriods = [
      { payPeriod: '2027-02', grossPay: 7000, deductions: 1000 },
      { payPeriod: '2027-03', grossPay: 7200, deductions: 1100 },
      { payPeriod: '2027-04', grossPay: 7500, deductions: 1250 },
    ];

    let employeeId: number | undefined;
    const createdPayrollIds: number[] = [];

    try {
      const createEmpRes = await employeeAPI.createEmployee(buildEmployeePayload());
      expect(createEmpRes.status()).toBe(201);
      const employee = await createEmpRes.json();
      assertMatchesSchema(employeeSchema, employee, 'Batch E2E POST /api/employees');
      employeeId = employee.id;

      // Fan out all 3 payroll creations concurrently instead of sequentially
      const createResponses = await Promise.all(
        payPeriods.map((period) =>
          payrollAPI.createPayroll(buildPayrollPayload(employee.id, period)),
        ),
      );

      for (const res of createResponses) {
        expect(res.status()).toBe(201);
        const record = await res.json();
        assertMatchesSchema(payrollRecordSchema, record, 'Batch E2E POST /api/payroll');
        createdPayrollIds.push(record.id);
      }

      // Single filtered read validates all 3 records at once
      const listRes = await payrollAPI.getPayrollByEmployeeId(employee.id);
      expect(listRes.status()).toBe(200);
      const records = await listRes.json();
      assertMatchesSchema(payrollListSchema, records, 'Batch E2E GET /api/payroll?employeeId');

      expect(records).toHaveLength(payPeriods.length);
      expect(records.map((r) => r.payPeriod).sort()).toEqual(['2027-02', '2027-03', '2027-04']);
      expect(records.reduce((sum, r) => sum + r.netPay, 0)).toBe(6000 + 6100 + 6250);

      // Confirm zero token churn across the entire parallel batch
      expect(await tokenManager.getAccessToken()).toBe(tokenBefore);
    } finally {
      await Promise.all([
        ...createdPayrollIds.map((id) => payrollAPI.deletePayroll(id)),
        ...(employeeId !== undefined ? [employeeAPI.deleteEmployee(employeeId)] : []),
      ]);
    }
  });

  test('cross-domain referential integrity: payroll creation fails with 404 after employee deletion', async ({
    employeeAPI,
    payrollAPI,
  }) => {
    const createEmpRes = await employeeAPI.createEmployee(buildEmployeePayload());
    expect(createEmpRes.status()).toBe(201);
    const employee = await createEmpRes.json();

    const deleteRes = await employeeAPI.deleteEmployee(employee.id);
    expect(deleteRes.status()).toBe(204);

    const orphanPayRes = await payrollAPI.createPayroll(buildPayrollPayload(employee.id));
    expect(orphanPayRes.status()).toBe(404);
    const errorBody = await orphanPayRes.json();
    assertMatchesSchema(errorResponseSchema, errorBody, 'Orphan payroll error');
    expect(errorBody).toEqual({ error: 'employee_not_found_for_payroll' });
  });
});
