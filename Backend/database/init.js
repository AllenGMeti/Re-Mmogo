// Usage: npm run init-db  -> connects to SQL Server and creates any missing tables
require('dotenv').config();
const { initializeDatabase } = require('./database');

initializeDatabase()
  .then(() => {
    console.log('Database ready');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Database initialisation failed:', error.message);
    process.exit(1);
  });
