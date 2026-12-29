import { test, expect } from '../fixtures/api.fixture';
import { errorResponseSchema } from '../schemas/common.schema';
import { employeeListSchema, employeeSchema } from '../schemas/employee.schema';
import { assertMatchesSchema } from '../utils/schema-validator';

test.describe('Employee API — sample contract', () => {
  test('gets the employee collection', async ({ employeeAPI }) => {
    const response = await employeeAPI.getEmployees();

    expect(response.status()).toBe(200);
    const employees = await response.json();
    assertMatchesSchema(employeeListSchema, employees, 'GET /api/employees');
    expect(employees.length).toBeGreaterThan(0);
  });

  test('gets one employee by ID', async ({ employeeAPI }) => {
    const response = await employeeAPI.getEmployeeById(1001);

    expect(response.status()).toBe(200);
    const employee = await response.json();
    assertMatchesSchema(employeeSchema, employee, 'GET /api/employees/1001');
    expect(employee).toMatchObject({
      id: 1001,
      firstName: 'Asha',
      lastName: 'Rao',
      department: 'Engineering',
    });
  });

  test('creates an employee using the sample request contract', async ({ employeeAPI }) => {
    const response = await employeeAPI.createEmployee({
      firstName: 'Mira',
      lastName: 'Shah',
      email: 'mira.shah@example.test',
      department: 'Finance',
    });

    expect(response.status()).toBe(201);
    const created = await response.json();
    assertMatchesSchema(employeeSchema, created, 'POST /api/employees');
    expect(created.id).toBeTruthy();
    expect(created.email).toBe('mira.shah@example.test');
    expect(created.status).toBe('ACTIVE');
  });

  test('updates an employee with PUT', async ({ employeeAPI }) => {
    const createRes = await employeeAPI.createEmployee({
      firstName: 'Kiran',
      lastName: 'Patel',
      email: 'kiran.patel@example.test',
      department: 'Operations',
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const updateRes = await employeeAPI.updateEmployee(created.id, {
      firstName: 'Kiran',
      lastName: 'Patel-Verma',
      email: 'kiran.verma@example.test',
      department: 'Engineering',
      status: 'INACTIVE',
    });

    expect(updateRes.status()).toBe(200);
    const updated = await updateRes.json();
    assertMatchesSchema(employeeSchema, updated, 'PUT /api/employees/:id');
    expect(updated).toEqual({
      id: created.id,
      firstName: 'Kiran',
      lastName: 'Patel-Verma',
      email: 'kiran.verma@example.test',
      department: 'Engineering',
      status: 'INACTIVE',
    });

    const getRes = await employeeAPI.getEmployeeById(created.id);
    expect(getRes.status()).toBe(200);
    expect(await getRes.json()).toEqual(updated);
  });

  test('partially updates an employee with PATCH', async ({ employeeAPI }) => {
    const createRes = await employeeAPI.createEmployee({
      firstName: 'Neha',
      lastName: 'Kapoor',
      email: 'neha.kapoor@example.test',
      department: 'HR',
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const patchRes = await employeeAPI.patchEmployee(created.id, {
      department: 'People Ops',
      status: 'INACTIVE',
    });

    expect(patchRes.status()).toBe(200);
    const patched = await patchRes.json();
    assertMatchesSchema(employeeSchema, patched, 'PATCH /api/employees/:id');
    expect(patched).toEqual({
      id: created.id,
      firstName: 'Neha',
      lastName: 'Kapoor',
      email: 'neha.kapoor@example.test',
      department: 'People Ops',
      status: 'INACTIVE',
    });
  });

  test('deletes an employee with DELETE', async ({ employeeAPI }) => {
    const createRes = await employeeAPI.createEmployee({
      firstName: 'Dev',
      lastName: 'Menon',
      email: 'dev.menon@example.test',
      department: 'Support',
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();

    const deleteRes = await employeeAPI.deleteEmployee(created.id);
    expect(deleteRes.status()).toBe(204);

    const getRes = await employeeAPI.getEmployeeById(created.id);
    expect(getRes.status()).toBe(404);
    expect(await getRes.json()).toEqual({ error: 'employee_not_found' });
  });
});

test.describe('Employee API — negative scenarios', () => {
  test('returns 404 when getting a non-existent employee', async ({ employeeAPI }) => {
    const response = await employeeAPI.getEmployeeById(999999);

    expect(response.status()).toBe(404);
    const body = await response.json();
    assertMatchesSchema(errorResponseSchema, body, '404 employee error');
    expect(body).toEqual({ error: 'employee_not_found' });
  });

  test('returns 400 when creating an employee with missing required fields', async ({
    employeeAPI,
  }) => {
    const response = await employeeAPI.createEmployee({
      firstName: 'Incomplete',
      lastName: '',
      email: '',
      department: 'Engineering',
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'missing_required_employee_fields' });
  });

  test('returns 404 when updating a non-existent employee with PUT', async ({
    employeeAPI,
  }) => {
    const response = await employeeAPI.updateEmployee(999999, {
      firstName: 'Ghost',
      lastName: 'User',
      email: 'ghost@example.test',
      department: 'Engineering',
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'employee_not_found' });
  });

  test('returns 400 when updating an employee with invalid status via PUT', async ({
    employeeAPI,
  }) => {
    const response = await employeeAPI.updateEmployee(1001, {
      firstName: 'Asha',
      lastName: 'Rao',
      email: 'asha.rao@example.test',
      department: 'Engineering',
      status: 'SUSPENDED' as 'ACTIVE',
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_employee_update' });
  });

  test('returns 404 when patching a non-existent employee', async ({ employeeAPI }) => {
    const response = await employeeAPI.patchEmployee(999999, {
      department: 'Legal',
    });

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'employee_not_found' });
  });

  test('returns 400 when patching an employee with empty payload or invalid status', async ({
    employeeAPI,
  }) => {
    const emptyRes = await employeeAPI.patchEmployee(1001, {});
    expect(emptyRes.status()).toBe(400);
    expect(await emptyRes.json()).toEqual({ error: 'invalid_employee_update' });

    const invalidStatusRes = await employeeAPI.patchEmployee(1001, {
      status: 'ARCHIVED' as 'ACTIVE',
    });
    expect(invalidStatusRes.status()).toBe(400);
    expect(await invalidStatusRes.json()).toEqual({ error: 'invalid_employee_status' });
  });

  test('returns 404 when deleting a non-existent employee', async ({ employeeAPI }) => {
    const response = await employeeAPI.deleteEmployee(999999);

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: 'employee_not_found' });
  });
});
