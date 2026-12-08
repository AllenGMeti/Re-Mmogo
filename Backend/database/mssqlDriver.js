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

const createMssqlDriver = () => {
  let pool;

  return {
    async connect() {
      pool = await new sql.ConnectionPool(buildConfig()).connect();
    },

    // `tx` is a transaction from begin(); `insert` asks for the new identity value back.
    async run(text, params = [], { tx, insert } = {}) {
      const request = tx ? new sql.Request(tx) : pool.request();
      params.forEach((value, index) => request.input(`p${index + 1}`, value === undefined ? null : value));

      const statement = insert ? `${text}; SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;` : text;
      const result = await request.query(statement);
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
