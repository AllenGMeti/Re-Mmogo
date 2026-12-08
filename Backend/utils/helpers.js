// Small helpers shared across controllers
const crypto = require('crypto');

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

// Interest charged for one month on a balance (e.g. 20% of the balance)
const monthlyInterest = (balance, ratePercent) => roundMoney((Number(balance) * Number(ratePercent)) / 100);

const generateTempPassword = () => `Mm-${crypto.randomBytes(5).toString('hex')}`;

const todayISO = () => new Date().toISOString().split('T')[0];

module.exports = { roundMoney, monthlyInterest, generateTempPassword, todayISO };
