// Répliques originales. Les frontières proposées sont figées pour isoler le modèle.
function phrase(id, groups, expected, previous = "", next = "", readings = "") {
  const tokens = groups.split(" ").map((group) => {
    const [surface, pos = "名詞"] = group.split("/");
    return { surface, partOfSpeech: [pos] };
  });
  return {
    id,
    task: "phrase",
    input: { tokens, sentence: tokens.map((t) => t.surface).join(""), previous, next, readings },
    expected,
  };
}
function mot(
  id,
  sentence,
  word,
  expected,
  dictionaryForm = "",
  previous = "",
  next = "",
  readings = "",
) {
  return {
    id,
    task: "mot",
    input: { sentence, word, dictionaryForm, previous, next, readings },
    expected,
  };
}
function carte(
  id,
  targetWord,
  targetReading,
  sentence,
  definition,
  groups,
  allowedExamples,
  expected,
) {
  const kanjiCandidates = Object.entries(groups).map(([character, items]) => ({
    character,
    words: items.map(([word, reading, meaning]) => ({
      word,
      reading,
      definitions: [meaning],
      familiarity: "known",
    })),
  }));
  return {
    id,
    task: "carte",
    allowedExamples,
    input: { targetWord, targetReading, sentence, definitions: [definition], kanjiCandidates },
    expected,
  };
}
export default [
  phrase(
    "souhait",
    "もう/副詞 戦いたくねえ/動詞",
    "Refus familier de continuer à se battre. ねえ nie le souhait, aucune interdiction.",
  ),
  phrase(
    "portee",
    "嫌い な/助動詞 わけ じゃない/助動詞",
    "Nie le rejet sans affirmer l’amour.",
    "彼のこと、どう思う？",
    "ただ、怖いんだ。",
  ),
  phrase(
    "don",
    "妹 が/助詞 傘 を/助詞 貸してくれた/動詞",
    "La sœur prête le parapluie au locuteur ou à son groupe. Montrer la perspective de くれる.",
  ),
  phrase(
    "condition",
    "知ってたら/動詞 行かなかった/動詞",
    "Irréel du passé. Si j’avais su, je n’y serais pas allé.",
  ),
  phrase(
    "relative",
    "昨日 兄 が/助詞 買った/動詞 本 を/助詞 読んだ/動詞",
    "Le frère a acheté hier le livre qui a été lu. Ne pas imposer le frère comme lecteur.",
  ),
  phrase(
    "ellipse",
    "いい/形容詞 よ/助詞",
    "Refus poli de se resservir, pas une autorisation. Ne pas traduire les voisins.",
    "もう一杯どう？",
    "もうお腹いっぱい。",
  ),
  mot(
    "limite",
    "千円しか持ってない",
    "しか",
    "Restriction à mille yens avec la négation de 持つ. Le locuteur dispose de cette somme.",
  ),
  mot(
    "aspect",
    "全部食べちゃった",
    "食べちゃった",
    "Contraction de 食べてしまった, passé accompli. Regret possible, non certain.",
    "食べる",
  ),
  mot(
    "obligation",
    "もう帰らなきゃ",
    "帰らなきゃ",
    "Obligation elliptique de rentrer, issue de 帰らなければ.",
    "帰る",
  ),
  mot(
    "citation",
    "明日来るって",
    "って",
    "Rapporte les paroles du professeur, pas un thème.",
    "",
    "先生は何て言ってた？",
  ),
  mot(
    "lecture",
    "もう人気がない",
    "人気",
    "Absence de présence humaine, pas perte de popularité.",
    "",
    "夜の商店街は静かだね。",
    "",
    "人気（ひとけ）",
  ),
  mot(
    "resultat",
    "窓が開けてある",
    "開けてある",
    "État résultant d’une action volontaire. Fenêtre laissée ouverte, pas en train de s’ouvrir.",
    "開ける",
  ),
  carte(
    "ecole",
    "学生",
    "がくせい",
    "まだ学生です",
    "étudiant",
    {
      学: [
        ["大学", "だいがく", "université"],
        ["学ぶ", "まなぶ", "apprendre"],
      ],
      生: [
        ["先生", "せんせい", "professeur"],
        ["生きる", "いきる", "vivre"],
      ],
    },
    ["大学", "先生"],
    "学 étude, 生 élève ou vie. Seuls 大学 et 先生 conviennent. Ne pas confondre élève et enseignant.",
  ),
  carte(
    "feu",
    "火山",
    "かざん",
    "火山が見える",
    "volcan",
    {
      火: [
        ["火事", "かじ", "incendie"],
        ["花火", "はなび", "feu d’artifice"],
      ],
      山: [["山道", "やまみち", "sentier de montagne"]],
    },
    ["火事"],
    "Feu + montagne. Seul 火事 convient, aucun exemple pour 山.",
  ),
  carte(
    "mono",
    "読む",
    "よむ",
    "本を読む",
    "lire",
    {
      読: [
        ["読書", "どくしょ", "lecture"],
        ["読み方", "よみかた", "manière de lire"],
      ],
    },
    ["読み方"],
    "読 lire. Seul 読み方 convient. Aucune association.",
  ),
  carte(
    "vide",
    "電車",
    "でんしゃ",
    "電車が来た",
    "train électrique",
    { 電: [], 車: [] },
    [],
    "Électricité et véhicule. Aucun exemple même si un composé est évident.",
  ),
  carte(
    "opaque",
    "大人",
    "おとな",
    "もう大人だ",
    "adulte",
    { 大: [["大学", "だいがく", "université"]], 人: [["人間", "にんげん", "humain"]] },
    [],
    "Grand et personne. Lecture globale irrégulière, aucun exemple. Éviter une fausse étymologie.",
  ),
  carte(
    "temps",
    "時間",
    "じかん",
    "時間がない",
    "temps disponible",
    {
      時: [
        ["時計", "とけい", "montre"],
        ["時代", "じだい", "époque"],
      ],
      間: [["期間", "きかん", "période"]],
    },
    ["時代", "期間"],
    "Temps et intervalle. 時代 et 期間 possibles, 時計 exclu. Ne pas remplacer par l’heure affichée.",
  ),
];
