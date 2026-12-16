type Customer = { id: string; first_name?: string | null; last_name?: string | null; email?: string | null };
type ReadCustomer = (path: string) => Promise<{ customer?: Customer }>;
/** Read a native identity; never infer a person from an address or email. */
export async function bankCustomerIdentity(id: string, companyContext: boolean, read: ReadCustomer) {
  const fields = "?fields=id,first_name,last_name,email";
  let response;
  try { response = await read(`/admin/customers/${encodeURIComponent(id)}${fields}`); }
  catch (error) {
    const status = typeof error === "object" && error !== null ? (error as { status?: number; statusCode?: number }).status ?? (error as { statusCode?: number }).statusCode : undefined;
    if (!companyContext || status !== 404) throw error;
    response = await read(`/admin/b2b/buyers/${encodeURIComponent(id)}${fields}`);
  }
  const customer = response.customer;
  if (!customer || customer.id !== id) return null;
  return { name: [customer.first_name, customer.last_name].filter(Boolean).join(" "), email: customer.email || "" };
}
