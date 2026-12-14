// ============================================================================
//  IL CURIOSO ELFO LORENZO — LE DOMANDE
//  Modifica il testo tra virgolette. Ogni domanda ha da 2 a 4 risposte.
//  Attenzione a virgole e parentesi: se sbagli, lo schermo te lo segnala.
//  "secondi" (facoltativo) cambia il timer di una sola domanda; 0 = nessun timer.
// ============================================================================

window.DOMANDE = {
  titolo: "Il Curioso Elfo Lorenzo",
  secondiPerDomanda: 30,

  // Facoltativo: l'indirizzo web dove hai pubblicato il gioco. Serve solo se apri
  // lo schermo direttamente dal file sul computer invece che dal sito.
  // indirizzoGioco: "https://tuonome.github.io/curioso-elfo-lorenzo/",

  domande: [
    {
      domanda: "Se domani ti svegliassi elfo di Babbo Natale, in quale reparto vorresti lavorare?",
      risposte: ["Fabbrica dei giocattoli", "Stalla delle renne", "Cucina dei biscotti", "Ufficio reclami letterine"],
    },
    {
      domanda: "Qual è la cosa più imperdonabile che si possa fare al cenone?",
      risposte: ["Arrivare a mani vuote", "Parlare di lavoro", "Guardare il telefono a tavola", "Finire l'ultimo pezzo di panettone"],
    },
  ],
};
