import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

async function readFees() {
  const { rows } = await query(
    `SELECT base_fee::float8 AS "baseFee", discount_pct::float8 AS "discountPct"
     FROM fee_settings WHERE id = 1;`
  );
  return rows[0] ?? { baseFee: 0, discountPct: 0 };
}

// GET /api/fees
router.get('/', async (req, res, next) => {
  try {
    res.json(await readFees());
  } catch (error) {
    next(error);
  }
});

// PUT /api/fees
router.put('/', async (req, res, next) => {
  const baseFee = Number(req.body?.baseFee);
  const discountPct = Number(req.body?.discountPct);

  if (!Number.isFinite(baseFee) || baseFee < 0) {
    return res.status(400).json({ error: 'baseFee must be a number greater than or equal to 0.' });
  }

  if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
    return res.status(400).json({ error: 'discountPct must be a number between 0 and 100.' });
  }

  try {
    const { rows } = await query(
      `UPDATE fee_settings
       SET base_fee = $1, discount_pct = $2
       WHERE id = 1
       RETURNING base_fee::float8 AS "baseFee", discount_pct::float8 AS "discountPct";`,
      [baseFee, discountPct]
    );

    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

export default router;
