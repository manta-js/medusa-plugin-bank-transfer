import { Button, Input, Label, Text } from "@medusajs/ui";
import { bankLabel } from "../i18n";
export type BankReceiptFieldsProps = {
  order?: { status?: string; is_draft_order?: boolean };
  remaining?: number;
  currency: string;
  busy: boolean;
  amount: string;
  reference: string;
  setAmount: (value: string) => void;
  setReference: (value: string) => void;
};
/** Presentation only; the native receipt workflow remains authoritative. */
export function BankReceiptFields({ order, remaining, currency, busy, amount, reference, setAmount, setReference }: BankReceiptFieldsProps) {
  const restriction = order?.status === "canceled" ? "Canceled orders cannot receive new payments."
    : order?.is_draft_order ? "Draft orders cannot receive payments." : "";
  const disabled = busy || remaining === 0 || Boolean(restriction);
  return <>
    {restriction && <Text role="status" size="small" className="text-ui-fg-subtle">{bankLabel(restriction)}</Text>}
    <div className="grid gap-4 md:grid-cols-2">
      <Label htmlFor="bank-receipt-amount">{bankLabel("Amount received")} ({currency.toUpperCase()})<Input id="bank-receipt-amount" type="number" min="0" max={remaining} step="any" required disabled={disabled} value={amount} onChange={event => setAmount(event.target.value)} /></Label>
      <Label htmlFor="bank-receipt-reference">{bankLabel("Transfer reference")}<Input id="bank-receipt-reference" maxLength={500} required disabled={disabled} value={reference} onChange={event => setReference(event.target.value)} /></Label>
    </div>
    <div><Button type="submit" disabled={disabled || !amount || Number(amount) <= 0 || !reference.trim()}>{busy ? bankLabel("Saving…") : bankLabel("Record received funds")}</Button></div>
  </>;
}
