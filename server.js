import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import usersRouter from './modules/users/users.routes.js';
import dashboardRouter from './modules/dashboard/dashboard.routes.js';
import attendanceRouter from './modules/attendance/attendance.routes.js';
import childrenRouter from './modules/children/children.routes.js';
import paymentsRouter from './modules/payments/payments.routes.js';
import staffRouter from './modules/staff/staff.routes.js';
import feesRouter from './modules/fees/fees.routes.js';
import parentRouter from './modules/parent/parent.routes.js';
import aiRouter from './modules/ai/ai.routes.js';
import authRouter from './modules/auth/auth.routes.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Resolve __dirname in ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Parse JSON request bodies
app.use(express.json());

// Serve static files from the 'public' folder (automatically serves index.html at '/')
app.use(express.static(path.join(__dirname, 'public')));

// Example API route alongside your frontend
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// User endpoints: GET /users, POST /users, POST /users/login
app.use('/users', usersRouter);

// Dashboard APIs consumed by public/shared/api.js
app.use('/api/dashboard', dashboardRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/children', childrenRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/staff', staffRouter);
app.use('/api/fees', feesRouter);
app.use('/api/parent', parentRouter);
app.use('/api/ai', aiRouter);
app.use('/api/auth', authRouter);

// JSON error handler (Express recognises it by the 4-argument signature)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
