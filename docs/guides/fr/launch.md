# Bank Transfer 1.1.0-alpha.3 — candidat de lancement

Candidat non publié. Archive finale, graphe de dépendances, recette native/navigateur et disponibilité npm attendent le rescellement final. Les anciens reçus ne qualifient pas ces octets.

Fournisseur autonome de paiement hors ligne, preuve privée et suivi des encaissements marchands. Le dépôt ou la validation d’une preuve n’est pas un encaissement. La disponibilité exige aussi le fournisseur natif actif et son lien à la région.

Enregistrez le plugin, le module Bank et le fournisseur de paiement natif pp_bank-transfer_bank. L’intégration Company ajoute bankTransferExtension et l’adaptateur d’accès applicatif. Configurez les vraies instructions marchandes ; aucune n’est préremplie. Avec Core 1.1.0-alpha.3, le checkout Company prépare le reçu Bank avant la session de paiement puis réutilise ce reçu initial pour lier la commande et la session natives. Utilisez l’endpoint de paiement Company du Core ; l’endpoint de session dédié à Bank reste réservé aux paniers personnels. Les reçus historiques et la pagination marchande de1.0.1 sont conservés.

Utilisez Medusa2.23.1, Node24.14.1 et npm11.21.3. Dans une application existante, fusionnez les trois politiques ci-dessous dans le package.json de la racine d’installation, conservez les autres politiques, régénérez le lock avec les peers stricts et exécutez séparément les audits production et complet. Les overrides d’un plugin ne corrigent pas son hôte. Un audit production à zéro décrit seulement son lock et sa date, sans garantir les avis futurs ni le graphe de développement.

```json
{
  "overrides": {
    "@medusajs/cloud": {
      "dompurify": "3.5.0"
    },
    "@rushstack/node-core-library": {
      "ajv": "8.20.0"
    },
    "glob@14.0.2": "14.0.6"
  }
}
```

Après confirmation du registre seulement, utilisez la version npm correspondante. Aucun tarball du site n’est proposé à l’installation.

`npm install --strict-peer-deps @mantajs/bank-transfer@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)
