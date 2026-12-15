import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { bankOrderCompanyContext } from "../lib/admin-route";
import { bankLabel, useBankLocale } from "../i18n";
import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { Badge, Button, Container, Drawer, Heading, Text } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { money } from "../lib/api";
import { bankTransferRow } from "../lib/bank-transfer-row";
import { useOrderBankTransfer, type OrderBankTransferResource } from "../lib/use-order-bank-transfer";
import { BankTransferDetails } from "../components/bank-transfer-details";
export type OrderBankTransferProps = { orderId: string; companyContext?: boolean; embedded?: boolean; resource?: OrderBankTransferResource; onChanged?: () => void | Promise<void> };
/** Native standalone widget, or opt-in compact content inside a host's Payments. */
export const OrderBankTransfer = ({ orderId, companyContext = false, embedded = false, resource, onChanged }: OrderBankTransferProps) => {
  useBankLocale();
  const local = useOrderBankTransfer({ orderId, companyContext, enabled: !resource });
  const current = resource || local;
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { setOpen(false); setBusy(false); }, [orderId, companyContext]);
  const state = current.detail?.bank_transfer, currency = state?.totals?.currency_code || current.detail?.order?.currency_code;
  if (!state && !current.error) return null;
  const Content = embedded ? "section" : Container;
  return <Content className={embedded ? "space-y-3 px-6 py-4" : "space-y-3"} data-bank-transfer-order-widget data-bank-payment-embedding={embedded && state ? orderId : undefined}>
    <div className="flex flex-wrap items-center justify-between gap-3"><Heading level="h3">{bankLabel("Bank transfer")}</Heading>{state && <Badge>{bankLabel(bankTransferRow({ ...state, order: current.detail?.order }).funds)}</Badge>}</div>
    {current.error && <Text role="alert">{current.error}</Text>}
    {state && <><div className="flex flex-wrap gap-4"><Text size="small">{bankLabel("Received:")} {money(state.bank_totals?.captured ?? state.totals.captured, currency)}</Text><Text size="small">{bankLabel("Remaining:")} {money(state.totals.remaining, currency)}</Text></div><Button size="small" variant="secondary" onClick={() => { setOpen(true); void current.refresh().catch(() => undefined); }}>{bankLabel("Manage bank transfer")}</Button></>}
    <Drawer open={open} onOpenChange={value => { if (!busy) setOpen(value); }}><Drawer.Content className="overflow-hidden"><Drawer.Header className="shrink-0"><Drawer.Title>{bankLabel("Bank transfer")}</Drawer.Title><Drawer.Description>{bankLabel("Review proof of transfer and record received funds separately.")}</Drawer.Description></Drawer.Header><Drawer.Body className="min-h-0 flex-1 space-y-5 overflow-y-auto"><BankTransferDetails orderId={orderId} companyContext={companyContext} resource={current} onChanged={onChanged} onBusyChange={setBusy}/></Drawer.Body><Drawer.Footer className="shrink-0"><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>{bankLabel("Close")}</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Content>;
};
const Widget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const check = () => setEmbedded(Array.from(document.querySelectorAll("[data-bank-payment-embedding]")).some(element => element.getAttribute("data-bank-payment-embedding") === data.id));
    check(); const observer = new MutationObserver(check); observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-bank-payment-embedding"] });
    return () => observer.disconnect();
  }, [data.id]);
  if (embedded) return null;
  return <OrderBankTransfer key={data.id} orderId={data.id} companyContext={bankOrderCompanyContext(pathname)} onChanged={() => queryClient.invalidateQueries({ predicate: query => {
    const outer = query.queryKey, key = Array.isArray(outer[0]) ? outer[0] : outer;
    return key[0] === "orders" && key[1] === "detail" && key[2] === data.id;
  } }).then(() => undefined)}/>;
};
export default Widget;
export const config = defineWidgetConfig({ zone: "order.details.after" });
