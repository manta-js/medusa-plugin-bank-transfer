export const canonicalAdminPath = "/bank-transfers";
/** The facade determines scope. A search parameter never widens the normal API. */
export const bankAdminApiPath = (companyOnly = false) => companyOnly ? "/admin/b2b/bank-transfers" : "/admin/bank-transfers";

export const bankOrderCompanyContext = (pathname: string) => /^\/b2b\/orders\/[^/]+(?:\/|$)/.test(pathname);
