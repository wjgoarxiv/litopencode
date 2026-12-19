import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { checkPlanOrchestration, describeOrchestrationFindings } from "./plan-orchestration.ts";
import { describeUncoveredScopePaths, uncoveredScopePaths } from "./plan-scope-roots.ts";
import { lockHolder, lockIsStale } from "./state-lock.ts";

/**
 * The plan reaches a folder outside the project that no `Scope roots:` line names, or its declared
 * `## Orchestration` section or dependency matrix leaves out who runs a row; the message says what to add.
 */
export class PlanScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanScopeError";
  }
}

/** A refused save whose message is the plain reason and next step shown to the user; it never quotes the plan. */
class PlanSaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanSaveError";
  }
}

const PLAN_DIRECTORY = path.join(".litopencode", "plans");
const MAX_PLAN_BYTES = 256 * 1024;
const MAX_ARGUMENT_BYTES = 512 * 1024;
const PLAN_HEADER_PREFIX = "<!-- litopencode-durable-plan: ";
const PLAN_HEADER_SUFFIX = " -->";
const PLAN_LOCK_OWNER = "owner.json";
const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;

type DurablePlanMetadata = {
  readonly schemaVersion: 1;
  readonly slug: string;
  readonly requestId: string;
  readonly revision: number;
  readonly approved: true;
  readonly status: "active";
  readonly savedAt: string;
  readonly expiresAt?: string;
  readonly digest: string;
};

export type ApprovedPlanRequest = {
  readonly schemaVersion: 1;
  readonly slug: string;
  readonly markdown: string;
  readonly approved: true;
  readonly requestId: string;
  /** Left out, the save takes the next revision; given, it must be newer than the saved one. */
  readonly revision?: number;
  readonly expiresAt?: string;
};

export type DurablePlan = {
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly text: string;
  readonly requestId: string;
  readonly revision: number;
  readonly expiresAt?: string;
  readonly replayed?: boolean;
  /** Where this save put the ticked, edited or plain file it replaced. */
  readonly keptCopy?: string;
};

type StoredPlan = {
  readonly metadata: DurablePlanMetadata;
  readonly text: string;
};

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

const planStaleLockMs = 30_000;
const unsafeLock = "The save lock beside the plan (its name ends in .md.lock) is a link or not what LitOpenCode writes. Remove it, then save again.";

/** The recorded holder's pid, or undefined when the owner record is missing or unreadable. */
async function readPlanLockOwnerPid(ownerPath: string): Promise<number | undefined> {
  const stat = await fs.lstat(ownerPath).catch(() => undefined);
  if (stat === undefined) return undefined;
  if (stat.isSymbolicLink() || !stat.isFile()) throw new PlanSaveError(unsafeLock);
  try {
    const owner: unknown = JSON.parse(await fs.readFile(ownerPath, "utf8"));
    return isRecord(owner) && Number.isSafeInteger(owner.pid) && (owner.pid as number) > 0 ? owner.pid as number : undefined;
  } catch { // no-excuse-ok: catch -- an unreadable owner record counts as no owner record; age decides.
    return undefined;
  }
}

async function acquirePlanLock(lockPath: string): Promise<() => Promise<void>> {
  const token = randomUUID();
  while (true) {
    try {
      await fs.mkdir(lockPath, { mode: 0o700 });
      break;
    } catch (error) {
      if (!hasErrorCode(error, "EEXIST")) throw error;
      let stat;
      try {
        stat = await fs.lstat(lockPath);
      } catch (lockError) {
        if (hasErrorCode(lockError, "ENOENT")) continue;
        throw lockError;
      }
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new PlanSaveError(unsafeLock);
      const ageMs = Date.now() - stat.mtimeMs;
      const pid = await readPlanLockOwnerPid(path.join(lockPath, PLAN_LOCK_OWNER));
      if (lockIsStale(ageMs, planStaleLockMs, pid)) {
        const abandoned = `${lockPath}.abandoned-${randomUUID()}`;
        try {
          await fs.rename(lockPath, abandoned);
        } catch (renameError) {
          if (!hasErrorCode(renameError, "ENOENT")) throw renameError;
        }
        await fs.rm(abandoned, { recursive: true, force: true });
        continue;
      }
      throw new PlanSaveError(`Another save of this plan is running: the plan persistence lock is held. ${lockPath} ${lockHolder(pid, ageMs)}. Wait half a minute, then save again.`);
    }
  }

  const ownerPath = path.join(lockPath, PLAN_LOCK_OWNER);
  try {
    await fs.writeFile(ownerPath, `${JSON.stringify({ token, pid: process.pid })}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600
    });
  } catch (error) {
    await fs.rmdir(lockPath).catch(() => undefined);
    throw error;
  }

  return async () => {
    let stat;
    try {
      stat = await fs.lstat(ownerPath);
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return;
      throw error;
    }
    if (stat.isSymbolicLink() || !stat.isFile()) throw new PlanSaveError(unsafeLock);
    let owner: unknown;
    try {
      owner = JSON.parse(await fs.readFile(ownerPath, "utf8"));
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return;
      throw error;
    }
    if (!isRecord(owner) || owner.token !== token) return;
    await fs.rm(ownerPath, { force: true });
    await fs.rmdir(lockPath).catch((error: unknown) => {
      if (!hasErrorCode(error, "ENOENT")) throw error;
    });
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeSlug(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value) && value.length <= 64;
}

function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function normalizeMarkdown(markdown: string): string {
  return markdown.endsWith("\n") ? markdown : `${markdown}\n`;
}

function validExpiry(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() === "") return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

function validSavedAt(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

const planTooLarge = `The plan is larger than ${MAX_PLAN_BYTES / 1024} KB. Shorten it or split it into two plans.`;

function validateRequest(request: ApprovedPlanRequest): string {
  if (!isSafeSlug(request.slug)) return "`slug` must be a short name of letters, digits and hyphens, such as fix-login, with no folder in it.";
  if (request.schemaVersion !== 1) return "`schemaVersion` must be 1. Leave it out.";
  if (request.approved !== true) return notApproved;
  if (typeof request.markdown !== "string" || request.markdown.trim() === "") return "`markdown` must hold the text of the plan.";
  if (!SAFE_REQUEST_ID.test(request.requestId)) return "`requestId` may hold only letters, digits and . _ : - (128 at most). Leave it out.";
  if (request.revision !== undefined && (!Number.isSafeInteger(request.revision) || request.revision < 1)) return "`revision` must be a whole number from 1 up. Leave it out to take the next one.";
  if (request.expiresAt !== undefined && !validExpiry(request.expiresAt)) return "`expiresAt` must be a date in the future. Change it or leave it out.";
  const body = normalizeMarkdown(request.markdown);
  return serializePlan(metadataFromRequest(request, body, request.revision ?? 1), body).byteLength > MAX_PLAN_BYTES ? planTooLarge : "";
}

/**
 * A title such as "Fix Add" as a safe slug. Letters the slug cannot hold, or a title too long for it, add a short
 * hash, so two different titles never name the same file. A value with a folder in it is not a title.
 */
function slugFromTitle(title: string): string | undefined {
  if (isSafeSlug(title)) return title;
  if (/[\\/]/u.test(title)) return undefined;
  const plain = title.trim().replace(/\.md$/iu, "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
  if (!/[\p{L}\p{N}]/u.test(plain)) return undefined;
  const slug = plain.replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
  if (slug.length <= 64 && !/[^\p{ASCII}]/u.test(plain.replace(/[^\p{L}\p{N}]/gu, ""))) return slug;
  return `${slug.slice(0, 48).replace(/-$/u, "") || "plan"}-${digest(title.trim().normalize("NFC")).slice(0, 8)}`;
}

const notApproved = "The JSON does not say \"approved\": true. Ask the user to approve the plan, then add it.";

function requestFromRecord(value: Record<string, unknown>): ApprovedPlanRequest {
  const slug = typeof value.slug === "string" ? slugFromTitle(value.slug) ?? value.slug : undefined;
  const problems = [
    ...(value.approved === true ? [] : [notApproved]),
    ...(slug === undefined ? ["`slug` is missing: give the plan a short name such as fix-login."] : []),
    ...(typeof value.markdown === "string" ? [] : ["`markdown` is missing: it must hold the text of the plan."])
  ];
  if (problems.length > 0 || slug === undefined) throw new PlanSaveError(problems.join(" "));
  const markdown = value.markdown as string;
  // The casts are checked at once: validateRequest refuses any other type with the field's own reason.
  const request: ApprovedPlanRequest = {
    schemaVersion: (value.schemaVersion ?? 1) as 1,
    slug,
    markdown,
    approved: true,
    requestId: value.requestId === undefined
      ? `save-${digest(`${slug}\u0000${markdown}\u0000${String(value.revision ?? 1)}`).slice(0, 32)}`
      : value.requestId as string,
    ...(value.revision === undefined ? {} : { revision: value.revision as number }),
    ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt as string })
  };
  const problem = validateRequest(request);
  if (problem !== "") throw new PlanSaveError(problem);
  return request;
}

/**
 * Escapes raw newlines and tabs inside JSON strings. One after a backslash stays as it is, so the parser refuses
 * it instead of reading `\n` text. `cutOff` is true when the text ends inside a string or an open bracket.
 */
function escapeRawBreaks(text: string): { readonly json: string; readonly cutOff: boolean } {
  let json = "";
  let inString = false;
  let escaped = false;
  let depth = 0;
  for (const char of text) {
    if (!inString) {
      if (char === "{" || char === "[") depth += 1;
      else if (char === "}" || char === "]") depth -= 1;
    } else if (!escaped && (char === "\n" || char === "\r" || char === "\t")) {
      json += char === "\n" ? "\\n" : char === "\r" ? "\\r" : "\\t";
      continue;
    }
    if (char === "\"" && !escaped) inString = !inString;
    escaped = inString && char === "\\" && !escaped;
    json += char;
  }
  return { json, cutOff: inString || depth > 0 };
}

/** Takes off one Markdown code fence around the whole text, then one pair of quotes. */
function unwrapJson(payload: string): string {
  const fence = /^(`{3,}|~{3,})[\w-]*/u.exec(payload);
  const text = fence !== null && payload.length >= fence[0].length + fence[1].length && payload.endsWith(fence[1])
    ? payload.slice(fence[0].length, -fence[1].length).trim()
    : payload;
  const quote = text[0];
  if (text.length < 2 || (quote !== "'" && quote !== "\"" && quote !== "`") || !text.endsWith(quote)) return text;
  if (quote === "\"") {
    try {
      const inner: unknown = JSON.parse(escapeRawBreaks(text).json);
      if (typeof inner === "string") return inner.trim();
    } catch { // no-excuse-ok: catch -- quotes put around plain JSON do not parse as a string; they are cut off below.
    }
  }
  return text.slice(1, -1).trim();
}

/** The request in a `save-plan <JSON>` argument; throws an error for `describePlanSaveError` when there is none. */
export function readPlanSaveArgument(argumentsText: string): ApprovedPlanRequest {
  if (Buffer.byteLength(argumentsText, "utf8") > MAX_ARGUMENT_BYTES) {
    throw new PlanSaveError(`The save-plan text is larger than ${MAX_ARGUMENT_BYTES / 1024} KB. Shorten the plan or split it into two plans.`);
  }
  const payload = /^save-plan\s+([\s\S]+)$/u.exec(argumentsText.trim())?.[1];
  if (payload === undefined) throw new PlanSaveError("No plan was given. Put {\"slug\", \"markdown\", \"approved\": true} as JSON after save-plan.");
  const text = unwrapJson(payload);
  if (!text.startsWith("{")) throw new PlanSaveError("The text after save-plan is not a JSON object. It must start with { and end with }.");
  const { json, cutOff } = escapeRawBreaks(text);
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch { // no-excuse-ok: catch -- the parser's own message quotes the plan, so the reason is written here.
    throw new PlanSaveError(cutOff
      ? "The JSON is cut off before its end, or a \" inside the plan text has no backslash before it. Send the whole object again."
      : "The text is not valid JSON. The usual cause is a \" or \\ inside the plan text with no backslash before it.");
  }
  return requestFromRecord(value as Record<string, unknown>);
}

export function parsePlanSaveArgument(argumentsText: string): ApprovedPlanRequest | undefined {
  if (typeof argumentsText !== "string") return undefined;
  try {
    return readPlanSaveArgument(argumentsText);
  } catch { // no-excuse-ok: catch -- callers of this form only ask whether the argument is usable.
    return undefined;
  }
}

function fileErrorReason(error: unknown): string {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
  if (code === undefined) return "An unexpected error stopped the save. Try again; if it stays, report it.";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return `LitOpenCode has no permission to write in ${PLAN_DIRECTORY} (${code}). Make that folder writable, then save again.`;
  if (code === "ENOSPC" || code === "EDQUOT") return `The disk is full (${code}). Free some space, then save again.`;
  if (code === "EEXIST" || code === "ENOTDIR") return `A file is in the way of the folder ${PLAN_DIRECTORY} (${code}). Move it, then save again.`;
  return `The plan file could not be read or written in ${PLAN_DIRECTORY} (${code}). Check that folder, then save again.`;
}

/** The refusal both hosts show: the reason, the next step and the way that needs no JSON. */
export function describePlanSaveError(error: unknown): string {
  const reason = error instanceof PlanScopeError || error instanceof PlanSaveError ? error.message : fileErrorReason(error);
  return `BLOCKED: the approved plan was not saved. ${reason}\nThe user can also type \`/start-work <plan file>\`, which needs no JSON.`;
}

function metadataFromRequest(request: ApprovedPlanRequest, body: string, revision: number): DurablePlanMetadata {
  return {
    schemaVersion: 1,
    slug: request.slug,
    requestId: request.requestId,
    revision,
    approved: true,
    status: "active",
    savedAt: new Date().toISOString(),
    ...(request.expiresAt === undefined ? {} : { expiresAt: request.expiresAt }),
    digest: digest(body)
  };
}

function serializePlan(metadata: DurablePlanMetadata, body: string): Buffer {
  return Buffer.from(
    `${PLAN_HEADER_PREFIX}${JSON.stringify(metadata)}${PLAN_HEADER_SUFFIX}\n${body}`,
    "utf8"
  );
}

function validMetadata(value: unknown, slug: string, body: string): value is DurablePlanMetadata {
  if (!isRecord(value)) return false;
  if (
    value.schemaVersion !== 1 ||
    value.slug !== slug ||
    typeof value.requestId !== "string" ||
    !SAFE_REQUEST_ID.test(value.requestId) ||
    typeof value.revision !== "number" ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    value.approved !== true ||
    value.status !== "active" ||
    !validSavedAt(value.savedAt) ||
    (value.expiresAt !== undefined && !validExpiry(value.expiresAt)) ||
    typeof value.digest !== "string" ||
    !SHA256.test(value.digest) ||
    value.digest !== digest(body)
  ) return false;
  return true;
}

function parseStoredPlan(text: string, slug: string): StoredPlan | undefined {
  const newline = text.indexOf("\n");
  if (newline < 0) return undefined;
  const header = text.slice(0, newline);
  if (!header.startsWith(PLAN_HEADER_PREFIX) || !header.endsWith(PLAN_HEADER_SUFFIX)) return undefined;
  let metadata: unknown;
  try {
    metadata = JSON.parse(header.slice(PLAN_HEADER_PREFIX.length, -PLAN_HEADER_SUFFIX.length));
  } catch {
    return undefined;
  }
  const body = text.slice(newline + 1);
  if (body.trim() === "" || !validMetadata(metadata, slug, body)) return undefined;
  return { metadata, text: body };
}

async function readStoredPlan(filePath: string, slug: string): Promise<StoredPlan | undefined> {
  let stat;
  try {
    stat = await fs.lstat(filePath);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return undefined;
    throw error;
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0 || stat.size > MAX_PLAN_BYTES) return undefined;
  try {
    return parseStoredPlan(await fs.readFile(filePath, "utf8"), slug);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return undefined;
    throw error;
  }
}

type ExistingPlan = {
  readonly text: string;
  /** The header's own record, also when the text below it changed since the save. */
  readonly header?: Partial<DurablePlanMetadata>;
  /** True when the file is exactly what a save wrote and its approval still holds. */
  readonly intact: boolean;
};

/** Whatever file has the plan's name, or undefined when there is none. A link or a folder there is refused. */
async function readExistingPlan(filePath: string, slug: string): Promise<ExistingPlan | undefined> {
  const stat = await fs.lstat(filePath).catch((error: unknown) => {
    if (hasErrorCode(error, "ENOENT")) return undefined;
    throw error;
  });
  if (stat === undefined) return undefined;
  if (!stat.isFile()) throw new PlanSaveError(`${path.join(PLAN_DIRECTORY, `${slug}.md`)} is a link or not a regular file. Move it away or use another slug, then save again.`);
  if (stat.size > MAX_PLAN_BYTES) return { text: "", intact: false };
  const raw = await fs.readFile(filePath, "utf8");
  const stored = parseStoredPlan(raw, slug);
  if (stored !== undefined) return { text: stored.text, header: stored.metadata, intact: true };
  const line = raw.split("\n", 1)[0].trimEnd();
  if (!line.startsWith(PLAN_HEADER_PREFIX) || !line.endsWith(PLAN_HEADER_SUFFIX)) return { text: raw, intact: false };
  const text = raw.slice(raw.indexOf("\n") + 1);
  try {
    const header: unknown = JSON.parse(line.slice(PLAN_HEADER_PREFIX.length, -PLAN_HEADER_SUFFIX.length));
    if (isRecord(header) && Number.isSafeInteger(header.revision) && (header.revision as number) > 0) return { text, header, intact: false };
  } catch { // no-excuse-ok: catch -- a header that does not parse carries no revision; its text is still kept.
  }
  return { text, intact: false };
}

const tickBox = /^(\s*(?:[-*]|\d+[.)])\s+\[)[ xX]\]/u;
const tickedBox = /^\s*(?:[-*]|\d+[.)])\s+\[[xX]\]/u;

/** `next` with the rows ticked that `current` has ticked, or undefined when the two differ in more than ticks. */
function keepTicks(current: string, next: string): string | undefined {
  const old = normalizeMarkdown(current).split("\n");
  const lines = next.split("\n");
  if (old.length !== lines.length || old.some((line, index) => line.replace(tickBox, "$1 ]") !== lines[index].replace(tickBox, "$1 ]"))) return undefined;
  return lines.map((line, index) => tickedBox.test(old[index]) ? old[index] : line).join("\n");
}

/** Copies the file aside under a name that does not end in `.md`, so no plan list picks it up. */
async function setAside(absolutePath: string): Promise<string> {
  for (let n = 1; ; n += 1) {
    try {
      await fs.copyFile(absolutePath, `${absolutePath}.old-${n}`, constants.COPYFILE_EXCL);
      return path.join(PLAN_DIRECTORY, `${path.basename(absolutePath)}.old-${n}`);
    } catch (error) {
      if (!hasErrorCode(error, "EEXIST")) throw error;
    }
  }
}

function toDurablePlan(directory: string, name: string, stored: StoredPlan): DurablePlan {
  return {
    relativePath: path.join(PLAN_DIRECTORY, name),
    absolutePath: path.join(directory, name),
    text: stored.text,
    requestId: stored.metadata.requestId,
    revision: stored.metadata.revision,
    ...(stored.metadata.expiresAt === undefined ? {} : { expiresAt: stored.metadata.expiresAt })
  };
}

export async function persistApprovedPlan(
  projectRoot: string,
  request: ApprovedPlanRequest
): Promise<DurablePlan> {
  const validationError = validateRequest(request);
  if (validationError !== "") throw new PlanSaveError(validationError);
  const uncovered = uncoveredScopePaths(request.markdown, projectRoot);
  if (uncovered.length > 0) throw new PlanScopeError(describeUncoveredScopePaths(uncovered));
  const orchestration = checkPlanOrchestration(request.markdown);
  if (!orchestration.ok) throw new PlanScopeError(describeOrchestrationFindings(orchestration.findings));

  const body = normalizeMarkdown(request.markdown);
  const directory = path.join(projectRoot, PLAN_DIRECTORY);
  const name = `${request.slug}.md`;
  const absolutePath = path.join(directory, name);
  const lockPath = `${absolutePath}.lock`;
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });

  const releaseLock = await acquirePlanLock(lockPath);
  try {
    const existing = await readExistingPlan(absolutePath, request.slug);
    const header = existing?.header;
    const merged = existing === undefined ? undefined : keepTicks(existing.text, body);
    if (request.revision !== undefined && header?.revision !== undefined) {
      const repeat = header.requestId === request.requestId;
      if (repeat && (header.revision !== request.revision || (merged === undefined && header.digest !== digest(body)))) {
        throw new PlanSaveError("This `requestId` was already used to save another text or revision of the plan. Leave `requestId` and `revision` out, then save again.");
      }
      if (!repeat && request.revision <= header.revision) {
        throw new PlanSaveError(`The plan is already saved as revision ${header.revision}, so revision ${request.revision} is stale. Leave \`revision\` out to take the next one.`);
      }
    }
    const text = merged ?? body;
    const same = existing !== undefined && text === normalizeMarkdown(existing.text);
    const newRevision = request.revision !== undefined && request.revision !== header?.revision;
    if (same && existing.intact && !newRevision && header?.expiresAt === request.expiresAt) {
      return { ...toDurablePlan(directory, name, { metadata: header as DurablePlanMetadata, text: existing.text }), replayed: true };
    }

    const metadata = metadataFromRequest(request, text, request.revision ?? (header?.revision ?? 0) + (same && header !== undefined ? 0 : 1));
    const encoded = serializePlan(metadata, text);
    if (encoded.byteLength > MAX_PLAN_BYTES) throw new PlanSaveError(planTooLarge);
    const staging = `${absolutePath}.${process.pid}.${randomUUID()}.tmp`;
    let keptCopy: string | undefined;
    try {
      await fs.writeFile(staging, encoded, { flag: "wx", mode: 0o600 });
      // An untouched saved plan is simply replaced; anything the user or a run changed is kept.
      if (existing !== undefined && merged === undefined && (!existing.intact || existing.text.split("\n").some((line) => tickedBox.test(line)))) {
        keptCopy = await setAside(absolutePath);
      }
      await fs.rename(staging, absolutePath);
    } finally {
      await fs.rm(staging, { force: true });
    }
    return {
      ...toDurablePlan(directory, name, { metadata, text }),
      replayed: same && !(existing.intact && newRevision),
      ...(keptCopy === undefined ? {} : { keptCopy })
    };
  } finally {
    await releaseLock();
  }
}

export async function resolveLatestDurablePlan(projectRoot: string): Promise<DurablePlan | undefined> {
  const directory = path.join(projectRoot, PLAN_DIRECTORY);
  let names: string[];
  try {
    names = await fs.readdir(directory);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return undefined;
    throw error;
  }
  const candidates: Array<{ readonly plan: DurablePlan; readonly savedAt: number }> = [];
  for (const name of names) {
    if (!name.endsWith(".md") || !isSafeSlug(name.slice(0, -3))) continue;
    const absolutePath = path.join(directory, name);
    try {
      const stored = await readStoredPlan(absolutePath, name.slice(0, -3));
      if (stored === undefined) continue;
      candidates.push({
        plan: toDurablePlan(directory, name, stored),
        savedAt: Date.parse(stored.metadata.savedAt)
      });
    } catch {
      continue;
    }
  }
  candidates.sort(
    (left, right) => right.savedAt - left.savedAt || right.plan.revision - left.plan.revision || left.plan.relativePath.localeCompare(right.plan.relativePath)
  );
  return candidates[0]?.plan;
}

export function formatResolvedPlanNotice(plan: DurablePlan): string {
  return `Durable plan: ${plan.relativePath}. Discovery only. This does not grant start-work authority.\n\n<durable-plan>\n${plan.text}</durable-plan>`;
}

export function formatSavedPlanNotice(plan: DurablePlan, replayed: boolean, goArmed = false): string {
  const verb = replayed ? "Durable plan already persisted" : "Saved durable plan";
  const go = goArmed ? " To start it, type `go` within 2 hours in this session." : "";
  const ticks = replayed && plan.text.split("\n").some((line) => tickedBox.test(line)) ? " Its ticked rows are kept." : "";
  const kept = plan.keptCopy === undefined ? "" : ` The earlier file had other text or ticked rows; it is kept at ${plan.keptCopy}.`;
  return `${verb}: ${plan.relativePath}.${ticks}${kept} Discovery only. This does not grant start-work authority.${go}`;
}
