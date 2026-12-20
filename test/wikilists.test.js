import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTables, parseBullets, inWindow, matchShows, variants } from '../src/wikilists.js';

const table = (head, rows) => `<table class="wikitable"><tbody><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row"><a href="/x">${c}</a></th>`)).join('')}</tr>`).join('')}</tbody></table>`;

const HTML = `
<div class="mw-heading mw-heading2"><h2 id="c">Current programming</h2></div>
${table(['Title', 'Premiere date', 'Current season', 'Source(s)'], [['Bluey', 'May 2, 2020', '3', '']])}
<div class="mw-heading mw-heading2"><h2 id="f">Former programming</h2></div>
${table(['Title', 'Premiere date', 'Finale date', 'Date(s) rerun', 'Note(s)'], [
  ['Rocko&#39;s Modern Life', 'September 18, 1993', 'November 24, 1996', '1997', ''],
  ['The Adventures of Pete &amp; Pete<sup>[1]</sup>', '1989 (shorts) February 9, 1991', '1990 (shorts) December 28, 1996', '', ''],
  ['Pinwheel', 'December 1, 1977', 'July 6, 1990', '', ''],
  ['Old Late Eighties', 'October 1, 1988', 'May 5, 1992', '', ''],
  ['Brand New Show', 'May 5, 2012', 'TBA', '', ''],
  ['Too Late', 'January 1, 2011', 'May 1, 2012', '', ''],
])}
${table(['Title', 'Premiere date', 'Source(s)'], [['Upcoming Show', '2027', 'x']])}
${table(['Title', 'Date(s) aired', 'Note(s)'], [['Aired Range', '1994–2008', ''], ['Still Going', '2001–present', '']])}
<div class="mw-heading mw-heading3"><h3 id="a">Acquired programming</h3></div>
<ul><li><a>Caillou</a> (October 17, 1997)<sup>[31]</sup></li><li>Ninjago (2012–present)</li><li>Bad Date Format</li></ul>
<div class="mw-heading mw-heading2"><h2 id="r">References</h2></div><ul><li>Cite (2020)</li></ul>`;

test('tables: only former tables, titles and years parsed', () => {
  const rows = parseTables(HTML);
  const names = rows.map((r) => r.title);
  assert.ok(names.includes('Bluey') && rows.find((r) => r.title === 'Bluey').current, 'current table parsed and flagged');
  assert.ok(!names.includes('Upcoming Show'), 'upcoming table skipped');
  assert.ok(names.includes("Rocko's Modern Life"));
  assert.ok(names.includes('The Adventures of Pete & Pete'));
  const pete = rows.find((r) => r.title.startsWith('The Adventures'));
  assert.deepEqual([pete.from, pete.to], [1989, 1996]);
  assert.equal(rows.find((r) => r.title === 'Brand New Show').current, true);
  const range = rows.find((r) => r.title === 'Aired Range');
  assert.deepEqual([range.from, range.to], [1994, 2008]);
  assert.equal(rows.find((r) => r.title === 'Still Going').current, true);
});

test('bullets: only under a former heading, with a year in parentheses', () => {
  const list = parseBullets(HTML.replace('<h2 id="f">Former programming</h2>', '<h2 id="f">Former programming</h2>'));
  assert.deepEqual(list.map((e) => e.title), ['Caillou', 'Ninjago']);
  const cur = parseBullets('<h2>Current programming</h2><ul><li>SpongeBob SquarePants (May 1, 1999)</li></ul><h2>Upcoming programming</h2><ul><li>Soon (2027)</li></ul>');
  assert.deepEqual(cur.map((e) => [e.title, e.current]), [['SpongeBob SquarePants', true]]);
  assert.equal(list[1].current, true);
  assert.equal(list[0].from, 1997);
});

test('window: programming from 1990 to 2010, former or still running', () => {
  const all = [...parseTables(HTML), ...parseBullets(HTML)];
  const kept = all.filter(inWindow).map((e) => e.title).sort();
  assert.deepEqual(kept, ['Aired Range', 'Caillou', 'Old Late Eighties', "Rocko's Modern Life", 'Still Going', 'The Adventures of Pete & Pete']);
});

test('match: same name, premiere within a year, prefers the right network', async () => {
  const shows = [
    { id: 1, name: 'Doug', premiered: '1991-08-11', network: { name: 'Nickelodeon' } },
    { id: 2, name: 'Doug', premiered: '1996-09-07', network: { name: 'ABC' } },
    { id: 3, name: 'Doug Clone', premiered: '1991-01-01' },
  ];
  const getJson = async (url) => (url.includes('q=Doug') ? shows.map((show) => ({ show })) : []);
  const r = await matchShows(getJson, [{ title: 'Doug', from: 1991 }, { title: 'Doug', from: 1996 }, { title: 'Nope', from: 1995 }], /nick/i);
  assert.deepEqual(r.matched.map((m) => m.show.id), [1, 2]);
  assert.deepEqual(r.unmatched.map((e) => e.title), ['Nope']);
});

test('match: late channel dates and title qualifiers', async () => {
  const lib = {
    'Courage the Cowardly Dog': [{ id: 7, name: 'Courage the Cowardly Dog', premiered: '1999-11-12', type: 'Animation', network: { name: 'Cartoon Network' } }],
    Doug: [{ id: 8, name: 'Doug', premiered: '1991-08-11', type: 'Animation', network: { name: 'Nickelodeon' } }],
    'Salute Your Shorts': [{ id: 6, name: 'Salute Your Shorts', premiered: '1991-11-09', type: 'Scripted', genres: ['Children'], network: { name: 'Nickelodeon' } }],
    Fake: [{ id: 9, name: 'Fake', premiered: '1950-01-01', type: 'Scripted', network: { name: 'CBS' } }],
  };
  const getJson = async (url) => (lib[decodeURIComponent(url.split('q=')[1])] || []).map((show) => ({ show }));
  const r = await matchShows(getJson, [
    { title: 'Courage the Cowardly Dog', from: 2002 },
    { title: 'Doug (original series)', from: 1992 },
    { title: 'Fake', from: 2001 },
    { title: 'Ben 10 shorts', from: 2007 },
    { title: 'Salute Your Shorts', from: 1991 },
  ], /cartoon network|nick/i);
  assert.deepEqual(r.matched.map((m) => m.show.id), [7, 8, 6]);
  assert.deepEqual(r.unmatched.map((e) => e.title), ['Fake', 'Ben 10 shorts']);
  assert.ok(variants('Nickelodeon Guts').includes('Guts'));
});

test('year items in navboxes are read, season headings are not', async () => {
  const { parseYearItems } = await import('../src/wikilists.js');
  const html = '<ul><li><a>Swamp Thing</a> (1990–1991)</li><li>Year 1 (1990–1991)</li><li>Eek! The Cat (1992–1997)</li><li>Some Show (2004)</li><li>No years here</li></ul>';
  const got = parseYearItems(html);
  assert.deepEqual(got.map((e) => [e.title, e.from]), [['Swamp Thing', 1990], ['Eek! The Cat', 1992], ['Some Show', 2004]]);
});
