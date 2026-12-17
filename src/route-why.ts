// `litopencode why "<prompt>"`: which route a prompt takes and why, from the same functions the chat.message hook
// calls (no copy, no model call, no state read or write). The plan shown is the one built before checking what is
// installed. At most 80 characters of the prompt are echoed, with control characters blanked.
import { detectChatActivationMode, skillPlanCompanions, skillPlanForPrompt, type ChatActivationMode } from "./activation-routing.ts";
import { firedSuggestionRules } from "./suggestion-tier.ts";

const shownLimit = 80;
const litWord = /(?<![a-z0-9_-])lit(?![a-z0-9_-])/iu;

function shown(prompt: string): string {
  const flat = prompt.replace(/[\u0000-\u001f\u007f-\u009f]/gu, " ");
  const chars = [...flat];
  return chars.length <= shownLimit ? flat : `${chars.slice(0, shownLimit).join("")}…`;
}

function ruleFor(mode: ChatActivationMode | undefined, prompt: string): string {
  if (mode === undefined) return litWord.test(prompt) ? "`lit` is here but only as a quoted, fenced or slash mention, or a start-work line that is not an invocation" : "no `lit` word and no named workflow: a plain prompt (only the suggestion tier may offer extras)";
  if (mode === "lit-loop" && !/lit-loop|lit loop|litloop/iu.test(prompt)) return "bare `lit <task>`: no other route matched, so the base loop runs";
  return `the prompt names ${mode} (or one of its trigger words)`;
}

export function explainRoute(prompt: string): string {
  const mode = detectChatActivationMode(prompt);
  const companions = mode === undefined ? [] : skillPlanCompanions(prompt);
  const suggested = mode === undefined ? firedSuggestionRules(prompt).map((rule) => rule.skill) : [];
  const runnerUp = companions[0] ?? suggested[0];
  const plan = mode === undefined ? undefined : skillPlanForPrompt(mode, prompt);
  return [
    `prompt: ${shown(prompt)}`,
    `route: ${mode ?? "none"}`,
    `rule: ${ruleFor(mode, prompt)}`,
    `runner-up: ${runnerUp ?? "none"}${companions.length > 0 ? " (joins the skill plan as a companion)" : suggested.length > 0 ? " (offered by the suggestion tier, model decides)" : ""}`,
    `plan: ${plan === undefined ? "the routed skill alone" : plan.split("\n")[0]}`
  ].join("\n");
}
