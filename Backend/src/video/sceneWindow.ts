export type SceneWindow = {
  startTime?: number;
  endTime?: number;
};

export type ResolvedSceneWindow = {
  startTime: number;
  endTime: number;
};

export function hasSceneWindow(window?: SceneWindow | null): window is SceneWindow {
  return window?.startTime !== undefined || window?.endTime !== undefined;
}

export function resolveSceneWindow(
  window: SceneWindow | null | undefined,
  duration: number
): ResolvedSceneWindow | null {
  const startTime = window?.startTime ?? 0;
  if (startTime >= duration) return null;
  const endTime = Math.min(window?.endTime ?? duration, duration);
  if (endTime <= startTime) return null;
  return { startTime, endTime };
}

export function sampleTimes(duration: number, window?: SceneWindow | null, maxFrames = 6) {
  const resolved = resolveSceneWindow(window, duration);
  if (!resolved) return [];
  const windowDuration = resolved.endTime - resolved.startTime;
  let points: number[];
  if (windowDuration <= 3) {
    points = [0.35, 0.7];
  } else if (windowDuration <= 6) {
    points = [0.2, 0.5, 0.8];
  } else if (windowDuration <= 15) {
    points = [0.12, 0.32, 0.52, 0.72, 0.88];
  } else {
    points = [0.1, 0.25, 0.42, 0.58, 0.75, 0.9];
  }
  const count = Math.min(points.length, Math.max(1, maxFrames));
  const lastSafeTime = Math.max(resolved.startTime, resolved.endTime - 0.05);
  return points
    .slice(0, count)
    .map((point) => Math.min(lastSafeTime, resolved.startTime + windowDuration * point));
}

export function sceneWindowCacheKey(window?: SceneWindow | null) {
  if (!hasSceneWindow(window)) return "full";
  return `${window.startTime ?? 0}-${window.endTime ?? "end"}`;
}
