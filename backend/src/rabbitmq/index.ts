import amqp from 'amqplib';
import { config } from '../config';
import { logger } from '../logger';

// The amqplib typings can differ between versions; to avoid coupling
// the rest of the code to those internals we keep the connection/channel
// as `any` while still validating behavior at runtime.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let connection: any | undefined;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let channel: any | undefined;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ensureChannel(): Promise<any> {
  if (!connection) {
    connection = await amqp.connect(config.rabbitmq.url);
  }

  if (!channel) {
    const ch = await connection.createChannel();
    await ch.assertQueue(config.rabbitmq.reportQueue, {
      durable: true,
      deadLetterExchange: '',
      deadLetterRoutingKey: config.rabbitmq.deadLetterQueue,
    });
    await ch.assertQueue(config.rabbitmq.deadLetterQueue, {
      durable: true,
    });
    channel = ch;
  }

  return channel;
}

export async function checkRabbit(): Promise<boolean> {
  await ensureChannel();
  return true;
}

export async function publishReportJob(message: unknown): Promise<void> {
  const ch = await ensureChannel();
  const payload = Buffer.from(JSON.stringify(message));
  const ok = ch.sendToQueue(config.rabbitmq.reportQueue, payload, {
    persistent: true,
  });
  if (!ok) {
    // Let the caller decide how to handle backpressure; for now we just log.
    logger.warn('RabbitMQ sendToQueue returned false (backpressure)');
  }
}

export async function closeRabbit(): Promise<void> {
  if (channel) {
    await channel.close();
    channel = undefined;
  }
  if (connection) {
    await connection.close();
    connection = undefined;
  }
}

