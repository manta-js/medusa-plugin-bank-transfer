export const canonicalAdminPath = "/b2b/bank-transfers";
export function legacyAdminLocation(location: { pathname: string; search: string; hash: string }) {
 const suffix = location.pathname.replace(/^\/bank-transfers(?=\/|$)/, "");
 return canonicalAdminPath + suffix + location.search + location.hash;
}

export function bankCompanyContext(search: URLSearchParams, companyOnly = false) { return companyOnly || search.get("context") === "company"; }
