import { useDate } from "@medusajs/dashboard/hooks";
import { StatusBadge, Button, Heading, Textarea, Label, Select, Table, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { api, download, money, proofBlob, type Row } from "../lib/api";
import { bankAdminApiPath } from "../lib/admin-route";
import { bankTransferRow } from "../lib/bank-transfer-row";
import type { OrderBankTransferResource } from "../lib/use-order-bank-transfer";
import { bankLabel } from "../i18n";
import { bankReceiptHistory, collectionReceiptLimit } from "../lib/bank-receipt-history";
import { BankReceiptFields } from "./bank-receipt-fields";

type StatusColor = "green" | "orange" | "red" | "purple" | "grey";
const proofColor = (label: string): StatusColor => label === "Approved" ? "green" : label === "Rejected" ? "red" : label === "Pending review" ? "orange" : "grey";
const fundsColor = (label: string): StatusColor => label === "Received" ? "green" : ["Partially received", "Awaiting funds"].includes(label) ? "orange" : ["Refunded", "Partially refunded"].includes(label) ? "purple" : "grey";
const collectionColor = (status: string): StatusColor => ["completed", "captured", "recorded"].includes(status) ? "green" : ["authorized", "partially_authorized", "partially_captured", "pending"].includes(status) ? "orange" : status === "canceled" ? "red" : "grey";
function paymentStatusLabel(status: string) {
  const translated = bankLabel(status);
  return translated === status ? status.replaceAll("_", " ").replace(/^./, letter => letter.toUpperCase()) : translated;
}

export function BankTransferDetails({ orderId, companyContext = false, resource, onChanged, onBusyChange }: { orderId: string; companyContext?: boolean; resource: OrderBankTransferResource; onChanged?: () => void | Promise<void>; onBusyChange?: (busy: boolean) => void }) {
  const { getFullDate } = useDate();
  const { detail, loading, error, refresh } = resource;
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(""), [notice, setNotice] = useState("");
  const [reason, setReason] = useState(""), [recording, setRecording] = useState(false), [amount, setAmount] = useState(""), [reference, setReference] = useState(""), [collectionId, setCollectionId] = useState("");
  const [preview, setPreview] = useState<{ url: string; type: string; name: string } | null>(null);
  const generation = useRef(0), receipt = useRef({ signature: "", key: "" });
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  const base = `${bankAdminApiPath(companyContext)}/orders/${encodeURIComponent(orderId)}`;
  const activeBase = useRef(base);
  activeBase.current = base;
  useEffect(() => { activeBase.current = base; generation.current++; setBusy(false); setFailure(""); setNotice(""); setReason(""); setRecording(false); setAmount(""); setReference(""); setCollectionId(""); setPreview(null); receipt.current = { signature: "", key: "" }; return () => { generation.current++; if (activeBase.current === base) activeBase.current = ""; }; }, [base]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const state = detail?.bank_transfer, order = detail?.order, totals = state?.totals ?? {}, currency = totals.currency_code || order?.currency_code || "eur";
  const collections: Row[] = state?.payment_collections ?? [];
  const available = collections.filter(collection => collection.status !== "canceled" && Number(collection.amount) > Number(collection.captured_amount ?? 0) && [...(collection.payment_sessions ?? []), ...(collection.payments ?? [])].some(payment => payment.provider_id?.startsWith("pp_bank-transfer_")));
  const targetId = available.find(collection => collection.id === collectionId)?.id || (available.length === 1 ? available[0].id : "");
  const target = available.find(collection => collection.id === targetId);
  const limit = available.length > 1 && !target ? "0" : collectionReceiptLimit(totals.remaining, target, currency);
  const bankTotals = state?.bank_totals ?? totals;
  const closed = order?.status === "canceled" || order?.is_draft_order;
  const canRecord = state?.committed && !closed && Number(totals.remaining) > 0 && Number(bankTotals.remaining) > 0;
  const run = async (operation: (current: () => boolean) => Promise<void>) => {
    if (busy || activeBase.current !== base) return;
    const version = generation.current, current = () => version === generation.current && activeBase.current === base;
    setBusy(true); setFailure(""); setNotice("");
    try { await operation(current); }
    catch (problem) { if (current()) setFailure((problem as Error).message); }
    finally { if (current()) setBusy(false); }
  };
  if (loading && !detail) return <Text role="status">{bankLabel("Loading bank transfer")}</Text>;
  if (error && !detail) return <div><Text role="alert">{error}</Text><Button variant="secondary" onClick={() => void refresh().catch(() => undefined)}>{bankLabel("Try again")}</Button></div>;
  if (!state) return null;
  const financial = bankTransferRow({ ...state, order }).funds;
  const proofs: Row[] = detail?.proofs ?? [];
  const proofStatus = bankTransferRow({ ...state, order, proof: state.proof || proofs[0] }).proof;
  const receipts = bankReceiptHistory(state);
  return <div className="space-y-6" data-bank-transfer-detail>
    <div className="flex items-center justify-between gap-3"><Heading level="h2">{bankLabel("Order")} #{order?.display_id || orderId.slice(-8)}</Heading><StatusBadge color={fundsColor(financial)}>{bankLabel(financial)}</StatusBadge></div>
    {(failure || error) && <Text role="alert" className="text-ui-fg-error">{failure || error}</Text>}
    {notice && <Text role="status">{notice}</Text>}
    <div className="grid grid-cols-2 gap-4">
      {[["Order total", totals.total ?? order?.total], ["Received", bankTotals.captured], ["Refunded", bankTotals.refunded], ["Remaining balance", totals.remaining]].map(([label, value]) => <div key={String(label)}><Text size="small" className="text-ui-fg-subtle">{bankLabel(String(label))}</Text><Text weight="plus">{money(value, currency)}</Text></div>)}
    </div>
    <Text size="small">{bankLabel("Transfer reference:")} {state.reference || "—"}</Text>
    {collections.length > 0 && <section className="space-y-2"><Heading level="h3">{bankLabel("Payment collections")}</Heading>{collections.filter(collection => [...(collection.payments ?? []), ...(collection.payment_sessions ?? [])].some(payment => payment.provider_id?.startsWith("pp_bank-transfer_")) || (state.receipts ?? []).some((item: Row) => item.payment_collection_id === collection.id)).map(collection => <div key={collection.id} className="flex flex-wrap justify-between gap-2 text-sm"><div className="flex flex-wrap items-center gap-2"><Text size="small">{collection.id}</Text><StatusBadge color={collectionColor(collection.status)}>{paymentStatusLabel(collection.status)}</StatusBadge></div><Text size="small">{money(collection.captured_amount, collection.currency_code || currency)} / {money(collection.amount, collection.currency_code || currency)}</Text></div>)}</section>}
    <section className="space-y-3" data-bank-proof-section><div className="flex items-center justify-between"><Heading level="h3">{bankLabel("Customer proof of transfer")}</Heading><StatusBadge color={proofColor(proofStatus)}>{bankLabel(proofStatus)}</StatusBadge></div>
      {proofs.length ? proofs.map(proof => <div key={proof.id} className="flex flex-wrap items-center justify-between gap-2"><Text size="small" className="break-all">{proof.filename}</Text><div className="flex gap-2"><Button size="small" variant="secondary" disabled={busy} onClick={() => void run(async current => { const blob = await proofBlob(`${base}/proof/${encodeURIComponent(proof.id)}/download`); if (!current()) return; if (!["application/pdf", "image/png", "image/jpeg"].includes(blob.type)) throw new Error(bankLabel("Preview is unavailable for this file type. Download the proof instead.")); setPreview({ url: URL.createObjectURL(blob), type: blob.type, name: proof.filename }); })}>{bankLabel("View proof")}</Button><Button size="small" variant="secondary" disabled={busy} onClick={() => void run(current => download(`${base}/proof/${encodeURIComponent(proof.id)}/download`, proof.filename, current))}>{bankLabel("Download proof")}</Button></div></div>) : <Text size="small">{bankLabel("No proof submitted.")}</Text>}
      {preview && <div className="space-y-2"><Button size="small" variant="transparent" onClick={() => setPreview(null)}>{bankLabel("Close preview")}</Button>{preview.type.startsWith("image/") ? <img src={preview.url} alt={preview.name} className="max-h-80 max-w-full object-contain"/> : <iframe title={preview.name} src={preview.url} sandbox="" className="h-80 w-full rounded border"/>}</div>}
      {proofs.length > 0 && !closed && <div className="flex flex-col gap-4" data-bank-proof-review-form><div className="flex flex-col gap-2"><Label htmlFor={`bank-review-${orderId}`}>{bankLabel("Review reason")}</Label><Textarea id={`bank-review-${orderId}`} value={reason} maxLength={1000} disabled={busy} onChange={event => setReason(event.target.value)}/></div><div className="flex flex-wrap items-center gap-2">{([['approve', 'Accept proof'], ['reject', 'Request new proof']] as const).map(([action, label]) => <Button key={action} size="small" variant="secondary" disabled={busy} onClick={() => void run(async current => { await api(`${base}/review`, "POST", { action, ...(reason.trim() ? { reason: reason.trim() } : {}) }); if (current()) { await refresh(); if (current()) await onChanged?.(); } })}>{bankLabel(label)}</Button>)}</div></div>}
      <Text size="small" className="text-ui-fg-subtle">{bankLabel("Accepting proof does not mark any payment as received.")}</Text>{state.review_reason && <Text size="small">{bankLabel("Latest reason:")} {state.review_reason}</Text>}
    </section>
    <section className="space-y-3" data-bank-receipts-section><Heading level="h3">{bankLabel("Received payments")}</Heading>
      {receipts.length ? <Table><Table.Header><Table.Row><Table.HeaderCell>{bankLabel("Received")}</Table.HeaderCell><Table.HeaderCell>{bankLabel("Transfer reference")}</Table.HeaderCell><Table.HeaderCell>{bankLabel("Payment collection")}</Table.HeaderCell></Table.Row></Table.Header><Table.Body>{receipts.map(item => <Table.Row key={item.id}><Table.Cell>{money(item.amount, item.currency_code || currency)}<div className="flex flex-wrap items-center gap-2"><Text size="xsmall">{item.created_at ? getFullDate({ date: item.created_at, includeTime: true }) : "—"}</Text><StatusBadge color={collectionColor(item.status)}>{paymentStatusLabel(item.status)}</StatusBadge></div></Table.Cell><Table.Cell className="break-all">{item.reference || "—"}<Text size="xsmall">{bankLabel(item.source)}</Text></Table.Cell><Table.Cell className="break-all">{item.payment_collection_id || "—"}</Table.Cell></Table.Row>)}</Table.Body></Table> : <Text size="small">{bankLabel("No received payments recorded.")}</Text>}
      {canRecord && !recording && <Button disabled={busy} onClick={() => { setAmount(available.length > 1 && !targetId ? "" : limit); setRecording(true); }}>{bankLabel("Record received funds")}</Button>}
      {canRecord && recording && <form className="space-y-4" data-bank-receipt-form onSubmit={event => { event.preventDefault(); const signature = JSON.stringify([base, targetId, amount, reference.trim()]); if (signature !== receipt.current.signature) receipt.current = { signature, key: crypto.randomUUID() }; void run(async current => { if (available.length > 1 && !targetId) throw new Error(bankLabel("Choose a payment collection")); await api(`${base}/receipts`, "POST", { amount, reference: reference.trim(), idempotency_key: receipt.current.key, ...(targetId ? { payment_collection_id: targetId } : {}) }); if (!current()) return; await refresh(); if (current()) { await onChanged?.(); if (!current()) return; setRecording(false); setReference(""); setCollectionId(""); receipt.current = { signature: "", key: "" }; setNotice(bankLabel("Received funds recorded in the payment history")); } }); }}>
        <Text size="small">{bankLabel("This action records funds the merchant has received. It does not move money in a bank account.")}</Text>
        {available.length > 1 && <div className="space-y-2"><Label>{bankLabel("Payment collection")}</Label><Select value={collectionId} onValueChange={id => { setCollectionId(id); setAmount(collectionReceiptLimit(totals.remaining, available.find(collection => collection.id === id), currency)); }} disabled={busy}><Select.Trigger><Select.Value placeholder={bankLabel("Choose a payment collection")}/></Select.Trigger><Select.Content>{available.map(collection => <Select.Item key={collection.id} value={collection.id}>{collection.id} · {money(Number(collection.amount) - Number(collection.captured_amount ?? 0), currency)}</Select.Item>)}</Select.Content></Select></div>}
        <BankReceiptFields order={order} remaining={Number(limit)} currency={currency} busy={busy} amount={amount} reference={reference} setAmount={setAmount} setReference={setReference}/><Button size="small" variant="transparent" type="button" disabled={busy} onClick={() => setRecording(false)}>{bankLabel("Cancel")}</Button>
      </form>}
    </section>
  </div>;
}
