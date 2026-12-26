// "현재 상황은?", "내가 뭐하면 돼?", "What's next?": does a whole prompt ask where this session stands or what the user
// has to do? Each sentence must split completely into the parts below, and one part at least must be a question. A word
// that fits no part ("현재 상황 표를 README에 넣어줘") makes the prompt a task, and it stays silent. The raw prompt is
// read, so a quote mark, a backtick or a host tag is such a leftover too.
const maxLength = 160;

// Korean spacing varies from user to user, so blanks beside Hangul are dropped first and no part below mentions them.
// A regular expression takes the first alternative that fits: the longer ending always comes first.
const time = "(?:지금|현재|이제)(?:은|는)?";
const lead = `(?:${time}|(?:그)?다음(?:에는|은|에|엔)?|내가|나는|난|제가|저는|전|그럼|그러면)*`;
const ending = "(?:니까|니|나요|나|냐|닝|까요|까|는건가요|는건가|는거야|는거니|는가|는지|려나|요|지|죠)?";
const isWhat = "(?:뭐야|뭐지|뭐니|뭐예요|뭔가요|무엇인가요|있어요|있어|있나요|있나|있지|없어요|없어|없나요|없나|없지)?";
const state = "(?:(?:진행중인)?(?:진행|작업|진척)?(?:상황|현황|상태)|진행(?:률|율|도)|진척도)";

const questions = [
  `(?:${time}|현)?(?:전체(?:적인)?)?${state}(?:은|는|이|을|를)?(?:어때요|어때|어떤가요|어떤가|어떻게(?:돼|되나요|되나|됐어)|뭐야)?`,
  `(?:${time})?(?:어떤|무슨)(?:상황|상태)(?:이야|이지|이에요|인가요|인가|이니)?`,
  `${lead}(?:뭐를|뭐|머|뭘|무엇을|무얼)(?:하면(?:돼|되|될|됩|됨)|해야(?:돼|되|될|됩|됨|하|할|함|합|해))${ending}${lead}`,
  "(?:(?:how|what)(?:'s| is) |(?:show|give|tell|check) (?:me )?)?(?:the |our )?(?:(?:current|overall|latest) )?(?:progress status|status|progress)(?: (?:update|now|so far))?",
  "how(?:'s| is) it (?:going|now|looking)(?: now)?",
  "where (?:are we|do we stand)(?: now)?",
  "eta",
  "what (?:should|can|must) i do(?: (?:now|next))?",
  "what do i (?:need|have) to do(?: (?:now|next))?",
  "what(?:'s| is) (?:next|left|remaining)(?: (?:now|to do))?"
];

// These words are also a statement or an order ("기다려", "지금은"), so the sentence needs a question mark or a "알려줘".
const questionsWhenAsked = [
  "(?:지금은|현재는)",
  `(?:${time})?어디까지(?:진행)?(?:됐|되었|왔|했)(?:어요|어|나요|나|니|지|습니까)`,
  "아직(?:도)?(?:작업|진행|실행)중(?:이야|인가요|인가|이에요|이니)?",
  "(?:앞으로)?얼마나(?:더)?(?:남았|걸려|걸릴까|걸리)(?:어요|어|나요|나|니|지|요|죠)?",
  "언제(?:쯤)?(?:다)?끝(?:날까|나)(?:나요|요|니)?",
  `${lead}(?:해야(?:할|하는|될|되는)|할)(?:것|거|게|일)(?:은|이|는)?${isWhat}`,
  `${lead}(?:그냥)?(?:기다리면(?:돼|되|될|됩)${ending}|기다려야(?:해|돼|하나|되나)(?:요)?|기다릴까(?:요)?|기다려(?:요)?)`,
  `${lead}남은(?:작업|할일|일|것|거|건|게|단계)(?:은|이|는)?${isWhat}`,
  "how (?:much|long) (?:more|longer|(?:more )?time (?:is )?left|is left)",
  "when (?:will|does) (?:it|this) (?:be (?:done|finished)|finish|end)",
  "(?:should|do) i (?:just )?(?:(?:need|have) to )?wait"
];

const tell = "(?:좀)?(?:알려|보여|말해|설명해|요약해|정리해)(?:주세요|줄래요|줄래|줘요|줘|봐)|(?:inform|tell|show) me";
const wording = [
  tell,
  "(?:아주|더|좀)?(?:(?:알기|이해하기|보기)?쉽게|간단(?:히|하게)|간략(?:히|하게)|짧게|자세(?:히|하게)|한눈에)",
  "(?:한국말|한국어|한글|영어|우리말)(?:로)?",
  "(?:in )?(?:ko-kr|en-us|korean|english|eli5)(?:으로|로)?",
  "(?:in )?(?:an? )?ascii(?: ?(?:형태|형식|그림|도표|format|art|chart))?(?:으로|로)?",
  "(?:표|그림|도표)로",
  "(?:with )?(?:progress|gauge) ?bar(?:으로|로| expression)?",
  "please|plz|briefly|simply|좀|그럼|혹시|다시"
];

type Part = { readonly pattern: RegExp; readonly question: boolean };
// What only a status word (`lit now`, `lit adhd`) takes after it: the detail words, the flags for detail and language, and
// "where was I?".
const detail = "(?:--detail|자세(?:히|하게)|상세(?:히|하게)?|세션별(?:로)?|(?:(?:in|with) )?(?:detailed|details?)|per[ -]session)";
const flags = "(?:--)?(?:en|ko)";
const wayBack = "where (?:was i|were we)";

const parts = (sources: readonly string[], question: boolean): readonly Part[] => sources.map((source) => ({ pattern: new RegExp(`(?:${source})`, "uy"), question }));
const statedParts = [...parts(questions, true), ...parts(wording, false)];
const askedParts = [...statedParts, ...parts(questionsWhenAsked, true)];
const routeWording = parts([detail, flags, wayBack], false);
const detailWords = new RegExp(`(?<![a-z])${detail}(?![a-z])`, "u");
const tellWords = new RegExp(tell, "u");
const latin = /[a-z0-9]/u;

/** "question" or "wording" when the parts cover the whole sentence, undefined when a word is left over. */
function sentenceKind(sentence: string, allowed: readonly Part[]): "question" | "wording" | undefined {
  // Each place the parts can reach, and whether a question was among them on the way.
  const reached = new Map<number, boolean>([[0, false]]);
  const reach = (at: number, asked: boolean): void => { reached.set(at, asked || reached.get(at) === true); };
  for (let at = 0; at < sentence.length; at += 1) {
    const asked = reached.get(at);
    if (asked === undefined) continue;
    if (sentence[at] === " ") reach(at + 1, asked);
    for (const { pattern, question } of allowed) {
      pattern.lastIndex = at;
      const end = at + (pattern.exec(sentence)?.[0].length ?? 0);
      const cutsWord = latin.test(sentence[end - 1] ?? "") && latin.test(sentence[end] ?? "");
      if (end > at && !cutsWord) reach(end, asked || question);
    }
  }
  const asked = reached.get(sentence.length);
  return asked === undefined ? undefined : asked ? "question" : "wording";
}

function sentenceKinds(text: string, extra: readonly Part[] = []): readonly ("question" | "wording" | undefined)[] {
  const plain = text.toLowerCase().normalize("NFC").replaceAll("’", "'").replace(/[ \t]+/gu, " ").replace(/(?<=[가-힣]) | (?=[가-힣])/gu, "");
  return [...plain.matchAll(/([^?？!.,…~\r\n]+)([?？!.,…~\r\n ]*)/gu)]
    .map(([, words, end]) => ({ words: words.trim(), asked: /[?？]/u.test(end) }))
    .filter(({ words }) => words !== "")
    .map(({ words, asked }) => sentenceKind(words, [...(asked || tellWords.test(words) ? askedParts : statedParts), ...extra]));
}

/** True when the whole prompt, typed without `lit`, asks where things stand or what the user has to do. */
export function isStatusQuestion(text: string): boolean {
  if (text.length > maxLength) return false;
  const kinds = sentenceKinds(text);
  return kinds.includes("question") && !kinds.includes(undefined);
}

/** What follows a status word: undefined when a word of it asks for something else, else whether it asks for the detail. */
export function statusWords(text: string): { readonly detail: boolean } | undefined {
  if (text.length > maxLength || sentenceKinds(text, routeWording).includes(undefined)) return undefined;
  return { detail: detailWords.test(text.toLowerCase().normalize("NFC")) };
}

/**
 * The one matcher of the status words: `lit now`, `lit 지금`, `lit 현황`, `lit adhd`, `lit rewind` and `lit 어디까지` (also with
 * a `$` before them) are one route. It is taken only when nothing follows but a status question or words about detail, language or form.
 */
export function statusRoute(text: string): { readonly detail: boolean } | undefined {
  if (text.length > maxLength) return undefined;
  const [, word, rest] = /^\s*\$?lit(?:\s+|-)(now|지금|현황|adhd|rewind|어디까지)(?:은|는)?(?![a-z0-9_-])(.*)$/isu.exec(text) ?? [];
  if (word === undefined || rest === undefined) return undefined;
  // `lit 어디까지 했지`: here the word is the start of the question itself.
  return statusWords(rest) ?? (word === "어디까지" && isStatusQuestion(`${word}${rest}?`) ? { detail: false } : undefined);
}
