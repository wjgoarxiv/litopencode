// X40: doctor's OFFICIAL_BUILD lines, read only from the running copy's own package.json.
// The read never throws (doctor must warn about a damaged copy, not crash on it) and never touches the network.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const officialPackageName = "@litfamily/litopencode";
export const officialRepositorySlug = "wjgoarxiv/litopencode";

export type OwnManifest = {
  readonly name?: string;
  readonly version?: string;
  readonly repository?: string;
};

/** The running copy's package.json when it is a regular file that parses; undefined otherwise. */
export function readOwnManifest(packageRoot?: string): OwnManifest | undefined {
  const root = packageRoot ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const file = path.join(root, "package.json");
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) return undefined;
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
    const record = parsed as Record<string, unknown>;
    const text = (key: string): string | undefined => (typeof record[key] === "string" && record[key] !== "" ? record[key] : undefined);
    const repository = record.repository;
    return {
      ...(text("name") === undefined ? {} : { name: text("name") }),
      ...(text("version") === undefined ? {} : { version: text("version") }),
      ...(typeof repository === "string" && repository !== ""
        ? { repository }
        : typeof repository === "object" && repository !== null && typeof (repository as { url?: unknown }).url === "string"
          ? { repository: (repository as { url: string }).url }
          : {})
    };
  } catch {
    return undefined;
  }
}

/**
 * `owner/repo` for a github.com repository in any common spelling (URL, scp form, `github:` or bare
 * `owner/repo` shorthand); trailing paths and `.git` suffixes are dropped. Any other host keeps its
 * name in front (`host/owner/repo`), so a re-hosted copy never compares equal to the official slug.
 */
export function repositorySlug(repository: unknown): string | undefined {
  if (typeof repository !== "string") return undefined;
  let text = repository.trim();
  if (text === "") return undefined;
  if (text.startsWith("git+")) text = text.slice("git+".length);
  let host = "github.com";
  const scp = /^[^@/\s]+@([^:\s]+):(.+)$/u.exec(text);
  if (scp !== null) {
    host = scp[1];
    text = scp[2];
  } else if (text.includes("://")) {
    const afterScheme = text.slice(text.indexOf("://") + 3);
    const slash = afterScheme.indexOf("/");
    if (slash < 0) return undefined;
    host = afterScheme.slice(0, slash).replace(/^[^@]*@/u, "").replace(/:\d*$/u, "");
    text = afterScheme.slice(slash + 1);
  } else if (text.startsWith("github:")) {
    text = text.slice("github:".length);
  }
  host = host.toLowerCase().replace(/^www\./u, "");
  const segments = text.replace(/\.git$/u, "").replace(/\/+$/u, "").split("/").filter((segment) => segment !== "");
  if (segments.length < 2 || host === "" || !/^[\w.-]+$/u.test(host)) return undefined;
  const [owner, repo] = segments;
  if (!/^[\w.-]+$/u.test(owner) || !/^[\w.-]+$/u.test(repo)) return undefined;
  return host === "github.com" ? `${owner}/${repo}` : `${host}/${owner}/${repo}`;
}

export function officialBuildLines(manifest: OwnManifest | undefined): { readonly line: string; readonly warning: string | null } {
  const name = manifest?.name ?? "unknown";
  const version = manifest?.version ?? "unknown";
  const line = `OFFICIAL_BUILD: ${officialPackageName} from github.com/${officialRepositorySlug} (this copy: ${name} ${version})`;
  const warnings: string[] = [];
  if (manifest === undefined) {
    warnings.push("this copy's package manifest could not be read");
  } else {
    if (manifest.name !== officialPackageName) warnings.push(`this copy names itself ${name}, not ${officialPackageName}`);
    const slug = repositorySlug(manifest.repository);
    if (slug === undefined) warnings.push("repository unknown");
    else if (slug !== officialRepositorySlug) warnings.push(`repository is ${slug}, not ${officialRepositorySlug}`);
  }
  return { line, warning: warnings.length === 0 ? null : `OFFICIAL_BUILD_WARNING: ${warnings.join("; ")}` };
}
