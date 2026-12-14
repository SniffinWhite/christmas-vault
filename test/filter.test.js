import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeMovie, judgeEpisode } from '../src/filter.js';

const movie = (title, overview, keywords = []) => judgeMovie({ title, overview, keywords }).ok;
const ep = (title, summary, airdate = '1995-12-14', showName = 'Some Show') => judgeEpisode({ title, summary, airdate, showName }).ok;

test('movies: accepts explicit Christmas films', () => {
  assert.ok(movie('A Christmas Story', 'A boy wants a BB gun.'));
  assert.ok(movie('Die Hard', 'A cop attends a Christmas party as thieves take the tower.', ['christmas']));
  assert.ok(movie('Home Alone', 'A boy is left behind on Christmas vacation.', ['christmas']));
});

test('movies: rejects generic, winter and weakly tagged films', () => {
  assert.equal(movie("Harry Potter and the Philosopher's Stone", 'A boy learns he is a wizard.', ['christmas']), false);
  assert.equal(movie('Snow Dogs', 'A dentist races sled dogs through an Alaskan winter.'), false);
  assert.equal(movie('Christmas Island', 'A naturalist studies crabs.'), false);
  assert.equal(movie('Sunset', 'Two friends drive to Santa Monica for New Year.'), false);
  assert.equal(movie('Turkey Day', 'A family gathers for Thanksgiving.'), false);
  assert.equal(movie('The Reunion', 'They have not spoken since last Christmas.'), false);
});

test('episodes: accepts verified Christmas episodes', () => {
  assert.ok(ep('Simpsons Roasting on an Open Fire', 'Homer gets no Christmas bonus and takes a job as a mall Santa.'));
  assert.ok(ep('Miracle on Evergreen Terrace', 'Bart accidentally burns the Christmas tree and presents on Christmas morning.'));
  assert.ok(ep("Marge Be Not Proud", 'Bart is caught shoplifting just before the family photo for the Christmas card.'));
  assert.ok(ep('The Strike', 'Frank revives Festivus, his alternative to Christmas. Kramer gets mistletoe.', '1997-12-18'));
  assert.ok(ep('A Very Sunny Christmas', ''));
});

test('episodes: rejects December, Thanksgiving, New Year and passing mentions', () => {
  assert.equal(ep('The Snowstorm', 'A blizzard traps the gang in the office.'), false);
  assert.equal(ep('The One With All the Thanksgivings', 'The friends recall their worst Thanksgivings.', '1998-11-19'), false);
  assert.equal(ep('The Millennium', 'Everyone plans a New Year party.', '1999-12-30'), false);
  assert.equal(ep('Road Trip', 'The boys head to Santa Barbara.'), false);
  assert.equal(ep('Old Flame', 'She has been acting strange since last Christmas.'), false);
  assert.equal(ep('Spring Fever', 'He still owes money from buying a Christmas present.', '1996-04-02'), false);
});
