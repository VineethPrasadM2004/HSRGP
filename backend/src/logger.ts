import fs from 'fs';
import path from 'path';
import { createLogger, format, transports } from 'winston';

const { combine, timestamp, json, colorize, printf } = format;

const logDir = 'logs';
try {
  fs.mkdirSync(path.resolve(logDir), { recursive: true });
} catch {
  // ignore if already exists or unwritable
}

const consoleFormat = combine(
  colorize(),
  timestamp(),
  printf(({ level, message, timestamp: ts, ...meta }) => {
    const metaString = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${ts} [${level}]: ${message}${metaString}`;
  })
);

export const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  transports: [
    new transports.Console({
      format: consoleFormat,
    }),
    new transports.File({
      filename: path.join(logDir, 'app.log'),
      format: combine(timestamp(), json()),
    }),
  ],
});

