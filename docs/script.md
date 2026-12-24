# Writing a script

A script is an ordinary text file (.txt). Whether you choose things on the screen, type in the Text view or use another editor, the script comes out the same.

```
# A rainy morning
@ニナ(cheerful) おはよう、今日は雨だって。
@イチ(drowsy) んー……知ってる。
@ニナ [ないしょだけど](whisper)、今日だけケーキが半額なんだって！
@イチ (breathy sigh)[秋葉原 =あきはばら]まで行くの？
// The sound of an umbrella opening
```

## Lines

| Written | Meaning |
|---|---|
| `@name line` | A spoken line. Put one space after the name |
| `@name(acting) line` | A spoken line with acting for the whole line. No space between the name and `(` |
| `# name` | The start of a scene |
| `// text` | A note. It is not read aloud |

A line without a mark at the start is a note too.

A script written like `ニナ「おはよう」` or `ニナ: おはよう` is split into a line for each speaker when you paste it in the Rich view. In `ニナ（小声で）「おはよう」`, `（小声で）` becomes the acting for the whole line. Stage directions with no name, and lines such as `SE：`, become notes.

## Inside a spoken line

| Written | Meaning |
|---|---|
| `[words](acting)` | Only the words in `[ ]` are said that way. If the whole line has acting too, both apply |
| `(breathy sigh)` | A filler put right there, such as a laugh, a sigh or a pause |
| `[秋葉原 =あきはばら]` | How the words are read. It can go inside acting, as in `[[秋葉原 =あきはばら]まで](surprised)` |

- Full-width marks such as `＠` `＃` `／／` `（ ）` work as well
- To write `[` `]` `(` `)` as plain characters, put `\` in front. Write `\` itself as `\\`
- A bracket that is not closed, or has nothing in it, is taken as plain text

## Words for acting and fillers

There are more than 500 words for acting and more than 300 fillers to choose from. If you write one that is not in the list, the one closest in meaning is used. You can write them in English or Japanese.
