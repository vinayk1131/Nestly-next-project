import amqp, { type ConfirmChannel } from "amqplib";

declare global {
  var importQueueChannel: Promise<ConfirmChannel> | undefined;
}

const queueName = process.env.IMPORT_QUEUE_NAME || "resident-imports";

async function getChannel() {
  const url = process.env.AMQP_URL;
  if (!url) throw new Error("AMQP_URL is required to queue large resident imports.");

  globalThis.importQueueChannel ??= amqp.connect(url).then(async connection => {
    connection.once("close", () => {
      globalThis.importQueueChannel = undefined;
    });
    const channel = await connection.createConfirmChannel();
    await channel.assertQueue(queueName, { durable: true });
    return channel;
  }).catch(error => {
    globalThis.importQueueChannel = undefined;
    throw error;
  });

  return globalThis.importQueueChannel;
}

export async function enqueueResidentImport(jobId: string) {
  const channel = await getChannel();
  channel.sendToQueue(queueName, Buffer.from(JSON.stringify({ jobId })), {
    contentType: "application/json",
    persistent: true,
  });
  await channel.waitForConfirms();
}