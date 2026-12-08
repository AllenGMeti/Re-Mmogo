// Database access layer for SQL Server.
// Controllers use getDb().get / all / run with "?" placeholders and never touch the driver directly.
const { AsyncLocalStorage } = require('async_hooks');
const bcrypt = require('bcryptjs');
const { TABLES, INDEXES } = require('./schema');

let driver;
let baseAdapter;

// Inside withTransaction(), getDb() returns an adapter bound to that transaction,
// so models and controllers join it automatically.
const transactionContext = new AsyncLocalStorage();

// "?" placeholders -> @p1, @p2 ... (the driver binds them by name)
const toNamedParams = (text) => {
  let index = 0;
  return text.replace(/\?/g, () => `@p${++index}`);
};

const makeAdapter = (activeDriver, tx) => ({
  async get(text, params = []) {
    const { rows } = await activeDriver.run(toNamedParams(text), params, { tx });
    return rows[0];
  },
  async all(text, params = []) {
    const { rows } = await activeDriver.run(toNamedParams(text), params, { tx });
    return rows;
  },
  // Returns { lastID, changes }. lastID is only set for INSERTs.
  async run(text, params = []) {
    const insert = /^\s*insert\b/i.test(text);
    const { lastID, changes } = await activeDriver.run(toNamedParams(text), params, { tx, insert });
    return { lastID, changes };
  }
});

// Pass `options.driver` to use another driver (the test-suite does this).
const initializeDatabase = async (options = {}) => {
  driver = options.driver || require('./mssqlDriver')();
  await driver.connect();
  baseAdapter = makeAdapter(driver, undefined);

  await createSchema();
  await seedDefaultData();
  return baseAdapter;
};

const createSchema = async () => {
  for (const table of TABLES) {
    if (!(await driver.tableExists(table.name))) {
      await driver.ddl(table.ddl);
    }
  }
  for (const index of INDEXES) {
    if (!(await driver.indexExists(index.name))) {
      await driver.ddl(index.ddl);
    }
  }
};

const seedDefaultData = async () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const adminPassword = process.env.ADMIN_PASSWORD || (isProduction ? null : 'Admin@123');
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@remmogo.com';

  if (!adminPassword) {
    console.log('No ADMIN_PASSWORD set - skipping default admin account');
    return;
  }

  const adminExists = await baseAdapter.get('SELECT id FROM users WHERE email = ?', [adminEmail]);
  if (!adminExists) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    await baseAdapter.run(
      `INSERT INTO users (email, password, full_name, role) VALUES (?, ?, ?, 'admin')`,
      [adminEmail, hashedPassword, 'System Administrator']
    );
    console.log(`Default admin user created (${adminEmail})`);
  }
};

const getDb = () => {
  const inTransaction = transactionContext.getStore();
  if (inTransaction) return inTransaction;
  if (!baseAdapter) {
    throw new Error('Database not initialized. Call initializeDatabase first.');
  }
  return baseAdapter;
};

// Runs fn(db) in a transaction; rolls back if it throws.
const withTransaction = async (fn) => {
  const existing = transactionContext.getStore();
  if (existing) return fn(existing); // already inside one: join it

  const tx = await driver.begin();
  const adapter = makeAdapter(driver, tx);
  try {
    const result = await transactionContext.run(adapter, () => fn(adapter));
    await driver.commit(tx);
    return result;
  } catch (error) {
    try {
      await driver.rollback(tx);
    } catch (rollbackError) {
      console.error('Rollback failed:', rollbackError.message);
    }
    throw error;
  }
};

// SQL Server error numbers 2601 / 2627 are unique-index / unique-constraint violations
const isUniqueViolation = (error) => error && (error.number === 2627 || error.number === 2601);

const audit = async (connection, userId, action, entityType, entityId, details) => {
  await connection.run(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)`,
    [userId, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
};

module.exports = { initializeDatabase, getDb, withTransaction, audit, isUniqueViolation };
