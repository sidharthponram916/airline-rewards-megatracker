const SPECIAL: Record<string, string> = {
  ß: "ss",
  ø: "o",
  æ: "ae",
  œ: "oe",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
  ħ: "h",
};

/**
 * Case-, accent- and punctuation-insensitive folding used for search keys.
 * "São Paulo" → "sao paulo", "Köln" → "koln", "St. John's" → "st johns".
 */
export function foldText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ßøæœłđðþıħ]/g, (ch) => SPECIAL[ch] ?? ch)
    .replace(/['’`ʻʼ.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
