const KNOWN_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'io', 'ai', 'in', 'co', 'me', 'dev', 'app',
  'tech', 'cloud', 'jobs', 'biz', 'info', 'xyz', 'online', 'site', 'pro', 'live', 'us', 'uk', 'ca',
  'au', 'de', 'fr', 'eu', 'nl', 'be', 'ch', 'sg', 'ae', 'za', 'nz', 'jp', 'cn', 'ie', 'se', 'no',
  'dk', 'fi', 'es', 'it', 'pl', 'br', 'mx', 'il', 'at', 'ly', 'tv', 'cc', 'so', 'world', 'email',
  'solutions', 'services', 'agency', 'company', 'group', 'systems', 'software', 'network', 'website',
  'space', 'digital', 'today', 'work', 'careers', 'social', 'center', 'technology', 'consulting',
  'capital', 'finance', 'engineering', 'institute', 'academy', 'international', 'media', 'life',
  'one', 'link', 'store', 'shop', 'design', 'studio', 'guru', 'global', 'page', 'cool',
]);

const EMAIL_CANDIDATE_PATTERN = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+/gi;
const VALID_EMAIL_PATTERN = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Z0-9-]+\.)+[A-Z]{2,}$/i;

function trimEmailPunctuation(value) {
  return String(value || '')
    .trim()
    .replace(/^[<([{\s]+|[>\])},;:'"\s]+$/g, '');
}

function repairDomain(domain) {
  const labels = String(domain || '')
    .toLowerCase()
    .split('.')
    .filter(Boolean)
    .map((label) => label.replace(/[^a-z0-9-]/g, ''))
    .filter(Boolean);

  if (labels.length < 2) return '';

  // Prefer the longest valid suffix first so domains such as `example.co.uk`
  // remain intact. This also repairs `example.comImmediate` and
  // `example.com.companyName` when text was appended without a separator.
  for (let index = labels.length - 1; index >= 1; index -= 1) {
    const label = labels[index];
    if (KNOWN_TLDS.has(label)) return `${labels.slice(0, index + 1).join('.')}`;
  }

  for (let index = labels.length - 1; index >= 1; index -= 1) {
    const label = labels[index];
    const appendedTld = [...KNOWN_TLDS].find((tld) => label.startsWith(tld) && label.length - tld.length <= 16);
    if (appendedTld) return `${labels.slice(0, index).join('.')}.${appendedTld}`;
  }

  return '';
}

export function normalizeEmail(value) {
  const candidate = trimEmailPunctuation(value).replace(/^mailto:/i, '');
  const atIndex = candidate.lastIndexOf('@');
  if (atIndex <= 0) return '';

  const local = candidate.slice(0, atIndex).replace(/[^a-z0-9.!#$%&'*+/=?^_`{|}~-]/gi, '');
  const domain = repairDomain(candidate.slice(atIndex + 1));
  const normalized = `${local}@${domain}`.toLowerCase();
  return domain && VALID_EMAIL_PATTERN.test(normalized) ? normalized : '';
}

export function extractEmailAddresses(value) {
  const source = String(value || '');
  const matches = source.match(EMAIL_CANDIDATE_PATTERN) || [];
  return [...new Set(matches.map(normalizeEmail).filter(Boolean))];
}

