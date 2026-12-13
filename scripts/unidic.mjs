// Same embedded dictionary and settings as the extension, for offline scripts.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { getVersion, initSync, TokenizerBuilder } from "lindera-wasm-web-unidic";

const wasmPath = createRequire(import.meta.url).resolve("lindera-wasm-web-unidic/lindera_wasm_bg.wasm");
initSync({ module: await readFile(wasmPath) });
const builder = new TokenizerBuilder();
builder.setDictionary("embedded://unidic");
builder.setMode("normal");
builder.setKeepWhitespace(true);
export const tokenizer = builder.build();
export { getVersion };
