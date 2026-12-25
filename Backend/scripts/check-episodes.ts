import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The production modules validate configuration at import time. No live services are used here.
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.REDIS_URL = "redis://127.0.0.1:1";
process.env.JWT_SECRET = "test-secret-at-least-16-characters";
process.env.GEMINI_API_KEY = "test-key";
process.env.TMDB_API_KEY = "test-key";

// The identification module imports queue and Redis singletons at load time.
// Replace them before loading it so the checks never open network connections.
for (const [modulePath, exports] of [
  ["../src/lib/redis", { redis: { get: async () => null, set: async () => "OK" } }],
  ["../src/queues/identify.queue", { enqueueIdentification: async () => null }],
  ["../src/video/ffmpeg", {
    probeVideo: async () => ({ duration: 10 }),
    extractFrames: async () => {
      const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mobzilla-frames-"));
      const frame = path.join(directory, "frame.jpg");
      await fs.writeFile(frame, "mock frame");
      return { directory, frames: [frame], timestamps: [1] };
    },
    formatTimestamps: () => "00:01"
  }]
] as const) {
  const filename = require.resolve(modulePath);
  require.cache[filename] = { id: filename, filename, loaded: true, exports } as NodeModule;
}

async function main() {
  const { analyzeWithGemini } = await import("../src/ai/gemini.client");
  const { fetchTvEpisode } = await import("../src/movies/tmdb.client");
  const { getTvEpisode } = await import("../src/movies/movie.service");
  const { inspectUrl } = await import("../src/video/url");
  const { processIdentificationJob } = await import("../src/services/identification.service");
  const { prisma } = await import("../src/lib/prisma");

  type Job = { id: string; sourceType: string; sourceUrl: string | null; localPath: string | null; inputLabel: string };
  const ids = {
    first: "episode0001",
    second: "episode0002",
    series: "series00001",
    movie: "movie000001",
    invalid: "invalid0001",
    missing: "missing0001",
    failure: "failure0001",
    uncertain: "uncertain001"
  };
  const jobs = new Map<string, Job>();
  const completed = new Map<string, any>();
  const cache = new Map<string, any>();
  const tmdbEpisodeRequests: string[] = [];
  let geminiRequests = 0;

  (prisma.identificationJob as any).findUnique = async ({ where }: any) => jobs.get(where.id) || null;
  (prisma.identificationJob as any).update = async ({ where, data }: any) => {
    if (data.status === "completed") completed.set(where.id, data.result);
    return data;
  };
  (prisma.lookupCache as any).findUnique = async ({ where }: any) => {
    const payload = cache.get(where.key);
    return payload ? { payload } : null;
  };
  (prisma.lookupCache as any).upsert = async ({ where, create }: any) => {
    cache.set(where.key, create.payload);
    return create;
  };

  function candidate(title: string, mediaType: string, numbers: Record<string, unknown> = {}) {
    return { title, mediaType, confidence: 95, explanation: "Episode number shown in clip credits", ...numbers };
  }
  function geminiResponse(candidates: unknown[]) {
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      scene: { description: "Scene from the clip" }, candidates, similar: []
    }) }] } }] });
  }
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("generativelanguage.googleapis.com")) {
      geminiRequests++;
      const body = JSON.parse(String(init?.body));
      const text = body.contents[0].parts.find((part: any) => part.text)?.text || "";
      assert.equal(body.generationConfig.responseSchema.properties.candidates.items.properties.season.type, "INTEGER");
      const id = Object.values(ids).find((value) => text.includes(value));
      if (id === ids.movie) return geminiResponse([candidate("Test Film", "movie", { season: 1, episode: 2 })]);
      if (id === ids.series) return geminiResponse([candidate("Test Series", "series")]);
      if (id === ids.invalid) return geminiResponse([candidate("Test Series", "series", { season: -1, episode: 3 })]);
      if (id === ids.missing) return geminiResponse([candidate("Test Series", "series", { season: 1 })]);
      if (id === ids.failure) return geminiResponse([candidate("Test Series", "series", { season: 3, episode: 7 })]);
      if (id === ids.uncertain) return geminiResponse([candidate("Test Series", "series", {
        season: 2, episode: 8, confidence: 60
      })]);
      if (id === ids.second) return geminiResponse([candidate("Test Series", "series", { season: 2, episode: 6 })]);
      if (id === ids.first && text.includes("t=600")) {
        return geminiResponse([candidate("Test Series", "series", { season: 2, episode: 9 })]);
      }
      return geminiResponse([candidate("Test Series", "series", { season: 2, episode: 5 }), candidate("Test Film", "movie")]);
    }
    if (url.includes("youtube.com/oembed")) return Response.json({ title: "A clip" });
    if (url.includes("youtube.com/watch")) return new Response("", { status: 404 });
    if (url.includes("i.ytimg.com")) {
      return url.includes("maxresdefault") ? new Response(new Uint8Array(2100)) : new Response("", { status: 404 });
    }
    const parsed = new URL(url);
    if (parsed.pathname === "/3/search/tv") return Response.json({ results: [{ id: 101 }] });
    if (parsed.pathname === "/3/search/movie") return Response.json({ results: [{ id: 202 }] });
    if (parsed.pathname === "/3/tv/101") return Response.json({
      id: 101, name: "Test Series", first_air_date: "2020-01-01", overview: "Series overview",
      external_ids: { imdb_id: "tt1234567" }
    });
    if (parsed.pathname === "/3/movie/202") return Response.json({
      id: 202, title: "Test Film", release_date: "2021-01-01", overview: "Movie overview",
      external_ids: { imdb_id: "tt7654321" }
    });
    if (parsed.pathname.includes("/season/")) {
      tmdbEpisodeRequests.push(parsed.pathname);
      if (parsed.pathname.endsWith("/season/3/episode/7")) return new Response("", { status: 500 });
      if (parsed.pathname.endsWith("/season/4/episode/4")) {
        return Response.json({ season_number: 4, episode_number: 3, name: "Wrong episode" });
      }
      if (parsed.pathname.endsWith("/season/4/episode/5")) {
        return Response.json({ season_number: 4, episode_number: 5 });
      }
      const match = parsed.pathname.match(/season\/(\d+)\/episode\/(\d+)$/);
      assert.ok(match);
      const season = Number(match[1]);
      const episode = Number(match[2]);
      return Response.json({ season_number: season, episode_number: episode,
        name: `Episode ${episode}`, overview: `Overview ${episode}`, still_path: `/still-${episode}.jpg` });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const parsed = await analyzeWithGemini([{ text: "schema check" }]);
    assert.deepEqual([parsed.candidates[0].season, parsed.candidates[0].episode], [2, 5]);
    assert.equal(inspectUrl(`https://youtu.be/${ids.first}?t=600`)?.url,
      `https://www.youtube.com/watch?v=${ids.first}&t=600`);
    const special = await fetchTvEpisode(101, 0, 1);
    assert.deepEqual(special, { seasonNumber: 0, episodeNumber: 1, title: "Episode 1",
      overview: "Overview 1", stillUrl: "https://image.tmdb.org/t/p/w500/still-1.jpg" });
    const beforeInvalid = tmdbEpisodeRequests.length;
    assert.equal(await fetchTvEpisode(101, -1, 1), null);
    assert.equal(await fetchTvEpisode(101, 1, 0), null);
    assert.equal(tmdbEpisodeRequests.length, beforeInvalid);
    assert.equal(await fetchTvEpisode(101, 4, 4), null);
    assert.equal(await fetchTvEpisode(101, 4, 5), null);
    assert.equal(await getTvEpisode({ mediaType: "movie", tmdbId: 202 } as any, 1, 2), null);
    assert.equal(tmdbEpisodeRequests.length, beforeInvalid + 2);

    async function run(jobId: string, videoId: string, suffix = "") {
      jobs.set(jobId, { id: jobId, sourceType: "link", sourceUrl: `https://www.youtube.com/watch?v=${videoId}${suffix}`,
        inputLabel: videoId, localPath: null });
      await processIdentificationJob(jobId);
      return completed.get(jobId);
    }
    const first = await run("first", ids.first);
    assert.deepEqual([first.match.episode.seasonNumber, first.match.episode.episodeNumber], [2, 5]);
    assert.equal(first.match.episode.title, "Episode 5");
    assert.equal(first.alternatives.length, 1);
    assert.equal(first.alternatives[0].mediaType, "movie");
    const second = await run("second", ids.second);
    assert.equal(second.match.episode.episodeNumber, 6);
    const timed = await run("timed", ids.first, "&t=600");
    assert.equal(timed.match.episode.episodeNumber, 9);
    assert.equal(cache.size, 3);
    const key = (url: string) => `yt:v2:${crypto.createHash("sha256").update(url).digest("hex")}`;
    assert.ok(cache.has(key(`https://www.youtube.com/watch?v=${ids.first}`)));
    assert.ok(cache.has(key(`https://www.youtube.com/watch?v=${ids.second}`)));
    assert.ok(cache.has(key(`https://www.youtube.com/watch?v=${ids.first}&t=600`)));
    const beforeCache = geminiRequests;
    const cached = await run("cached", ids.first);
    assert.deepEqual(cached, first);
    assert.equal(geminiRequests, beforeCache);

    async function runFile(jobId: string, videoId: string, content: string) {
      const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mobzilla-clip-"));
      const localPath = path.join(directory, "clip.mp4");
      await fs.writeFile(localPath, content);
      jobs.set(jobId, { id: jobId, sourceType: "file", sourceUrl: null, localPath, inputLabel: `${videoId}.mp4` });
      try {
        await processIdentificationJob(jobId);
        return completed.get(jobId);
      } finally {
        await fs.rm(directory, { recursive: true, force: true });
      }
    }
    const firstFile = await runFile("first-file", ids.first, "first episode clip");
    const secondFile = await runFile("second-file", ids.second, "second episode clip");
    assert.equal(firstFile.match.episode.episodeNumber, 5);
    assert.equal(secondFile.match.episode.episodeNumber, 6);
    assert.ok(cache.has(`file:v2:${crypto.createHash("sha256").update("first episode clip").digest("hex")}`));
    assert.ok(cache.has(`file:v2:${crypto.createHash("sha256").update("second episode clip").digest("hex")}`));

    assert.equal((await run("series", ids.series)).match.episode, undefined);
    const movie = await run("movie", ids.movie);
    assert.equal(movie.match.mediaType, "movie");
    assert.equal(movie.match.episode, undefined);
    assert.equal((await run("invalid", ids.invalid)).match.episode, undefined);
    assert.equal((await run("missing", ids.missing)).match.episode, undefined);
    assert.equal((await run("uncertain", ids.uncertain)).match.episode, undefined);
    const requestsBeforeFailure = tmdbEpisodeRequests.length;
    const failure = await run("failure", ids.failure);
    assert.equal(failure.match.title, "Test Series");
    assert.equal(failure.match.episode, undefined);
    assert.equal(tmdbEpisodeRequests.length, requestsBeforeFailure + 1);
  } finally {
    globalThis.fetch = originalFetch;
    await prisma.$disconnect();
  }
  console.log("episode identification checks passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
