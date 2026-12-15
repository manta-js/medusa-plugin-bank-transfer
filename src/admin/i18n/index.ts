import { getI18n, useTranslation } from "react-i18next";
import { en, fr, bankMessage } from "./messages";
export function bankLabel(text: string): string {
  return bankMessage(text, getI18n()?.language);
}
export function useBankLocale() {
  const { i18n } = useTranslation("manta-bank-transfer", { useSuspense: false });
  return i18n?.language;
}
export function bankLocale() { return getI18n()?.language?.startsWith("fr") ? "fr-FR" : "en-GB"; }
export const bankPagination = () => ({ of: bankLabel("of"), results: bankLabel("results"), pages: bankLabel("pages"), prev: bankLabel("Prev"), next: bankLabel("Next") });
export default { en: { "manta-bank-transfer": en }, fr: { "manta-bank-transfer": fr } };
