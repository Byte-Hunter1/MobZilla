import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: "custom" });
try {
  const { default: Result } = await vite.ssrLoadModule("/src/components/Result.jsx");
  const movie = {
    id: "tt1234567", title: "Test Series", year: "2020", mediaType: "tv", rating: 8,
    posterUrl: null, overview: "Series overview", cast: [], streaming: []
  };
  const render = (match) => renderToStaticMarkup(React.createElement(Result, {
    data: { match, confidence: 95, sourceType: "link", alternatives: [] }, onSave: () => {}
  }));

  const withEpisode = render({ ...movie, episode: {
    seasonNumber: 2, episodeNumber: 5, title: "The Fifth Episode",
    overview: "Episode overview", stillUrl: "https://image.tmdb.org/t/p/w500/still.jpg"
  } });
  assert.match(withEpisode, /S02 E05/);
  assert.match(withEpisode, /The Fifth Episode/);
  assert.match(withEpisode, /Episode overview/);
  assert.match(withEpisode, /still\.jpg/);
  assert.match(withEpisode, /Series overview/);

  const special = render({ ...movie, episode: {
    seasonNumber: 0, episodeNumber: 1, title: "Special", overview: "", stillUrl: null
  } });
  assert.match(special, /S00 E01/);
  assert.doesNotMatch(special, /episode-still/);

  const seriesOnly = render(movie);
  assert.doesNotMatch(seriesOnly, /episode-details/);
  assert.match(seriesOnly, /Series overview/);
  const film = render({ ...movie, mediaType: "movie", title: "Test Film" });
  assert.doesNotMatch(film, /episode-details/);
  assert.match(film, /Test Film/);
  console.log("result rendering checks passed");
} finally {
  await vite.close();
}
