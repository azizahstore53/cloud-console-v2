import { prisma } from "../src/lib/prisma";
import { redisConnection } from "../src/lib/queue/redis";
import { vpnWorker } from "../src/lib/queue/vpnWorker";
import { initCronJobs } from "../src/lib/cron";

console.log("[Worker] Starting CloudConsole background worker & scheduler...");

vpnWorker.on("ready", () => {
  console.log("[Worker] BullMQ VPN worker connected and ready.");
});

vpnWorker.on("failed", (job, err) => {
  console.error(`[Worker] Job ${job?.id ?? "unknown"} failed:`, err);
});

const stopCronJobs = initCronJobs();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Worker] Received ${signal}. Shutting down gracefully...`);

  stopCronJobs();

  await Promise.allSettled([
    vpnWorker.close(),
    redisConnection.quit(),
    prisma.$disconnect(),
  ]);

  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
