'use strict';
// Il Curioso Elfo Lorenzo — motore del gioco.
// Gira nel browser dello SCHERMO GRANDE, che fa da "regia": tiene la partita e parla con i
// telefoni attraverso rete.js (messaggi cifrati via un postino pubblico). Nessun programma da installare.

const Motore = (() => {
  const MAX_NOME = 16;
  const MEMORIA = 'elfo-partita-v2';
  const SCADENZA_MEMORIA = 8 * 3600 * 1000; // una partita salvata vale 8 ore

  let quiz = carica();
  let giocatori = new Map(); // id -> { id, nome, token }
  const clienti = new Map(); // cid (un telefono collegato) -> { cid, id, ultimo, ultimaP }
  let partita = nuovaPartita();
  let codice = null, chiaveTesto = null, postino = 0;
  let chiave = null, linea = null;
  let rete = 'collegamento'; // collegamento | pronto | errore
  let timerDomanda = null, timerTutti = null;
  let alCambio = () => {};

  // ------------------------------------------------------------ domande

  function carica() {
    const vuoto = { titolo: 'Il Curioso Elfo Lorenzo', secondi: 30, domande: [], indirizzo: '' };
    const dati = window.DOMANDE;
    if (!dati || typeof dati !== 'object') return { ...vuoto, errore: window.ERRORE_DOMANDE || 'Non trovo le domande: controlla il file domande.js' };
    const domande = (Array.isArray(dati.domande) ? dati.domande : [])
      .filter((d) => d && typeof d.domanda === 'string' && d.domanda.trim() && Array.isArray(d.risposte) && d.risposte.length >= 2)
      .map((d) => ({
        domanda: d.domanda.trim(),
        risposte: d.risposte.slice(0, 4).map((r) => String(r)),
        secondi: Number.isFinite(d.secondi) ? Math.max(0, d.secondi) : null,
      }));
    return {
      titolo: typeof dati.titolo === 'string' && dati.titolo.trim() ? dati.titolo.trim() : vuoto.titolo,
      secondi: Number.isFinite(dati.secondiPerDomanda) ? Math.max(0, dati.secondiPerDomanda) : vuoto.secondi,
      indirizzo: typeof dati.indirizzoGioco === 'string' ? dati.indirizzoGioco.trim() : '',
      domande,
      errore: null,
    };
  }

  // Rilegge domande.js senza ricaricare la pagina (così si può modificare tra una partita e l'altra).
  function ricaricaDomande() {
    return new Promise((ok) => {
      window.DOMANDE = undefined;
      window.ERRORE_DOMANDE = null;
      const s = document.createElement('script');
      s.src = 'domande.js?t=' + Date.now();
      s.onload = s.onerror = () => { s.remove(); quiz = carica(); ok(); };
      document.head.appendChild(s);
    });
  }

  // ------------------------------------------------------------ stato

  function nuovaPartita() {
    // fasi: lobby -> domanda -> fine -> revisione -> chiusura
    return { fase: 'lobby', indice: 0, aperta: false, scaduto: false, scadenza: null, durata: null, svelati: false, risposte: [] };
  }

  function nuovoCodice() {
    const lettere = 'abcdefghjkmnpqrstuvwxyz23456789';
    let c = '';
    for (const n of crypto.getRandomValues(new Uint8Array(5))) c += lettere[n % lettere.length];
    return c;
  }

  function salva() {
    try {
      localStorage.setItem(MEMORIA, JSON.stringify({ quando: Date.now(), codice, chiaveTesto, postino, giocatori: [...giocatori.values()], partita }));
    } catch (_) { /* memoria piena o disattivata: pazienza */ }
  }

  function ripristina() {
    try {
      const m = JSON.parse(localStorage.getItem(MEMORIA) || 'null');
      if (!m || Date.now() - m.quando > SCADENZA_MEMORIA) return false;
      codice = m.codice;
      chiaveTesto = m.chiaveTesto;
      postino = m.postino || 0;
      giocatori = new Map(m.giocatori.map((g) => [g.id, g]));
      partita = { ...nuovaPartita(), ...m.partita };
      if (partita.fase === 'domanda' && partita.aperta) {
        const resto = partita.scadenza ? partita.scadenza - Date.now() : null;
        if (resto !== null && resto <= 0) scadeTempo(true);
        else if (resto !== null) timerDomanda = setTimeout(scadeTempo, resto + 250);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function connessioni(id) {
    let n = 0;
    for (const c of clienti.values()) if (c.id === id) n++;
    return n;
  }

  const giocatoriConnessi = () => [...giocatori.values()].filter((g) => connessioni(g.id) > 0);

  // Cosa vede chi è collegato. I giocatori credono che le risposte siano anonime:
  // le scelte altrui non vengono MAI inviate ai telefoni finché la regia non svela i nomi
  // nella fase di revisione (prima si vedono solo i conteggi).
  function vista(idGiocatore) {
    const v = {
      ora: Date.now(),
      titolo: quiz.titolo,
      errore: quiz.errore,
      fase: partita.fase,
      indice: partita.indice,
      totale: quiz.domande.length,
      aperta: partita.aperta,
      scaduto: !!partita.scaduto,
      scadenza: partita.scadenza,
      durata: partita.durata,
      giocatori: [...giocatori.values()].map((g) => ({ id: g.id, nome: g.nome, connesso: connessioni(g.id) > 0 })),
    };
    const q = quiz.domande[partita.indice];
    const r = partita.risposte[partita.indice] || {};
    if (partita.fase === 'domanda' && q) {
      v.domanda = { testo: q.domanda, risposte: q.risposte };
      v.hannoRisposto = Object.keys(r);
    }
    if (partita.fase === 'revisione' && q) {
      v.domanda = { testo: q.domanda, risposte: q.risposte };
      v.conteggi = q.risposte.map((_, i) => Object.entries(r).filter(([id, s]) => s === i && giocatori.has(id)).length);
      v.svelati = partita.svelati;
      if (partita.svelati) v.voti = r;
    }
    if (idGiocatore !== undefined) {
      v.io = idGiocatore && giocatori.has(idGiocatore) ? idGiocatore : null;
      v.mia = v.io && r[v.io] !== undefined ? r[v.io] : null;
    }
    return v;
  }

  const argomento = (fine) => `${Rete.BASE}${codice}/${fine}`;
  const inviaA = (cid, m) => linea && linea.invia(argomento('c/' + cid), m);

  // Dati personali di un telefono: chi è e cosa ha risposto alla domanda in corso (solo la SUA risposta).
  function personale(c) {
    const r = partita.risposte[partita.indice] || {};
    const io = c.id && giocatori.has(c.id) ? c.id : null;
    return { k: `${partita.fase}:${partita.indice}`, io, mia: io && r[io] !== undefined ? r[io] : null };
  }

  // Manda a tutti lo stato comune, e a ciascun telefono i suoi dati personali se sono cambiati.
  function trasmetti() {
    if (linea) {
      linea.invia(argomento('tutti'), { tipo: 'vista', v: vista() });
      for (const c of clienti.values()) {
        const p = personale(c), testo = JSON.stringify(p);
        if (testo !== c.ultimaP) { c.ultimaP = testo; inviaA(c.cid, { tipo: 'io', p }); }
      }
    }
    salva();
    alCambio();
  }

  // ------------------------------------------------------------ svolgimento

  function apriDomanda(i) {
    clearTimeout(timerDomanda);
    clearTimeout(timerTutti);
    Object.assign(partita, { fase: 'domanda', indice: i, aperta: true, scaduto: false, svelati: false });
    if (!partita.risposte[i]) partita.risposte[i] = {};
    const q = quiz.domande[i];
    const sec = q.secondi !== null ? q.secondi : quiz.secondi;
    if (sec > 0) {
      partita.durata = sec * 1000;
      partita.scadenza = Date.now() + sec * 1000;
      timerDomanda = setTimeout(scadeTempo, sec * 1000 + 250);
    } else {
      partita.durata = null;
      partita.scadenza = null;
    }
  }

  // Allo scadere del tempo le risposte restano aperte: chi non ha ancora risposto può farlo
  // finché la regia non preme Avanti (lo schermo mostra in grande i nomi di chi manca).
  function scadeTempo(silenzioso) {
    clearTimeout(timerDomanda);
    if (partita.fase === 'domanda' && partita.aperta && !partita.scaduto) {
      partita.scaduto = true;
      partita.scadenza = null;
      if (silenzioso !== true) trasmetti();
    }
  }

  function chiudiDomanda(silenzioso) {
    clearTimeout(timerDomanda);
    clearTimeout(timerTutti);
    if (partita.fase === 'domanda' && partita.aperta) {
      partita.aperta = false;
      partita.scadenza = null;
      if (silenzioso !== true) trasmetti();
    }
  }

  function controllaTutti() {
    clearTimeout(timerTutti);
    // Passaggio automatico solo se tutti rispondono entro il tempo; dopo lo scadere si preme Avanti.
    if (partita.fase !== 'domanda' || !partita.aperta || partita.scaduto) return;
    const r = partita.risposte[partita.indice] || {};
    const connessi = giocatoriConnessi();
    if (connessi.length && connessi.every((g) => r[g.id] !== undefined)) {
      // Tutti hanno risposto prima dello scadere: dopo un piccolo margine (per cambiare idea e
      // vedere "Tutti hanno risposto!") si passa da soli alla domanda successiva.
      // Se invece il tempo scade prima, la domanda si chiude e si va avanti col tasto Avanti.
      timerTutti = setTimeout(avanzaDaSolo, 2000);
    }
  }

  function avanzaDaSolo() {
    if (partita.fase === 'domanda' && partita.aperta && !partita.scaduto) comando('avanti');
  }

  // Comandi della regia (schermo grande). Restituisce un messaggio d'errore oppure null.
  async function comando(azione, dati = {}) {
    const n = quiz.domande.length;
    let errore = null;
    switch (azione) {
      case 'avvia':
      case 'ricomincia':
        await ricaricaDomande();
        clearTimeout(timerDomanda);
        clearTimeout(timerTutti);
        partita = nuovaPartita();
        if (azione === 'avvia') {
          if (!quiz.domande.length) errore = quiz.errore || 'Non ci sono domande in domande.js';
          else apriDomanda(0);
        }
        break;
      case 'nuovaStanza':
        clearTimeout(timerDomanda);
        clearTimeout(timerTutti);
        partita = nuovaPartita();
        giocatori.clear();
        for (const c of clienti.values()) c.id = null;
        localStorage.removeItem(MEMORIA);
        await ricaricaDomande();
        break;
      case 'avanti':
        if (partita.fase === 'lobby') return comando('avvia');
        if (partita.fase === 'domanda') {
          if (partita.indice + 1 < n) apriDomanda(partita.indice + 1);
          else { chiudiDomanda(true); partita.fase = 'fine'; }
        } else if (partita.fase === 'fine') {
          Object.assign(partita, { fase: 'revisione', indice: 0, svelati: false });
        } else if (partita.fase === 'revisione') {
          if (!partita.svelati) partita.svelati = true; // colpo di scena: compaiono i nomi
          else if (partita.indice + 1 < n) { partita.indice++; partita.svelati = false; }
          else partita.fase = 'chiusura';
        }
        break;
      case 'indietro':
        if (partita.fase === 'domanda' && partita.indice > 0) apriDomanda(partita.indice - 1);
        else if (partita.fase === 'fine') apriDomanda(n - 1);
        else if (partita.fase === 'revisione') {
          if (partita.svelati) partita.svelati = false;
          else if (partita.indice > 0) { partita.indice--; partita.svelati = true; }
          else partita.fase = 'fine';
        } else if (partita.fase === 'chiusura') {
          Object.assign(partita, { fase: 'revisione', indice: n - 1, svelati: true });
        }
        break;
      case 'chiudi':
        chiudiDomanda(true);
        break;
      case 'rimuovi':
        giocatori.delete(dati.id);
        for (const r of partita.risposte) if (r) delete r[dati.id];
        for (const c of clienti.values()) if (c.id === dati.id) c.id = null;
        break;
      default:
        errore = 'Comando sconosciuto';
    }
    trasmetti();
    return errore;
  }

  // ------------------------------------------------------------ giocatori

  function pulisciNome(s) {
    return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME);
  }

  function nomeUnico(nome, idEscluso) {
    const usati = new Set([...giocatori.values()].filter((g) => g.id !== idEscluso).map((g) => g.nome.toLowerCase()));
    if (!usati.has(nome.toLowerCase())) return nome;
    for (let k = 2; ; k++) {
      const prova = `${nome.slice(0, MAX_NOME - String(k).length - 1)} ${k}`;
      if (!usati.has(prova.toLowerCase())) return prova;
    }
  }

  function nuovoId() {
    return Rete.esadecimale(6);
  }

  const tokenValido = (id, token) => typeof id === 'string' && giocatori.has(id) && giocatori.get(id).token === token;

  // Messaggi in arrivo dai telefoni. Tutto ciò che arriva va considerato non affidabile.
  function ricevi(m) {
    if (!m || typeof m !== 'object' || typeof m.cid !== 'string' || m.cid.length > 40) return;
    const nuovo = !clienti.has(m.cid);
    const c = clienti.get(m.cid) || { cid: m.cid, id: null, ultimo: 0, ultimaP: null };
    c.ultimo = Date.now();
    const esito = (dati) => inviaA(c.cid, { tipo: 'esito', rid: m.rid, ...dati });

    if (m.tipo === 'ciao' || (m.tipo === 'ping' && nuovo)) {
      // un telefono si (ri)presenta: se ha un nickname valido lo riconosco
      c.id = tokenValido(m.id, m.token) ? m.id : null;
      c.ultimaP = null;
      clienti.set(c.cid, c);
      inviaA(c.cid, { tipo: 'vista', v: vista() });
      controllaTutti();
      return trasmetti();
    }

    if (m.tipo === 'ping') {
      // risposta al "ci sei?": i dati personali, che servono anche a recuperare messaggi persi
      return inviaA(c.cid, { tipo: 'io', p: personale(c) });
    }

    clienti.set(c.cid, c);

    if (m.tipo === 'entra') {
      const base = pulisciNome(m.nome);
      if (!base) return esito({ ok: false, errore: 'Scrivi un nickname' });
      let g = tokenValido(m.id, m.token) && giocatori.get(m.id);
      if (g) g.nome = nomeUnico(base, g.id);
      else {
        g = { id: nuovoId(), nome: nomeUnico(base), token: Rete.esadecimale(12) };
        giocatori.set(g.id, g);
      }
      c.id = g.id;
      c.ultimaP = null;
      esito({ ok: true, id: g.id, nome: g.nome, token: g.token });
      return trasmetti();
    }

    if (m.tipo === 'risposta') {
      if (!c.id || !giocatori.has(c.id)) return esito({ ok: false, errore: 'Rientra nel gioco con il tuo nickname' });
      if (partita.fase !== 'domanda' || !partita.aperta) return esito({ ok: false, errore: 'Risposte chiuse' });
      const q = quiz.domande[partita.indice];
      const scelta = Number(m.scelta);
      if (!Number.isInteger(scelta) || scelta < 0 || scelta >= q.risposte.length) return esito({ ok: false, errore: 'Risposta non valida' });
      partita.risposte[partita.indice][c.id] = scelta;
      esito({ ok: true });
      controllaTutti();
      return trasmetti();
    }
  }

  // I telefoni mandano un "ping" ogni 4 secondi: chi tace da 15 secondi è considerato scollegato
  // (telefono bloccato, senza rete…). Quando torna, si ricollega da solo.
  setInterval(() => {
    const ora = Date.now();
    let cambiato = false;
    for (const c of [...clienti.values()]) if (ora - c.ultimo > 15000) { clienti.delete(c.cid); cambiato = true; }
    if (cambiato) { controllaTutti(); trasmetti(); }
  }, 3000);

  // Ogni 5 secondi ripeto lo stato a tutti: se un messaggio si perde per strada, si recupera subito.
  setInterval(() => { if (linea && linea.collegato) linea.invia(argomento('tutti'), { tipo: 'vista', v: vista() }); }, 5000);

  // ------------------------------------------------------------ rete

  // Provo i postini uno dopo l'altro finché uno risponde; poi resto su quello (si ricollega da solo).
  function apriLinea(tentativo = 0) {
    const ordine = Rete.POSTINO_PROPRIO ? [0] : [postino, ...Rete.POSTINI.map((_, i) => i).filter((i) => i !== postino)];
    const i = ordine[tentativo % ordine.length];
    rete = tentativo >= ordine.length ? 'errore' : 'collegamento';
    alCambio();
    const l = Rete.collega({
      url: Rete.urlPostino(i),
      chiave,
      iscrizioni: [argomento('h')],
      riprova: false,
      eventi: {
        collegato() {
          linea = l;
          if (postino !== i) { postino = i; salva(); } // il QR code cambia di conseguenza
          rete = 'pronto';
          trasmetti();
        },
        scollegato() { rete = 'collegamento'; alCambio(); },
        fallito() { setTimeout(() => apriLinea(tentativo + 1), tentativo + 1 >= ordine.length ? 3000 : 200); },
        messaggio(_, m) { ricevi(m); },
      },
    });
  }

  function urlGioco() {
    let base = quiz.indirizzo || location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
    if (!base.endsWith('/')) base += '/';
    const extra = Rete.POSTINO_PROPRIO ? '?broker=' + encodeURIComponent(Rete.POSTINO_PROPRIO) : '';
    return `${base}gioca.html${extra}#${codice}.${postino}.${chiaveTesto}`;
  }

  async function avvia(fn) {
    alCambio = fn;
    if (!ripristina() || !codice || !chiaveTesto) {
      codice = nuovoCodice();
      chiaveTesto = Rete.b64.da(Rete.casuale(16));
      postino = 0;
      giocatori.clear();
      partita = nuovaPartita();
    }
    salva();
    alCambio();
    if (typeof mqtt === 'undefined' || !window.crypto || !crypto.subtle) { rete = 'errore'; alCambio(); return; }
    chiave = await Rete.importaChiave(chiaveTesto);
    apriLinea();
  }

  return {
    avvia,
    comando,
    vista: () => vista(),
    get rete() { return rete; },
    get codice() { return codice; },
    get urlGioco() { return urlGioco(); },
    get daFile() { return location.protocol === 'file:' && !quiz.indirizzo; },
  };
})();
