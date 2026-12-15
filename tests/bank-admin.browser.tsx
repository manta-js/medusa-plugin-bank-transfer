import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@medusajs/ui";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { BankTransfers } from "../src/admin/components/bank-transfers";
import Widget, { OrderBankTransfer } from "../src/admin/widgets/order-bank-transfer";
import { useEffect, useState } from "react";
await i18next.init({ lng: "en", resources: {}, initImmediate: false });
const companyContext = new URLSearchParams(location.search).get("scope") === "company";
function Tracking() { const [scope, setScope] = useState(companyContext); useEffect(() => { Object.assign(window, { bankSwitchScope: () => setScope(value => !value) }); }, []); return <BankTransfers companyContext={scope}/>; }
function Embed() { const [mounted, setMounted] = useState(true); return <><button onClick={() => setMounted(value => !value)}>Toggle embedding</button>{mounted && <OrderBankTransfer orderId="order_41" companyContext={companyContext} embedded/>}<Widget data={{ id: "order_41" } as never}/></>; }
const cache = new QueryClient();
const orderKey = ["orders", "detail", "order_41"];
cache.setQueryData(orderKey, { id: "order_41" });
cache.setQueryData([orderKey, "preview"], { id: "order_41" });
cache.setQueryData(["orders", "detail", "order_other"], { id: "order_other" });
Object.assign(window, { bankCacheSnapshot: () => ({ detail: cache.getQueryState(orderKey)?.isInvalidated, preview: cache.getQueryState([orderKey, "preview"])?.isInvalidated, other: cache.getQueryState(["orders", "detail", "order_other"])?.isInvalidated }) });
createRoot(document.getElementById("root")!).render(<QueryClientProvider client={cache}><I18nextProvider i18n={i18next}><MemoryRouter initialEntries={[companyContext ? "/b2b/orders/order_41" : "/orders/order_41"]}><TooltipProvider>{new URLSearchParams(location.search).has("embedded") ? <Embed/> : <Tracking/>}</TooltipProvider></MemoryRouter></I18nextProvider></QueryClientProvider>);
