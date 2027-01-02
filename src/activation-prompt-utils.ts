import { activationBanner, activationProbeInstruction } from "./activation-probe.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stripUserFacingHtmlCommentLines } from "./user-facing-markdown.ts";

export type StaticSkillPromptId =
  | "workflow-loop"
  | "litgoal"
  | "lit-plan"
  | "start-work"
  | "review-work"
  | "litresearch"
  | "lit-init"
  | "lit-crucible"
  | "lit-brainstorm"
  | "ultra-brainstorm"
  | "lit-team"
  | "lit-hijack"
  | "lit-adhd"
  | "lit-burnoff-file"
  | "lit-fetch"
  | "refactor"
  | "lit-burnoff"
  | "lit-code"
  | "debugging"
  | "lit-commit"
  | "lsp"
  | "lsp-setup"
  | "rules"
  | "deep-interview"
  | "structural-search"
  | "browser-drive"
  | "lit-comprehend"
  | "lit-humanizer"
  | "lit-handoff"
  | "lit-scientific-visualization"
  | "frontend-ui-ux"
  | "visual-qa";

export const litActivationBanner = activationBanner("lit-loop");

/** The full lit route (loop, goal handoff, delegation, QA) lives in this packaged file; the always-on text names it. */
export const litRouteReferencePath = fileURLToPath(new URL("../references/lit-route.md", import.meta.url));
export const litRouteReferenceLine = `Before multi-step work, a goal, a workflow or a subagent lane, read ${JSON.stringify(litRouteReferencePath)}.`;

/**
 * A command file outlives the package copy that wrote it (an update installs from a folder it then removes), so its
 * text names the reference without a path; the running plugin adds the line with its own path. A file an older
 * release wrote, with a path into any copy, reads the same after this.
 */
export function withoutRoutePath(text: string): string {
  return text.replace(/(?<=a workflow or a subagent lane, read )"(?:[^"\\\n]|\\.)*lit-route\.md"/u, "the lit-route.md file LitOpenCode names for this turn");
}

function stripYamlFrontmatter(text: string): string {
  if (!text.startsWith("---\n")) return text;
  const end = text.indexOf("\n---\n", 4);
  return end === -1 ? text : text.slice(end + "\n---\n".length);
}

export function readStaticSkillBody(skillId: StaticSkillPromptId): string {
  return stripUserFacingHtmlCommentLines(
    stripYamlFrontmatter(readFileSync(new URL(`../skills/${skillId}/SKILL.md`, import.meta.url), "utf8"))
  ).trim();
}

export function readManagedSkillAsset(
  skillId: "lit-handoff",
  relativePath: string
): string {
  return readFileSync(new URL(`../skills/${skillId}/${relativePath}`, import.meta.url), "utf8");
}

export function skillBackedPromptInjection(modeTag: string, lead: string, skillId: StaticSkillPromptId): string {
  return `${activationBanner(skillId)}
<${modeTag}>
${activationProbeInstruction(skillId)}

${lead.trim()}

# Installed skill body

This is the complete skill; do not load it again.

${readStaticSkillBody(skillId)}
</${modeTag}>`;
}

export function promptWithSkillPointer(prompt: string, modeTag: string, skillId: StaticSkillPromptId): string {
  const closeTag = `</${modeTag}>`;
  const closeIndex = prompt.lastIndexOf(closeTag);
  if (closeIndex === -1) return prompt;
  const pointer = [
    "",
    "# Installed skill",
    "",
    `The full ${skillId} skill is installed. Load it with OpenCode's native skill tool (skill name: ${skillId}) before you act, and follow it exactly, including any output template it defines.`,
    ""
  ].join("\n");
  return `${prompt.slice(0, closeIndex).trimEnd()}${pointer}${closeTag}`;
}
