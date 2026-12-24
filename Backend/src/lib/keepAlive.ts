import { log } from "./logger";

/**
 * Periodically pings the public health endpoint so Render's free tier
 * does not spin down the web service due to inactivity.
 */
export function startKeepAlive(baseUrl: string, intervalMs: number): () => void {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  if (!normalizedBase) {
    return () => {};
  }

  const healthUrl = normalizedBase.endsWith("/api/v1/health")
    ? normalizedBase
    : `${normalizedBase}/api/v1/health`;

  const ping = async () => {
    try {
      const response = await fetch(healthUrl, {
        method: "GET",
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) {
        log.error("keep-alive ping failed", { healthUrl, status: response.status });
      }
    } catch (error) {
      log.error("keep-alive ping error", {
        healthUrl,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  };

  log.info("keep-alive scheduler started", { healthUrl, intervalMs });
  const timer = setInterval(() => void ping(), intervalMs);
  timer.unref();

  return () => {
    clearInterval(timer);
  };
}
