// Year-end and management reports. Figures are computed from the source tables.
const { getDb } = require('../database/database');
const { roundMoney } = require('../utils/helpers');

const reportYear = (req) => (req.query.year ? parseInt(req.query.year, 10) : new Date().getFullYear());

// One row per active member: contributions, interest brought in, loans still owed.
const memberYearStats = (groupId, year) =>
  getDb().all(
    `SELECT u.id, u.full_name, gm.member_number,
       COALESCE((SELECT SUM(c.amount) FROM contributions c
                 WHERE c.group_id = gm.group_id AND c.member_id = u.id AND c.status = 'approved' AND c.[year] = ?), 0) AS total_contributions,
       COALESCE((SELECT SUM(lp.interest_paid) FROM loan_payments lp JOIN loans l ON l.id = lp.loan_id
                 WHERE l.group_id = gm.group_id AND lp.member_id = u.id AND lp.status = 'approved'
                   AND YEAR(lp.approved_at) = ?), 0) AS interest_paid,
       COALESCE((SELECT SUM(l.balance) FROM loans l
                 WHERE l.group_id = gm.group_id AND l.member_id = u.id AND l.status = 'active'), 0) AS outstanding_loans
     FROM group_members gm JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = ? AND gm.status = 'active'
     ORDER BY u.full_name`,
    [year, year, groupId]
  );

exports.getYearEndReport = async (req, res) => {
  const year = reportYear(req);
  const members = await memberYearStats(req.groupId, year);

  const totalContributions = roundMoney(members.reduce((s, m) => s + m.total_contributions, 0));
  const totalInterest = roundMoney(members.reduce((s, m) => s + m.interest_paid, 0));
  // Interest earned by the group is shared equally between the members
  const interestShare = members.length ? roundMoney(totalInterest / members.length) : 0;
  const target = req.group.target_interest;

  const rows = members.map((m) => {
    const gross = roundMoney(m.total_contributions + interestShare);
    return {
      ...m,
      interest_share: interestShare,
      payout: gross,
      net_payout: roundMoney(gross - m.outstanding_loans),
      meets_target: m.interest_paid >= target
    };
  });

  const byInterest = [...rows].sort((a, b) => b.interest_paid - a.interest_paid);

  res.json({
    year,
    group_id: req.groupId,
    group_name: req.group.name,
    target_interest: target,
    total_members: members.length,
    total_contributions: totalContributions,
    total_interest_earned: totalInterest,
    interest_share_per_member: interestShare,
    members_meeting_target: rows.filter((r) => r.meets_target).length,
    most_interest: byInterest[0] || null,
    least_interest: byInterest[byInterest.length - 1] || null,
    members: rows,
    generated_at: new Date().toISOString()
  });
};

exports.getMemberRanking = async (req, res) => {
  const members = await memberYearStats(req.groupId, reportYear(req));
  const byInterest = [...members].sort((a, b) => b.interest_paid - a.interest_paid);
  const byContributions = [...members].sort((a, b) => b.total_contributions - a.total_contributions);

  res.json({
    most_interest: byInterest[0] || null,
    least_interest: byInterest[byInterest.length - 1] || null,
    highest_contributor: byContributions[0] || null,
    full_rankings: { by_interest: byInterest, by_contributions: byContributions }
  });
};

exports.getInterestReport = async (req, res) => {
  const members = (await memberYearStats(req.groupId, reportYear(req))).sort((a, b) => b.interest_paid - a.interest_paid);
  const total = roundMoney(members.reduce((s, m) => s + m.interest_paid, 0));

  res.json({
    members: members.map((m) => ({ id: m.id, full_name: m.full_name, member_number: m.member_number, total_interest: m.interest_paid })),
    summary: {
      total_interest: total,
      average_interest_per_member: members.length ? roundMoney(total / members.length) : 0,
      members_above_target: members.filter((m) => m.interest_paid >= req.group.target_interest).length
    }
  });
};

exports.getContributionReport = async (req, res) => {
  const year = reportYear(req);
  const db = getDb();
  const yearlyTarget = roundMoney(req.group.monthly_contribution * 12);

  const monthly = await db.all(
    `SELECT [month], COUNT(*) AS number_of_contributions, SUM(amount) AS total_amount,
            SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END) AS approved_amount,
            SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) AS pending_amount
     FROM contributions WHERE group_id = ? AND [year] = ? AND status <> 'rejected'
     GROUP BY [month] ORDER BY [month]`,
    [req.groupId, year]
  );

  const members = (await memberYearStats(req.groupId, year)).map((m) => ({
    full_name: m.full_name,
    member_number: m.member_number,
    total_contributed: m.total_contributions,
    status: m.total_contributions >= yearlyTarget ? 'Full' : 'Partial'
  }));

  res.json({
    year,
    yearly_target_per_member: yearlyTarget,
    monthly_breakdown: monthly,
    member_breakdown: members,
    total_contributions: roundMoney(members.reduce((s, m) => s + m.total_contributed, 0))
  });
};

exports.getLoanReport = async (req, res) => {
  const db = getDb();

  const activeLoans = await db.all(
    `SELECT u.full_name, gm.member_number, l.principal_amount, l.balance, l.interest_rate,
            l.application_date, l.disbursement_date, (l.principal_amount - l.balance) AS amount_repaid
     FROM loans l
     JOIN users u ON l.member_id = u.id
     JOIN group_members gm ON gm.user_id = u.id AND gm.group_id = l.group_id
     WHERE l.group_id = ? AND l.status = 'active'
     ORDER BY l.application_date DESC`,
    [req.groupId]
  );

  const performance = await db.get(
    `SELECT COUNT(*) AS total_loans,
            COALESCE(SUM(principal_amount), 0) AS total_principal,
            COALESCE(SUM(CASE WHEN status = 'active' THEN balance END), 0) AS outstanding_balance,
            COALESCE(AVG(principal_amount), 0) AS average_loan_size,
            COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_loans,
            COUNT(CASE WHEN status = 'active' THEN 1 END) AS active_loans_count
     FROM loans WHERE group_id = ? AND status IN ('active', 'completed')`,
    [req.groupId]
  );

  res.json({
    active_loans: activeLoans,
    performance: {
      ...performance,
      repayment_rate: performance.total_principal > 0
        ? roundMoney(((performance.total_principal - performance.outstanding_balance) / performance.total_principal) * 100)
        : 0
    }
  });
};
