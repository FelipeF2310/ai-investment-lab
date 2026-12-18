// The same term frequencies and stable ordering for document and public search.
const stopwords = new Set(
  "a an and are as at be by for from how in is it of on or that the this to was were what which with".split(
    " ",
  ),
);
export const tokens = (text: string) =>
  (
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter((token) => !stopwords.has(token));

export function rankKeywords(
  eligible: { text: string; passage_id: string }[],
  terms: string[],
) {
  const frequencies = eligible.map((passage) => {
    const counts = new Map<string, number>();
    for (const term of tokens(passage.text))
      if (terms.includes(term)) counts.set(term, (counts.get(term) ?? 0) + 1);
    return counts;
  });
  const documentFrequency = new Map(
    terms.map((term) => [
      term,
      frequencies.filter((counts) => counts.has(term)).length,
    ]),
  );
  return eligible
    .map((passage, index) => ({
      passage_id: passage.passage_id,
      score: terms.reduce((sum, term) => {
        const frequency = frequencies[index].get(term) ?? 0;
        return (
          sum +
          (frequency
            ? (1 + Math.log(frequency)) *
              Math.log(1 + eligible.length / (documentFrequency.get(term) ?? 1))
            : 0)
        );
      }, 0),
    }))
    .sort(
      (a, b) => b.score - a.score || (a.passage_id < b.passage_id ? -1 : 1),
    );
}
