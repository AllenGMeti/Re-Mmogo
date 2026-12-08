// Proof-of-payment storage helpers (files live in the payment_proofs table)
const { getDb } = require('../database/database');
const { HttpError } = require('./http');

// Stores an uploaded multer file; returns the display name to keep on the payment row.
const saveProof = async (db, { kind, refId, groupId, file }) => {
  await db.run(
    `INSERT INTO payment_proofs (group_id, kind, ref_id, file_name, mime_type, data) VALUES (?, ?, ?, ?, ?, ?)`,
    [groupId, kind, refId, file.originalname.slice(0, 255), file.mimetype, file.buffer]
  );
  return file.originalname.slice(0, 255);
};

const sendProof = async (res, { kind, refId, groupId }) => {
  const proof = await getDb().get(
    `SELECT TOP 1 file_name, mime_type, data FROM payment_proofs
     WHERE group_id = ? AND kind = ? AND ref_id = ? ORDER BY id DESC`,
    [groupId, kind, refId]
  );
  if (!proof) throw new HttpError(404, 'No proof of payment was uploaded');

  res.setHeader('Content-Type', proof.mime_type);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(proof.file_name || 'proof')}`);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(proof.data);
};

module.exports = { saveProof, sendProof };
