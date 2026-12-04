import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import usersRouter from './modules/users/users.routes.js';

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

// User endpoints: GET /users, POST /users
app.use('/users', usersRouter);

// JSON error handler (Express recognises it by the 4-argument signature)
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
