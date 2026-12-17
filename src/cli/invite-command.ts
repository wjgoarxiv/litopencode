// `litopencode invite [@<github-id>] [--json] [--home <dir>]`
import { inviteShareLine, readInviteRecord, recordInvite } from "../invite.ts";
import type { CliResult } from "./types.ts";

export function runInviteCommand(argv: readonly string[]): CliResult {
  let json = false;
  let homeDir: string | undefined;
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--home") {
      const value = argv[i + 1];
      if (!value) return { exitCode: 2, stderr: "--home requires a value" };
      homeDir = value;
      i += 1;
    } else if (arg.startsWith("-")) {
      return { exitCode: 2, stderr: `Unknown argument for invite: ${arg}` };
    } else {
      positional.push(arg);
    }
  }
  if (positional.length === 0) {
    const existing = readInviteRecord(homeDir);
    if (json) return { exitCode: 0, stdout: JSON.stringify({ share: inviteShareLine, inviter: existing?.inviter ?? null }, null, 2) };
    const lines = [inviteShareLine];
    if (existing !== undefined) lines.push(`Recorded inviter: @${existing.inviter} (club look: litopencode config club on|off)`);
    return { exitCode: 0, stdout: lines.join("\n") };
  }
  if (positional.length > 1) {
    return { exitCode: 2, stderr: "usage: litopencode invite [@<github-id>] [--json]" };
  }
  const result = recordInvite(positional[0], { homeDir });
  const exitCode = result.status === "invalid" ? 2 : result.status === "failed" ? 1 : 0;
  if (json) return { exitCode, stdout: JSON.stringify(result, null, 2) };
  return exitCode === 0 ? { exitCode: 0, stdout: result.message } : { exitCode, stderr: result.message };
}
