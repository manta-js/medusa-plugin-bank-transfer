import { AsyncLocalStorage } from "node:async_hooks";
// Correlation only, never authorization. Native Admin RBAC authorizes captures.
const receiptCapture = new AsyncLocalStorage<(captureId: string) => Promise<void>>();
export const withBankReceiptCapture = <T>(link: (captureId: string) => Promise<void>, action: () => Promise<T>): Promise<T> => receiptCapture.run(link, action);
export async function linkBankReceiptCapture(captureId: string): Promise<void> {
  await receiptCapture.getStore()?.(captureId);
}
