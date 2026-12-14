# Il Curioso Elfo Lorenzo — istruzioni per Claude

Quiz multiplayer da festa, solo file statici pubblicati su GitHub Pages
(https://mntvdesign-sketch.github.io/curioso-elfo-lorenzo/). Il computer collegato alla TV apre
`index.html` (schermo 16:9 + regia); i giocatori entrano col telefono dal QR code (`gioca.html`).
Rispondi all'utente in **italiano**.

## Chi ci lavora e cosa può cambiare

Chi lavora qui è di solito **Lorenzo**, incaricato di:
1. scrivere le **domande e risposte ufficiali** in `domande.js`;
2. modificare la **grafica** (colori, caratteri, impaginazione, testi decorativi).

**Il funzionamento è definitivo e non va cambiato**: flusso di gioco, comunicazione, svelamento finale.
Se una richiesta di grafica richiede di toccare la logica, fermati e chiedi prima.

## Le domande sono una sorpresa (anche per il proprietario del repository)

Il proprietario del repository NON deve vedere le domande prima della partita.
- Nei **messaggi di commit**, nelle descrizioni di pull request e nei nomi dei branch **non scrivere
  mai il testo delle domande o delle risposte**, nemmeno in parte. Usa messaggi generici come
  "Aggiornate le domande" o "Ritocchi grafici".
- Non creare altri file (note, riepiloghi, anteprime, screenshot) che contengano le domande.
- Le domande stanno solo in `domande.js`.

## Formato delle domande (`domande.js`)

```js
window.DOMANDE = {
  titolo: "Il Curioso Elfo Lorenzo",   // nome ufficiale del gioco, non cambiarlo
  secondiPerDomanda: 30,
  domande: [
    { domanda: "Testo?", risposte: ["A", "B", "C", "D"] },
    { domanda: "Testo?", risposte: ["Sì", "No"], secondi: 15 },   // timer solo per questa domanda
  ],
};
```
- Da 2 a 4 risposte. Tutte le domande sono **soggettive**: non esistono risposte giuste (non aggiungere
  un campo "corretta", il gioco non ha punteggi).
- Per stare bene nell'impaginazione: domanda entro ~120 caratteri, ogni risposta entro ~40.
- Dopo la modifica verifica la sintassi: `node -e "global.window={};require('./domande.js');console.log(window.DOMANDE.domande.length)"`.

## Il segreto del gioco (da preservare in ogni modifica)

I giocatori credono che le risposte siano **anonime**: i testi lo dicono ("Si risponde in forma
anonima 🔒", "Risposta anonima"). Alla fine, nella revisione, ogni domanda mostra prima solo i
conteggi e alla seconda pressione di Avanti **svela i nomi** ("Sorpresa! 😈").
- Non aggiungere testi che anticipino lo svelamento (né sullo schermo né sui telefoni, né nel pulsante
  della regia, che resta "Avanti →").
- Le scelte altrui non devono mai arrivare ai telefoni prima dello svelamento (`v.voti` esiste solo con
  `partita.svelati`); durante la partita ogni telefono riceve solo la propria risposta.

## Struttura

| File | Ruolo | Si può modificare? |
|---|---|---|
| `domande.js` | Domande | Sì |
| `stile.css` | Colori (variabili `--fondo`, `--rosa`, …), caratteri, componenti comuni | Sì |
| `index.html` | Schermo grande: CSS + rendering delle fasi (lobby, domanda, fine, revisione, chiusura) + regia | Grafica e testi sì; logica no |
| `gioca.html` | Pagina dei telefoni: CSS + rendering | Grafica e testi sì; logica no |
| `fonts/` | Caratteri woff2 locali (Bricolage Grotesque 800, Figtree) | Sì (meglio file locali che CDN) |
| `motore.js` | Regole e stato della partita (gira nel browser dello schermo) | **No** |
| `rete.js` | Comunicazione cifrata via broker MQTT pubblici | **No** |
| `mqtt.min.js`, `qrcode.js` | Librerie esterne (MIT) | No |

Vincoli grafici:
- Lo schermo grande è un palco fisso **1920×1080** scalato per adattarsi (16:9): impagina in quei pixel.
- I telefoni sono in verticale, larghezza massima 560px.
- Ogni testo che viene dai giocatori o dalle domande va inserito con la funzione `esc()` (mai HTML grezzo).
- Mantieni leggibilità da lontano sullo schermo grande (contrasto alto, testi grandi).

## Pubblicare

Fai commit su `main` e push: GitHub Pages aggiorna il sito in 1-2 minuti.
Chi ha lo schermo già aperto deve ricaricare la pagina.

## Provare in locale

Servono un server di file e un broker MQTT su WebSocket locale (i broker pubblici funzionano solo online):
```bash
python3 -m http.server 8080
# in un altro terminale: broker MQTT locale (es. aedes + websocket-stream su ws://127.0.0.1:8888)
```
Poi apri `http://localhost:8080/index.html?broker=ws://127.0.0.1:8888`; il QR code e
`Motore.urlGioco` puntano alla pagina dei telefoni con lo stesso broker. Per simulare più giocatori
sullo stesso computer aggiungi `&prova` all'indirizzo dei telefoni (prima del `#`).
