import { Router } from 'express';

const router = Router();

// The browser session is a localStorage object, so logging out is client-side.
// This endpoint exists so the dashboards can call it and later switch to a
// cookie-based session without changing the frontend.
router.post('/logout', (req, res) => {
  res.status(204).end();
});

export default router;
