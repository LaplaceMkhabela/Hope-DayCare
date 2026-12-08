import { Router } from 'express';
import { query } from '../../config/db.js';
import { loadSession, requireRole } from '../auth/session.js';
import { formatMonth, currentMonthStart } from '../common/dates.js';

const router = Router();
router.use(loadSession, requireRole('staff'));

const money = (value) => `R ${Number(value).toFixed(2)}`;

async function absentToday() {
  const { rows } = await query(
    `SELECT c.first_name || ' ' || c.surname AS name
     FROM children c
     LEFT JOIN attendance a
       ON a.child_id = c.id AND a.attendance_date = CURRENT_DATE
     WHERE c.status = 'enrolled'
       AND COALESCE(a.present, false) = false
     ORDER BY c.first_name, c.surname;`
  );

  if (!rows.length) return 'No enrolled children are marked absent today.';

  return `${rows.length} child${rows.length === 1 ? '' : 'ren'} not marked present today: ${rows
    .map((row) => row.name)
    .join(', ')}.`;
}

async function unpaidThisMonth() {
  const month = currentMonthStart();
  const { rows } = await query(
    `SELECT u.first_name || ' ' || u.surname AS parent,
            p.amount::float8 AS amount,
            to_char(p.due_on, 'DD Mon YYYY') AS due
     FROM payments p
     JOIN users u ON u.id = p.parent_id
     WHERE p.status = 'unpaid' AND p.billing_month = $1
     ORDER BY u.first_name, u.surname;`,
    [month]
  );

  if (!rows.length) return `All payments for ${formatMonth(month)} are up to date.`;

  const total = rows.reduce((sum, row) => sum + Number(row.amount), 0);
  const detail = rows
    .map((row) => `${row.parent} — ${money(row.amount)} (due ${row.due})`)
    .join('; ');

  return `${money(total)} is outstanding for ${formatMonth(month)} across ${rows.length} bill${
    rows.length === 1 ? '' : 's'
  }: ${detail}.`;
}

async function staffOnDuty() {
  const { rows } = await query(
    `SELECT first_name || ' ' || surname AS name,
            COALESCE(job_title, 'Staff') AS job
     FROM users
     WHERE portal_role = 'staff' AND is_active = true
     ORDER BY first_name, surname;`
  );

  if (!rows.length) return 'No active staff accounts are on file.';

  return `Staff on file: ${rows.map((row) => `${row.name} (${row.job})`).join(', ')}.`;
}

async function parentReminder() {
  const month = currentMonthStart();
  const { rows } = await query(
    `SELECT u.first_name AS first_name,
            p.amount::float8 AS amount,
            to_char(p.due_on, 'DD Mon YYYY') AS due
     FROM payments p
     JOIN users u ON u.id = p.parent_id
     WHERE p.status = 'unpaid' AND p.billing_month = $1
     ORDER BY u.first_name;`,
    [month]
  );

  if (!rows.length) {
    return `All payments for ${formatMonth(month)} are up to date — there is nothing to remind parents about.`;
  }

  return rows
    .map(
      (row) =>
        `Hi ${row.first_name}, a friendly reminder that ${money(row.amount)} for ${formatMonth(
          month
        )} is still outstanding (due ${row.due}). Please settle it when you can. — Hope Day Care`
    )
    .join('\n\n');
}

async function overview() {
  const { rows } = await query(
    `SELECT
       count(*) FILTER (WHERE status = 'enrolled')::int AS enrolled,
       count(*) FILTER (WHERE status = 'pending')::int AS pending,
       count(*) FILTER (WHERE status = 'enrolled' AND sex = 'male')::int AS boys,
       count(*) FILTER (WHERE status = 'enrolled' AND sex = 'female')::int AS girls
     FROM children;`
  );

  const counts = rows[0];
  return `There are ${counts.enrolled} enrolled children (${counts.boys} boys, ${counts.girls} girls) and ${counts.pending} pending application${counts.pending === 1 ? '' : 's'}. Ask me about attendance, unpaid fees, staff or a parent reminder.`;
}

// POST /api/ai/chat  { message }
router.post('/chat', async (req, res, next) => {
  const message = String(req.body?.message ?? '').trim();

  if (!message) {
    return res.status(400).json({ error: 'message is required.' });
  }

  if (message.length > 500) {
    return res.status(400).json({ error: 'message must be 500 characters or fewer.' });
  }

  const text = message.toLowerCase();

  try {
    let reply;

    if (text.includes('reminder') || text.includes('draft')) {
      reply = await parentReminder();
    } else if (
      text.includes('unpaid') ||
      text.includes('outstanding') ||
      text.includes('owing') ||
      text.includes('total')
    ) {
      reply = await unpaidThisMonth();
    } else if (text.includes('absent') || text.includes('attendance')) {
      reply = await absentToday();
    } else if (text.includes('staff') || text.includes('duty')) {
      reply = await staffOnDuty();
    } else {
      reply = await overview();
    }

    res.json({ reply });
  } catch (error) {
    next(error);
  }
});

export default router;
