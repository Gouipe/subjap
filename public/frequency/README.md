# Japanese frequency data

## Anime

SubJap adapts the Anime list from [Jiten](https://jiten.moe/frequency-dictionaries)
([original CSV](https://api.jiten.moe/api/frequency-list/download?downloadType=csv&mediaType=1)).
Jiten publishes the list under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The adapted data in `jiten-anime-top20000.tsv` are distributed under the
same license. The adaptation retains original ranks up to 20,000, removes
the header and changes the field order and format to
`spelling<TAB>rank<TAB>reading`. No ranks are recomputed.

Run `npm.cmd run frequency:anime` to update from Jiten or
`npm.cmd run frequency:anime -- path/to/export.csv` for a local export.
The bundled snapshot has 19,728 rows. Original CSV SHA-256
`b83a6b09d3aaa280f4b7bfff8cd203607c27e90dcd9a1ce2e562ef092a1b768d`.

## Conversation

[NINJAL, Corpus of Everyday Japanese Conversation (CEJC)](https://www2.ninjal.ac.jp/conversation/cejc/cejc-wc.html),
短単位語彙表・語数表 ver.2022.09, short-unit frequency table.
SubJap downloads the table directly from NINJAL for personal study and
keeps it on this device. The table is excluded from distribution and sync.
See [the publisher's guide, section 7](https://www2.ninjal.ac.jp/conversation/cejc/data/0_CEJC短単位語彙表と語数表の解説_ver202209.pdf#page=6)
for use conditions. Do not redistribute these data.

## Known-word triage and AI examples

`jpdb-v2.2-top10000.tsv` holds the 10,000 first ranks of the JPDB v2.2
frequency list: `word<TAB>rank`, and `word<TAB>rank<TAB>reading` for each
reading of a kanji spelling (中 is 75th read なか, 303rd read ちゅう). JPDB
ranks dictionary forms (起こす, not 起こして) over a large corpus of Japanese
anime, dramas, light novels and visual novels. The most common kanji spelling of a kana
form also takes that form's rank when better, provided it ranks within the
10,000 on its own (居る read いる shares いる's 18th rank, as UniDic files いる
under 居る; 一寸 does not take ちょっと's). The kana form likewise takes that
spelling's rank when better (きれい shares 綺麗's 1407th rank, as UniDic files
きれい under 奇麗), which brings in kana forms ranked beyond the 10,000.
Regenerate it with `npm.cmd run frequency:update`.

Sources:

- <https://jpdb.io/>
- <https://github.com/Kuuuube/yomitan-dictionaries> (JPDB v2.2, 2024-10-13)

JPDB publishes no explicit license for this list.
