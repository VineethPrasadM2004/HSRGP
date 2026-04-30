import express from 'express';
import cors from 'cors';
import http from 'http';
import { config } from './config';
import { checkDb, closeDb } from './db';
import { checkRedis, closeRedis } from './redis';
import { checkRabbit, closeRabbit } from './rabbitmq';
import { logger } from './logger';
import authRoutes from './routes/auth.routes';
import reportRoutes from './routes/report.routes';
import adminUsersRoutes from './routes/admin.users.routes';
import adminTeamsRoutes from './routes/admin.teams.routes';
import adminReportsRoutes from './routes/admin.reports.routes';
import adminEmployeesRoutes from './routes/admin.employees.routes';
import adminNotificationsRoutes from './routes/admin.notifications.routes';
import hrRoutes from './routes/hr.routes';
import meRoutes from './routes/me.routes';
import meNotificationsRoutes from './routes/me.notifications.routes';
import financeRoutes from './routes/finance.routes';
import { initWebSocketServer } from './realtime/websocket';

const app = express();
const PORT = config.port;

// Never use '*' when credentials: true — browser rejects it. Always reflect the request origin.
const allowedOrigins = new Set(config.cors.allowedOrigins.filter((o) => o !== '*'));
if (allowedOrigins.size === 0) {
  allowedOrigins.add('http://localhost:8080').add('http://localhost:5173');
}
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, 'http://localhost:8080');
      }
      if (allowedOrigins.has(origin)) {
        return callback(null, origin);
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json());

// All API routes under /api so frontend can use a single base URL (e.g. http://localhost:4000/api)
const api = express.Router();
api.use('/auth', authRoutes);
api.use('/reports', reportRoutes);
api.use('/admin/users', adminUsersRoutes);
api.use('/admin/teams', adminTeamsRoutes);
api.use('/admin/reports', adminReportsRoutes);
api.use('/admin/employees', adminEmployeesRoutes);
api.use('/admin/notifications', adminNotificationsRoutes);
api.use('/hr', hrRoutes);
api.use('/me', meRoutes);
api.use('/me/notifications', meNotificationsRoutes);
api.use('/finance', financeRoutes);
app.use('/api', api);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'report-platform-api' });
});

app.get('/health/ready', async (_req, res) => {
  try {
    const [dbOk, redisOk, rabbitOk] = await Promise.all([
      checkDb().then(() => true).catch(() => false),
      checkRedis().then(() => true).catch(() => false),
      checkRabbit().then(() => true).catch(() => false),
    ]);

    const allOk = dbOk && redisOk && rabbitOk;
    res.status(allOk ? 200 : 503).json({
      status: allOk ? 'ready' : 'degraded',
      dependencies: {
        db: dbOk ? 'up' : 'down',
        redis: redisOk ? 'up' : 'down',
        rabbitmq: rabbitOk ? 'up' : 'down',
      },
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      error: err instanceof Error ? err.message : 'unknown',
    });
  }
});

// Basic error handler (placeholder to expand later)
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Unhandled error', { err });
  res.status(500).json({ error: 'Internal Server Error' });
});

const server = http.createServer(app);
initWebSocketServer(server);

server.listen(PORT, () => {
  logger.info(`Backend API (HTTP+WS) listening on port ${PORT}`);
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down...`);
  server.close(async () => {
    await Promise.allSettled([closeDb(), closeRedis(), closeRabbit()]);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

