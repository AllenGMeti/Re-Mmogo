// SQL Server driver (node-mssql / tedious). The rest of the app only talks to
// the small interface returned here, via database.js.
const sql = require('mssql');

const buildConfig = () => {
  // Either one connection string (Azure SQL / hosted providers)...
  if (process.env.DB_CONNECTION_STRING) return process.env.DB_CONNECTION_STRING;

  // ...or individual settings
  return {
    server: process.env.DB_SERVER || 'localhost',
    port: Number(process.env.DB_PORT || 1433),
    database: process.env.DB_NAME || 're_mmogo',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: {
      encrypt: process.env.DB_ENCRYPT !== 'false',
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true'
    },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    connectionTimeout: 30000,
    requestTimeout: 30000
  };
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Azure SQL's free tier pauses when idle and takes up to a minute to wake. While it does, logins fail
// with these errors before any statement runs, so retrying is safe.
const WAKING_ERRORS = [40613, 40197, 40501, 49918, 49919, 49920];
const isWaking = (error) => {
  const number = error.number || (error.originalError && error.originalError.number);
  return error.code === 'ELOGIN' || error.code === 'ESOCKET' || error.code === 'ETIMEOUT' || WAKING_ERRORS.includes(number);
};

const withWakeRetry = async (fn, { attempts, delayMs, label }) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= attempts || !isWaking(error)) throw error;
      console.log(`${label} failed (${error.code || error.number}); database may be waking up - retry ${attempt}/${attempts - 1}`);
      await sleep(delayMs);
    }
  }
};

const createMssqlDriver = () => {
  let pool;

  return {
    async connect() {
      pool = await withWakeRetry(() => new sql.ConnectionPool(buildConfig()).connect(), {
        attempts: 10,
        delayMs: 10000,
        label: 'Database connection'
      });
      pool.on('error', (error) => console.error('SQL pool error:', error.message));
    },

    // `tx` is a transaction from begin(); `insert` asks for the new identity value back.
    async run(text, params = [], { tx, insert } = {}) {
      const makeRequest = () => {
        const request = tx ? new sql.Request(tx) : pool.request();
        params.forEach((value, index) => request.input(`p${index + 1}`, value === undefined ? null : value));
        return request;
      };

      const statement = insert ? `${text}; SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;` : text;
      // Outside a transaction, a paused/waking database is retried; inside one we fail fast.
      const result = tx
        ? await makeRequest().query(statement)
        : await withWakeRetry(() => makeRequest().query(statement), { attempts: 4, delayMs: 8000, label: 'Query' });
      const rows = result.recordset || [];

      return {
        rows,
        changes: (result.rowsAffected && result.rowsAffected[0]) || 0,
        lastID: insert && rows[0] ? rows[0].id : undefined
      };
    },

    async begin() {
      const tx = new sql.Transaction(pool);
      await tx.begin();
      return tx;
    },
    commit: (tx) => tx.commit(),
    rollback: (tx) => tx.rollback(),

    async tableExists(name) {
      const result = await pool
        .request()
        .input('name', name)
        .query('SELECT 1 AS found FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = @name');
      return result.recordset.length > 0;
    },

    async indexExists(name) {
      const result = await pool
        .request()
        .input('name', name)
        .query('SELECT 1 AS found FROM sys.indexes WHERE name = @name');
      return result.recordset.length > 0;
    },

    // Plain DDL (no parameters)
    async ddl(text) {
      await pool.request().batch(text);
    },

    close: () => (pool ? pool.close() : Promise.resolve())
  };
};

module.exports = createMssqlDriver;
