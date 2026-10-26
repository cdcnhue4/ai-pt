// Vietnamese text matching. People type "pho bo", "phở bò" or "PHỞ" for the same
// dish, so search and keyword exclusions compare a lowercased, diacritic-free form.

/** "Phở Bò Đặc Biệt" → "pho bo dac biet". */
export function normalizeVi(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * True when every word of `keyword` appears as a whole word in `haystack`
 * (both normalized). "ga" matches "pho ga" but not "gao" (rice), which a plain
 * substring check would get wrong.
 */
export function containsKeyword(haystack: string, keyword: string) {
  const words = normalizeVi(keyword).split(" ").filter(Boolean);
  if (words.length === 0) return false;
  const padded = ` ${normalizeVi(haystack)} `;
  return padded.includes(` ${words.join(" ")} `);
}

/** Splits free text like "hành, ngò; mướp đắng" into trimmed, non-empty entries. */
export function splitList(text: string | null | undefined, max = 20) {
  return (text ?? "")
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, max);
}
