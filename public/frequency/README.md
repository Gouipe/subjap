# Japanese frequency data

## Anime

The displayed ranks in `anime-unidic.tsv` come from the Japanese SRTs in
[Ajatt-Tools/kitsunekko-mirror, anime_tv](https://github.com/Ajatt-Tools/kitsunekko-mirror/tree/b3f120bf3e9639dec32071cd7c55f7236ddb6116/subtitles/anime_tv).
Only aggregate statistics are bundled. Rebuild with Node 24 and
`npm.cmd run frequency:anime -- path/to/subtitles/anime_tv` after extracting
that revision without newline conversion. A flat folder of selected SRTs also works.

Each title folder contributes the eligible file with the lowest SHA-256.
Eligible UTF-8 SRTs contain at least 500 hiragana and 8,000–300,000 bytes.
This limits duplicate editions and long series bias. Identical files count once.
Seasons may have separate folders. The sample is not weighted by audience.

After removing markup, bracketed annotations and musical cues, count short
units with the embedded Lindera UniDic in normal mode. Group by lemma without
gloss, lemma reading and main POS. Rank by descending count, keeping ties,
then drop grammar and nonlexical rows as for CEJC. Format for both sources:
`lemma<TAB>rank<TAB>hiragana reading<TAB>POS`. Automated subtitle analysis
can misidentify readings. SubJap matches both sources on these three fields.
The [original CEJC statistics](https://www2.ninjal.ac.jp/conversation/cejc/data/0_CEJC短単位語彙表と語数表の解説_ver202209.pdf)
also distinguish more detailed POS, lemma subclass and word origin.

Snapshot: 2,790 files, 6,816,896 counted units, 49,210 distinct keys and
20,713 exported entries including ties. SHA-256 of sorted file hashes joined
with LF (no trailing LF):
`c6907227421c3a6023889431c90935eaa7d52f59b3bdab6ab9de0534a0df6ac7`.

## English reading disambiguation only

SubJap adapts the Anime list from [Jiten](https://jiten.moe/frequency-dictionaries)
([original CSV](https://api.jiten.moe/api/frequency-list/download?downloadType=csv&mediaType=1)).
Jiten publishes the list under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The adapted data in `jiten-anime-top20000.tsv` are distributed under the
same license. The adaptation retains original ranks up to 20,000, removes
the header and changes the field order and format to
`spelling<TAB>rank<TAB>reading`. No ranks are recomputed.

Regenerate the spelling evidence with `node scripts/update-jiten-readings.mjs [export.csv]`.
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
