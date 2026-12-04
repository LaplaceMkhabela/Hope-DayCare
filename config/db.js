import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

// Connects using DATABASE_URL from your .env file:
// DATABASE_URL=postgresql://postgres:password@localhost:5432/myapp
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10, // Maximum concurrent connections in the pool
});

// Helper function to log queries or attach global error handling
export const query = (text, params) => pool.query(text, params);
