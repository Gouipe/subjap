// Annotations indépendantes du moteur. Les crochets délimitent la cible après nettoyage.
export const options = {
  selectivity: "balanced",
  conversation: [
    "食べる\t120\tたべる\t動詞",
    "話\t88\tはなし\t名詞",
    "若しかして\t75\tもしかして\t副詞",
    "お願いします\t220\tおねがいします\t表現",
  ],
};
const manual = (key, status) => [key, status, "manual"];
const known = (key) => [key, "known", "import"];
const ignore = (key) => manual(key, "ignored");
const perhaps = {
  marked: "[もしかして]",
  parts: "もし|か|し|て",
  form: "若しかして",
  base: "もしかして",
  pos: "副詞",
  sense: "perhaps",
  anime: 397,
  conversation: 75,
  keys: ["若しかして", "もしかして"],
};
const imported = known("もしかして"),
  contrary = ignore("若しかして");
const please = {
  marked: "[お願いします]",
  parts: "お|願い|し|ます",
  form: "お願いします",
  base: "おねがいします",
  pos: "表現",
  sense: "please",
  anime: 533,
  conversation: 220,
};
const request = [ignore("お願い")];
const verbs = [manual("かかる", "unknown"), known("懸かる"), ignore("架かる")];
const kakeru = {
  pos: "動詞",
  base: "かかる",
  lexeme: "掛かる",
  anime: 376,
  states: verbs,
  count: 1,
  head: "掛かる",
};
const any = {
  parts: "なん|で|も",
  form: "何でも",
  base: "なんでも",
  pos: "副詞",
  anime: 963,
  keys: ["何でも", "なんでも"],
};
const what = {
  form: "なん",
  lexeme: "何",
  base: "なん",
  head: "何",
  pos: "代名詞",
  sense: "what",
  anime: 19,
  keys: ["何", "なん"],
};
const understand = {
  form: "分かる",
  base: "わかる",
  pos: "動詞",
  sense: "to understand",
  anime: 55,
  color: "bleu",
  label: "négation",
};
const eat = {
  form: "食べる",
  base: "たべる",
  pos: "動詞",
  sense: "to eat",
  anime: 243,
  conversation: 120,
  color: "vert",
};
// Couleurs des autres unités lexicales, dans l’ordre de lecture.
const context = {
  ambigu: ["gris"],
  longue: ["gris"],
  durée: ["gris", "gris"],
  enjeu: ["gris", "gris"],
  pont: ["gris", "gris"],
  choix: ["gris"],
  rumeur: Array(4).fill("gris"),
  question: Array(5).fill("gris"),
  adverbe: Array(6).fill("gris"),
  libre: ["gris", "gris"],
  partielle: ["bleu"],
  modalité: ["gris"],
  bloqué: ["gris", "blanc"],
  "auxiliaire-devoir": ["bleu"],
  "auxiliaire-condition": ["bleu"],
};
const cases = [];
function add(family, id, a) {
  const {
    marked,
    form,
    base,
    lexeme = form,
    key = lexeme,
    keys = [key],
    head = form,
    sense,
    pos,
    states = [],
    cards = [],
    count = 0,
    color = "gris",
    status = null,
    source = null,
  } = a;
  const [prefix, surface, suffix] = marked.split(/[\[\]]/);
  const start = prefix.length,
    text = prefix + surface + suffix;
  const clic = { surface, start, end: start + surface.length, parts: a.parts?.split("|") ?? [] };
  const fiche = {
    form,
    head,
    base,
    reading: a.reading ?? base,
    first: sense,
    grammar: !!a.grammar,
  };
  const suivi = {
    key,
    keys,
    status,
    source,
    resolved: a.resolved ?? (status ? key : null),
    count,
    anki: cards.length,
    color,
    others: context[id] ?? [],
  };
  const frequence = {
    term: a.grammar ? null : [form, base, lexeme, pos].join("\t"),
    anime: a.anime ?? null,
    conversation: a.conversation ?? null,
    via: a.via ?? null,
    thresholds: { both: 1000 + count, either: Math.floor((1000 + count) / 2) },
    mine: ["bleu", "vert"].includes(color),
  };
  const carte = { word: form, reading: base, text, surface, start, definition: sense };
  cases.push({
    family,
    id,
    raw: a.raw ?? text,
    start,
    session: a.session ?? id,
    profile: { states, cards, unset: a.unset },
    label: a.label ?? "sans objet",
    alternatives: a.alternatives ?? [],
    expected: { clic, fiche, suivi, frequence, carte },
  });
}

add("graphies", "kana", {
  ...perhaps,
  states: [imported],
  status: "known",
  source: "import",
  resolved: "もしかして",
  count: 1,
  color: "blanc",
});
add("graphies", "priorité", {
  ...perhaps,
  states: [imported, contrary],
  status: "ignored",
  source: "manual",
  count: 1,
  color: "blanc",
});
add("graphies", "retrait", {
  ...perhaps,
  states: [imported, contrary],
  unset: "ignored",
  status: "known",
  source: "import",
  resolved: "もしかして",
  count: 1,
  color: "blanc",
});
add("graphies", "retrait-connu", {
  ...perhaps,
  states: [imported, manual("若しかして", "known")],
  unset: "known",
  status: "unknown",
  source: "manual",
  count: 1,
  color: "vert",
});
add("graphies", "pardon", {
  marked: "[ごめんなさい]",
  parts: "ごめん|なさい",
  form: "御免なさい",
  anime: 347,
  base: "ごめんなさい",
  pos: "表現",
  sense: "I'm sorry",
  keys: ["御免なさい", "ごめんなさい"],
  states: [["ごめんなさい", "ignored", "import"]],
  status: "ignored",
  source: "import",
  resolved: "ごめんなさい",
  color: "blanc",
});
add("graphies", "ambigu", {
  marked: "[なんで]来た？",
  parts: "なん|で",
  form: "何で",
  base: "なんで",
  pos: "副詞",
  sense: "incertain",
  anime: 915,
  states: [known("なんで")],
  count: 1,
});
add("formules", "simple", {
  ...please,
  session: "demande",
  states: request,
  status: "ignored",
  source: "default",
  color: "blanc",
});
add("formules", "longue", {
  ...please,
  session: "demande",
  states: request,
  marked: "よろしく[お願いします]",
});
add("formules", "retour", {
  ...please,
  session: "demande",
  states: request,
  marked: "[お願い\nします]",
  parts: "お|願い|\n|し|ます",
  status: "ignored",
  source: "default",
  color: "blanc",
});
add("formules", "conflit", {
  ...please,
  states: [...request, known("御願い")],
  count: 1,
  color: "vert",
});
add("formules", "anki", { ...please, states: request, cards: ["お願いします"] });
add("formules", "nom", {
  marked: "[お話]",
  parts: "お|話",
  form: "お話",
  base: "おはなし",
  pos: "名詞",
  sense: "story",
  anime: 149,
  conversation: 88,
  via: "話",
  states: [["話", "known", "import", "はなし"]],
  count: 1,
  status: "known",
  source: "default",
  color: "blanc",
});
add("identités", "durée", {
  ...kakeru,
  session: "verbes",
  marked: "何分[かかる]？",
  form: "かかる",
  keys: ["掛かる", "かかる"],
  sense: "to take (a resource, e.g. time or money)",
  status: "unknown",
  source: "manual",
  resolved: "かかる",
});
add("identités", "enjeu", {
  ...kakeru,
  session: "verbes",
  marked: "命が[懸かる]",
  form: "懸かる",
  key: "懸かる",
  sense: "to depend on",
  status: "known",
  source: "import",
  color: "blanc",
});
add("identités", "pont", {
  ...kakeru,
  session: "verbes",
  marked: "橋が[架かる]",
  form: "架かる",
  key: "架かる",
  head: "架かる",
  sense: "to span",
  status: "ignored",
  source: "manual",
  color: "blanc",
});
add("sens", "choix", { ...any, marked: "[なんでも]食べる", sense: "any" });
add("sens", "rumeur", { ...any, marked: "[なんでも]、明日は休みらしい", sense: "I am told" });
add("sens", "question", { ...what, marked: "正体が[なん]だか分からない" });
add("sens", "adverbe", { ...what, marked: "正体が[なん]だかよく分からない" });
const indifferent = {
  marked: "[どうでもいい]",
  parts: "どうでも|いい",
  alternatives: [["どう", "で", "も", "いい"]],
  form: "どうでも良い",
  base: "どうでもいい",
  pos: "表現",
  sense: "inconsequential",
  anime: 1083,
  keys: ["どうでも良い", "どうでもいい"],
};
add("frontières", "indifférence", indifferent);
add("expressions", "indifférence-import", {
  ...indifferent,
  marked: "[どうでも\nいい]",
  parts: "どう|で|も|\n|いい",
  states: [known("どうでもいい")],
  status: "known",
  source: "import",
  resolved: "どうでもいい",
  count: 1,
  color: "blanc",
});
add("expressions", "apparence", {
  marked: "[どうやら]",
  parts: "どう|やら",
  form: "どうやら",
  base: "どうやら",
  pos: "副詞",
  sense: "possibly",
  anime: 800,
});
add("expressions", "opposition", {
  marked: "[それなのに]…",
  parts: "それ|な|の|に",
  form: "それなのに",
  base: "それなのに",
  pos: "接続詞",
  sense: "and yet",
  anime: 2432,
});
add("expressions", "pause", {
  marked: "[いくら なんでも]",
  parts: "いくら| |なん|で|も",
  form: "いくら何でも",
  base: "いくらなんでも",
  keys: ["いくら何でも", "いくらなんでも"],
  pos: "表現",
  sense: "no matter how you put it",
  anime: 5763,
  states: [ignore("いくらなんでも")],
  status: "ignored",
  source: "manual",
  resolved: "いくらなんでも",
  color: "blanc",
});
add("expressions", "partielle", {
  marked: "勝つ[とは限らない]",
  parts: "と|は|限ら|ない",
  form: "とは限らない",
  base: "とはかぎらない",
  sense: "not necessarily so",
  grammar: true,
  label: "négation partielle",
  status: "ignored",
  source: "default",
  color: "blanc",
});
add("frontières", "libre", {
  marked: "[どうでも]答えていい",
  parts: "どう|で|も",
  form: "どうでも",
  base: "どうでも",
  pos: "副詞",
  sense: "anyway",
  anime: 6127,
});
add("frontières", "composé", {
  marked: "[宇宙船]",
  parts: "宇宙|船",
  form: "宇宙船",
  base: "うちゅうせん",
  pos: "名詞",
  sense: "spaceship",
  anime: 9162,
});
add("oral", "familier", {
  ...understand,
  marked: "[分かんねえ]",
  parts: "分かん|ねえ",
  reading: "わかんねえ",
});
add("oral", "standard", {
  ...understand,
  marked: "[分からない]",
  parts: "分から|ない",
  reading: "わからない",
});
add("oral", "accompli", {
  ...eat,
  marked: "[食べちゃった]",
  parts: "食べ|ちゃっ|た",
  reading: "たべちゃった",
  label: "action accomplie",
});
add("oral", "interdit", {
  ...eat,
  marked: "[食べちゃだめ]",
  parts: "食べ|ちゃ|だめ",
  reading: "たべちゃだめ",
  label: "interdiction",
});
add("oral", "modalité", {
  marked: "🌧降る[かも\nしれない]",
  raw: "（雨音）🌧降るかも\nしれない",
  parts: "か|も|\n|しれ|ない",
  form: "かも知れない",
  base: "かもしれない",
  sense: "may",
  grammar: true,
  label: "possibilité",
  status: "ignored",
  source: "default",
  color: "blanc",
});
add("fréquence", "seul", { ...eat, marked: "[食べる]" });
add("fréquence", "bloqué", {
  ...eat,
  marked: "猫も[食べる]",
  color: "gris",
  states: [manual("猫", "learning"), ignore("も")],
});

const reformulation = {
  key: "と言うか",
  keys: ["と言うか", "というか", "って言うか", "っていうか"],
  pos: "接続詞",
  sense: "or rather (say)",
  color: "blanc",
};
for (const [session, state] of [
  ["reprise-connue", known("っていうか")],
  ["reprise-ignorée", ignore("と言うか")],
]) {
  const [resolved, status, source] = state;
  const shared = {
    ...reformulation, session, states: [state], status, source, resolved,
    count: status === "known" ? 1 : 0,
  };
  add("oral", session + "-standard", {
    ...shared, marked: "[というか]、", parts: "と|いう|か",
    form: "と言うか", base: "というか", anime: 19403,
  });
  add("oral", session + "-familière", {
    ...shared, marked: "…[って\nいうか]、", parts: "って|\n|いう|か",
    form: "って言うか", base: "っていうか", anime: 15944,
  });
}
const knownVerb = {
  pos: "動詞", status: "known", source: "import", count: 1, color: "blanc",
};
add("oral", "auxiliaire-devoir", {
  ...knownVerb,
  marked: "[持ってなきゃ]\nいけない",
  parts: "持っ|て|なきゃ",
  form: "持つ", base: "もつ", reading: "もってなきゃ",
  sense: "to hold (in one's hand)", anime: 137,
  states: [known("持つ")],
  label: "obligation (devoir …)",
});
add("oral", "auxiliaire-condition", {
  ...knownVerb,
  marked: "[寝てなきゃ]困る",
  parts: "寝|て|なきゃ",
  form: "寝る", base: "ねる", reading: "ねてなきゃ",
  sense: "to sleep (lying down)", anime: 459,
  states: [known("寝る")],
  label: "condition négative",
});
add("oral", "auxiliaire-suspendu", {
  marked: "[やってみなきゃ]",
  parts: "やっ|て|み|なきゃ",
  form: "やる", head: "遣る", lexeme: "遣る", keys: ["遣る", "やる"],
  pos: "動詞", base: "やる", reading: "やってみなきゃ",
  sense: "to do", anime: 47,
  states: [ignore("遣る")], status: "ignored", source: "manual", color: "blanc",
  label: "suite sous-entendue",
});
const negativeWant = { pos: "動詞", label: "souhait, négation" };
add("oral", "souhait-connu", {
  ...knownVerb, ...negativeWant,
  marked: "[見たく\nねえ]",
  parts: "見|たく|ねえ",
  form: "見る", base: "みる", reading: "みたくねえ",
  sense: "to see", anime: 51,
  states: [known("見る")],
});
add("oral", "souhait-ignoré", {
  ...negativeWant,
  marked: "[裏切りたくねえ]",
  parts: "裏切り|たく|ねえ",
  form: "裏切る", base: "うらぎる", reading: "うらぎりたくねえ",
  sense: "to betray", anime: 1312,
  states: [ignore("裏切る")], status: "ignored", source: "manual", color: "blanc",
});
export default cases;
