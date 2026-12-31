import assert from "assert";
import { uploadSchema, urlSchema } from "../src/validators/schemas";
import { resolveSceneWindow, sampleTimes, sceneWindowCacheKey } from "../src/video/sceneWindow";

assert.deepStrictEqual(uploadSchema.parse({ body: {}, query: {}, params: {} }).body, {});
assert.deepStrictEqual(
  uploadSchema.parse({ body: { startTime: "10", endTime: "25.5" }, query: {}, params: {} }).body,
  { startTime: 10, endTime: 25.5 }
);
assert.deepStrictEqual(
  uploadSchema.parse({ body: { startTime: "", endTime: "" }, query: {}, params: {} }).body,
  { startTime: undefined, endTime: undefined }
);
assert.strictEqual(uploadSchema.safeParse({ body: { startTime: -1 }, query: {}, params: {} }).success, false);
assert.strictEqual(uploadSchema.safeParse({ body: { startTime: "abc" }, query: {}, params: {} }).success, false);
assert.strictEqual(
  uploadSchema.safeParse({ body: { startTime: 20, endTime: 20 }, query: {}, params: {} }).success,
  false
);
assert.strictEqual(
  urlSchema.safeParse({
    body: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", startTime: 30, endTime: 10 },
    query: {},
    params: {}
  }).success,
  false
);

assert.deepStrictEqual(resolveSceneWindow({ startTime: 10, endTime: 90 }, 60), {
  startTime: 10,
  endTime: 60
});
assert.strictEqual(resolveSceneWindow({ startTime: 60 }, 60), null);

const windowTimes = sampleTimes(120, { startTime: 40, endTime: 55 });
assert.ok(windowTimes.length > 0);
assert.ok(windowTimes.every((time) => time >= 40 && time < 55));
assert.deepStrictEqual(sampleTimes(60, { startTime: 70 }), []);
assert.ok(sampleTimes(60).every((time) => time >= 0 && time < 60));
assert.notStrictEqual(sceneWindowCacheKey({ startTime: 10, endTime: 20 }), sceneWindowCacheKey());

console.log("scene window checks passed");
