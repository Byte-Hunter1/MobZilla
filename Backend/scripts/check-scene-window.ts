import assert from "assert";

process.env.DATABASE_URL ??= "postgresql://mobzilla:mobzilla@localhost:5433/mobzilla?schema=public";
process.env.REDIS_URL ??= "redis://localhost:6379";
process.env.JWT_SECRET ??= "test-jwt-secret-1234567890";

import { parseTimestampInput, uploadSchema, urlSchema } from "../src/validators/schemas";
import { resolveWindow, sampleTimes } from "../src/video/ffmpeg";

assert.strictEqual(parseTimestampInput(""), undefined);
assert.strictEqual(parseTimestampInput(undefined), undefined);
assert.strictEqual(parseTimestampInput(12.5), 12.5);
assert.strictEqual(parseTimestampInput("45"), 45);
assert.strictEqual(parseTimestampInput("1:30"), 90);
assert.strictEqual(parseTimestampInput("01:02:03.5"), 3723.5);
assert.ok(Number.isNaN(parseTimestampInput("1:75")));
assert.ok(Number.isNaN(parseTimestampInput("-5")));
assert.ok(Number.isNaN(parseTimestampInput("abc")));

const validUpload = uploadSchema.safeParse({
  body: { startTime: "0:15", endTime: "0:45" },
  query: {},
  params: {}
});
assert.strictEqual(validUpload.success, true);
if (validUpload.success) {
  assert.strictEqual(validUpload.data.body.startTime, 15);
  assert.strictEqual(validUpload.data.body.endTime, 45);
}

const validUrl = urlSchema.safeParse({
  body: { url: "https://www.youtube.com/watch?v=YoHD9XEInc0", startTime: 30 },
  query: {},
  params: {}
});
assert.strictEqual(validUrl.success, true);

const invertedRange = urlSchema.safeParse({
  body: { url: "https://www.youtube.com/watch?v=YoHD9XEInc0", startTime: "1:00", endTime: "0:30" },
  query: {},
  params: {}
});
assert.strictEqual(invertedRange.success, false);

const zeroEnd = uploadSchema.safeParse({
  body: { endTime: "0" },
  query: {},
  params: {}
});
assert.strictEqual(zeroEnd.success, false);

const clamped = resolveWindow(40, { startTime: 10, endTime: 90 });
assert.deepStrictEqual(clamped, { start: 10, end: 40 });

const times = sampleTimes(60, { startTime: 20, endTime: 30 });
assert.ok(times.length >= 2);
assert.ok(times.every((t) => t >= 20 && t <= 30));

assert.throws(() => resolveWindow(20, { startTime: 20 }), /earlier than the video duration/);
assert.throws(() => resolveWindow(20, { startTime: 5, endTime: 5.2 }), /at least 0.4 seconds/);

console.log("scene window checks passed");
