/**
 * Pre-Conception and Pre-Natal Diagnostic Techniques (PC-PNDT) Act, 1994 Compliance Guard
 *
 * Section 6 & 22:
 * Strict prohibition of sex selection and disclosure of the sex of a foetus.
 * Any attempt to record, transcribe, display, or communicate the sex/gender
 * of a foetus in reports, macros, templates, or clinical notes is strictly illegal.
 */

const DEFAULT_FOETAL_SEX_PATTERNS: RegExp[] = [
  /\b(male|female)\s+(fetus|foetus|baby|child)\b/i,
  /\b(sex|gender)\s+of\s+(the\s+)?(fetus|foetus|baby|child)\b/i,
  /\b(fetal|foetal)\s+(sex|gender)\b/i,
  /\b(fetal|foetal|fetus|foetus)\s+(is|appears|looks)\s+(to\s+be\s+|like\s+)?(male|female|a\s+boy|a\s+girl)\b/i,
  /\b(boy|girl)\s+(fetus|foetus)\b/i,
  /\b(it('s|\s+is)\s+a\s+(boy|girl))\b/i,
  /\b(fetus|foetus)\s+.*(boy|girl)\b/i,
  /\b(boy|girl)\s+.*(fetus|foetus)\b/i,
  /\b(xy|xx)\s+(fetus|foetus|karyotype|pattern)\b/i,
  /\b(sex\s+determination|gender\s+determination)\b/i,
  /\b(sex\s+selection|gender\s+selection)\b/i,
  /\b(foetal|fetal)\s+genitalia\s+(is\s+)?(male|female)\b/i,
  /\b(penis|testes|scrotum|labia)\s+(identified|visualized|seen|noted)\s+(in\s+(the\s+)?(fetus|foetus))\b/i,
  /\b(ladka|ladki|beta|beti|putra|putri)\b/i,
];

export function validateNoFoetalSexDisclosure(
  content: unknown,
  customKeywords?: string[]
): void {
  if (!content) return;

  const textToScan: string[] = [];

  function collectStrings(item: unknown) {
    if (typeof item === 'string') {
      textToScan.push(item);
    } else if (Array.isArray(item)) {
      item.forEach(collectStrings);
    } else if (item && typeof item === 'object') {
      for (const [key, value] of Object.entries(item)) {
        if (/^(foetal_sex|fetal_sex|fetus_sex|foetus_sex|fetal_gender|foetal_gender|sex_of_fetus|sex_of_foetus)$/i.test(key)) {
          const err: any = new Error(
            'Documentation, disclosure, or suggestion of foetal sex is strictly prohibited by law under Section 6 of the PC-PNDT Act, 1994.'
          );
          err.status = 422;
          err.code = 'FOETAL_SEX_DISCLOSURE_PROHIBITED';
          throw err;
        }
        collectStrings(value);
      }
    }
  }

  collectStrings(content);

  const patterns = [...DEFAULT_FOETAL_SEX_PATTERNS];
  if (Array.isArray(customKeywords)) {
    for (const kw of customKeywords) {
      if (typeof kw === 'string' && kw.trim().length > 0) {
        patterns.push(new RegExp(`\\b${kw.trim()}\\b`, 'i'));
      }
    }
  }

  for (const text of textToScan) {
    for (const pattern of patterns) {
      if (pattern.test(text)) {
        const err: any = new Error(
          'Documentation, disclosure, or suggestion of foetal sex is strictly prohibited by law under Section 6 of the PC-PNDT Act, 1994.'
        );
        err.status = 422;
        err.code = 'FOETAL_SEX_DISCLOSURE_PROHIBITED';
        throw err;
      }
    }
  }
}
