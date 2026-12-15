import { useLocation } from "react-router-dom";
import { bankAdminApiPath, bankOrderCompanyContext } from "../lib/admin-route";
import { bankLabel, useBankLocale } from "../i18n";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Container, Heading, Input, Label, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { api, download, money, type Row } from "../lib/api";

/** Also usable by an optional host's B2B Order detail. */
export const OrderBankTransfer = ({ orderId, companyContext = false }: { orderId: string; companyContext?: boolean }) => {
  useBankLocale();
  const [detail, setDetail] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [notice, setNotice] = useState("");
  const generation = useRef(0);
  const request = useRef({ signature: "", key: "" });
  const base = `${bankAdminApiPath(companyContext)}/orders/${encodeURIComponent(orderId)}`;
  useEffect(() => {
    const version = ++generation.current;
    setDetail(null);
    setError("");
    setNotice("");
    setAmount("");
    setReference("");
    api(base)
      .then((value) => {
        if (version === generation.current) {
          setDetail(value);
          if (typeof value.bank_transfer?.totals?.remaining === "number")
            setAmount(String(value.bank_transfer.totals.remaining));
        }
      })
      .catch((e) => {
        if (version === generation.current) setError(e.message);
      });
    return () => {
      generation.current++;
    };
  }, [base]);
  const state = detail?.bank_transfer;
  if (!state && !error) return null;
  const currency = state?.totals?.currency_code || detail?.order?.currency_code;
  return (
    <Container
      className="flex flex-col gap-y-4"
      data-bank-transfer-order-widget
    >
      <Heading level="h2">{bankLabel("Bank transfer")}</Heading>
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {notice && <Text role="status">{notice}</Text>}
      {state && (
        <>
          <Text>{bankLabel(state.message)}</Text>
          <Text className="whitespace-pre-wrap">{state.instructions}</Text>
          <Text>{bankLabel("Reference:")} {state.reference}</Text>
          <div className="flex flex-wrap gap-6">
            <Text>{bankLabel("Received:")} {money(state.totals.paid, currency)}</Text>
            <Text>{bankLabel("Remaining:")} {money(state.totals.remaining, currency)}</Text>
          </div>
          {(detail?.proofs || []).map((proof: Row) => (
            <Button
              key={proof.id}
              variant="secondary"
              disabled={busy}
              onClick={() => {
                const version = generation.current;
                setError("");
                void download(
                  `${base}/proof/${encodeURIComponent(proof.id)}/download`,
                  proof.filename,
                  () => version === generation.current,
                ).catch((e) => {
                  if (version === generation.current) setError(e.message);
                });
              }}
            >
              {bankLabel("Download")} {proof.filename}
            </Button>
          ))}
          <Text size="small">{bankLabel("Submitted proof does not mean funds have been received.")}</Text>
          {state.committed &&
            detail?.order?.status !== "canceled" &&
            state.totals.remaining > 0 && (
              <form
                className="flex flex-col gap-y-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  const version = generation.current;
                  const signature = JSON.stringify([
                    orderId,
                    amount,
                    reference.trim(),
                  ]);
                  if (request.current.signature !== signature)
                    request.current = { signature, key: crypto.randomUUID() };
                  setBusy(true);
                  setError("");
                  setNotice("");
                  try {
                    await api(`${base}/receipts`, "POST", {
                      amount,
                      reference: reference.trim(),
                      idempotency_key: request.current.key,
                    });
                    const value = await api(base);
                    if (version === generation.current) {
                      setDetail(value);
                      setAmount(String(value.bank_transfer.totals.remaining));
                      setReference("");
                      request.current = { signature: "", key: "" };
                      setNotice(
                        bankLabel("Received funds recorded in the payment history"),
                      );
                    }
                  } catch (e) {
                    if (version === generation.current)
                      setError((e as Error).message);
                  } finally {
                    if (version === generation.current) setBusy(false);
                  }
                }}
              >
                <Heading level="h3">{bankLabel("Record received funds")}</Heading>
                <Label htmlFor={`bank-amount-${orderId}`}>
                  {bankLabel("Amount received")} ({currency?.toUpperCase()})
                </Label>
                <Input
                  id={`bank-amount-${orderId}`}
                  type="number"
                  min="0"
                  step="any"
                  required
                  disabled={busy}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <Label htmlFor={`bank-reference-${orderId}`}>{bankLabel("Bank statement reference")}</Label>
                <Input
                  id={`bank-reference-${orderId}`}
                  maxLength={500}
                  required
                  disabled={busy}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
                <Text size="small">{bankLabel("Confirm only funds actually received. This action records a payment receipt; it does not move money.")}</Text>
                <Button
                  type="submit"
                  disabled={
                    busy || !amount || Number(amount) <= 0 || !reference.trim()
                  }
                >
                  {busy ? bankLabel("Recording…") : bankLabel("Record received funds")}
                </Button>
              </form>
            )}
        </>
      )}
    </Container>
  );
};
const Widget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const { pathname } = useLocation();
  return <OrderBankTransfer key={data.id} orderId={data.id} companyContext={bankOrderCompanyContext(pathname)} />;
};
export default Widget;
export const config = defineWidgetConfig({ zone: "order.details.after" });
