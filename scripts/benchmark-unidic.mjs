import { readFile } from "node:fs/promises";
import { getVersion, tokenizer } from "./unidic.mjs";

const inputPath = process.argv[2] ?? "benchmarks/unidic-corpus.synthetic.json";
const corpus = JSON.parse(await readFile(inputPath, "utf8"));

const result = {
  engine: "lindera-wasm-web-unidic",
  version: getVersion(),
  dictionary: "embedded://unidic",
  sentences: corpus.map((sentence) => ({
    sentence,
    tokens: tokenizer.tokenize(sentence).map((token) => ({
      surface: token.surface,
      dictionaryForm: token.orthographicBaseForm,
      lexeme: token.lexeme,
      reading: token.reading,
      partOfSpeech: token.partOfSpeech,
      conjugationType: token.conjugationType,
      conjugationForm: token.conjugationForm,
    })),
  })),
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
