// The Christmas relevance rules. Every accepted item gets a human readable reason,
// which is published in report.html so you can audit any decision.

const STRONG_TITLE = /\b(christmas|x-?mas|yuletide|santa claus|santa['’]s|nativity|krampus|grinch|scrooged?|mistletoe|jingle bells?|jingle all the way|saint nick|st\.? nick|north pole)\b/i;

// Uses of the words that do not make something a Christmas story.
const NOT_CHRISTMAS = /\b(christmas island|christmas jones|joe christmas|christmas in july|merry christmas,? mr\.? lawrence)\b/gi;
const PASSING = /\b(last|next|since|until|before|after|like a|than) (christmas|x-?mas)\b( eve| day)?/gi;

const CONTEXT = [
  /christmas eve/, /christmas day/, /christmas morning/, /christmas (office )?party/,
  /christmas trees?/, /christmas (present|gift)s?/, /christmas shopping/, /christmas spirit/,
  /christmas (pageant|play|concert|show|special|carol)s?/, /christmas (lights|decorations)/,
  /christmas (dinner|lunch|feast)/, /christmas (time|season|holidays?|vacation|break)/,
  /christmas (card|list|miracle|wish|bonus)/, /(for|at|this|over) christmas\b/,
  /celebrat\w+ christmas/, /(it is|it's|it’s) christmas/, /(approaches|approaching|comes to town).{0,20}christmas|christmas (approaches|is coming|arrives|nears)/,
  /santa claus/, /\bsanta\b(?! (fe|barbara|monica|cruz|ana|rosa|clarita|maria|marta)\b)/,
  /north pole/, /nativity/, /mistletoe/, /yuletide/, /stockings? (by|on|over) the (fire|chimney|mantel)/,
];

const clean = (s = '') => String(s).replace(/<[^>]+>/g, ' ').replace(NOT_CHRISTMAS, ' ');

export const titleEvidence = (title) => clean(title).match(STRONG_TITLE)?.[0] || null;

export function textEvidence(text) {
  const t = clean(text).replace(PASSING, ' ').toLowerCase();
  return [...new Set(CONTEXT.map((re) => t.match(re)?.[0]).filter(Boolean))];
}

const inSeason = (date) => /^\d{4}-(11|12)|^\d{4}-01-0[1-6]/.test(date || '');

/** Movies and standalone specials. A TMDB keyword alone is never enough. */
export function judgeMovie({ title, overview, keywords = [] }) {
  const inTitle = titleEvidence(title);
  const inText = textEvidence(overview);
  const tagged = keywords.some((k) => /^(christmas|xmas|santa claus|christmas eve|christmas horror)/i.test(k));
  if (inTitle && (!/^(north pole|scrooged?|grinch|jingle bells?|mistletoe)$/i.test(inTitle) || tagged || inText.length))
    return { ok: true, reason: `title: "${inTitle}"` };
  if (tagged && inText.length) return { ok: true, reason: `TMDB keyword + synopsis: "${inText[0]}"` };
  if (tagged && /\bchristmas\b/i.test(clean(overview).replace(PASSING, ' ')))
    return { ok: true, reason: 'TMDB keyword + synopsis mentions Christmas' };
  return { ok: false, reason: tagged ? 'keyword only, synopsis does not confirm' : 'no Christmas evidence' };
}

/** TV episodes. Airing in December is never enough on its own. */
export function judgeEpisode({ title, summary, airdate, showName }) {
  if (titleEvidence(showName) && /christmas|x-?mas/i.test(showName))
    return { ok: true, reason: `series is about Christmas: "${showName}"` };
  const inTitle = titleEvidence(title);
  const inText = textEvidence(summary);
  if (inTitle && /christmas|x-?mas|santa claus|nativity|yuletide|krampus/i.test(inTitle))
    return { ok: true, reason: `title: "${inTitle}"` };
  if (inTitle && inText.length) return { ok: true, reason: `title "${inTitle}" + summary "${inText[0]}"` };
  if (inText.length >= 2) return { ok: true, reason: `summary: "${inText.slice(0, 2).join('", "')}"` };
  if (inText.length === 1 && inSeason(airdate))
    return { ok: true, reason: `summary "${inText[0]}" + holiday-season air date` };
  return { ok: false, reason: 'no clear Christmas evidence' };
}
