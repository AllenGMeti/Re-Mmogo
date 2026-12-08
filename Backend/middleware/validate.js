const { validationResult } = require('express-validator');

// Place after express-validator rules; responds 400 with the first message.
module.exports = (req, res, next) => {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array();
    return res.status(400).json({ error: errors[0].msg, errors });
  }
  next();
};
