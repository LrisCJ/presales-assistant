import type { PresalesDoc } from '@shared/api.interface';

const buildSearchText = (doc: PresalesDoc): string =>
  [
    doc.name,
    doc.model ?? '',
    doc.summary ?? '',
    doc.highlights.join(' '),
    doc.specs ?? '',
    doc.scenarios ?? '',
    doc.faq ?? '',
    doc.tags.join(' '),
  ]
    .join(' ')
    .toLowerCase();

const buildBigrams = (question: string): string[] => {
  const compact = question
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '');
  const grams = new Set<string>();
  for (let i = 0; i < compact.length - 1; i += 1) {
    grams.add(compact.slice(i, i + 2));
  }
  return Array.from(grams);
};

export const rankDocsByQuestion = (
  docs: PresalesDoc[],
  question: string,
): PresalesDoc[] => {
  const grams = buildBigrams(question);
  if (grams.length === 0) return docs.slice(0, 3);

  const scored = docs.map((doc) => {
    const text = buildSearchText(doc);
    const score = grams.reduce(
      (total: number, gram: string) => (text.includes(gram) ? total + 1 : total),
      0,
    );
    return { doc, score };
  });

  const hits = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.doc);

  return hits.length > 0 ? hits : docs.slice(0, 3);
};
