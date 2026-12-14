import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeEpisode } from '../src/filter.js';

const ep = (title, summary, airdate = '1995-12-14', showName = 'Some Show') => judgeEpisode({ title, summary, airdate, showName }).ok;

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
