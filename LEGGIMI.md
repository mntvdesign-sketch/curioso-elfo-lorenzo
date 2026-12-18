# Il Curioso Elfo Lorenzo — quiz multiplayer

Solo file HTML: niente programmi da installare.
Il **computer** collegato alla TV o al proiettore apre la pagina del gioco (lo schermo grande, 16:9).
Ogni giocatore entra col **proprio smartphone** inquadrando il QR code e scegliendo un nickname.

## Come funziona

La pagina dello schermo grande fa da "regia": tiene la partita e scambia messaggi con i telefoni
attraverso un "postino" pubblico e gratuito (un server MQTT via WebSocket sicuro, come una chat).
I messaggi sono **cifrati** con una chiave casuale contenuta solo nel QR code: il postino non può leggerli.
Se il primo postino non risponde, il gioco ne prova automaticamente un altro.

- Serve **internet** su computer e telefoni (Wi-Fi o anche 4G/5G: non serve essere sulla stessa rete).
- Funziona su qualsiasi rete, perché non serve una connessione diretta tra i dispositivi.
- La cartella del gioco va messa **online una volta** su un sito gratuito, perché i telefoni
  devono poter aprire la pagina dal QR code (vedi sotto). Non serve nessun server: sono solo file.

## Metterlo online (una volta sola, gratis)

**GitHub Pages** (consigliato, comodo anche per lavorarci in due):
1. Crea un repository su github.com e caricaci tutti i file di questa cartella.
2. Nel repository: *Settings → Pages → Branch: main → Save*.
3. Dopo un minuto il gioco è su `https://TUONOME.github.io/NOME-REPOSITORY/`.

In alternativa va bene qualsiasi hosting di pagine statiche (Netlify, Cloudflare Pages, il sito aziendale…):
basta caricare la cartella così com'è.

> Se apri `index.html` con un doppio clic dal computer, lo schermo te lo segnala: i telefoni non
> possono raggiungere un file sul tuo PC. Apri sempre il gioco dal suo indirizzo web.

## Come si gioca

1. Sul computer apri l'indirizzo del gioco (es. `https://TUONOME.github.io/curioso-elfo-lorenzo/`).
   Premi **F** (o il tasto ⛶) per lo schermo intero.
2. Dopo qualche secondo compare il QR code. I giocatori lo inquadrano, scrivono il nickname ed entrano.
   Sullo schermo compare il **numero di giocatori connessi** e i loro nomi.
3. Quando ci sono tutti, premi **Inizia il quiz**.

Ogni accensione crea una "stanza" con un codice (es. `HBZMH`). Se ricarichi la pagina dello schermo
la partita **riprende da dove era** e i telefoni si ricollegano da soli.

## Comandi della regia

I pulsanti sono in basso a destra sullo schermo grande.

| Tasto | Azione |
|---|---|
| `→`, `Spazio` o `Invio` | Avanti (inizia, domanda successiva, revisione…) |
| `←` | Indietro |
| `F` | Schermo intero |

- Ogni domanda ha un timer. Se **tutti rispondono** prima dello scadere, dopo 2 secondi si passa da soli alla domanda successiva.
  Se il tempo scade e qualcuno non ha risposto, sullo schermo compaiono **in grande i nomi di chi manca**:
  possono ancora rispondere (domanda e risposte restano visibili) e si va avanti solo premendo **Avanti**.
- **Chiudi risposte** blocca le risposte senza passare alla domanda successiva.
- Fino alla chiusura i giocatori possono cambiare idea.
- Non ci sono risposte giuste o sbagliate: tutte le domande sono soggettive.
- Nella sala d'attesa puoi cliccare il nome di un giocatore per rimuoverlo, oppure **Svuota sala** per toglierli tutti.
- Se un telefono si blocca o si ricarica la pagina, il giocatore rientra da solo con lo stesso nome.
- Il pulsante ↺ ricomincia da capo (i giocatori restano collegati).

### 🤫 Il segreto del gioco
I giocatori credono che le risposte siano **anonime** (schermo e telefoni lo dicono: "Si risponde in forma anonima 🔒").
In realtà alla fine i nomi vengono svelati. Non dirlo a nessuno!

- Finite le domande, compare "Vediamo com'è andata".
- Per ogni domanda, la prima pressione di **Avanti** mostra solo i **conteggi** (anonimi, come tutti si aspettano).
- La seconda pressione di **Avanti** **svela i nomi** sotto ogni risposta, sullo schermo e sui telefoni.
  Alla prima domanda compare anche un grande "Sorpresa! 😈 Le risposte non erano poi così anonime…".
- Poi si passa alla domanda successiva (di nuovo: prima i conteggi, poi i nomi), e così via fino alla fine.
- Le scelte degli altri non arrivano ai telefoni finché non premi Avanti: nessuno può sbirciare in anticipo.

## Inserire le domande

Apri `domande.js` con un editor di testo e sostituisci le domande di prova:

```js
window.DOMANDE = {
  titolo: "Il Curioso Elfo Lorenzo",
  secondiPerDomanda: 30,
  domande: [
    {
      domanda: "Testo della domanda?",
      risposte: ["Risposta 1", "Risposta 2", "Risposta 3", "Risposta 4"],
    },
    {
      domanda: "Domanda con solo due risposte e timer diverso",
      risposte: ["Sì", "No"],
      secondi: 15,
    },
  ],
};
```

- `risposte`: da 2 a 4. In revisione viene segnata la risposta più votata.
- `secondi` (facoltativo): timer della singola domanda. `0` = nessun timer (chiudi tu con *Avanti*).
- Attenzione a virgole, virgolette e parentesi: se il file ha un errore, lo schermo lo segnala con il numero di riga.
- Le domande vengono rilette a ogni **Inizia** o **Nuova partita**.
  Se il gioco è su GitHub Pages, dopo aver modificato il file aspetta un minuto che il sito si aggiorni.

## File

| File | Cosa contiene |
|---|---|
| `index.html` | Schermo grande + regia |
| `gioca.html` | Pagina dei telefoni |
| `motore.js` | Regole del gioco e collegamento con i telefoni |
| `domande.js` | Le domande (l'unico file da modificare di solito) |
| `stile.css`, `fonts/` | Grafica |
| `rete.js` | Comunicazione cifrata tra schermo e telefoni |
| `mqtt.min.js`, `qrcode.js` | Librerie per la connessione e il QR code (licenza MIT) |

## Se qualcosa non va

- **Il QR code resta sfocato con "Nessuna connessione"**: il computer non è collegato a internet,
  oppure la rete blocca i postini (succede in alcune reti aziendali). Prova un'altra rete o l'hotspot del telefono.
- **Un telefono resta su "Non trovo lo schermo"**: controlla che la pagina dello schermo grande sia aperta
  e che il telefono abbia internet. Se avevi lo schermo aperto da prima di un aggiornamento, ricaricalo e
  fai inquadrare di nuovo il QR code.
- **Provare da solo sul computer**: apri lo schermo, poi apri più schede con l'indirizzo del QR code
  aggiungendo `?prova` prima del `#` (es. `.../gioca.html?prova#hbzmh`): ognuna è un giocatore diverso.
- **Postino proprio** (per esperti): aggiungi `?broker=wss://indirizzo:porta/mqtt` all'indirizzo dello schermo.
