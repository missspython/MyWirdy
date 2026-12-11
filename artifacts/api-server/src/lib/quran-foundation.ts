import { createServerClient } from "@quranjs/api/server";

const PRELIVE_GATEWAY_URL = "https://apis-prelive.quran.foundation";
const PRELIVE_OAUTH_URL = "https://prelive-oauth2.quran.foundation";
const MADANI_MUSHAF_ID = 1;
const CHECK_PAGES = [1, 2, 49] as const;

type CheckSection<T> = {
  status: "available" | "unavailable";
  items: T[];
  message?: string;
};

export type QuranFoundationPreliveCheck = {
  environment: "prelive";
  status: "success" | "partial" | "error";
  authentication: "success" | "failed";
  chapters: CheckSection<{
    id: number;
    name: string;
    arabicName: string;
    versesCount: number;
  }>;
  juzs: CheckSection<{
    juzNumber: number;
    firstVerseId: number;
    lastVerseId: number;
    versesCount: number;
    verseMapping: Record<string, string>;
  }>;
  pageBoundaries: CheckSection<{
    pageNumber: number;
    mushafId: number;
    firstVerseKey: string;
    lastVerseKey: string;
  }>;
};

class QuranFoundationCheckError extends Error {
  constructor(
    readonly stage: string,
    readonly statusCode?: number,
    message = "The pre-live request failed.",
  ) {
    super(message);
    this.name = "QuranFoundationCheckError";
  }
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const status = error.status;
  return typeof status === "number" ? status : undefined;
}

function safeFailureMessage(error: unknown, stage: string): string {
  const statusCode = getStatusCode(error);
  if (statusCode === 400) {
    return `${stage}: the pre-live OAuth request was rejected; confirm that the credentials support granular Content scopes.`;
  }
  if (statusCode === 401) return `${stage}: authentication failed for the pre-live service.`;
  if (statusCode === 403) return `${stage}: the credentials may not have the required content.quran.read permission.`;
  if (statusCode === 404) return `${stage}: this resource is unavailable in pre-live.`;
  if (statusCode === 429) return `${stage}: the pre-live service rate-limited the request.`;
  return `${stage}: the pre-live service request failed${statusCode ? ` (HTTP ${statusCode})` : ""}.`;
}

function createClient(clientId: string, clientSecret: string) {
  return createServerClient({
    clientId,
    clientSecret,
    contentScopeMode: "granular",
    services: {
      gatewayUrl: PRELIVE_GATEWAY_URL,
      oauth2BaseUrl: PRELIVE_OAUTH_URL,
    },
  });
}

async function requestPageLookupToken(clientId: string, clientSecret: string): Promise<string> {
  const response = await fetch(`${PRELIVE_OAUTH_URL}/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: "content.quran.read",
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new QuranFoundationCheckError("Page lookup authentication", response.status);
  }

  const token = (await response.json()) as { access_token?: unknown };
  if (typeof token.access_token !== "string" || !token.access_token) {
    throw new QuranFoundationCheckError("Page lookup authentication");
  }

  return token.access_token;
}

async function requestPageBoundary(
  clientId: string,
  accessToken: string,
  pageNumber: number,
): Promise<QuranFoundationPreliveCheck["pageBoundaries"]["items"][number]> {
  const url = new URL("/content/api/v4/pages/lookup", PRELIVE_GATEWAY_URL);
  url.searchParams.set("mushaf", String(MADANI_MUSHAF_ID));
  url.searchParams.set("page_number", String(pageNumber));

  const response = await fetch(url, {
    headers: {
      "x-auth-token": accessToken,
      "x-client-id": clientId,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new QuranFoundationCheckError(`Page ${pageNumber} lookup`, response.status);
  }

  const body = (await response.json()) as {
    pages?: Record<string, {
      first_verse_key?: unknown;
      last_verse_key?: unknown;
      from?: unknown;
      to?: unknown;
    }>;
  };
  const page = body.pages?.[String(pageNumber)];
  const firstVerseKey = page?.first_verse_key ?? page?.from;
  const lastVerseKey = page?.last_verse_key ?? page?.to;
  if (typeof firstVerseKey !== "string" || typeof lastVerseKey !== "string") {
    throw new QuranFoundationCheckError(`Page ${pageNumber} lookup`);
  }

  return { pageNumber, mushafId: MADANI_MUSHAF_ID, firstVerseKey, lastVerseKey };
}

export async function checkQuranFoundationPrelive(): Promise<QuranFoundationPreliveCheck> {
  const clientId = process.env.QURAN_PRELIVE_CLIENT_ID;
  const clientSecret = process.env.QURAN_PRELIVE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new QuranFoundationCheckError(
      "Configuration",
      undefined,
      "The server-side pre-live credentials are not configured.",
    );
  }

  const client = createClient(clientId, clientSecret);
  let chapterItems: QuranFoundationPreliveCheck["chapters"]["items"];
  try {
    const [fatihah, baqarah] = await Promise.all([
      client.content.v4.chapters.get("1"),
      client.content.v4.chapters.get("2"),
    ]);
    chapterItems = [fatihah, baqarah].map((chapter) => ({
      id: chapter.id,
      name: chapter.nameSimple,
      arabicName: chapter.nameArabic,
      versesCount: chapter.versesCount,
    }));
  } catch (error) {
    const message = safeFailureMessage(error, "Chapter metadata");
    const authentication = getStatusCode(error) === 403 ? "success" : "failed";
    return {
      environment: "prelive",
      status: "error",
      authentication,
      chapters: { status: "unavailable", items: [], message },
      juzs: { status: "unavailable", items: [], message: "Not requested because chapter verification failed." },
      pageBoundaries: { status: "unavailable", items: [], message: "Not requested because chapter verification failed." },
    };
  }

  const chapters: QuranFoundationPreliveCheck["chapters"] = {
    status: "available",
    items: chapterItems,
  };

  let juzs: QuranFoundationPreliveCheck["juzs"];
  try {
    const allJuzs = await client.content.v4.juzs.list();
    const juzItems = allJuzs
      .filter((juz) => juz.juzNumber === 1 || juz.juzNumber === 2)
      .map((juz) => ({
        juzNumber: juz.juzNumber,
        firstVerseId: juz.firstVerseId,
        lastVerseId: juz.lastVerseId,
        versesCount: juz.versesCount,
        verseMapping: Object.fromEntries(
          Object.entries(juz.verseMapping).map(([chapterId, range]) => [chapterId, String(range)]),
        ),
      }));
    juzs = juzItems.length === 2
      ? { status: "available", items: juzItems }
      : { status: "unavailable", items: juzItems, message: "Pre-live did not return both Juz 1 and Juz 2." };
  } catch (error) {
    juzs = { status: "unavailable", items: [], message: safeFailureMessage(error, "Juz metadata") };
  }

  let pageBoundaries: QuranFoundationPreliveCheck["pageBoundaries"];
  try {
    const accessToken = await requestPageLookupToken(clientId, clientSecret);
    const results = await Promise.allSettled(
      CHECK_PAGES.map((pageNumber) => requestPageBoundary(clientId, accessToken, pageNumber)),
    );
    const items = results.flatMap((result) => (
      result.status === "fulfilled" ? [result.value] : []
    ));
    const rejected = results.find((result) => result.status === "rejected");
    pageBoundaries = items.length === CHECK_PAGES.length
      ? { status: "available", items }
      : {
          status: "unavailable",
          items,
          message: rejected?.status === "rejected"
            ? safeFailureMessage(rejected.reason, "Selected page boundaries")
            : "Pre-live did not return all selected page boundaries.",
        };
  } catch (error) {
    pageBoundaries = { status: "unavailable", items: [], message: safeFailureMessage(error, "Page boundaries") };
  }

  const status = juzs.status === "available" && pageBoundaries.status === "available"
    ? "success"
    : "partial";
  return {
    environment: "prelive",
    status,
    authentication: "success",
    chapters,
    juzs,
    pageBoundaries,
  };
}
