import test from 'node:test';
import assert from 'node:assert/strict';
import { seriesFromTmdb, mergeSeries } from '../src/tmdb.js';

const cfg = { from: '1980-01-01', to: '2026-12-31', today: '2026-12-16' };
const show = {
  id: 1, name: 'Test Show', first_air_date: '2001-09-01', genres: [{ name: 'Kids' }, { name: 'Animation' }], type: 'Scripted',
  external_ids: { imdb_id: 'tt0000001' }, vote_count: 3000,
  'season/1': { episodes: [
    { id: 11, name: 'The Christmas Episode', overview: 'Everyone gets ready.', air_date: '2001-12-20', season_number: 1, episode_number: 3 },
    { id: 12, name: 'Pilot', overview: 'Last Christmas was awful, says Bob.', air_date: '2001-12-21', season_number: 1, episode_number: 4 },
    { id: 13, name: 'Future', overview: 'Santa Claus visits.', air_date: '2030-12-01', season_number: 1, episode_number: 5 },
  ] },
  'season/0': { episodes: [{ id: 14, name: 'Holiday Special', overview: 'Santa Claus and the north pole.', air_date: '2002-12-10', season_number: 0, episode_number: 1 }] },
};

test('TMDB episodes need Christmas evidence and a past air date', () => {
  const { series, rejected } = seriesFromTmdb(show, cfg);
  assert.deepEqual(series.videos.map((v) => v.title).sort(), ['Holiday Special', 'The Christmas Episode']);
  assert.ok(series.genres.includes('Children'));
  assert.equal(series.videos.find((v) => v.season === 0).id, 'tt0000001:0:1');
  assert.equal(rejected.length, 1); // the passing "last Christmas" mention
});

test('merging adds only missing episodes to a show we already have', () => {
  const { series } = seriesFromTmdb(show, cfg);
  const have = { type: 'series', id: 'cvs9', imdb: 'tt0000001', name: 'Test Show', year: 2001, videos: [{ id: 'tt0000001:1:3', title: 'The Christmas Episode', released: '2001-12-20T00:00:00.000Z' }] };
  const { added, addedEpisodes } = mergeSeries([have], [series]);
  assert.equal(added.length, 0);
  assert.equal(addedEpisodes, 1);
  assert.equal(have.videos.length, 2);
});

test('a show we do not have becomes a new series', () => {
  const { series } = seriesFromTmdb(show, cfg);
  assert.equal(mergeSeries([], [series]).added.length, 1);
});

test('bonus material is not an episode', () => {
  const s = { ...show, 'season/0': { episodes: [{ id: 21, name: 'Christmas Idents', overview: '', air_date: '2002-12-10', season_number: 0, episode_number: 2 }] } };
  const { series } = seriesFromTmdb(s, cfg);
  assert.ok(!series.videos.some((v) => /Idents/.test(v.title)));
});
