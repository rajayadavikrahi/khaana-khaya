/** bun scripts/print-prompt.ts > docs/system-prompt.md — renders a real call prompt from the code, as an example. */
import { fixedLines } from "../config/scripts";
import { findLanguage } from "../config/languages";
import { mummySystemPrompt, openerFor } from "../server/call/prompts";
import { styleForPrompt, type MummyStyle } from "../server/mummy/style";

const hi = findLanguage("hi");
if (!hi) throw new Error("no Hindi");
const style: MummyStyle = { phrases: ["चल झूठे, photo भेज", "अरे पागल, पानी पी ले!"], interjections: ["अरे", "उफ़"], endearments: ["बेटा"], temper: "firm", pace: 1.05, pausesPerMinute: 18, sentenceWords: 7, englishShare: 0.05, expressive: true, phraseRate: "sometimes", dialect: "standard", dialectWords: [] };
const prompt = mummySystemPrompt({
  language: hi,
  nickname: "चिंटू",
  demo: false,
  notes: "Pet name: चिंटू\nFoods they love: राजमा चावल\nHabits: पानी बिल्कुल नहीं पीता; नाश्ता छोड़ देता है",
  style: styleForPrompt(style, hi.name),
  reminderKind: "lunch",
  addressAs: "son",
  context: { weekday: "Friday", localTime: "1:40 pm", partOfDay: "afternoon", today: ["breakfast: dodged"], dodgesToday: 1, streakDays: 3, lastCall: "this morning: dodged breakfast", minutes: 3 },
});
console.log(`# The call system prompt, with an example

Generated from the code by \`bun scripts/print-prompt.ts\`. Every call builds this fresh: her notes, her learned style, the time, today's calls, the reason for the call.

## 1. The only line that says "AI", spoken by code before the model says anything

> ${fixedLines.hi?.aiDisclosure ?? ""}

It can't be skipped or changed by the model. The model itself never mentions being an AI unless the person sincerely asks.

## 2. The system prompt (lunch call, Hindi, with a learned style)

\`\`\`text
${prompt}
\`\`\`

## 3. The first instruction after the fixed line

\`\`\`text
${openerFor("lunch", "hi")}
\`\`\`

The style block is learned from her own setup recordings: her speed becomes the voice's pace, her pauses and excitement become punctuation, and her phrases are kept only if she said them word for word. See \`server/mummy/style.ts\`.
`);
