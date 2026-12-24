import { Queue } from "bullmq";
import { createBullConnection } from "../lib/redis";

export type SceneWindow = {
  startTime?: number;
  endTime?: number;
};

export const identifyQueue = new Queue("identify", { connection: createBullConnection() });

export function enqueueIdentification(jobId: string, window?: SceneWindow) {
  return identifyQueue.add(
    "identify",
    {
      jobId,
      ...(window?.startTime !== undefined ? { startTime: window.startTime } : {}),
      ...(window?.endTime !== undefined ? { endTime: window.endTime } : {})
    },
    {
      jobId,
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 200,
      removeOnFail: 200
    }
  );
}
