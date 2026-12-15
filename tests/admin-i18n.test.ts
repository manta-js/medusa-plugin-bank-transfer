import { strict as assert } from "node:assert";
import { test } from "node:test";
import { bankMessage } from "../src/admin/i18n/messages";

test("French Admin distinguishes proof approval from actual funds received", () => {
  assert.equal(bankMessage("Approved", "fr-FR"), "Approuvé");
  assert.equal(bankMessage("Awaiting funds", "fr-FR"), "En attente de fonds");
  assert.equal(bankMessage("Partially received", "fr-FR"), "Partiellement reçu");
  assert.equal(bankMessage("Refunded", "fr-FR"), "Remboursé");
  assert.equal(bankMessage("Accepting proof does not mark any payment as received.", "fr"), "Accepter un justificatif ne signifie pas que le paiement a été reçu.");
});
test("Native backend states translate while merchant-entered content stays intact", () => {
  assert.equal(bankMessage("Order canceled", "fr"), "Commande annulée");
  const merchantInstruction = "Please use INV-ACME-12 as your reference.";
  assert.equal(bankMessage(merchantInstruction, "fr"), merchantInstruction);
  assert.equal(bankMessage("Received", "en-GB"), "Received");
  assert.equal(bankMessage("Received", "de"), "Received");
});
