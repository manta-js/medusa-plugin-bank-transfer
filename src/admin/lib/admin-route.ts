export const canonicalAdminPath = "/bank-transfers";
export function bankCompanyContext(search: URLSearchParams, companyOnly = false) { return companyOnly || search.get("context") === "company"; }
