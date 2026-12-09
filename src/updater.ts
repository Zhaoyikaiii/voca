import { appInfo, openUrl } from "nsh";

export const UPDATE_REPO = "Zhaoyikaiii/voca";
export const GITHUB_TAGS_API_URL = `https://api.github.com/repos/${UPDATE_REPO}/tags?per_page=20`;
export const GITHUB_TAGS_ATOM_URL = `https://github.com/${UPDATE_REPO}/tags.atom`;
export const GITHUB_RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases`;
export const FALLBACK_APP_VERSION = "1.0.0";

export type UpdateStatus = "idle" | "checking" | "available" | "up-to-date" | "error";

export interface UpdateInfo {
  currentVersion: string;
  latestTag: string;
  latestVersion: string;
  releaseUrl: string;
  checkedAt: number;
}

export interface UpdateCheckResult {
  status: "available" | "up-to-date" | "error";
  currentVersion: string;
  latestTag: string | null;
  latestVersion: string | null;
  releaseUrl: string;
  checkedAt: number;
  errorMessage?: string;
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

interface GitHubTagEntry {
  name?: unknown;
}

export function getCurrentAppVersion(): string {
  try {
    const ver = appInfo().version?.trim();
    if (ver) {
      return ver.replace(/^[vV]/, "");
    }
  } catch {
    // Fallback when appInfo() is unavailable.
  }
  return FALLBACK_APP_VERSION;
}

export function tagReleaseUrl(tag: string, repo = UPDATE_REPO): string {
  return `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`;
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^[vV]/, "");
  if (!cleaned) {
    return null;
  }
  const withoutBuild = cleaned.split("+")[0] ?? "";
  const dashIdx = withoutBuild.indexOf("-");
  const corePart = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
  const prePart = dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1) : "";

  const segments = corePart.split(".");
  if (segments.length < 2 || segments.length > 3) {
    return null;
  }
  const major = parseStrictUint(segments[0]);
  const minor = parseStrictUint(segments[1]);
  const patch = segments.length === 3 ? parseStrictUint(segments[2]) : 0;
  if (major === null || minor === null || patch === null) {
    return null;
  }

  const prerelease = prePart
    ? prePart
        .split(".")
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    : [];

  return { major, minor, patch, prerelease };
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    const aNum = parseStrictUint(ai);
    const bNum = parseStrictUint(bi);
    if (aNum !== null && bNum !== null) {
      if (aNum !== bNum) return aNum - bNum;
    } else if (aNum !== null) {
      return -1;
    } else if (bNum !== null) {
      return 1;
    } else if (ai !== bi) {
      return ai < bi ? -1 : 1;
    }
  }
  return 0;
}

export function pickLatestSemverTag(
  entries: GitHubTagEntry[],
): { tag: string; version: string; parsed: ParsedSemver } | null {
  let best: { tag: string; version: string; parsed: ParsedSemver } | null = null;
  for (const entry of entries) {
    if (typeof entry?.name !== "string") {
      continue;
    }
    const tag = entry.name.trim();
    const parsed = parseSemver(tag);
    if (!parsed) {
      continue;
    }
    if (!best || compareSemver(parsed, best.parsed) > 0) {
      best = {
        tag,
        version: `${parsed.major}.${parsed.minor}.${parsed.patch}${
          parsed.prerelease.length > 0 ? `-${parsed.prerelease.join(".")}` : ""
        }`,
        parsed,
      };
    }
  }
  return best;
}

export function parseTagsFromAtomFeed(xml: string): GitHubTagEntry[] {
  const seen = new Set<string>();
  const entries: GitHubTagEntry[] = [];
  const pushTag = (raw: string) => {
    const tag = decodeURIComponent(raw.trim());
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      entries.push({ name: tag });
    }
  };

  const linkRe = /\/releases\/tag\/([^"'<\s?#]+)/g;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(xml)) !== null) {
    if (match[1]) pushTag(match[1]);
  }

  const idRe = /<id>tag:github\.com,\d+:Repository\/\d+\/([^<\s]+)<\/id>/g;
  while ((match = idRe.exec(xml)) !== null) {
    if (match[1]) pushTag(match[1]);
  }

  return entries;
}

async function fetchGitHubTagEntries(
  repo: string,
): Promise<{ ok: true; entries: GitHubTagEntry[] } | { ok: false; errorMessage: string }> {
  const apiUrl = `https://api.github.com/repos/${repo}/tags?per_page=20`;
  const atomUrl = `https://github.com/${repo}/tags.atom`;
  let apiError = "Network error";

  try {
    const response = await fetch(apiUrl, {
      headers: {
        Accept: "application/vnd.github+json",
      },
    });
    if (response.ok) {
      const raw = (await response.json()) as unknown;
      if (Array.isArray(raw)) {
        return { ok: true, entries: raw as GitHubTagEntry[] };
      }
      apiError = "Invalid tags payload";
    } else {
      apiError = `HTTP ${response.status}`;
    }
  } catch (err) {
    apiError = err instanceof Error ? err.message : String(err);
  }

  // Fallback to GitHub's public tags Atom feed (avoids unauthenticated REST API rate limits).
  try {
    const atomResponse = await fetch(atomUrl, {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml",
      },
    });
    if (atomResponse.ok) {
      const xml = await atomResponse.text();
      return { ok: true, entries: parseTagsFromAtomFeed(xml) };
    }
    return { ok: false, errorMessage: `${apiError} / Atom HTTP ${atomResponse.status}` };
  } catch {
    return { ok: false, errorMessage: apiError };
  }
}

export async function checkLatestTagUpdate(options?: {
  currentVersion?: string;
  repo?: string;
}): Promise<UpdateCheckResult> {
  const checkedAt = Date.now();
  const repo = options?.repo ?? UPDATE_REPO;
  const currentVersion = (options?.currentVersion ?? getCurrentAppVersion()).replace(/^[vV]/, "");
  const currentParsed = parseSemver(currentVersion) ?? {
    major: 1,
    minor: 0,
    patch: 0,
    prerelease: [],
  };
  const fallbackUrl = `https://github.com/${repo}/releases`;

  const fetched = await fetchGitHubTagEntries(repo);
  if (!fetched.ok) {
    return {
      status: "error",
      currentVersion,
      latestTag: null,
      latestVersion: null,
      releaseUrl: fallbackUrl,
      checkedAt,
      errorMessage: fetched.errorMessage,
    };
  }

  const latest = pickLatestSemverTag(fetched.entries);
  if (!latest) {
    return {
      status: "up-to-date",
      currentVersion,
      latestTag: null,
      latestVersion: null,
      releaseUrl: fallbackUrl,
      checkedAt,
    };
  }

  const releaseUrl = tagReleaseUrl(latest.tag, repo);
  if (compareSemver(latest.parsed, currentParsed) > 0) {
    return {
      status: "available",
      currentVersion,
      latestTag: latest.tag,
      latestVersion: latest.version,
      releaseUrl,
      checkedAt,
    };
  }
  return {
    status: "up-to-date",
    currentVersion,
    latestTag: latest.tag,
    latestVersion: latest.version,
    releaseUrl,
    checkedAt,
  };
}

export async function openUpdateUrl(url: string): Promise<boolean> {
  try {
    const result = await openUrl(url);
    return Boolean(result?.opened);
  } catch {
    return false;
  }
}

function parseStrictUint(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}
