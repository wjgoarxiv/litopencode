import { renamedSkillAliases, skillRenameNote, type RenamedSkillId } from "./skill-renames.ts";
import {
  litHandoffPromptInjection,
  scientificVisualizationPromptInjection
} from "./activation-managed-prompts.ts";
import { litLoopPromptInjection, litPlanPromptInjection } from "./activation-primary-prompts.ts";
import { interfaceWorkHandoff } from "./interface-handoff.ts";
import { isNowRoute } from "./status-question.ts";
import { buildSkillPlan, fittedSkillPlan, parseSkillHatch, skillPlanContext, skillPlanDecide, skillPlanRequired, withoutSkillHatch, type SkillHatch } from "./skill-plan.ts";
import { ladderModes, routeLadderLine, routeRung } from "./route-ladder.ts";
import { movedSkillRouteContext, type MovedSkillId } from "./moved-skills.ts";
import { sessionMode } from "./lit-loop-request.ts";
import {
  detectWorkflowFamilyChatMode,
  isWorkflowFamilyMode,
  workflowFamilyPrompt,
  type WorkflowFamilyMode
} from "./workflow-families.ts";
import {
  comprehendPromptInjection,
  debuggingPromptInjection,
  deepInterviewPromptInjection,
  frontendUiUxPromptInjection,
  gitMasterPromptInjection,
  litBrainstormPromptInjection,
  ultraBrainstormPromptInjection,
  litTeamPromptInjection,
  litHijackPromptInjection,
  litAdhdPromptInjection,
  litCruciblePromptInjection,
  initDeepPromptInjection,
  litGoalPromptInjection,
  adhdViewNote,
  type AdhdView,
  litResearchPromptInjection,
  lspPromptInjection,
  lspSetupPromptInjection,
  litCodePromptInjection,
  refactorPromptInjection,
  removeAiSlopsPromptInjection,
  reviewModeForcedNote,
  reviewWorkPromptInjection,
  browserDrivePromptInjection,
  structuralSearchPromptInjection,
  startWorkChatPromptInjection,
  visualQaPromptInjection,
  litBurnoffFilePromptInjection,
  litFetchPromptInjection,
  litHumanizerPromptInjection
} from "./activation-workflow-prompts.ts";

export type ChatActivationMode =
  | WorkflowFamilyMode
  | "lit-task"
  | "lit-loop"
  | "lit-plan"
  | "start-work"
  | "review-work"
  | "lit-research"
  | "litgoal"
  | "lit-init"
  | "lit-crucible"
  | "lit-brainstorm"
  | "ultra-brainstorm"
  | "lit-team"
  | "lit-hijack"
  | "lit-adhd"
  | "lit-burnoff-file"
  | "lit-fetch"
  | "lit-humanizer"
  | "refactor"
  | "lit-burnoff"
  | "lit-code"
  | "debugging"
  | "lit-commit"
  | "lsp"
  | "lsp-setup"
  | "deep-interview"
  | "structural-search"
  | "browser-drive"
  | "frontend-ui-ux"
  | "visual-qa"
  | "lit-comprehend"
  | "lit-handoff"
  | "lit-scientific-visualization";

const compoundWordBoundary = /^[A-Za-z0-9_-]$/;
const recapWordCharacter = /^[A-Za-z0-9_\u{AC00}-\u{D7A3}\u{1100}-\u{11FF}\u{3130}-\u{318F}]$/u;
// The bare Latin word `recap` is a word of its own, so a joined name (`recap-oc2`) is not it; the Korean word, and the
// longer spellings, keep the wider word-character rule they always had. `recap해줘` is recap (see `recapKoreanParticle`).
const recapNameCharacter = /^[A-Za-z0-9_\-\u{AC00}-\u{D7A3}\u{1100}-\u{11FF}\u{3130}-\u{318F}]$/u;
const recapBoundedWords = Object.freeze([
  ["recap", recapNameCharacter],
  ["lit-recap", recapWordCharacter],
  ["litrecap", recapWordCharacter],
  ["리캡", recapWordCharacter]
] as const);
const recapKoreanParticle = /recap(?=해|을|를|좀|보여)/gu;
const routeTriggerWords = Object.freeze(["lit", "litopencode", "litwork"] as const);
// D2 route words for lit-brainstorm: `lit brainstorm ...` and its near forms.
const brainstormRouteWords = Object.freeze(["brainstorm", "brainstorming", "ideation", "ideate", "idea", "ideas"] as const);

// frontend-ui-ux is the one skill whose own name nobody types. The measured defect was that
// "design a new settings page UI" surfaced nothing, so the capability was reachable only after the
// editing had already started — backwards for a skill that shapes what gets built. This route is
// therefore intent-shaped rather than name-shaped: a making verb AND a user-interface noun must both
// appear, because either alone is far too common to be a signal.
//
// The `(?<![a-z])` / `(?![a-z])` guards stop `ui` matching inside `build`. They do nothing for
// Hangul, and their Hangul equivalent is deliberately NOTHING — the terms below match as substrings.
// Both guards would be wrong here:
//   a trailing guard breaks agglutination. 디자인해줘, 디자인하고, 디자인할 are one verb with
//   different endings attached directly, so the stem must be allowed to continue into Hangul.
//   a leading guard breaks compounds that are still in scope: 리디자인 (redesign), 홈페이지 and
//   웹페이지 (home/web page) are all things this route should catch.
// Accepted false-positive risk, named: as substrings, 페이지 also matches 매뉴얼 페이지 and 문서
// 페이지, and 화면 also matches 화면 캡처. Paired with a making verb those will fire. They are
// page- and screen-shaped enough that the guidance is not harmful, and the conjunction below — a
// verb AND a noun — remains the real protection, exactly as it is in English.
// 구현 (implement) and 인터페이스 (interface) are excluded for the same reason their English
// counterparts are: in a typed language those words are about types, not screens.
// structural-search is intent-shaped for the same reason frontend-ui-ux is: nobody types the skill
// name. The conjunction is a search-or-rewrite verb AND a noun naming a SYNTAX SHAPE, because either
// alone is far too common — "find the bug" and "the imports are messy" must both stay inert.
//
// THE TWO HALVES ARE DELIBERATELY ASYMMETRIC, and widening them is not equally safe.
// The shape half can be extended freely: the verb half is what rejects "check the call site of this
// bug" and "this declaration is in the wrong file", so adding a near-synonym noun costs nothing.
// The verb half CANNOT be widened the same way. Measured: adding `check` and `update` to it turns 2
// of 7 adversarial prompts into false positives, because compiler vocabulary appears just as often
// in requests that merely DISCUSS a construct as in requests to MATCH one.
// The accepted consequence is a known miss: "show me the call graph" and "list all callers" stay
// silent because `show` and `list` are not search verbs here. A missed structural request costs a
// user one rephrase; a false positive injects a skill into unrelated work. Closeout section 19i
// records the class this vocabulary approach cannot close.
const structuralVerb = /(?<![a-z])(?:find|locate|search|rewrite|replace|migrate|codemod)(?![a-z])/u;
// The shape half admits SYNTACTIC terms only. skills/structural-search/SKILL.md:148 draws the line
// this list must obey — "ask the language server who and what, ask a structural engine what shape" —
// and :149 names the case explicitly: "Finding every caller of a function is a language-server
// question." So callers, call graph, invocations, references to, and usages of are all WHO questions
// and were removed: the router must not contradict the skill's own routing table. Bare `signatures`
// went too, but for a different reason — it fires on "search the changelog for signatures", which is
// cryptography, not code. The qualified form keeps the real case.
const structuralShape = /(?<![a-z])(?:call ?sites?|callsites?|declarations?|import statements?|imports|(?:function|method) signatures?|syntax shapes?|syntax trees?|ast)(?![a-z])/u;

const uiIntentVerb = /(?<![a-z])(?:design|redesign|restyle|revamp|polish|lay\s?out|mock\s?up|build|create|make|implement|add|wire up)(?![a-z])|디자인|만들|제작|개편|다듬|꾸미|구현|추가/u;
const uiEnglishNoun = "(?<![a-z])(?:ui|ux|user interface|screen|page|layout|dashboard|modal|navbar|sidebar|stylesheet|css|design system|landing page|front[- ]?end|component|button|card|form|checkout|notification center|comparison table)(?![a-z])";
const uiIntentNoun = new RegExp(String.raw`${uiEnglishNoun}|화면|페이지|레이아웃|대시보드|컴포넌트|모달|사이드바|내비게이션|네비게이션|스타일시트|디자인 시스템|랜딩 페이지|프런트엔드|프론트엔드|버튼|카드|폼|체크아웃`, "u");
// An English build request ("build a landing page for ...") reaches the interface route through the
// generic verbs. A target that is not an interface (a hosted BI tool, a backend, an endpoint, a CLI,
// a schema, a container image) named before the interface noun takes it back out; a design verb
// ("design", "restyle", "polish" ...) is always an interface request. Hangul is left as it was.
const uiDesignVerb = /(?<![a-z])(?:design|redesign|restyle|revamp|polish|lay\s?out|mock\s?up)(?![a-z])|디자인|개편|다듬|꾸미/u;
const uiNonInterfaceTarget = /(?<![a-z])(?:grafana|kibana|datadog|metabase|looker|tableau|power\s?bi|back\s?end|api|endpoint|docker(?:\s?file|\s+image)?|cli|migration|schema)(?![a-z])/u;
function hasUiBuildIntent(raw: string): boolean {
  const verbs = raw.replace(/(?<![a-z])make\s+sure(?![a-z])/gu, " ");
  if (!uiIntentVerb.test(verbs)) return false;
  if (uiDesignVerb.test(verbs)) return true;
  const noun = uiIntentNoun.exec(raw);
  const target = uiNonInterfaceTarget.exec(raw);
  return !(noun && target && target.index < noun.index);
}
// Without `lit`, an English build verb anywhere plus a page word anywhere is not enough (R6: "create a file called
// /app/out.html … the page" is an exploit task, not an interface). The page must be what is built: the noun within
// three words after the verb ("build a landing page"), or design, audit or harden wording. Hangul build verbs keep
// the plain conjunction, since the object comes before the verb there.
const uiBuildsPage = new RegExp(String.raw`(?<![a-z])(?:build|create|make|implement|add|wire up)\s+(?:\S+\s+){0,3}?${uiEnglishNoun}`, "u");
const hangulUiBuildVerb = /만들|제작|구현|추가/u;
function hasUntokenedUiIntent(raw: string): boolean {
  const verbs = raw.replace(/(?<![a-z])make\s+sure(?![a-z])/gu, " ");
  if (uiDesignVerb.test(verbs) || uiAuditCue.test(raw) || uiHardenCue.test(raw)) return true;
  return (uiBuildsPage.test(verbs) || hangulUiBuildVerb.test(verbs)) && hasUiBuildIntent(raw);
}
const uiPolishCue = /\b(?:polish|tighten up|clean up the styling)\b|다듬/u;
const uiAuditCue = /\b(?:audit|review this page read.only|just check|don't fix)\b|점검|검토만/u;
const uiHardenCue = /\b(?:harden|stress.test|hold up under|robust to)\b|튼튼하게|견고하게/u;
const uiReadOnlyCue = /\b(?:read.only|don't (?:touch|change|fix)|just (?:check|tell))\b|수정은 하지|건드리지 말|고치지는 말|목록만/u;
const uiBuildCue = /\b(?:redesign|new layout|brand.new|add|implement|build|create|make|wire up)\b|새로|추가|구현|다시 짜|재구성/u;
const diagramCreationIntent = /^\s*(?:lit[,:]?\s+)?(?:please\s+)?(?:create|draw|make|design|render|build)\b[^.!?\n]*\b(?:diagrams?|flowcharts?|architecture maps?)\b|^\s*(?:lit\s+)?[^.!?\n]*(?:다이어그램|흐름도|구성도|구조도)[^.!?\n]*(?:그려|만들어|제작해)/mu;
// lit-schematic: a drawing of real hardware (P&ID, PFD, apparatus figure, isometric cutaway). A strong
// noun names a drawing by itself; a weak one (schematic, isometric, apparatus) also needs a drawing or
// making verb and no web-interface noun. A chart of data, a question about a drawing, a review of one,
// or a report or deck about one is not a drawing request, and a whole interface that merely shows a
// drawing belongs to frontend-ui-ux unless the user asked to draw. Hangul terms are bare substrings.
const schematicStrongNoun = /(?<![a-z])p\s?&\s?i\s?ds?(?![a-z])|(?<![a-z])pfds?(?![a-z])|(?<![a-z])bfds?(?![a-z])|piping\s+(?:and|&)\s+instrumentation|process\s+flow\s+(?:diagram|sheet)s?|block\s+flow\s+diagrams?|(?<![a-z])plot\s+plans?(?![a-z])|equipment\s+layouts?|experimental\s+(?:set\s?up|apparatus)|(?<![a-z])cut\s?aways?(?![a-z])|컷어웨이|배관\s?계장도|계장도|공정\s?흐름도|공정도|모식도|장치도|실험\s?장치|피앤아이디|배치도|계통도|단면도/u;
const schematicWeakNoun = /(?<![a-z])schematics?(?![a-z])|(?<![a-z])isometric(?![a-z])|(?<![a-z])apparatus(?![a-z])|사시도|개략도|아이소메트릭|도면/u;
const schematicChartNoun = /차트|그래프|(?<![a-z])(?:charts?|graphs?|plots?(?!\s+plans?(?![a-z])))(?![a-z])/u;
const schematicDrawVerb = /(?<![a-z])(?:draw|drawing|drew|sketch|sketching|illustrate|illustrating|render|rendering|redraw)(?![a-z])|그려|그리|그림|도식|작도/u;
const schematicMakeVerb = /(?<![a-z])(?:make|making|create|creating|design|designing|build|lay\s?out)(?![a-z])|만들|만드/u;
const schematicInterfaceNoun = /(?<![a-z])(?:dashboards?|landing\s?pages?|web\s?pages?|websites?|homepages?|web\s?apps?|apps?|screens?|admin\s?(?:panel|console)|user\s?interface|ui)(?![a-z])|대시보드|웹사이트|랜딩|페이지|화면|앱/u;
const schematicInquiryCue = /(?<![a-z])(?:explain|how (?:do|to|can|does)|what is|what's|review|critique|audit|summari[sz]e|proofread)(?![a-z])|설명|알려|리뷰|검토|점검|요약|뭐야|무엇/u;
// "turn X into a deck/report" also authors an Office file. Within the clause, a dot followed by a
// non-space (notes.md, q3.v2.csv) is part of a file name and does not end the sentence.
const officeAuthoringVerb = /(?<![a-z])(?:make|create|write|draft|prepare|produce|generate|convert|edit|build)(?![a-z])|(?<![a-z])turn(?=(?:[^.!?\n]|\.(?=\S))*?(?<![a-z])into(?![a-z])(?:[^.!?\n]|\.(?=\S))*?(?<![a-z])(?:slides?|decks?|presentations?|pptx?|reports?|documents?|docx|word)(?![a-z]))|만들|작성|써줘|제작|변환|편집/u;
const reportNoun = /(?<![a-z])(?:reports?|documents?|docx|word)(?![a-z])|보고서|리포트|기획서|제안서|문서|워드/u;
// A code task names source files, calls, a test command or a bug number, and there "the report" is program output
// (R4: "fix the report" of a ledger CLI; "bug #42 … the report is in fixtures/…"). It reaches lit-docx only when the
// prompt names a Word file. The signal reads the prompt with its code spans kept, since `npm test` is usually one.
// The file-name branch starts only at a token start and spans at most 200 characters, so a pasted minified line or
// base64 blob costs linear time, not quadratic.
const codeTaskSignal = /(?<![\w./-])[\w./-]{1,200}\.(?:m?[jt]sx?|cjs|py|go|rs|java|rb|php|c|cc|cpp|h|hpp|cs|kt|swift|sh|sql)(?![\w])|(?<![\w])[a-z_]\w*\([^()\n]{0,40}\)|(?<![a-z])npm\s+(?:test|run)(?![a-z])|(?<![a-z])pytest(?![a-z])|(?<![a-z])(?:regression|unit)\s+tests?(?![a-z])|(?<![a-z])bug\s*#\d+/u;
const explicitWordFile = /(?<![a-z])word\s+(?:documents?|files?|docs?)(?![a-z])|워드\s?(?:파일|문서|로)|(?<![a-z])docx(?![a-z])/u;
function asksWordDocument(raw: string, full: string): boolean {
  return reportNoun.test(raw) && (explicitWordFile.test(raw) || !codeTaskSignal.test(full.toLowerCase()));
}
// A bare "xlsx" is left out: it usually names an input file ("parse results.xlsx"), not the deliverable.
const spreadsheetNoun = /(?<![a-z])(?:spreadsheets?|workbooks?|excel\s+(?:files?|workbooks?|sheets?))(?![a-z])|엑셀|스프레드시트|예산표|재무\s?모델/u;
// A slide count beside a deck noun ("덱 10장", "a 10-slide launch deck") asks for the deck without a making verb.
// The noun is narrower than slidesNoun: a bare 발표 beside "10장" is a talk or a photo set, not a deck.
const slideCount = /\d+\s?장|(?<![a-z\d])\d+[\s-]?slides?(?![a-z])/u;
const countedDeckNoun = /(?<![a-z])(?:slides?|decks?|presentations?|pptx?)(?![a-z])|발표자료|슬라이드|피피티|덱/u;
const slidesNoun = /(?<![a-z])(?:slides?|decks?|presentations?|pptx?)(?![a-z])|발표자료|발표|슬라이드|피피티|덱/u;
// A deliverable the user asked to receive as Markdown or plain text ("saved as report.md", "in Markdown",
// "as plain text"). An input file such as "turn notes.md into slides" is not one. A named Office or PDF
// output keeps the skill route, because the skill then renders that file from its own source.
const markdownDeliverable = /(?<![a-z])(?:save|saved|saving|write|written|output|deliver|export)\s+(?:(?:it|them|this|both|each)\s+)?(?:as|to|in|into)\s+`?[\w./-]*\.(?:md|markdown|txt)(?![a-z])|(?<![a-z])(?:as|in)\s+(?:plain\s+)?markdown(?![a-z])|(?<![a-z])plain[- ]text(?![a-z])|마크다운(?:으로|\s*파일로|\s*형식)|\.md\s*(?:로|으로|파일로)\s*(?:저장|작성)/u;
const officeFileFormat = /(?<![a-z])(?:docx|pptx?|pdf|word|powerpoint)(?![a-z])|워드|파워포인트|피피티/u;
// lit-typographic-motion (MO-C-18..24). The trigger is a creation verb plus a compound motion-video
// noun, or plus a bare video noun that none of the five exclusions claims. Bare 모션/motion and
// 인트로/intro never trigger alone. The verbs are the office/UI making verbs plus a small motion set
// (render, produce, animate, 뽑아, turn ... into); a verb alone never triggers anything.
const motionVerb = /(?<![a-z])(?:make|create|write|draft|prepare|produce|generate|build|design|render|animate)(?![a-z])|(?<![a-z])turn(?=[^.!?\n]*\binto\b)|만들|작성|써줘|제작|디자인|뽑아|그려/u;
const motionCompound = /(?<![a-z])(?:motion graphics?|typographic motion|kinetic typograph(?:y|ic)|kinetic type|lyric video|music video|title sequence|opening titles?|intro video)(?![a-z])|모션\s?그래픽|타이포\s?모션|키네틱\s?타이포(?:그래피)?|타이포그래피\s?영상|가사\s?영상|리릭\s?(?:비디오|영상)|뮤직\s?비디오|오프닝\s?타이틀|타이틀\s?시퀀스|인트로\s?영상/u;
const motionVideoNoun = /(?<![a-z])(?:videos?|clips?)(?![a-z])|영상|비디오|클립/u;
const existingFootageEdit = /(?<![a-z])(?:edit|editing|caption|captions|subtitle|subtitles|trim|crop|colou?r[- ]?grade)(?![a-z])|편집|자막|색보정|트리밍|잘라|자르/u;
const uiContainer = /(?<![a-z])(?:pages?|web ?sites?|landing|screens?|components?|buttons?)(?![a-z])|페이지|웹사이트|홈페이지|랜딩|화면|컴포넌트|버튼/u;
const insertVideo = /(?<![a-z])(?:embed|insert|add|put)(?![a-z])|background video|넣|삽입|배경\s?(?:영상|비디오)/u;
const officeContainer = /(?<![a-z])(?:slides?|decks?|pptx?|reports?|documents?)(?![a-z])|발표자료|슬라이드|피피티|덱|보고서|문서/u;
const videoAboutArtifact = /(?<![a-z])(?:scripts?|transcripts?|thumbnails?|summar(?:y|ies|ize)|storyboard docs?)(?![a-z])|스크립트|대본|썸네일|요약|기획안/u;

export function hasMotionVideoIntent(raw: string): boolean {
  const compound = motionCompound.test(raw);
  const video = motionVideoNoun.test(raw);
  if (!motionVerb.test(raw) || (!compound && !video)) return false;
  if (video && existingFootageEdit.test(raw)) return false;
  if (uiContainer.test(raw) && insertVideo.test(raw)) return false;
  if (officeContainer.test(raw) && insertVideo.test(raw)) return false;
  if (videoAboutArtifact.test(raw)) return false;
  return true;
}

export function hasSchematicRequest(raw: string): boolean {
  const strong = schematicStrongNoun.test(raw);
  if (!strong && !schematicWeakNoun.test(raw)) return false;
  if (schematicInquiryCue.test(raw) || schematicChartNoun.test(raw)) return false;
  const draws = schematicDrawVerb.test(raw);
  if (!strong && !(draws || schematicMakeVerb.test(raw))) return false;
  if (!strong && uiContainer.test(raw)) return false;
  if (schematicInterfaceNoun.test(raw) && !draws) return false;
  return draws || !(reportNoun.test(raw) || slidesNoun.test(raw));
}

// Companion-only detectors for the skill plan. Neither ever becomes the routed mode: a chart or a diagram
// alone must not pull loop or interface work away. A figure of data needs a plot noun plus measured data or a
// plotting verb; a diagram needs a diagram noun plus a drawing or making verb.
const vizNoun = /(?<![a-z])(?:plots?(?!\s+plans?(?![a-z]))|charts?|graphs?|figures?|histograms?|heat\s?maps?|scatter\s?plots?|box\s?plots?)(?![a-z])|그래프|차트|플롯|히스토그램|산점도|시각화/u;
const vizCue = /(?<![a-z])(?:data|dataset|csv|xlsx|measure(?:d|ments?)|results?|experiments?|publication|paper|journal|plot|visuali[sz]e)(?![a-z])|데이터|측정|실험|결과|논문|저널/u;
const diagramNoun = /(?<![a-z])(?:diagrams?|flow\s?charts?|sequence\s+diagrams?|architecture\s+(?:diagram|map)|system\s+map)(?![a-z])|다이어그램|도식|흐름도|구성도|순서도/u;

const companionModeIds: Readonly<Partial<Record<ChatActivationMode, string>>> = Object.freeze({
  "lit-research": "litresearch",
  "lit-task": "lit"
});

/** The skill id a routed mode stands for in a skill plan. */
export function skillPlanPrimary(mode: ChatActivationMode): string {
  return companionModeIds[mode] ?? mode;
}

/** The text routing reads: the prompt without the user's own `lit +…` plan; a quoted or relayed one stays. */
export function skillHatchRouteText(text: string): string {
  return withoutSkillHatch(text, blankedInactiveContent(text));
}

function userSkillHatch(text: string): SkillHatch | undefined {
  return parseSkillHatch(text, blankedInactiveContent(text));
}

// X14: a deliverable named only to refuse it, one that already exists, or one the prompt only asks about is set
// aside before any deliverable noun counts. Korean refusals follow the noun (`PPT 말고`); English ones lead it.
const refusedAfter = /\S+\s*(?:은|는)?\s*(?:말고|빼고|없이|아니고|나중에|건드리지\s*말고)/gu;
const refusedBefore = /(?<![a-z])(?:no|without|not an?|instead of|skip the|rather than)\s+(?:an?\s+|the\s+)?[\w-]+/gu;
const existingKo = /(?:예전에|이미|지난번에|전에|아까)\s*(?:만든|만들었던|작성한|받은)\s*\S+/gu;
const existingEn = /(?<![a-z])(?:the|my|our|this|that)\s+(?:existing\s+|old\s+)?[\w-]+\s+(?:i|we|you)\s+(?:made|wrote|built|sent|have)(?![a-z])/gu;
const abilityQuestion = /(?:만들\s*수\s*있(?:어|나요|니|을까)|할\s*수\s*있(?:어|나요|니))\s*\??\s*$|^(?:lit\s+)?(?:can|could) you\b[^.!\n]*\?\s*$/u;

export function setAsideDeliverables(raw: string): string {
  if (abilityQuestion.test(raw.trim())) return "";
  return raw.replace(refusedAfter, " ").replace(refusedBefore, " ").replace(existingKo, " ").replace(existingEn, " ");
}

/** Every content route a lit prompt matches, in the cascade's priority order, without duplicates. */
export function skillPlanCompanions(text: string): readonly string[] {
  const raw = setAsideDeliverables(rawTriggerText(skillHatchRouteText(text)));
  const routes: string[] = [];
  if (hasMotionVideoIntent(raw)) routes.push("lit-typographic-motion");
  if (hasSchematicRequest(raw)) routes.push("lit-schematic");
  if (officeAuthoringVerb.test(raw) && !markdownDeliverable.test(raw)) {
    if (asksWordDocument(raw, skillHatchRouteText(text))) routes.push("lit-docx");
    if (slidesNoun.test(raw)) routes.push("lit-pptx");
    if (spreadsheetNoun.test(raw)) routes.push("lit-xlsx");
  }
  if (litRouteWord(raw, "research")) routes.push("litresearch");
  if (uiIntentNoun.test(raw) && (hasUiBuildIntent(raw) || uiAuditCue.test(raw) || uiHardenCue.test(raw))) routes.push("frontend-ui-ux");
  if (vizNoun.test(raw) && vizCue.test(raw)) routes.push("lit-scientific-visualization");
  if (diagramNoun.test(raw) && (schematicDrawVerb.test(raw) || schematicMakeVerb.test(raw) || officeAuthoringVerb.test(raw))) routes.push("lit-diagram-drawer");
  if (structuralVerb.test(raw) && structuralShape.test(raw)) routes.push("structural-search");
  return [...new Set(routes)];
}

const unplannedModes: ReadonlySet<ChatActivationMode> = new Set(["lit-handoff", "lit-scientific-visualization", "start-work"]);

/**
 * The skill-plan block for a routed lit prompt, or undefined when the plan is the routed skill alone. Only a
 * prompt that carries `lit` gets one; quoted, fenced and back-ticked text never adds a companion.
 */
export function skillPlanForPrompt(mode: ChatActivationMode, text: string, installed: ReadonlySet<string> = new Set()): string | undefined {
  return skillPlanOf(mode, text, installed)?.text;
}

/** The plan block and the skills the turn-end check will ask for (the companions the block shows, installed ones only). */
export function skillPlanOf(mode: ChatActivationMode, text: string, installed: ReadonlySet<string> = new Set()): { readonly text: string; readonly required: readonly string[]; readonly decide: readonly string[] } | undefined {
  if (unplannedModes.has(mode)) return undefined;
  const inert = rawTriggerText(text);
  if (!hasLitTrigger(inert)) return undefined;
  const hatch = userSkillHatch(text);
  const plan = buildSkillPlan({
    primary: skillPlanPrimary(mode),
    companions: hatch === undefined ? skillPlanCompanions(text) : [],
    ...(hatch === undefined ? {} : { forced: hatch }),
    raw: rawTriggerText(skillHatchRouteText(text)),
    installed
  });
  if (plan === undefined) return undefined;
  const fitted = fittedSkillPlan(plan, installed);
  return { text: skillPlanContext(fitted, installed), required: skillPlanRequired(fitted), decide: skillPlanDecide(fitted) };
}

/**
 * The one Route line of a typed `lit` work prompt (route-ladder.ts), or undefined. Plain prompts, the lit-plan
 * agent (planning-only, no task tool) and every non-work route get none.
 */
export function routeLineForPrompt(mode: ChatActivationMode, text: string, agent?: string): string | undefined {
  if (!ladderModes.has(mode) || agent === "lit-plan") return undefined;
  if (!hasLitTrigger(rawTriggerText(text))) return undefined;
  return routeLadderLine(routeRung(normalizedTriggerText(skillHatchRouteText(text))));
}

const litSlashCommands = Object.freeze([
  ...Object.values(renamedSkillAliases).flat(),
  "lit-burnoff-file",
  "lit-fetch",
  "lit",
  "lit-loop",
  "lit-plan",
  "litwork",
  "lit-work",
  "start-work",
  "review-work",
  "review-plan",
  "lit-research",
  "litresearch",
  "lit-goal",
  "litgoal",
  "lit-init",
  "lit-crucible",
  "lit-brainstorm",
  "ultra-brainstorm",
  "lit-team",
  "lit-hijack",
  "lit-adhd",
  "lit-rewind",
  "refactor",
  "lit-burnoff",
  "lit-code",
  "debugging",
  "lit-commit",
  "lsp",
  "lsp-setup",
  "rules",
  "deep-interview",
  "structural-search",
  "browser-drive",
  "lit-recap",
  "lit-comprehend",
  "lit-handoff",
  "lit-scientific-visualization",
  "lit-humanizer",
  "lit-korean",
  "text-naturalization",
  "text-neutralization",
  "korean-ai-slop-remover",
  "autoresearch",
  "autoresearch-debug",
  "autoresearch-fix",
  "autoresearch-learn",
  "autoresearch-plan",
  "autoresearch-predict",
  "autoresearch-reason",
  "autoresearch-scenario",
  "autoresearch-security",
  "autoresearch-ship",
  "autoconference",
  "autoconference-analyze",
  "autoconference-debate",
  "autoconference-plan",
  "autoconference-resume",
  "autoconference-ship",
  "autoconference-survey",
  "wikify-init",
  "wikify-ingest",
  "wikify-query",
  "wikify-save",
  "wikify-lint"
] as const);

export function containsStandaloneLitTrigger(text: string): boolean {
  return detectChatActivationMode(text) !== undefined;
}

// A line that reports a `lit` prompt instead of typing one is not a request (test results such as
// `lit brainstorm names for a cafe -> [Image #7]` routed the whole message). Such a line starts with `lit` after a
// list marker, or carries a result arrow, and is not the first line: the first line is the user's own request.
// (A `>` quote is already inert above.) `lit` mid-sentence, or on a later plain line, still routes.
const reportedLitLine = /^[ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+lit(?:work)?\b|^[ \t]*lit(?:work)?[ \t].*?(?:->|→|=>|⇒)/iu;

function withoutReportedLitLines(text: string, blank: (line: string) => string): string {
  const parts = text.split(/(\r\n|[\n\r])/u);
  let seenFirst = false;
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index];
    if (line.trim() === "") continue;
    if (seenFirst && reportedLitLine.test(line)) parts[index] = blank(line);
    seenFirst = true;
  }
  return parts.join("");
}

function withoutInactiveContent(text: string): string {
  return withoutReportedLitLines(text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/^\s*>.*$/gmu, " ")
    .replace(/"[^"\r\n]*"/gu, " ")
    .replace(/“[^”\r\n]*”|‘[^’\r\n]*’|「[^」\r\n]*」|『[^』\r\n]*』/gu, " ")
    .replace(/(^|[\s([{])'[^'\r\n]*'(?=$|[\s)\]},.!?;:])/gmu, "$1 "), () => " ");
}

/** withoutInactiveContent at the same length: each inactive part becomes spaces (line breaks kept), so offsets match the prompt. */
function blankedInactiveContent(text: string): string {
  const blank = (part: string): string => part.replace(/[^\r\n]/gu, " ");
  return withoutReportedLitLines(text
    .replace(/```[\s\S]*?```/g, blank)
    .replace(/`[^`]*`/g, blank)
    .replace(/^\s*>.*$/gmu, blank)
    .replace(/"[^"\r\n]*"/gu, blank)
    .replace(/“[^”\r\n]*”|‘[^’\r\n]*’|「[^」\r\n]*」|『[^』\r\n]*』/gu, blank)
    .replace(/(^|[\s([{])'[^'\r\n]*'(?=$|[\s)\]},.!?;:])/gmu, (part: string, lead: string) => `${lead}${blank(part.slice(lead.length))}`), blank);
}

function normalizedTriggerText(text: string): string {
  return withoutInactiveContent(text).toLowerCase().replace(/[_-]+/g, " ");
}

function rawTriggerText(text: string): string {
  return withoutInactiveContent(text).toLowerCase();
}

// The product named in prose is not the activation word: `lit` as the object of a Korean modifier that says it was
// applied or switched on ("나는 lit 바른게 좋네", "lit 켠 쪽", "lit 적용한 버전"). A quoted "lit" is already inert
// text. Ordinary requests after `lit` ("lit 수정한거 확인해줘") keep the route: only these verbs are product talk.
const litProductMention = /(?:^|\s)lit\s+(?:바른|발린|켠|켜진|깐|깔린|입힌|붙인|적용한|적용된|설치한|설치된|넣은)\s?(?:게|거|것|건|쪽|버전|애)(?=$|[\s.,!?ㅋㅎ이가은는을를도])/gu;

function hasLitTrigger(prompt: string): boolean {
  const text = prompt.replace(litProductMention, " ");
  return containsCompoundBoundedWord(text, "lit") || containsCompoundBoundedWord(text, "litwork") || containsCompoundBoundedWord(text, "litopencode");
}

function containsRecapTrigger(text: string): boolean {
  const spaced = text.replace(recapKoreanParticle, "recap ");
  return recapBoundedWords.some(([word, wordCharacter]) => containsCompoundBoundedWord(spaced, word, wordCharacter));
}

function routeWords(text: string): readonly string[] {
  return text.match(/[a-z0-9]+/g) ?? [];
}

function containsLitRoute(words: readonly string[], ...route: readonly string[]): boolean {
  for (let index = 0; index < words.length; index += 1) {
    if (!routeTriggerWords.includes(words[index] as (typeof routeTriggerWords)[number])) continue;
    if (route.every((word, offset) => words[index + offset + 1] === word)) return true;
  }
  return false;
}

// The brainstorm route is the word right after the FIRST standalone `lit` token. A path or file name
// (`plans/lit-ideas.md`, `src/lit-idea.ts`) is not a `lit` token, and a later `lit idea` inside the
// arguments of another route (`lit plan the lit ideas page`) is not the route word.
const standaloneLitToken = new RegExp(`(?<![\\w./\\\\~@$-])(?:${routeTriggerWords.join("|")})(?!\\w)`, "u");
const brainstormRouteAfterLit = new RegExp(`^(?:\\s+(?:${brainstormRouteWords.join("|")})|-brainstorm)(?![\\w/\\\\-]|\\.\\w)`, "u");

// `ultra-brainstorm <topic>` as the first word, or `lit ultra-brainstorm <topic>` (also `lit ultra brainstorm`).
// It is decided before the plain brainstorm route, whose `lit brainstorm` words it would otherwise match.
const ultraBrainstormRouteAfterLit = /^(?:\s+ultra[\s-]?brainstorm(?:ing)?|-ultra-brainstorm)(?![\w/\\-]|\.\w)/u;

// `lit team <goal>` (also `lit-team <goal>` as the first word): the session becomes the team's orchestrator.
const teamRouteAfterLit = /^(?:\s+team|-team)(?![\w/\\-]|\.\w)/u;
// X18: `lit workflow` / `lit ultracode` ask for the host's multi-agent work; on OpenCode that is lit-team's task-tool subagents, proposed first.
const workflowRouteAfterLit = /^\s+(?:workflow|ultracode)(?![\w/\\-]|\.\w)/u;
function startsWorkflowRoute(raw: string): boolean {
  const token = standaloneLitToken.exec(raw);
  return token !== null && workflowRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

function startsTeamRoute(raw: string): boolean {
  if (/^lit-team(?:$|[\s,.:;!?])/u.test(raw.trimStart())) return true;
  const token = standaloneLitToken.exec(raw);
  return token !== null && teamRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

function startsUltraBrainstormRoute(raw: string): boolean {
  if (/^ultra-brainstorm(?:$|[\s,.:;!?])/u.test(raw.trimStart())) return true;
  const token = standaloneLitToken.exec(raw);
  return token !== null && ultraBrainstormRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

function startsBrainstormRoute(raw: string): boolean {
  const token = standaloneLitToken.exec(raw);
  return token !== null && brainstormRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

// The hijack route follows the brainstorm rule: the word right after the FIRST standalone `lit` token.
// `lit debug the session hijack` and `how do attackers hijack a session cookie` stay with their own
// routes because the route word is not adjacent to `lit`. The Hangul forms attach particles and verb
// endings directly (하이재킹해줘, 하이잭해서), so they carry no trailing boundary.
const hijackRouteAfterLit = new RegExp("^(?:\\s+hijack(?:ing)?|-hijack)(?![\\w/\\\\-]|\\.\\w)|^\\s+(?:하이재킹|하이잭)", "u");

function startsHijackRoute(raw: string): boolean {
  const token = standaloneLitToken.exec(raw);
  return token !== null && hijackRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

// `lit crucible` is a spelling of `lit-crucible`: the word right after the first `lit`, as for hijack. `lit fix the
// crucible test` and `lit crucibles` keep their own route, and the words after it go on to the skill as typed.
const crucibleRouteAfterLit = /^\s+crucible(?![\w/\\-]|\.\w)/iu;

function startsCrucibleRoute(raw: string): boolean {
  const token = standaloneLitToken.exec(raw);
  return token !== null && crucibleRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

// `lit adhd` and `lit rewind` follow the same rule: the route word is the word right after the first `lit`.
// `lit debug the adhd screening form` and `how to rewind a git branch` keep their own routes.
const adhdRouteAfterLit = /^(?:\s+(?:adhd|rewind)|-(?:adhd|rewind))(?![\w/\\-]|\.\w)/iu;

function startsAdhdRoute(raw: string): boolean {
  const token = standaloneLitToken.exec(raw);
  return token !== null && adhdRouteAfterLit.test(raw.slice(token.index + token[0].length));
}

function startsWithStartWorkInvocation(raw: string, normalized: string): boolean {
  const rawStart = raw.trimStart();
  if (/^start-work(?:$|[\s,.:;!?])/u.test(rawStart)) return true;
  return /^lit\s+start\s+work(?:$|[\s,.:;!?])/u.test(normalized.trimStart());
}

export function endsWithStandaloneLitInvocation(raw: string): boolean {
  return /(?:^|\s)lit[.!?]*$/u.test(raw.trim());
}

// `opencode run` JSON-quotes its sole message argument before chat.message.
// Match that exact host wrapper to argv; a user-supplied quoted example stays inert.
export function unwrapOpenCodeRunMessage(text: string, argv: readonly string[]): string {
  if (!argv.slice(2).includes("run")) return text;
  const argument = argv.at(-1);
  return argument !== undefined && text === JSON.stringify(argument) ? argument : text;
}

function containsLitSlashCommandMention(text: string): boolean {
  const mentions = text.match(/(^|\s)\/([A-Za-z][\w-]*)/gu) ?? [];
  return mentions.some((mention) => litSlashCommands.includes(mention.trim().slice(1) as (typeof litSlashCommands)[number]));
}

/**
 * A hyphenated `lit-loop` that opens or closes the request (`lit-loop fix it`, `fix it lit-loop`) is the run
 * word, so it is spelled `lit loop` for routing. A mention inside the sentence, a question ending (`?`) and the
 * `/lit-loop` slash command keep their own routes.
 */
function spellEdgeLitLoop(text: string): string {
  return text
    .replace(/^(\s*)lit-loop(?![\w-])/iu, "$1lit loop")
    .replace(/(?<![\w./-])lit-loop([.!]*\s*)$/iu, "lit loop$1");
}

export function detectChatActivationMode(input: string, agent?: string): ChatActivationMode | undefined {
  // A `lit +viz +ui …` plan names skills, not the task: the cascade routes the text without those names.
  const text = spellEdgeLitLoop(skillHatchRouteText(input));
  // `lit now` is a view of lit-adhd; the prompt hooks answer it before a route is taken (lit-now.ts).
  if (isNowRoute(input)) return "lit-adhd";
  if (text.trim().toLowerCase() === "handoff") return "lit-handoff";
  if (text.trim().toLowerCase() === "lit-scientific-visualization") return "lit-scientific-visualization";
  const raw = rawTriggerText(text);
  const normalized = normalizedTriggerText(text);
  const words = routeWords(normalized);
  if (containsLitSlashCommandMention(raw)) return undefined;
  // An explicit `lit brainstorm ...` invocation wins over every word-anywhere route below, so a later
  // "refactor", "plan" or "dashboard" in the same sentence cannot steal the open question.
  if (startsUltraBrainstormRoute(raw)) return "ultra-brainstorm";
  if (startsTeamRoute(raw) || startsWorkflowRoute(raw)) return "lit-team";
  if (startsBrainstormRoute(raw)) return "lit-brainstorm";
  // Same precedence for `lit hijack ...`: porting a published technique outranks the plan, review and
  // research words that its sources and targets usually contain.
  if (startsHijackRoute(raw)) return "lit-hijack";
  if (startsCrucibleRoute(raw)) return "lit-crucible";
  // Coming back to earlier work outranks the plan and research words a brief request may contain.
  if (startsAdhdRoute(raw)) return "lit-adhd";
  const workflowFamilyMode = detectWorkflowFamilyChatMode(raw);
  if (workflowFamilyMode !== undefined) return workflowFamilyMode;
  if (containsRenamedSkillTrigger(raw, "lit-crucible")) return "lit-crucible";
  if (containsRenamedSkillTrigger(raw, "lit-init")) return "lit-init";
  if (/^(?:litresearch|lit-research)(?:$|[\s,.:;!?])/u.test(raw.trimStart())) return "lit-research";
  if (startsWithStartWorkInvocation(raw, normalized)) return "start-work";
  if (containsCompoundBoundedWord(raw, "review-work") || containsCompoundBoundedWord(raw, "review-plan")) return "review-work";
  if (containsRenamedSkillTrigger(raw, "litgoal") || containsCompoundBoundedWord(raw, "lit-goal")) return "litgoal";
  // lit-recap moved into lit-adhd: the recap words open lit-adhd's recap view.
  if (containsRecapTrigger(raw)) return "lit-adhd";
  if (containsCompoundBoundedWord(raw, "lit-comprehend")) return "lit-comprehend";
  if (containsCompoundBoundedWord(raw, "lit comprehend")) return "lit-comprehend";
  if (containsCompoundBoundedWord(raw, "$lit-comprehend")) return "lit-comprehend";
  if (containsCompoundBoundedWord(raw, "comprehend")) return "lit-comprehend";
  if (containsCompoundBoundedWord(raw, "$comprehend")) return "lit-comprehend";
  if (containsRenamedSkillTrigger(raw, "lit-burnoff")) return "lit-burnoff";
  if (containsRenamedSkillTrigger(raw, "lit-commit")) return "lit-commit";
  if (containsCompoundBoundedWord(raw, "refactor")) return "refactor";
  if (containsRenamedSkillTrigger(raw, "lit-code")) return "lit-code";
  if (containsRenamedSkillTrigger(raw, "lit-burnoff-file")) return "lit-burnoff-file";
  if (containsRenamedSkillTrigger(raw, "lit-fetch")) return "lit-fetch";
  if (containsRenamedSkillTrigger(raw, "lit-humanizer")) return "lit-humanizer";
  if (containsCompoundBoundedWord(raw, "deep-interview")) return "deep-interview";
  if (containsCompoundBoundedWord(raw, "debugging")) return "debugging";
  // lsp-setup is checked first for readability; the compound boundary already keeps the two apart,
  // because the hyphen in `lsp-setup` is itself a word character for this matcher.
  if (containsCompoundBoundedWord(raw, "lsp-setup")) return "lsp-setup";
  if (containsCompoundBoundedWord(raw, "lsp")) return "lsp";
  if (containsCompoundBoundedWord(raw, "structural-search")) return "structural-search";
  // browser-drive is name-only on purpose. A prompt that merely mentions a browser, a URL, or the
  // web is not a request to drive one, and over-firing is a recorded defect shape in this family.
  if (containsCompoundBoundedWord(raw, "browser-drive")) return "browser-drive";
  if (structuralVerb.test(raw) && structuralShape.test(raw)) return "structural-search";
  // visual-qa is name-shaped: the id is distinctive enough to be its own trigger, hyphenated or spaced.
  if (containsCompoundBoundedWord(raw, "visual-qa") || containsCompoundBoundedWord(raw, "visual qa")) return "visual-qa";
  if (containsCompoundBoundedWord(raw, "frontend-ui-ux")) return "frontend-ui-ux";
  // MO-C-18: a motion-video request is decided before the interface route. Without lit it takes
  // no route at all (there is no bare motion route, and the UI fallback must not claim it); with
  // lit it continues to the ordinary lit routes below, which the office route never precedes.
  const motion = hasMotionVideoIntent(raw);
  if (motion && !hasLitTrigger(raw)) return undefined;
  if (!motion && hasLitTrigger(raw) && uiContainer.test(raw) && insertVideo.test(raw) && motionVideoNoun.test(raw)) return "frontend-ui-ux";
  const schematic = hasLitTrigger(raw) && hasSchematicRequest(raw);
  const uiIntent = hasLitTrigger(raw) ? hasUiBuildIntent(raw) || uiAuditCue.test(raw) || uiHardenCue.test(raw) : hasUntokenedUiIntent(raw);
  if (!motion && !schematic && uiIntentNoun.test(raw) && uiIntent) return "frontend-ui-ux";
  if (!hasLitTrigger(raw)) return undefined;
  if (litRouteWord(raw, "review")) return "review-work";
  if (litRouteWord(raw, "research")) return "lit-research";
  if (litRouteWord(raw, "goal")) return "litgoal";
  if (litRouteWord(raw, "plan")) return "lit-plan";
  if (
    (containsCompoundBoundedWord(raw, "start-work") || containsLitRoute(words, "start", "work")) &&
    !endsWithStandaloneLitInvocation(raw)
  ) return undefined;
  if (agent === "lit-plan") return "lit-plan";
  // A bare `lit <task>` runs lit-loop, the base loop; the skills the request needs join it in the skill plan.
  return "lit-loop";
}


const adhdDetailCue = /(?<![a-z])(?:detail|details|detailed)(?![a-z])|자세히|상세/u;
const recapSessionToken = /^(?:ses_)?[A-Za-z0-9_-]*\d[A-Za-z0-9_-]{3,}$/u;
const recapLanguageToken = /^(?:--)?(?:(en|english|영어로?)|(ko|korean|한국어로?))$/u;

/**
 * What follows the recap word. A session id directly after it is the session, as it always was. A language word (`en`,
 * `english`, `--en`, `ko`, `korean`, `영어로`, `한국어로`) counts only when nothing but language words and at most one
 * session id follow the recap word, in either order; any other word after it (`recap english homework session`) leaves the
 * language to the rest of the prompt.
 */
/** Strips trailing `.`, `!` and `?` with one backward scan; a `$`-anchored regex rescans every run of them. */
function trimSentenceEnd(word: string): string {
  let end = word.length;
  while (end > 0 && (word[end - 1] === "." || word[end - 1] === "!" || word[end - 1] === "?")) end -= 1;
  return word.slice(0, end);
}

function recapArguments(text: string): { readonly session?: string; readonly lang?: "ko" | "en" } {
  const words = withoutInactiveContent(text).split(/\s+/u);
  const at = words.findIndex((word) => /^(?:recap|리캡)$/u.test(word.toLowerCase()));
  if (at < 0) return {};
  const rest = words.slice(at + 1).map(trimSentenceEnd).filter((word) => word !== "");
  const direct = rest[0] !== undefined && recapSessionToken.test(rest[0]) ? rest[0] : undefined;
  let session: string | undefined;
  let lang: "ko" | "en" | undefined;
  for (const word of rest) {
    const language = recapLanguageToken.exec(word.toLowerCase());
    if (language !== null) lang = language[1] === undefined ? "ko" : "en";
    else if (session === undefined && recapSessionToken.test(word)) session = word;
    else return direct === undefined ? {} : { session: direct };
  }
  return { ...(session === undefined ? {} : { session }), ...(lang === undefined ? {} : { lang }) };
}

/** Which lit-adhd view a prompt asked for: the recap (and whether it came through an old lit-recap word), the detail, or the card. */
export function adhdViewForPrompt(text: string): { readonly view: AdhdView; readonly movedFrom: boolean; readonly recapSession?: string; readonly lang: "ko" | "en" } {
  const raw = rawTriggerText(text);
  // English only when asked for; an English-looking prompt alone still gets the Korean card.
  const asked: "ko" | "en" = /(?:^|\s)--ko(?:\s|$)|한국어로|\bin korean\b/iu.test(raw) ? "ko" : /(?:^|\s)--en(?:\s|$)|\bin english\b|영어로/iu.test(raw) ? "en" : "ko";
  if (containsRecapTrigger(raw)) {
    const { session, lang } = recapArguments(text);
    return { view: "recap", movedFrom: !startsAdhdRoute(raw), lang: lang ?? asked, ...(session === undefined ? {} : { recapSession: session }) };
  }
  return { view: adhdDetailCue.test(raw) ? "detail" : "card", movedFrom: false, lang: asked };
}

export function promptForChatActivationMode(mode: ChatActivationMode, triggerText = ""): string {
  const prompt = canonicalChatPrompt(mode);
  const raw = rawTriggerText(triggerText);
  let targetedPrompt = prompt;
  if (mode === "lit-adhd") {
    const { view, movedFrom, recapSession, lang } = adhdViewForPrompt(triggerText);
    targetedPrompt += `\n${adhdViewNote(view, { movedFrom, lang, ...(recapSession === undefined ? {} : { recapSession }) })}`;
  }
  if (mode === "frontend-ui-ux") targetedPrompt += `\nSelected interface mode: ${frontendUiUxModeForPrompt(raw)}.`;
  if (mode === "lit-team" && startsWorkflowRoute(raw)) targetedPrompt += "\nWorkflow opt-in: propose the split (rows, which subagent runs each, the fallback) and start no subagent until the user says yes. OpenCode's multi-agent surface is the task tool; name a launch only after the task tool returned.";
  // Without `lit` or the skill's name this route is a guess from wording; the pointer's "build nothing" contract
  // must not stop a task that only shares the words (R6: an HTML exploit file read as an interface).
  if (mode === "frontend-ui-ux" && !hasLitTrigger(raw) && !containsCompoundBoundedWord(raw, "frontend-ui-ux")) {
    targetedPrompt = `This route was matched from the wording alone. If the prompt does not really ask for an interface, ignore this route and its contract and do the task as asked.\n${targetedPrompt}`;
  }
  if (mode === "review-work") {
    // `review-plan <path>` is the plan review route by name, so it forces plan mode like `lit review plan`.
    const forced = forcedReviewMode(routeWords(normalizedTriggerText(triggerText))) ?? (containsCompoundBoundedWord(raw, "review-plan") ? "plan" : undefined);
    targetedPrompt += reviewModeForcedNote(forced ?? "");
  }
  if (mode === "lit-loop" && needsInterfaceHandoff(raw)) targetedPrompt += `\nInterface hand-off for this request: ${interfaceWorkHandoff}`;
  // A bare lit route (lit-loop, the base, or lit-task) carries the deliverable notes inside its own mode block.
  const bare = mode === "lit-task" || mode === "lit-loop";
  const closer = "</lit-loop-mode>";
  const inMode = (note: string): string => targetedPrompt.replace(closer, `${note}${closer}`);
  // The diagram and Office hand-offs are for bounded work; an explicit long loop keeps its own plan.
  const bounded = bare && sessionMode(mode, raw) === "lit-task";
  const schematic = bare && hasSchematicRequest(raw);
  if (schematic) {
    targetedPrompt = inMode(movedSkillRouteContext(["lit-schematic"], "physical schematic (P&ID, PFD, apparatus figure or cutaway)"));
  }
  if (!schematic && bare && hasMotionVideoIntent(raw)) {
    const film = movedSkillRouteContext(["lit-typographic-motion"], "film");
    return mode === "lit-task" ? inMode(film) : `${targetedPrompt}\nFilm request:${film}`;
  }
  if (bounded && !schematic && diagramCreationIntent.test(raw)) {
    targetedPrompt = inMode(movedSkillRouteContext(["lit-diagram-drawer"], "conceptual diagram"));
  }
  if (bounded && !schematic && officeAuthoringVerb.test(raw) && markdownDeliverable.test(raw) && !officeFileFormat.test(raw) && (reportNoun.test(raw) || slidesNoun.test(raw))) {
    targetedPrompt = inMode(`
The requested deliverable is a Markdown or plain-text file, not an Office file. Write each named file as ordinary Markdown that a reader opens directly: headings, paragraphs, lists and tables, with no YAML front matter, no \`:::\` directive blocks and no tonality, layout or title-treatment keys. Do not build a DOCX or PPTX and do not load lit-docx or lit-pptx for it; their Markdown is converter source and belongs only beside a file that skill renders.
`);
  } else if (bounded && !schematic && (officeAuthoringVerb.test(raw) || (slideCount.test(raw) && countedDeckNoun.test(raw)))) {
    const skills = [asksWordDocument(raw, triggerText) ? "lit-docx" : undefined, slidesNoun.test(raw) ? "lit-pptx" : undefined, spreadsheetNoun.test(raw) ? "lit-xlsx" : undefined].filter((id): id is MovedSkillId => id !== undefined);
    if (skills.length > 0) targetedPrompt = inMode(movedSkillRouteContext(skills, "Office deliverable"));
  }
  const alias = (Object.keys(renamedSkillAliases) as RenamedSkillId[]).find(
    (id) => id === mode && renamedSkillAliases[id].some((name) => containsCompoundBoundedWord(raw, name))
  );
  if (alias === undefined) return targetedPrompt;
  const oldName = renamedSkillAliases[alias].find((name) => containsCompoundBoundedWord(raw, name));
  return oldName === undefined ? targetedPrompt : `${skillRenameNote(alias, oldName)}\n${targetedPrompt}`;
}

// `lit review plan` / `lit review work` (and `review-work plan` / `review-work work`) force a review mode.
function forcedReviewMode(words: readonly string[]): "plan" | "work" | undefined {
  for (const mode of ["plan", "work"] as const) {
    if (containsLitRoute(words, "review", mode)) return mode;
  }
  for (let index = 0; index + 2 < words.length; index += 1) {
    const next = words[index + 2];
    if (words[index] === "review" && words[index + 1] === "work" && (next === "plan" || next === "work")) return next;
  }
  return undefined;
}

export function frontendUiUxModeForPrompt(text: string): "build" | "polish" | "audit" | "harden" {
  const raw = rawTriggerText(text);
  if (!uiIntentNoun.test(raw)) return "build";
  if (uiAuditCue.test(raw) && uiReadOnlyCue.test(raw)) return "audit";
  // X16: a harden the prompt refuses ("don't harden it", "튼튼하게 하지 말고") is not a harden request.
  const refusedHarden = /(?:don'?t|do not|no need to|not)\s+(?:\w+\s+)?harden|(?:튼튼하게|견고하게)\s*(?:하지|만들지)\s*말고/u.test(raw);
  if (uiHardenCue.test(raw) && !refusedHarden && !/\b(?:brand.new|new)\b|새로/u.test(raw)) return "harden";
  if (uiBuildCue.test(raw) && !uiReadOnlyCue.test(raw)) return "build";
  if (uiAuditCue.test(raw) && !/\bfix\b|고쳐|수정해/u.test(raw)) return "audit";
  if (uiPolishCue.test(raw)) return "polish";
  return "build";
}

function needsInterfaceHandoff(raw: string): boolean {
  if (/\b(?:cli|backend|api|server)[- ]only\b/u.test(raw)) return false;
  return hasUiBuildIntent(raw) && (uiIntentNoun.test(raw) || /\b(?:web ?app|website)\b|웹앱|웹사이트|홈페이지/u.test(raw));
}

function canonicalChatPrompt(mode: ChatActivationMode): string {
  if (isWorkflowFamilyMode(mode)) return workflowFamilyPrompt(mode);
  switch (mode) {
    case "lit-task":
    case "lit-loop":
      return litLoopPromptInjection;
    case "lit-plan":
      return litPlanPromptInjection;
    case "start-work":
      return startWorkChatPromptInjection;
    case "review-work":
      return reviewWorkPromptInjection;
    case "lit-research":
      return litResearchPromptInjection;
    case "litgoal":
      return litGoalPromptInjection;
    case "lit-init":
      return initDeepPromptInjection;
    case "lit-burnoff-file":
      return litBurnoffFilePromptInjection;
    case "lit-fetch":
      return litFetchPromptInjection;
    case "lit-humanizer":
      return litHumanizerPromptInjection;
    case "lit-crucible":
      return litCruciblePromptInjection;
    case "lit-brainstorm":
      return litBrainstormPromptInjection;
    case "ultra-brainstorm":
      return ultraBrainstormPromptInjection;
    case "lit-team":
      return litTeamPromptInjection;
    case "lit-hijack":
      return litHijackPromptInjection;
    case "lit-adhd":
      return litAdhdPromptInjection;
    case "refactor":
      return refactorPromptInjection;
    case "lit-burnoff":
      return removeAiSlopsPromptInjection;
    case "lit-code":
      return litCodePromptInjection;
    case "debugging":
      return debuggingPromptInjection;
    case "lit-commit":
      return gitMasterPromptInjection;
    case "lsp":
      return lspPromptInjection;
    case "lsp-setup":
      return lspSetupPromptInjection;
    case "deep-interview":
      return deepInterviewPromptInjection;
    case "structural-search":
      return structuralSearchPromptInjection;
    case "browser-drive":
      return browserDrivePromptInjection;
    case "frontend-ui-ux":
      return frontendUiUxPromptInjection;
    case "visual-qa":
      return visualQaPromptInjection;
    case "lit-comprehend":
      return comprehendPromptInjection;
    case "lit-handoff":
      return litHandoffPromptInjection;
    case "lit-scientific-visualization":
      return scientificVisualizationPromptInjection;
  }
}

function containsRenamedSkillTrigger(text: string, id: RenamedSkillId): boolean {
  return containsCompoundBoundedWord(text, id) || renamedSkillAliases[id].some((alias) => containsCompoundBoundedWord(text, alias));
}

function containsCompoundBoundedWord(
  text: string,
  word: string,
  wordCharacter: RegExp = compoundWordBoundary
): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (!text.startsWith(word, index)) continue;
    const previous = index === 0 ? undefined : text[index - 1];
    const next = text[index + word.length];
    if (isCompoundWordBoundary(previous, wordCharacter) && isCompoundWordBoundary(next, wordCharacter) && !insideName(text, index, index + word.length)) return true;
  }
  return false;
}

// A route word is a word of its own. Inside a path (`docs/review-work.md`, `/x/recap/a`), a file name (`recap.md`) or a
// dotted name (`a.review-work`) it picks no route. A slash token without an extension whose parts are all route words or all
// Hangul (`plan/review`, `리뷰/수정해줘`) is a list of alternatives, and a slash that opens a token (`/litrecap`) is a slash command.
const alternativeWords: ReadonlySet<string> = new Set(["recap", "litrecap", "lit-recap", "review", "review-work", "review-plan", "plan", "research", "litresearch", "goal", "litgoal", "work", "start-work", "handoff", "adhd", "rewind", "debugging", "refactor", "comprehend", "brainstorm", "team", "hijack", "crucible", "fix", "test", "build", "run"]);
// A dot joins a name only when an ASCII letter, digit, `_` or `-` is on the far side of it (`a.md`, `x.recap`), not a space, another dot or Hangul.
const nameCharacter = /[a-z0-9_-]/iu;

// A token longer than this on either side of a route word is a name, not words: scanning more would let one long token
// with many route words cost time quadratic in its length.
const nameScanLimit = 1024;
const isSpace = (character: string): boolean => character <= " " || (character > "\u007f" && /\s/u.test(character));

function slashTokenAt(text: string, start: number, end: number): string | undefined {
  let from = start;
  while (from > 0 && !isSpace(text[from - 1])) {
    from -= 1;
    if (start - from > nameScanLimit) return undefined;
  }
  let to = end;
  while (to < text.length && !isSpace(text[to])) {
    to += 1;
    if (to - end > nameScanLimit) return undefined;
  }
  return text.slice(from, to).replace(/\\/gu, "/").replace(/^[(["'\u201c\u2018]+/u, "").replace(/[)\]"'\u201d\u2019.,!?;:]+$/u, "");
}

/** True when a token with a slash is a path or a URL; false for a slash command or a list of alternatives. */
function isPathToken(token: string | undefined): boolean {
  if (token === undefined) return true;
  if (!token.includes("/")) return false;
  if (/^\/[^/]+$/u.test(token)) return false;
  if (/\.[a-z0-9]+$/iu.test(token)) return true;
  const parts = token.split("/");
  return parts.some((part) => part === "") || !parts.every((part) => alternativeWords.has(part) || /^[\p{Script=Hangul}]+$/u.test(part));
}

function insideName(text: string, start: number, end: number): boolean {
  const before = start === 0 ? "" : text[start - 1];
  const after = text[end] ?? "";
  if (before === "/" || before === "\\" || after === "/" || after === "\\") return isPathToken(slashTokenAt(text, start, end));
  if (before === "." && start >= 2 && nameCharacter.test(text[start - 2])) return true;
  return after === "." && nameCharacter.test(text[end + 1] ?? "");
}

/** The token right after `lit` starts with a route word and a slash: the route of that first word stands unless the token is a path (extension, `://`, backslash or an empty part). */
function opensSlashList(text: string, start: number): boolean {
  let to = start;
  while (to < text.length && !isSpace(text[to])) {
    to += 1;
    if (to - start > nameScanLimit) return false;
  }
  const token = text.slice(start, to).replace(/[)\]"'\u201d\u2019.,!?;:]+$/u, "");
  return !/\.[a-z0-9]+$/iu.test(token) && !token.includes("://") && !token.includes("\\") && token.split("/").every((part) => part !== "");
}

/**
 * `lit <route word>`: the word right after a standalone `lit` (any punctuation between, as the routes always read it).
 * `lit` itself, and the word, never sit inside a name. A token of letters, digits and hyphens is an ordinary compound
 * (`review-work`, `plan-only`, `q3-plan`) and keeps the route; an extension (`plan-b.md`), an underscore (`review_notes`),
 * a path (`plan/index.ts`) or a URL make it a name. A slash list that opens with the route word (`review/fix`) keeps it.
 * `(` and `:` end the word (`review(src/a.ts)`), and Hangul after it never joins a name.
 */
function litRouteWord(raw: string, word: string): boolean {
  const lit = /(?<![a-z0-9])(?:lit|litopencode|litwork)(?![a-z0-9])[^a-z0-9]*/gu;
  for (let match = lit.exec(raw); match !== null; match = lit.exec(raw)) {
    const litEnd = match.index + /^[a-z]+/u.exec(match[0])![0].length;
    if (insideName(raw, match.index, litEnd)) continue;
    const start = match.index + match[0].length;
    if (!raw.startsWith(word, start) || /[a-z0-9]/u.test(raw[start + word.length] ?? "")) continue;
    let end = start + word.length;
    let joined = false;
    for (; end < raw.length; end += 1) {
      if (end - start > nameScanLimit) {
        joined = true;
        break;
      }
      if (raw[end] === "_") joined = true;
      else if (raw[end] === "." && nameCharacter.test(raw[end + 1] ?? "")) joined = true;
      else if (!nameCharacter.test(raw[end])) break;
    }
    if (joined || raw.startsWith("://", end)) continue;
    if (raw[end] === "/" || raw[end] === "\\" ? opensSlashList(raw, start) : true) return true;
  }
  return false;
}

function isCompoundWordBoundary(value: string | undefined, wordCharacter: RegExp): boolean {
  return value === undefined || !wordCharacter.test(value);
}
