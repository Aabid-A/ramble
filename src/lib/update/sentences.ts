// The update's spoken words: fixed templates from the spec's Copy, no model.
import { partOf, type UpdateItem, type UpdatePart } from "./items";

/**
 * `say` reads about 175 words a minute; 160 leaves room for the pauses between
 * sentences. Past this many words the update would run over about a minute.
 */
const WORDS_IN_A_MINUTE = 160;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The item's sentence, without the number Needs you items are read with. */
function itemSentence(item: UpdateItem): string {
  switch (item.kind) {
    case "review":
      return `${item.repoName}: PR ${item.number}, '${item.title}', is waiting for your review.`;
    case "needs-human":
      return `${item.repoName}: issue ${item.number}, '${item.title}', needs you.`;
    case "decisions":
      return `${item.repoName}: plan PR ${item.number} has ${item.decisions} ${plural(item.decisions, "decision", "decisions")} for you.`;
    case "ci-failing":
      return `${item.repoName}: CI is failing on ${item.branch}.`;
    case "herdr-blocked":
      return item.where.trim()
        ? `${item.repoName}: a Herdr agent is blocked on '${item.where}'.`
        : `${item.repoName}: a Herdr agent is blocked.`;
    case "in-progress":
      return `${item.repoName}: an agent is working on issue ${item.number}, '${item.title}'.`;
    case "agent-pr":
      return `${item.repoName}: an agent is working on PR ${item.number}, '${item.title}'.`;
    case "herdr-working":
      return item.where.trim()
        ? `${item.repoName}: a Herdr agent is working on '${item.where}'.`
        : `${item.repoName}: a Herdr agent is working.`;
    case "merged":
      return `${item.repoName}: merged '${item.title}'.`;
    case "closed":
      return `${item.repoName}: closed '${item.title}'.`;
  }
}

const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "07:40", "07:40 yesterday", "07:40 on Monday" or "07:40 on 3 December", in the Mac's time zone. */
export function spokenTime(time: Date, now: Date): string {
  const clock = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
  const midnight = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(time)) / 86_400_000);
  if (days <= 0) return clock;
  if (days === 1) return `${clock} yesterday`;
  if (days < 7) return `${clock} on ${dayNames[time.getDay()]}`;
  return `${clock} on ${time.getDate()} ${monthNames[time.getMonth()]}`;
}

type Script = {
  /** The line shown and spoken first. */
  countLine: string;
  /** Every sentence to speak, in order, count line and end line included. */
  sentences: string[];
  /** In flight and Done were said as counts because the whole would pass a minute. */
  short: boolean;
  /** Each item's own sentence, numbered for Needs you, in the items' order. */
  itemSentences: string[];
};

const words = (sentences: string[]) =>
  sentences.join(" ").split(/\s+/).filter(Boolean).length;

/**
 * The update as sentences: the count line, a "Couldn't check" line per repo
 * that failed, Needs you numbered, then In flight and Done, then the end line.
 * Items must already be in their part order.
 */
export function buildScript(
  items: UpdateItem[],
  unchecked: string[],
  since: Date,
  now: Date,
  /** How many repos GitHub answered for; none means nothing can be called new or not. */
  reposChecked: number,
): Script {
  const time = spokenTime(since, now);
  const count = (part: UpdatePart) =>
    items.filter((item) => partOf(item) === part).length;
  const [needsYou, inFlight, done] = [
    count("needs-you"),
    count("in-flight"),
    count("done"),
  ];
  const itemSentences = items.map((item, i) =>
    partOf(item) === "needs-you"
      ? `${i + 1}. ${itemSentence(item)}`
      : itemSentence(item),
  );
  const couldnt = unchecked.map((repo) => `Couldn't check ${repo}.`);

  if (items.length === 0) {
    if (couldnt.length === 0) {
      const countLine = `Nothing new since ${time}.`;
      return { countLine, sentences: [countLine], short: false, itemSentences };
    }
    if (reposChecked === 0) {
      return {
        countLine: "Couldn't check any repo.",
        sentences: couldnt,
        short: false,
        itemSentences,
      };
    }
    const countLine = `Nothing else new since ${time}.`;
    return {
      countLine,
      sentences: [...couldnt, countLine],
      short: false,
      itemSentences,
    };
  }

  const countLine = `Since ${time}: ${needsYou} ${plural(needsYou, "needs", "need")} you, ${inFlight} in flight, ${done} done.`;
  const endLine = `That's everything since ${time}.`;
  const full = [countLine, ...couldnt, ...itemSentences, endLine];
  if (words(full) <= WORDS_IN_A_MINUTE || inFlight + done === 0) {
    return { countLine, sentences: full, short: false, itemSentences };
  }
  const counts = [
    inFlight > 0 ? `${inFlight} in flight` : null,
    done > 0 ? `${done} done` : null,
  ].filter((part) => part !== null);
  return {
    countLine,
    sentences: [
      countLine,
      ...couldnt,
      ...itemSentences.slice(0, needsYou),
      `${counts.join(" and ")}; the full list is on screen.`,
      endLine,
    ],
    short: true,
    itemSentences,
  };
}
