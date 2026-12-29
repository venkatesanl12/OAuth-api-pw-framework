import { test, expect } from '../fixtures/api.fixture';
import { errorResponseSchema } from '../schemas/common.schema';
import { payrollListSchema, payrollRecordSchema } from '../schemas/payroll.schema';
import { assertMatchesSchema } from '../utils/schema-validator';

test.describe('Payroll API — sample contract', () => {
  test('gets the payroll collection', async ({ payrollAPI }) => {
    const response = await payrollAPI.getPayrollRecords();

    expect(response.status()).toBe(200);
    const records = await response.json();
    assertMatchesSchema(payrollListSchema, records, 'GET /api/payroll');
    expect(records.length).toBeGreaterThan(0);
  });

  test('filters payroll records by employee ID', async ({ payrollAPI }) => {
    const response = await payrollAPI.getPayrollByEmployeeId(1001);

    expect(response.status()).toBe(200);
    const records = await response.json();
    assertMatchesSchema(payrollListSchema, records, 'GET /api/payroll?employeeId=1001');
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.employeeId).toBe(1001);
    }
  });

  test('gets payroll by ID', async ({ payrollAPI }) => {
    const response = await payrollAPI.getPayrollById(5001);

    expect(response.status()).toBe(200);
    const payroll = await response.json();
    assertMatchesSchema(payrollRecordSchema, payroll, 'GET /api/payroll/5001');
    expect(payroll).toMatchObject({
      id: 5001,
      employeeId: 1001,
      payPeriod: '2026-11',
      currency: 'USD',
    });
  });

  test('creates a payroll record using the sample request contract', async ({ payrollAPI }) => {
    const response = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2026-12',
      grossPay: 6000,
      deductions: 900,
    });

    expect(response.status()).toBe(201);
    const created = await response.json();
    assertMatchesSchema(payrollRecordSchema, created, 'POST /api/payroll');
    expect(created.employeeId).toBe(1001);
    expect(created.netPay).toBe(5100);
  });

  test('updates a payroll record with PUT and recalculates netPay', async ({ payrollAPI }) => {
    const createRes = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2027-01',
      grossPay: 6000,
      deductions: 800,
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const updateRes = await payrollAPI.updatePayroll(created.id, {
      employeeId: 1002,
      payPeriod: '2027-02',
      grossPay: 7000,
      deductions: 1200,
    });

    expect(updateRes.status()).toBe(200);
    const updated = await updateRes.json();
    assertMatchesSchema(payrollRecordSchema, updated, 'PUT /api/payroll/:id');
    expect(updated).toEqual({
      id: created.id,
      employeeId: 1002,
      payPeriod: '2027-02',
      grossPay: 7000,
      deductions: 1200,
      netPay: 5800,
      currency: 'USD',
    });

    const getRes = await payrollAPI.getPayrollById(created.id);
    expect(getRes.status()).toBe(200);
    expect(await getRes.json()).toEqual(updated);
  });

  test('partially updates a payroll record with PATCH and recalculates netPay', async ({
    payrollAPI,
  }) => {
    const createRes = await payrollAPI.createPayroll({
      employeeId: 1002,
      payPeriod: '2027-03',
      grossPay: 5000,
      deductions: 500,
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const patchRes = await payrollAPI.patchPayroll(created.id, {
      deductions: 750,
    });

    expect(patchRes.status()).toBe(200);
    const patched = await patchRes.json();
    assertMatchesSchema(payrollRecordSchema, patched, 'PATCH /api/payroll/:id');
    expect(patched).toEqual({
      id: created.id,
      employeeId: 1002,
      payPeriod: '2027-03',
      grossPay: 5000,
      deductions: 750,
      netPay: 4250,
      currency: 'USD',
    });
  });

  test('deletes a payroll record with DELETE', async ({ payrollAPI }) => {
    const createRes = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2027-04',
      grossPay: 6200,
      deductions: 600,
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const deleteRes = await payrollAPI.deletePayroll(created.id);
    expect(deleteRes.status()).toBe(204);

    const getRes = await payrollAPI.getPayrollById(created.id);
    expect(getRes.status()).toBe(404);
    expect(await getRes.json()).toEqual({ error: 'payroll_not_found' });
  });
});

test.describe('Payroll API — negative scenarios', () => {
  test('returns 404 when getting a non-existent payroll record', async ({ payrollAPI }) => {
    const response = await payrollAPI.getPayrollById(999999);

    expect(response.status()).toBe(404);
    const body = await response.json();
    assertMatchesSchema(errorResponseSchema, body, '404 payroll error');
    expect(body).toEqual({ error: 'payroll_not_found' });
  });

  test('returns 404 when creating a payroll record for a non-existent employee', async ({
    payrollAPI,
  }) => {
    const response = await payrollAPI.createPayroll({
      employeeId: 999999,
      payPeriod: '2026-12',
      grossPay: 6000,
      deductions: 900,
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'employee_not_found_for_payroll' });
  });

  test('returns 400 when deductions exceed grossPay on create', async ({ payrollAPI }) => {
    const response = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2026-12',
      grossPay: 1000,
      deductions: 1500,
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_payroll_request' });
  });

  test('returns 400 when grossPay or deductions are negative on create', async ({
    payrollAPI,
  }) => {
    const negativeGrossRes = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2026-12',
      grossPay: -100,
      deductions: 0,
    });
    expect(negativeGrossRes.status()).toBe(400);
    expect(await negativeGrossRes.json()).toEqual({ error: 'invalid_payroll_request' });

    const negativeDeductionsRes = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '2026-12',
      grossPay: 1000,
      deductions: -50,
    });
    expect(negativeDeductionsRes.status()).toBe(400);
    expect(await negativeDeductionsRes.json()).toEqual({ error: 'invalid_payroll_request' });
  });

  test('returns 400 when creating a payroll record with missing required fields', async ({
    payrollAPI,
  }) => {
    const response = await payrollAPI.createPayroll({
      employeeId: 1001,
      payPeriod: '',
      grossPay: 5000,
      deductions: 500,
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_payroll_request' });
  });

  test('returns 404 when updating a non-existent payroll record with PUT', async ({
    payrollAPI,
  }) => {
    const response = await payrollAPI.updatePayroll(999999, {
      employeeId: 1001,
      payPeriod: '2027-01',
      grossPay: 6000,
      deductions: 900,
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'payroll_not_found' });
  });

  test('returns 404 when updating a payroll record to a non-existent employee via PUT', async ({
    payrollAPI,
  }) => {
    const response = await payrollAPI.updatePayroll(5001, {
      employeeId: 999999,
      payPeriod: '2026-11',
      grossPay: 6000,
      deductions: 900,
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'employee_not_found_for_payroll' });
  });

  test('returns 400 when updating a payroll record with deductions exceeding grossPay via PUT', async ({
    payrollAPI,
  }) => {
    const response = await payrollAPI.updatePayroll(5001, {
      employeeId: 1001,
      payPeriod: '2026-11',
      grossPay: 1000,
      deductions: 2000,
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_payroll_request' });
  });

  test('returns 404 when patching a non-existent payroll record', async ({ payrollAPI }) => {
    const response = await payrollAPI.patchPayroll(999999, {
      deductions: 500,
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'payroll_not_found' });
  });

  test('returns 400 when patching a payroll record with empty payload or deductions exceeding grossPay', async ({
    payrollAPI,
  }) => {
    const emptyRes = await payrollAPI.patchPayroll(5001, {});
    expect(emptyRes.status()).toBe(400);
    expect(await emptyRes.json()).toEqual({ error: 'invalid_payroll_request' });

    const excessiveDeductionsRes = await payrollAPI.patchPayroll(5001, {
      deductions: 99999,
    });
    expect(excessiveDeductionsRes.status()).toBe(400);
    expect(await excessiveDeductionsRes.json()).toEqual({ error: 'invalid_payroll_request' });
  });

  test('returns 404 when deleting a non-existent payroll record', async ({ payrollAPI }) => {
    const response = await payrollAPI.deletePayroll(999999);

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'payroll_not_found' });
  });
});
