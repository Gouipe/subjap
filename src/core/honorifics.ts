import { toHiragana } from "./kana";
import { tokenDictionaryForm, tokenDictionaryReading, type Token } from "./types";

// Only these spelling/reading pairs preserve the noun's meaning. Forms
// such as お守り and お休み can have distinct uses.
export const HONORIFIC_NOUNS: ReadonlyMap<string, string> = new Map([
  ["お金", "おかね"],
  ["お話", "おはなし"],
  ["お友達", "おともだち"],
  ["お茶", "おちゃ"],
  ["お店", "おみせ"],
  ["お仕事", "おしごと"],
  ["お風呂", "おふろ"],
  ["お手伝い", "おてつだい"],
  ["お菓子", "おかし"],
  ["お土産", "おみやげ"],
  ["お弁当", "おべんとう"],
  ["お祝い", "おいわい"],
  ["お言葉", "おことば"],
  ["お名前", "おなまえ"],
  ["お祭り", "おまつり"],
  ["お酒", "おさけ"],
  ["ご迷惑", "ごめいわく"],
  ["お部屋", "おへや"],
  ["ご案内", "ごあんない"],
  ["お知らせ", "おしらせ"],
  ["ご褒美", "ごほうび"],
  ["お見舞い", "おみまい"],
  ["ご両親", "ごりょうしん"],
  ["お湯", "おゆ"],
  ["ご機嫌", "ごきげん"],
  ["ご挨拶", "ごあいさつ"],
  ["お花", "おはな"],
  ["お尻", "おしり"],
  ["お時間", "おじかん"],
  ["お水", "おみず"],
  ["ご協力", "ごきょうりょく"],
  ["お客", "おきゃく"],
  ["お顔", "おかお"],
  ["ご注文", "ごちゅうもん"],
  ["お約束", "おやくそく"],
  ["お小遣い", "おこづかい"],
  ["お天気", "おてんき"],
  ["お体", "おからだ"],
  ["お皿", "おさら"],
  ["お電話", "おでんわ"],
  ["お米", "おこめ"],
  ["お正月", "おしょうがつ"],
  ["お返事", "おへんじ"],
  ["ご連絡", "ごれんらく"],
  ["お行儀", "おぎょうぎ"],
  ["お鍋", "おなべ"],
  ["お寺", "おてら"],
  ["お参り", "おまいり"],
  ["お祈り", "おいのり"],
  ["お会計", "おかいけい"],
  ["お葬式", "おそうしき"],
  ["お餅", "おもち"],
  ["お稽古", "おけいこ"],
]);

const BASE_READINGS = new Map(
  [...HONORIFIC_NOUNS].map(([form, reading]) => [form.slice(1), reading.slice(1)]),
);

export function expectedBaseReading(key: string): string | undefined {
  return BASE_READINGS.get(key);
}

/** Keep conflicting readings too: missing evidence permits inheritance. */
export function honorificBaseReading(key: string, reading?: string): string | undefined {
  if (!BASE_READINGS.has(key) || typeof reading !== "string") return undefined;
  return toHiragana(reading.normalize("NFKC").trim()) || undefined;
}

export function matchesBaseReading(key: string, reading: string): boolean {
  return BASE_READINGS.has(key) && honorificBaseReading(key, reading) === BASE_READINGS.get(key);
}

export function honorificBase(form: string, reading: string, pos: string): string | undefined {
  if (pos !== "名詞" || HONORIFIC_NOUNS.get(form) !== reading) return undefined;
  return form.slice(1);
}

export function tokenHonorificBase(token: Token): string | undefined {
  const form = tokenDictionaryForm(token);
  if (!HONORIFIC_NOUNS.has(form)) return undefined;
  const reading = toHiragana(tokenDictionaryReading(token, form).normalize("NFKC").trim());
  return honorificBase(form, reading, token.partOfSpeech[0] ?? "");
}
