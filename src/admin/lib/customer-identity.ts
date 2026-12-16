type Customer = { id: string; first_name?: string | null; last_name?: string | null; email?: string | null };
type ReadCustomer = (path: string) => Promise<{ customer?: Customer }>;
/** Read a native identity; never infer a person from an address or email. */
export async function bankCustomerIdentity(id: string, _companyContext: boolean, read: ReadCustomer) {
  const response = await read(`/admin/customers/${encodeURIComponent(id)}?fields=id,first_name,last_name,email`);
  const customer = response.customer;
  if (!customer || customer.id !== id) return null;
  return { name: [customer.first_name, customer.last_name].filter(Boolean).join(" "), email: customer.email || "" };
}
