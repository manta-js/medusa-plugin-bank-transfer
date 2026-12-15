import Medusa from "@medusajs/js-sdk";
import { bankLabel, bankLocale } from "../i18n";
export type Row = Record<string, any>;
declare const __BACKEND_URL__: string | undefined;
declare const __AUTH_TYPE__: "session" | "jwt" | undefined;
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined;
/** Use the same backend and authentication contract as the native Admin. */
export const bankSdk = new Medusa({
  baseUrl: (typeof __BACKEND_URL__ === "undefined" ? undefined : __BACKEND_URL__) ?? "/",
  auth: {
    type: (typeof __AUTH_TYPE__ === "undefined" ? undefined : __AUTH_TYPE__) ?? "session",
    jwtTokenStorageKey: (typeof __JWT_TOKEN_STORAGE_KEY__ === "undefined" ? undefined : __JWT_TOKEN_STORAGE_KEY__) || undefined,
  },
});
export async function api(path: string, method = "GET", body?: Row): Promise<Row> {
  return bankSdk.client.fetch<Row>(path, { method, cache: "no-store", ...(body ? { body } : {}) });
}
/** Raw binary response; the SDK still supplies JWT/session authentication. */
export async function proofBlob(path: string): Promise<Blob> {
  const response = await bankSdk.client.fetch<Response>(path, { headers: { accept: "application/octet-stream" }, cache: "no-store" });
  return response.blob();
}
export async function download(path: string, filename: string, isCurrent = () => true) {
  const blob = await proofBlob(path);
  if (!isCurrent()) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function money(value: unknown, currency = "eur") {
  return typeof value === "number"
    ? new Intl.NumberFormat(bankLocale(), { style: "currency", currency }).format(
        value,
      )
    : bankLabel("Unavailable");
}
