/**
 * Phase 40.8 — merchant name clean-up.
 *
 * Bank descriptions carry noise: card-processor prefixes (SQ *, TST*, PAYPAL *),
 * store numbers, dates, card digits, reference codes, cities and provinces.
 * normalizeMerchant() strips that noise so "TIM HORTONS #1234 MISSISSAUGA ON"
 * and "TIM HORTONS 0567 TORONTO ON" share one key: "tim hortons".
 *
 * Pure function — no I/O. The key is what merchant memory and rules match on.
 */

export interface MerchantName {
  /** Lower-case, stable key used for memory and rules. '' when nothing is left. */
  key: string;
  /** Title-cased name to show people. */
  display: string;
}

/** Leading phrases added by banks and card processors. Order matters: longest first. */
const PREFIXES: string[] = [
  'interac e-transfer to', 'interac e-transfer from', 'interac e-transfer', 'interac etransfer',
  'e-transfer to', 'e-transfer from', 'e-transfer sent', 'e-transfer received', 'e-transfer',
  'send e-tfr', 'e-tfr', 'etransfer',
  'debit card purchase', 'point of sale purchase', 'point of sale', 'pos purchase', 'pos debit',
  'visa debit purchase', 'visa debit', 'interac purchase', 'debit purchase', 'purchase at',
  'contactless purchase', 'contactless', 'recurring payment', 'pre-authorized debit',
  'preauthorized debit', 'pre-auth debit', 'pre-authorized', 'preauthorized', 'online purchase',
  'online banking payment', 'online payment', 'bill payment', 'checkcard', 'check card',
  'purchase', 'payment to', 'pos', 'fpos', 'opos', 'apos', 'ipos', 'idp', 'pad', 'ach', 'dd', 'dbt',
  'sq *', 'sq*', 'sqc*', 'tst*', 'tst *', 'paypal *', 'paypal*', 'pp*', 'sp *', 'sp*', 'py *',
  'ckc*', 'in *', 'dnh*', 'fs *', 'bt*', 'lg*',
];

/** Well-known merchants whose bank names vary a lot. Checked against the cleaned text. */
const ALIASES: Array<[RegExp, string]> = [
  [/^(amzn|amazon)(\s|\.|$)/, 'amazon'],
  [/^amazon\s*(mktp|mktplace|marketplace|prime|digital)/, 'amazon'],
  [/^apple\.com|^apple\s+(com|store|services)/, 'apple'],
  [/^google\s*\*?\s*(gsuite|workspace)/, 'google workspace'],
  [/^netflix/, 'netflix'],
  [/^spotify/, 'spotify'],
  [/^shopify/, 'shopify'],
  [/^uber\s*(\*\s*)?eats/, 'uber eats'],
  [/^uber/, 'uber'],
  [/^lyft/, 'lyft'],
  [/^doordash/, 'doordash'],
  [/^skip\s*the\s*dishes|^skipthedishes/, 'skipthedishes'],
  [/^costco/, 'costco'],
  [/^walmart|^wal-mart|^wm supercenter/, 'walmart'],
  [/^starbucks/, 'starbucks'],
  [/^tim\s*hortons?/, 'tim hortons'],
  [/^mcdonald'?s?/, "mcdonald's"],
  [/^microsoft|^msft/, 'microsoft'],
  [/^adobe/, 'adobe'],
  [/^zoom\.us|^zoom\s+video/, 'zoom'],
  [/^canva/, 'canva'],
  [/^rogers/, 'rogers'],
  [/^bell\s+(canada|mobility)/, 'bell'],
  [/^telus/, 'telus'],
  [/^petro[\s-]?canada/, 'petro-canada'],
  [/^esso/, 'esso'],
  [/^shell/, 'shell'],
  [/^canadian tire/, 'canadian tire'],
  [/^home depot|^the home depot/, 'home depot'],
  [/^staples/, 'staples'],
  [/^best buy/, 'best buy'],
];

/** Canadian provinces and US states that banks append to the merchant. */
const REGIONS = new Set([
  'on', 'bc', 'qc', 'ab', 'mb', 'sk', 'ns', 'nb', 'nl', 'pe', 'pei', 'yt', 'nt', 'nu',
  'ont', 'que', 'alta', 'man', 'sask',
  'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'ga', 'hi', 'id', 'il', 'in', 'ia', 'ks',
  'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny',
  'nc', 'nd', 'oh', 'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa', 'wv',
  'wi', 'wy', 'dc',
  'can', 'usa', 'us',
]);

/** Cities that commonly trail a merchant name. Multi-word cities are listed as phrases. */
const CITIES = [
  'toronto', 'north york', 'scarborough', 'etobicoke', 'mississauga', 'brampton', 'markham',
  'vaughan', 'richmond hill', 'oakville', 'burlington', 'hamilton', 'ottawa', 'kanata', 'nepean',
  'london', 'kitchener', 'waterloo', 'cambridge', 'guelph', 'windsor', 'barrie', 'oshawa',
  'whitby', 'ajax', 'pickering', 'milton', 'newmarket', 'aurora', 'st catharines', 'niagara falls',
  'kingston', 'sudbury', 'thunder bay', 'peterborough', 'montreal', 'laval', 'longueuil',
  'quebec', 'gatineau', 'sherbrooke', 'vancouver', 'burnaby', 'surrey', 'richmond', 'coquitlam',
  'victoria', 'kelowna', 'abbotsford', 'calgary', 'edmonton', 'red deer', 'lethbridge',
  'winnipeg', 'regina', 'saskatoon', 'halifax', 'dartmouth', 'moncton', 'fredericton',
  'saint john', "st john's", 'st johns', 'charlottetown', 'whitehorse', 'yellowknife', 'iqaluit',
  'new york', 'san francisco', 'los angeles', 'seattle', 'chicago', 'boston', 'mountain view',
  'palo alto', 'menlo park', 'san jose', 'dublin', 'luxembourg', 'amsterdam', 'sydney',
  'help', 'internet', 'online',
];

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec';

const MAX_WORDS = 4;

function stripPrefixes(text: string): string {
  let out = text;
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of PREFIXES) {
      if (out.startsWith(p) && (p.endsWith('*') || p.endsWith(' ') || out.length === p.length || /[\s*#:\-]/.test(out[p.length]))) {
        out = out.slice(p.length).replace(/^[\s*#:\-]+/, '');
        changed = true;
        break;
      }
    }
  }
  return out;
}

function stripTrailingPlaces(words: string[]): string[] {
  const out = [...words];
  let changed = true;
  while (changed && out.length > 1) {
    changed = false;
    const last = out[out.length - 1];
    if (REGIONS.has(last)) { out.pop(); changed = true; continue; }
    for (const city of CITIES) {
      const parts = city.split(' ');
      if (parts.length < out.length && out.slice(out.length - parts.length).join(' ') === city) {
        out.splice(out.length - parts.length, parts.length);
        changed = true;
        break;
      }
    }
  }
  return out;
}

function titleCase(key: string): string {
  return key
    .split(' ')
    .map((w) => (w.length <= 2 && w !== 'of' ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

export function normalizeMerchant(description: string | null | undefined): MerchantName {
  if (!description) return { key: '', display: '' };

  let text = description.toLowerCase().replace(/\s+/g, ' ').trim();

  text = stripPrefixes(text);

  // Dates and times: 2026-12-05, 12/05, 12/05/26, 05dec, dec05, 14:32
  text = text
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\b/g, ' ')
    .replace(new RegExp(`\\b\\d{1,2}(${MONTHS})(\\d{2,4})?\\b`, 'g'), ' ')
    .replace(new RegExp(`\\b(${MONTHS})\\d{1,2}\\b`, 'g'), ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ');

  // Card digits and store numbers: xxxx1234, ****1234, card 4521, #1234, store 123, no. 55
  text = text
    .replace(/[x*]{2,}\d{2,}/g, ' ')
    .replace(/\b(card|acct|account|ref|store|str|loc|location|terminal|term|no|nbr|num|id)\.?\s*#?\s*\d+\b/g, ' ')
    .replace(/#\s*\d+/g, ' ');

  // URLs: help.uber.com, netflix.com, www.x.ca -> keep the brand word.
  text = text.replace(/\b(?:www\.)?([a-z0-9-]+)\.(com|ca|net|org|io|co|us|app)(\/\S*)?\b/g, (_m, brand: string) => {
    return brand === 'help' || brand === 'pay' || brand === 'billing' ? ' ' : ` ${brand} `;
  });

  // Processor separators and punctuation.
  text = text.replace(/[*_|]/g, ' ').replace(/[^a-z0-9&'\- ]/g, ' ');

  // Second pass: a prefix can appear after a processor star, e.g. "SQ *POS ..."
  text = stripPrefixes(text.replace(/\s+/g, ' ').trim());

  for (const [re, alias] of ALIASES) {
    if (re.test(text)) return { key: alias, display: titleCase(alias) };
  }

  let words = text
    .split(' ')
    .filter(Boolean)
    // Pure numbers of 3+ digits (store numbers, phone numbers, references).
    .filter((w) => !/^\d{3,}$/.test(w))
    // Mixed letter+digit reference codes like 2k4ll1234 (5+ chars, no hyphen).
    .filter((w) => !(/^[a-z0-9]{5,}$/.test(w) && /\d/.test(w) && /[a-z]/.test(w)))
    // Lone punctuation left over.
    .filter((w) => /[a-z0-9]/.test(w));

  words = stripTrailingPlaces(words);

  // Drop trailing filler words.
  while (words.length > 1 && ['inc', 'ltd', 'llc', 'corp', 'co', 'the', '-', '&'].includes(words[words.length - 1])) {
    words.pop();
  }

  const key = words.slice(0, MAX_WORDS).join(' ').replace(/^[-&' ]+|[-&' ]+$/g, '').trim();
  if (!key) return { key: '', display: '' };
  return { key, display: titleCase(key) };
}
