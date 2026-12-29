const express = require('express');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const PORT = 4010;
const CLIENT_ID = 'learning-test-client';
const CLIENT_SECRET = 'learning-test-secret';
const ACCESS_TOKEN = 'sample-learning-access-token';

let employees = [
  {
    id: 1001,
    firstName: 'Asha',
    lastName: 'Rao',
    email: 'asha.rao@example.test',
    department: 'Engineering',
    status: 'ACTIVE'
  },
  {
    id: 1002,
    firstName: 'Rohan',
    lastName: 'Iyer',
    email: 'rohan.iyer@example.test',
    department: 'Finance',
    status: 'ACTIVE'
  }
];

let payrollRecords = [
  {
    id: 5001,
    employeeId: 1001,
    payPeriod: '2026-11',
    grossPay: 6000,
    deductions: 900,
    netPay: 5100,
    currency: 'USD'
  },
  {
    id: 5002,
    employeeId: 1002,
    payPeriod: '2026-11',
    grossPay: 5500,
    deductions: 700,
    netPay: 4800,
    currency: 'USD'
  }
];

let nextEmployeeId = Math.max(...employees.map((item) => item.id), 1000) + 1;
let nextPayrollId = Math.max(...payrollRecords.map((item) => item.id), 5000) + 1;

app.get('/health', (_req, res) => res.json({ status: 'UP' }));

// SAMPLE AUTHORIZATION SERVER endpoint — OAuth 2.0 Client Credentials teaching stub.
app.post('/oauth/token', (req, res) => {
  const { grant_type, client_id, client_secret, scope } = req.body;

  if (
    grant_type !== 'client_credentials' ||
    client_id !== CLIENT_ID ||
    client_secret !== CLIENT_SECRET
  ) {
    return res.status(401).json({ error: 'invalid_client' });
  }

  return res.json({
    access_token: ACCESS_TOKEN,
    token_type: 'Bearer',
    expires_in: 3600,
    scope: scope || ''
  });
});

function requireBearerToken(req, res, next) {
  const authorization = req.headers.authorization || '';
  if (authorization !== `Bearer ${ACCESS_TOKEN}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

app.use('/api', requireBearerToken);

// SAMPLE EMPLOYEE API contract.
app.get('/api/employees', (_req, res) => res.json(employees));

app.get('/api/employees/:id', (req, res) => {
  const employee = employees.find((item) => item.id === Number(req.params.id));
  if (!employee) return res.status(404).json({ error: 'employee_not_found' });
  return res.json(employee);
});

app.post('/api/employees', (req, res) => {
  const { firstName, lastName, email, department } = req.body || {};
  if (!firstName || !lastName || !email || !department) {
    return res.status(400).json({ error: 'missing_required_employee_fields' });
  }

  const employee = {
    id: nextEmployeeId++,
    firstName,
    lastName,
    email,
    department,
    status: 'ACTIVE'
  };

  employees.push(employee);
  return res.status(201).json(employee);
});

app.put('/api/employees/:id', (req, res) => {
  const index = employees.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'employee_not_found' });

  const { firstName, lastName, email, department, status = 'ACTIVE' } = req.body || {};
  if (
    !firstName ||
    !lastName ||
    !email ||
    !department ||
    !['ACTIVE', 'INACTIVE'].includes(status)
  ) {
    return res.status(400).json({ error: 'invalid_employee_update' });
  }

  const updated = {
    id: employees[index].id,
    firstName,
    lastName,
    email,
    department,
    status
  };

  employees[index] = updated;
  return res.json(updated);
});

app.patch('/api/employees/:id', (req, res) => {
  const index = employees.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'employee_not_found' });

  const body = req.body || {};
  const allowedFields = ['firstName', 'lastName', 'email', 'department', 'status'];
  const providedKeys = Object.keys(body).filter((key) => allowedFields.includes(key));

  if (providedKeys.length === 0) {
    return res.status(400).json({ error: 'invalid_employee_update' });
  }

  if (body.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(body.status)) {
    return res.status(400).json({ error: 'invalid_employee_status' });
  }

  for (const field of ['firstName', 'lastName', 'email', 'department']) {
    if (body[field] !== undefined && (typeof body[field] !== 'string' || body[field].trim() === '')) {
      return res.status(400).json({ error: 'invalid_employee_update' });
    }
  }

  const updated = {
    ...employees[index],
    ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
    ...(body.lastName !== undefined ? { lastName: body.lastName } : {}),
    ...(body.email !== undefined ? { email: body.email } : {}),
    ...(body.department !== undefined ? { department: body.department } : {}),
    ...(body.status !== undefined ? { status: body.status } : {})
  };

  employees[index] = updated;
  return res.json(updated);
});

app.delete('/api/employees/:id', (req, res) => {
  const index = employees.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'employee_not_found' });

  employees.splice(index, 1);
  return res.status(204).send();
});

// SAMPLE PAYROLL API contract.
app.get('/api/payroll', (req, res) => {
  if (req.query.employeeId !== undefined) {
    const employeeId = Number(req.query.employeeId);
    if (Number.isNaN(employeeId)) {
      return res.status(400).json({ error: 'invalid_employee_id_filter' });
    }
    return res.json(payrollRecords.filter((item) => item.employeeId === employeeId));
  }
  return res.json(payrollRecords);
});

app.get('/api/payroll/:id', (req, res) => {
  const payroll = payrollRecords.find((item) => item.id === Number(req.params.id));
  if (!payroll) return res.status(404).json({ error: 'payroll_not_found' });
  return res.json(payroll);
});

app.post('/api/payroll', (req, res) => {
  const { employeeId, payPeriod, grossPay, deductions } = req.body || {};
  if (
    !employeeId ||
    !payPeriod ||
    typeof grossPay !== 'number' ||
    typeof deductions !== 'number' ||
    grossPay < 0 ||
    deductions < 0 ||
    deductions > grossPay
  ) {
    return res.status(400).json({ error: 'invalid_payroll_request' });
  }

  const employeeExists = employees.some((item) => item.id === Number(employeeId));
  if (!employeeExists) {
    return res.status(404).json({ error: 'employee_not_found_for_payroll' });
  }

  const payroll = {
    id: nextPayrollId++,
    employeeId: Number(employeeId),
    payPeriod,
    grossPay,
    deductions,
    netPay: grossPay - deductions,
    currency: 'USD'
  };

  payrollRecords.push(payroll);
  return res.status(201).json(payroll);
});

app.put('/api/payroll/:id', (req, res) => {
  const index = payrollRecords.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'payroll_not_found' });

  const { employeeId, payPeriod, grossPay, deductions } = req.body || {};
  if (
    !employeeId ||
    !payPeriod ||
    typeof grossPay !== 'number' ||
    typeof deductions !== 'number' ||
    grossPay < 0 ||
    deductions < 0 ||
    deductions > grossPay
  ) {
    return res.status(400).json({ error: 'invalid_payroll_request' });
  }

  const employeeExists = employees.some((item) => item.id === Number(employeeId));
  if (!employeeExists) {
    return res.status(404).json({ error: 'employee_not_found_for_payroll' });
  }

  const updated = {
    id: payrollRecords[index].id,
    employeeId: Number(employeeId),
    payPeriod,
    grossPay,
    deductions,
    netPay: grossPay - deductions,
    currency: 'USD'
  };

  payrollRecords[index] = updated;
  return res.json(updated);
});

app.patch('/api/payroll/:id', (req, res) => {
  const index = payrollRecords.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'payroll_not_found' });

  const body = req.body || {};
  const allowedFields = ['employeeId', 'payPeriod', 'grossPay', 'deductions'];
  const providedKeys = Object.keys(body).filter((key) => allowedFields.includes(key));

  if (providedKeys.length === 0) {
    return res.status(400).json({ error: 'invalid_payroll_request' });
  }

  const current = payrollRecords[index];
  const employeeId = body.employeeId !== undefined ? Number(body.employeeId) : current.employeeId;
  const payPeriod = body.payPeriod !== undefined ? body.payPeriod : current.payPeriod;
  const grossPay = body.grossPay !== undefined ? body.grossPay : current.grossPay;
  const deductions = body.deductions !== undefined ? body.deductions : current.deductions;

  if (
    !employeeId ||
    Number.isNaN(employeeId) ||
    !payPeriod ||
    typeof payPeriod !== 'string' ||
    typeof grossPay !== 'number' ||
    typeof deductions !== 'number' ||
    grossPay < 0 ||
    deductions < 0 ||
    deductions > grossPay
  ) {
    return res.status(400).json({ error: 'invalid_payroll_request' });
  }

  const employeeExists = employees.some((item) => item.id === employeeId);
  if (!employeeExists) {
    return res.status(404).json({ error: 'employee_not_found_for_payroll' });
  }

  const updated = {
    ...current,
    employeeId,
    payPeriod,
    grossPay,
    deductions,
    netPay: grossPay - deductions
  };

  payrollRecords[index] = updated;
  return res.json(updated);
});

app.delete('/api/payroll/:id', (req, res) => {
  const index = payrollRecords.findIndex((item) => item.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'payroll_not_found' });

  payrollRecords.splice(index, 1);
  return res.status(204).send();
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Learning mock server listening at http://127.0.0.1:${PORT}`);
});
