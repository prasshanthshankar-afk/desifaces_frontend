// The catalog is a safety boundary: stale data must never authorize a template.
type CatalogRow = {
  code: string;
  label: string;
  is_active: boolean;
  sort_order?: number | null;
  glamour_level?: number | null;
};

export type FaceMasterdata = {
  domain: "face";
  revision: number;
  lang: string;
  regions: CatalogRow[];
  contexts: CatalogRow[];
  use_cases: CatalogRow[];
};

function invalidCatalog(): never {
  throw new Error("Template catalog is invalid. Please retry.");
}

function activeRows(value: unknown): CatalogRow[] {
  if (!Array.isArray(value)) invalidCatalog();
  const seen = new Set<string>();
  const rows: CatalogRow[] = [];
  for (const row of value) {
    if (
      !row || typeof row !== "object" ||
      typeof row.code !== "string" || !row.code || row.code.trim() !== row.code ||
      typeof row.label !== "string" || !row.label.trim() ||
      typeof row.is_active !== "boolean" || seen.has(row.code)
    ) invalidCatalog();
    for (const field of ["sort_order", "glamour_level"]) {
      if (row[field] != null && (typeof row[field] !== "number" || !Number.isFinite(row[field]))) {
        invalidCatalog();
      }
    }
    seen.add(row.code);
    if (row.is_active) rows.push({ ...row });
  }
  return rows;
}

export function validateFaceCatalog(value: unknown, lang: string): FaceMasterdata {
  if (!value || typeof value !== "object") invalidCatalog();
  const data = value as Record<string, unknown>;
  if (
    data.domain !== "face" || data.lang !== lang ||
    typeof data.revision !== "number" || !Number.isSafeInteger(data.revision) ||
    data.revision < 0
  ) invalidCatalog();
  return {
    domain: "face", lang, revision: data.revision,
    regions: activeRows(data.regions),
    contexts: activeRows(data.contexts),
    use_cases: activeRows(data.use_cases),
  };
}

export async function fetchFreshFaceCatalog({
  base, token, lang, signal, fetcher = fetch,
}: {
  base: string;
  token: string;
  lang: string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}): Promise<FaceMasterdata> {
  if (!token.trim()) throw new Error("Sign in to load the template catalog.");
  const root = base.replace(/\/+$/, "");
  // Retain legacy routing support, but only try another path for a 404.
  const paths = root.endsWith("/core")
    ? ["api/masterdata/face", "masterdata/face", "core/api/masterdata/face"]
    : ["core/api/masterdata/face", "api/masterdata/face", "masterdata/face"];
  for (const path of paths) {
    let response: Response;
    try {
      response = await fetcher(`${root}/${path}?lang=${encodeURIComponent(lang)}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Cache-Control": "no-cache, no-store",
        },
        cache: "no-store",
        signal,
      });
    } catch {
      throw new Error("Could not refresh the template catalog. Please retry.");
    }
    if (response.status === 404) continue;
    if (response.status === 401 || response.status === 403) {
      throw new Error("Your session cannot access the template catalog. Please retry after signing in.");
    }
    // In particular, 304 is not a fresh body and cannot authorize previous data.
    if (response.status !== 200) throw new Error("Could not refresh the template catalog. Please retry.");
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      invalidCatalog();
    }
    return validateFaceCatalog(body, lang);
  }
  throw new Error("Template catalog is unavailable. Please retry.");
}

export function activeFaceCatalogSelection(
  catalog: FaceMasterdata | undefined,
  contextCode: string | null,
  useCaseCode: string | null,
): boolean {
  return !!catalog &&
    (contextCode === null || catalog.contexts.some(row => row.is_active && row.code === contextCode)) &&
    (useCaseCode === null || catalog.use_cases.some(row => row.is_active && row.code === useCaseCode));
}

export function requireMatchingFaceCatalog(
  displayed: FaceMasterdata | undefined,
  fresh: FaceMasterdata | undefined,
  contextCode: string | null,
  useCaseCode: string | null,
): void {
  if (!displayed || !fresh || displayed.revision !== fresh.revision ||
      displayed.lang !== fresh.lang ||
      !activeFaceCatalogSelection(fresh, contextCode, useCaseCode)) {
    throw new Error("The template catalog changed or is unavailable. Review your setup and check price again.");
  }
}

export function availableFaceCatalog({
  enabled, fetchedAfterMount, succeeded, idle, data,
}: {
  enabled: boolean;
  fetchedAfterMount: boolean;
  succeeded: boolean;
  idle: boolean;
  data: FaceMasterdata | undefined;
}): FaceMasterdata | undefined {
  // React Query may preserve prior data after failure or during a refetch.
  return enabled && fetchedAfterMount && succeeded && idle ? data : undefined;
}
