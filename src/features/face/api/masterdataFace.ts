import { CORE_BASE } from "../../../core/config/env";
import { fetchFreshFaceCatalog, type FaceMasterdata } from "./faceCatalogPolicy";

/** Fetch using the currently authenticated screen session, never persisted catalog data. */
export async function fetchFaceMasterdata(
  lang: string,
  token: string,
  signal?: AbortSignal,
): Promise<FaceMasterdata> {
  return fetchFreshFaceCatalog({ base: CORE_BASE, token, lang, signal });
}
