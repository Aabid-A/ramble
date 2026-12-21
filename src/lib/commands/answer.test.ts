import { describe, expect, it } from "vitest";

import { judgeAnswer, type Verdict } from "./answer";

const table: [string, Verdict][] = [
  ["Yes.", "yes"],
  ["Yeah.", "yes"],
  ["Yh.", "yes"],
  ["Yep", "yes"],
  ["yes please", "yes"],
  ["Sure.", "yes"],
  ["Okay.", "yes"],
  ["Go ahead.", "yes"],
  ["Sounds good.", "yes"],
  ["That looks good.", "yes"],
  ["Yep, that's fine.", "yes"],
  ["Yep, that’s fine.", "yes"],
  ["Yes, file it.", "yes"],
  ["Yes, go ahead.", "yes"],
  ["File it.", "yes"],
  ["File them.", "yes"],
  ["Send it.", "yes"],
  ["Yeah, you can add this.", "yes"],
  ["Yeah you can file that, thanks.", "yes"],

  ["Uh, yeah.", "yes"],
  ["Um, okay.", "yes"],
  ["Yeah, go for it.", "yes"],
  ["Go for it.", "yes"],
  ["Hmm, er, erm, no.", "no"],

  ["Okay?", "mixed"],
  ["Yes?", "mixed"],
  ["You can file it?", "mixed"],
  ["File them?", "mixed"],
  ["Yes?!", "mixed"],
  ["Yes?...", "mixed"],
  ["Send it?.", "mixed"],
  ["Yes? Um.", "mixed"],
  ["Okay? Thanks.", "mixed"],
  ["File it? Okay.", "mixed"],
  ["No?", "unclear"],
  ["Um.", "unclear"],
  ["That's fine, thanks.", "unclear"],
  ["That is fine.", "unclear"],
  ["That's fine, yes.", "mixed"],

  ["No.", "no"],
  ["Nope", "no"],
  ["Nah.", "no"],
  ["Not now.", "no"],
  ["No thanks.", "no"],
  ["Leave it.", "no"],
  ["Don't file it.", "no"],
  ["Don’t send it.", "no"],
  ["No, don't file that.", "no"],
  ["Yeah no, leave it.", "no"],
  ["Cancel.", "no"],

  ["Yes, but change the title.", "mixed"],
  ["Yeah, also add a dark mode.", "mixed"],
  ["Okay wait.", "mixed"],
  ["File it under radar.", "mixed"],
  ["I don't know, sure I guess.", "mixed"],
  ["Sure, add a level meter to ramble.", "mixed"],
  ["Yeah, you can add dark mode.", "mixed"],
  ["Yes if the tests pass", "mixed"],
  ["No, yes, file it.", "mixed"],
  ["Leave it, yes.", "mixed"],
  ["Yes 不", "mixed"],

  ["No, change the title.", "unclear"],
  ["Don't.", "unclear"],
  ["Thanks.", "unclear"],
  ["Thank you.", "unclear"],
  ["That's not good.", "unclear"],
  ["Yesterday.", "unclear"],
  ["No problem.", "unclear"],
  ["Make the sweep slower.", "unclear"],
  ["", "unclear"],
];

describe("judgeAnswer", () => {
  it.each(table)("%j is %s", (text, verdict) => {
    expect(judgeAnswer(text)).toBe(verdict);
  });
});
