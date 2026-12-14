// ============================================================================
//  CURIOSO ELFO LORENZO — LE DOMANDE
//  Modifica il testo tra virgolette. Ogni domanda ha da 2 a 4 risposte.
//  Attenzione a virgole e parentesi: se sbagli, lo schermo te lo segnala.
//  "secondi" (facoltativo) cambia il timer di una sola domanda; 0 = nessun timer.
// ============================================================================

window.DOMANDE = {
  titolo: "Curioso Elfo Lorenzo",
  secondiPerDomanda: 30,

  // Facoltativo: l'indirizzo web dove hai pubblicato il gioco. Serve solo se apri
  // lo schermo direttamente dal file sul computer invece che dal sito.
  // indirizzoGioco: "https://tuonome.github.io/curioso-elfo-lorenzo/",

  domande: [
    {
      domanda: "Se l'Elfo Lorenzo avesse un superpotere, quale sarebbe?",
      risposte: ["Volare sopra i tetti", "Diventare invisibile", "Parlare con le renne", "Teletrasportare i regali"],
    },
    {
      domanda: "Qual è il peggior regalo che si possa ricevere?",
      risposte: ["Calzini di lana", "Un pigiama coordinato", "Un buono sconto scaduto", "Un maglione con le renne"],
    },
    {
      domanda: "Qual è il momento migliore delle feste?",
      risposte: ["La vigilia", "Aprire i regali", "Il cenone", "Il pisolino dopo pranzo"],
    },
    {
      domanda: "Chi del gruppo è più probabile che si addormenti per primo al cenone?",
      risposte: ["Chi ha cucinato", "Chi ha bevuto di più", "Il più giovane", "Il più anziano"],
      secondi: 20,
    },
  ],
};
