// SQL Server (T-SQL) schema. Applied automatically on startup; only missing objects are created.
// Note: loan_payments.member_id has no ON DELETE CASCADE because SQL Server forbids multiple
// cascade paths (users -> loans -> loan_payments already cascades).

const TABLES = [
  {
    name: 'users',
    ddl: `CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  email NVARCHAR(255) NOT NULL UNIQUE,
  password NVARCHAR(255) NOT NULL,
  full_name NVARCHAR(255) NOT NULL,
  role NVARCHAR(50) NOT NULL DEFAULT 'member',
  group_id INT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    name: 'groups',
    ddl: `CREATE TABLE groups (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL,
  registration_number NVARCHAR(100) NULL,
  description NVARCHAR(MAX) NULL,
  monthly_contribution DECIMAL(10,2) NOT NULL DEFAULT 1000.00,
  interest_rate DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  target_interest DECIMAL(10,2) NOT NULL DEFAULT 5000.00,
  created_by INT NULL REFERENCES users(id),
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    name: 'group_members',
    ddl: `CREATE TABLE group_members (
  id INT IDENTITY(1,1) PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_number NVARCHAR(50) NULL,
  is_signatory BIT NOT NULL DEFAULT 0,
  join_date DATE NOT NULL DEFAULT (CAST(GETDATE() AS DATE)),
  status NVARCHAR(50) NOT NULL DEFAULT 'active',
  total_contributions DECIMAL(10,2) NOT NULL DEFAULT 0,
  total_interest_earned DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
  CONSTRAINT uq_group_user UNIQUE (group_id, user_id)
)`
  },
  {
    name: 'contributions',
    ddl: `CREATE TABLE contributions (
  id INT IDENTITY(1,1) PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount DECIMAL(10,2) NOT NULL,
  [month] INT NULL,
  [year] INT NULL,
  payment_date DATE NULL,
  proof_of_payment NVARCHAR(500) NULL,
  status NVARCHAR(50) NOT NULL DEFAULT 'pending',
  approved_by INT NULL REFERENCES users(id),
  approved_at DATETIME2 NULL,
  notes NVARCHAR(MAX) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    name: 'loans',
    ddl: `CREATE TABLE loans (
  id INT IDENTITY(1,1) PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  principal_amount DECIMAL(10,2) NOT NULL,
  balance DECIMAL(10,2) NOT NULL,
  interest_rate DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  monthly_interest DECIMAL(10,2) NULL,
  status NVARCHAR(50) NOT NULL DEFAULT 'pending',
  application_date DATE NOT NULL DEFAULT (CAST(GETDATE() AS DATE)),
  approval_date DATE NULL,
  approved_by_signatory1 INT NULL REFERENCES users(id),
  approved_by_signatory2 INT NULL REFERENCES users(id),
  disbursement_date DATE NULL,
  total_paid DECIMAL(10,2) NOT NULL DEFAULT 0,
  notes NVARCHAR(MAX) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    name: 'loan_payments',
    ddl: `CREATE TABLE loan_payments (
  id INT IDENTITY(1,1) PRIMARY KEY,
  loan_id INT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  member_id INT NOT NULL REFERENCES users(id),
  amount DECIMAL(10,2) NOT NULL,
  interest_paid DECIMAL(10,2) NULL,
  principal_paid DECIMAL(10,2) NULL,
  payment_date DATE NULL,
  proof_of_payment NVARCHAR(500) NULL,
  status NVARCHAR(50) NOT NULL DEFAULT 'pending',
  approved_by INT NULL REFERENCES users(id),
  approved_at DATETIME2 NULL,
  notes NVARCHAR(MAX) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    // Proof-of-payment files are stored here, not on disk, so they survive redeploys and
    // hosts without a persistent disk. Kept out of the main tables so list queries stay light.
    name: 'payment_proofs',
    ddl: `CREATE TABLE payment_proofs (
  id INT IDENTITY(1,1) PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind NVARCHAR(20) NOT NULL,
  ref_id INT NOT NULL,
  file_name NVARCHAR(255) NULL,
  mime_type NVARCHAR(100) NOT NULL,
  data VARBINARY(MAX) NOT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  },
  {
    name: 'audit_logs',
    ddl: `CREATE TABLE audit_logs (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NULL REFERENCES users(id),
  action NVARCHAR(255) NULL,
  entity_type NVARCHAR(100) NULL,
  entity_id INT NULL,
  details NVARCHAR(MAX) NULL,
  ip_address NVARCHAR(45) NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
)`
  }
];

const INDEXES = [
  { name: 'uq_groups_registration', ddl: `CREATE UNIQUE INDEX uq_groups_registration ON groups(registration_number) WHERE registration_number IS NOT NULL` },
  { name: 'uq_group_members_number', ddl: `CREATE UNIQUE INDEX uq_group_members_number ON group_members(member_number) WHERE member_number IS NOT NULL` },
  { name: 'idx_group_members_user', ddl: `CREATE INDEX idx_group_members_user ON group_members(user_id)` },
  { name: 'idx_contributions_group_member', ddl: `CREATE INDEX idx_contributions_group_member ON contributions(group_id, member_id)` },
  { name: 'idx_loans_group_status', ddl: `CREATE INDEX idx_loans_group_status ON loans(group_id, status)` },
  { name: 'idx_payment_proofs_ref', ddl: `CREATE INDEX idx_payment_proofs_ref ON payment_proofs(kind, ref_id)` },
  { name: 'idx_loan_payments_loan', ddl: `CREATE INDEX idx_loan_payments_loan ON loan_payments(loan_id)` },
  // One live (non-rejected) contribution per member per month
  { name: 'uq_contribution_month', ddl: `CREATE UNIQUE INDEX uq_contribution_month ON contributions(group_id, member_id, [month], [year]) WHERE status <> 'rejected'` }
];

module.exports = { TABLES, INDEXES };
