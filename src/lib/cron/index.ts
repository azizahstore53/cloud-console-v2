import { checkVpnServersHeartbeat } from "./vpnHeartbeat";
import { generateMonthlyInvoices } from "./billing/usageInvoicing";
import { runHourlyBillingCycle } from "../billing/usageBillingJob";

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Starts recurring system background jobs inside the dedicated worker process.
 * Uses overlap guards so slow runs never stack concurrently.
 */
export function initCronJobs(): () => void {
  console.log("[Cron] Initializing system cron jobs...");

  let heartbeatRunning = false;
  let hourlyBillingRunning = false;
  let monthlyInvoicingRunning = false;
  let lastInvoicedMonthKey = "";

  const runHeartbeat = async () => {
    if (heartbeatRunning) return;
    heartbeatRunning = true;
    try {
      await checkVpnServersHeartbeat();
    } catch (error) {
      console.error("[Cron] Error running vpnHeartbeat:", error);
    } finally {
      heartbeatRunning = false;
    }
  };

  const runBilling = async () => {
    if (process.env.ENABLE_HOURLY_BILLING_CRON === "false" || hourlyBillingRunning) return;
    hourlyBillingRunning = true;
    try {
      await runHourlyBillingCycle();
    } catch (error) {
      console.error("[Cron] Error running hourly usage billing:", error);
    } finally {
      hourlyBillingRunning = false;
    }
  };

  const checkMonthlyInvoices = async () => {
    const now = new Date();
    const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    // Run once on the 1st day of the month (UTC).
    if (now.getUTCDate() !== 1 || lastInvoicedMonthKey === monthKey || monthlyInvoicingRunning) {
      return;
    }

    monthlyInvoicingRunning = true;
    try {
      await generateMonthlyInvoices();
      lastInvoicedMonthKey = monthKey;
    } catch (error) {
      console.error("[Cron] Error running generateMonthlyInvoices:", error);
    } finally {
      monthlyInvoicingRunning = false;
    }
  };

  const heartbeatTimer = setInterval(runHeartbeat, FIVE_MINUTES_MS);
  const hourlyTimer = setInterval(() => {
    void runBilling();
    void checkMonthlyInvoices();
  }, ONE_HOUR_MS);

  // Trigger an initial monthly invoice check shortly after boot in case the container starts on the 1st.
  const startupTimer = setTimeout(() => {
    void checkMonthlyInvoices();
  }, 15_000);

  return () => {
    clearInterval(heartbeatTimer);
    clearInterval(hourlyTimer);
    clearTimeout(startupTimer);
  };
}
