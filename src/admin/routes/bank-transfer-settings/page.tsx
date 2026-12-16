import { bankLabel, useBankLocale } from "../../i18n";
import {
  Button,
  Container,
  Heading,
  Label,
  Switch,
  Text,
  Textarea,
} from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
type Settings = {
  enabled: boolean;
  instructions: string;
  proof_required: boolean;
};
const BankTransferSettings = () => {
  useBankLocale();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    api("/admin/bank-transfer-settings")
      .then((r) => {
        if (active.current) setSettings(r.bank_transfer_settings);
      })
      .catch((e) => {
        if (active.current) setError(e.message);
      });
    return () => {
      active.current = false;
    };
  }, []);
  return (
    <Container className="p-0">
      <div className="px-6 py-4">
        <Heading>{bankLabel("Bank transfer")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">{bankLabel("Configure customer instructions and the proof required before order confirmation.")}</Text>
      </div>
      {error && (
        <Text role="alert" className="text-ui-fg-error">
          {error}
        </Text>
      )}
      {notice && <Text role="status">{notice}</Text>}
      {!settings ? (
        <div
          className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
          aria-label={bankLabel("Loading settings")}
        />
      ) : (
        <form
          className="flex flex-col divide-y"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            setNotice("");
            try {
              const result = await api(
                "/admin/bank-transfer-settings",
                "POST",
                settings,
              );
              if (active.current) {
                setSettings(result.bank_transfer_settings);
                setNotice(bankLabel("Bank transfer settings saved"));
              }
            } catch (e) {
              if (active.current) setError((e as Error).message);
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        >
          <div className="flex items-center gap-x-3 px-6 py-4">
            <Switch
              id="bank-transfer-enabled"
              checked={settings.enabled}
              disabled={busy}
              onCheckedChange={(checked) =>
                setSettings({ ...settings, enabled: checked })
              }
            />
            <Label htmlFor="bank-transfer-enabled">{bankLabel("Enable bank transfer")}</Label>
          </div>
          <div className="flex items-center gap-x-3 px-6 py-4">
            <Switch
              id="bank-transfer-proof-required"
              checked={settings.proof_required}
              disabled={busy || !settings.enabled}
              onCheckedChange={(checked) =>
                setSettings({ ...settings, proof_required: checked })
              }
            />
            <Label htmlFor="bank-transfer-proof-required">{bankLabel("Require proof before customer confirmation")}</Label>
          </div>
          <div className="flex flex-col gap-y-2 px-6 py-4">
            <Label htmlFor="bank-transfer-instructions">{bankLabel("Transfer instructions and merchant bank details")}</Label>
            <Textarea
              id="bank-transfer-instructions"
              rows={6}
              maxLength={2000}
              disabled={busy}
              value={settings.instructions}
              onChange={(e) =>
                setSettings({ ...settings, instructions: e.target.value })
              }
            />
          </div>
          <Text size="small" className="px-6 py-4 text-ui-fg-subtle">{bankLabel("These are the receiving merchant's bank details. No customer bank details are requested. Submitted proof does not mean funds have been received.")}</Text>
          <Text size="small" className="px-6 py-4 text-ui-fg-subtle">{bankLabel("The provider must also be registered and enabled in the checkout region.")}</Text>
          <div className="flex justify-end px-6 py-4">
            <Button size="small" type="submit" disabled={busy}>
              {busy ? bankLabel("Saving…") : bankLabel("Save settings")}
            </Button>
          </div>
        </form>
      )}
    </Container>
  );
};
export default BankTransferSettings;
// Navigation is registered only under native Settings.

export const handle = { breadcrumb: () => bankLabel("Bank transfer"), seo: () => ({ title: bankLabel("Bank transfer") }) };
