/** Reading nursery and primary class names. Port of parse_basic_class_name and clean_stream in apps/schools/class_levels.py. */

const FRENCH_PRIMARY: Record<string, number> = { sil: 3, cp: 4, ce1: 5, ce2: 6, cm1: 7, cm2: 8 };
const SECTION_NURSERY: Record<string, number> = { petite: 0, moyenne: 1, grande: 2 };
const FR_HINT = /matern|classe|primaire|petite|moyenne|grande/;

const ascii = (s: string) => s.normalize('NFKD').replace(/[^\x00-\x7f]/g, '');

export function cleanStream(value: unknown): string {
  let stream = String(value ?? '').split('_').join(' ').split(/\s+/).filter(Boolean).join(' ').replace(/^[ \-./]+|[ \-./]+$/g, '');
  if (stream.length === 1) stream = stream.toUpperCase();
  return stream.slice(0, 50);
}

/** "Class 3 A" -> stage 5, 'en', 'A'; "CE1 B" -> stage 5, 'fr', 'B'. Null when the name is not a nursery or primary class. */
export function parseBasicClassName(name: string): { stage: number; language: 'en' | 'fr'; stream: string } | null {
  const plain = ascii(String(name ?? ''));
  const label = plain.toLowerCase();
  const patterns: [RegExp, string][] = [
    [/\b(?:nursery|nur|maternelle|mat)\s*-?\s*([1-3])(?!\d)/, 'nursery'],
    [/\b(petite|moyenne|grande)\s+section\b/, 'section'],
    [/\b(?:class|classe|primary|primaire|std|standard|p)\s*-?\s*([1-6])(?!\d)/, 'primary'],
    [/\b(sil|cp|ce1|ce2|cm1|cm2)\b/, 'french'],
  ];
  for (const [re, kind] of patterns) {
    const m = re.exec(label);
    if (!m) continue;
    let stage: number; let language: 'en' | 'fr' = 'en';
    if (kind === 'nursery') { stage = Number(m[1]) - 1; language = /matern|^mat/.test(m[0]) ? 'fr' : 'en'; }
    else if (kind === 'section') { stage = SECTION_NURSERY[m[1]]; language = 'fr'; }
    else if (kind === 'primary') { stage = 3 + Number(m[1]) - 1; language = FR_HINT.test(m[0]) ? 'fr' : 'en'; }
    else { stage = FRENCH_PRIMARY[m[1]]; language = 'fr'; }
    return { stage, language, stream: cleanStream(plain.slice(m.index + m[0].length)) };
  }
  return null;
}
