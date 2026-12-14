'use strict';
// Curioso Elfo Lorenzo — motore del gioco.
// Gira nel browser dello SCHERMO GRANDE, che fa da "server": i telefoni si collegano
// direttamente a lui (WebRTC, tramite PeerJS). Nessun programma da installare.

const Motore = (() => {
  const PREFISSO = 'curiosoelfo-';
  const MAX_NOME = 16;
  const MEMORIA = 'elfo-partita';
  const SCADENZA_MEMORIA = 8 * 3600 * 1000; // una partita salvata vale 8 ore
  const SERVER = new URLSearchParams(location.search).get('server'); // facoltativo, per un PeerServer proprio

  let quiz = carica();
  let giocatori = new Map(); // id -> { id, nome }
  const clienti = new Set(); // { conn, id, ultimo }
  let partita = nuovaPartita();
  let codice = null;
  let peer = null;
  let rete = 'collegamento'; // collegamento | pronto | errore
  let timerDomanda = null, timerTutti = null;
  let alCambio = () => {};

  // ------------------------------------------------------------ domande

  function carica() {
    const vuoto = { titolo: 'Curioso Elfo Lorenzo', secondi: 30, domande: [], indirizzo: '' };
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
    return { fase: 'lobby', indice: 0, aperta: false, scadenza: null, durata: null, svelati: false, risposte: [] };
  }

  function nuovoCodice() {
    const lettere = 'abcdefghjkmnpqrstuvwxyz23456789';
    let c = '';
    for (const n of crypto.getRandomValues(new Uint8Array(5))) c += lettere[n % lettere.length];
    return c;
  }

  function salva() {
    try {
      localStorage.setItem(MEMORIA, JSON.stringify({ quando: Date.now(), codice, giocatori: [...giocatori.values()], partita }));
    } catch (_) { /* memoria piena o disattivata: pazienza */ }
  }

  function ripristina() {
    try {
      const m = JSON.parse(localStorage.getItem(MEMORIA) || 'null');
      if (!m || Date.now() - m.quando > SCADENZA_MEMORIA) return false;
      codice = m.codice;
      giocatori = new Map(m.giocatori.map((g) => [g.id, g]));
      partita = { ...nuovaPartita(), ...m.partita };
      if (partita.fase === 'domanda' && partita.aperta) {
        const resto = partita.scadenza ? partita.scadenza - Date.now() : null;
        if (resto !== null && resto <= 0) chiudiDomanda(true);
        else if (resto !== null) timerDomanda = setTimeout(chiudiDomanda, resto + 250);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function connessioni(id) {
    let n = 0;
    for (const c of clienti) if (c.id === id) n++;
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

  function invia(c, m) {
    try { if (c.conn.open) c.conn.send(m); } catch (_) { /* connessione già chiusa */ }
  }

  function trasmetti() {
    for (const c of clienti) invia(c, { tipo: 'vista', v: vista(c.id) });
    salva();
    alCambio();
  }

  // ------------------------------------------------------------ svolgimento

  function apriDomanda(i) {
    clearTimeout(timerDomanda);
    clearTimeout(timerTutti);
    Object.assign(partita, { fase: 'domanda', indice: i, aperta: true, svelati: false });
    if (!partita.risposte[i]) partita.risposte[i] = {};
    const q = quiz.domande[i];
    const sec = q.secondi !== null ? q.secondi : quiz.secondi;
    if (sec > 0) {
      partita.durata = sec * 1000;
      partita.scadenza = Date.now() + sec * 1000;
      timerDomanda = setTimeout(chiudiDomanda, sec * 1000 + 250);
    } else {
      partita.durata = null;
      partita.scadenza = null;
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
    if (partita.fase !== 'domanda' || !partita.aperta) return;
    const r = partita.risposte[partita.indice] || {};
    const connessi = giocatoriConnessi();
    if (connessi.length && connessi.every((g) => r[g.id] !== undefined)) {
      timerTutti = setTimeout(chiudiDomanda, 1500); // piccolo margine per cambiare idea
    }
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
        for (const c of clienti) { c.id = null; invia(c, { tipo: 'vista', v: vista(null) }); }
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
        for (const c of clienti) if (c.id === dati.id) c.id = null;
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
    return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Messaggi in arrivo dai telefoni. Tutto ciò che arriva va considerato non affidabile.
  function ricevi(c, m) {
    if (!m || typeof m !== 'object') return;
    c.ultimo = Date.now();
    const esito = (dati) => invia(c, { tipo: 'esito', rid: m.rid, ...dati });

    if (m.tipo === 'ping') return invia(c, { tipo: 'pong' });

    if (m.tipo === 'ciao') {
      c.id = typeof m.id === 'string' && giocatori.has(m.id) ? m.id : null;
      clienti.add(c);
      controllaTutti();
      return trasmetti();
    }

    if (m.tipo === 'entra') {
      const base = pulisciNome(m.nome);
      if (!base) return esito({ ok: false, errore: 'Scrivi un nickname' });
      let g = typeof m.id === 'string' && giocatori.get(m.id);
      if (g) g.nome = nomeUnico(base, g.id);
      else {
        g = { id: nuovoId(), nome: nomeUnico(base) };
        giocatori.set(g.id, g);
      }
      c.id = g.id;
      clienti.add(c);
      esito({ ok: true, id: g.id, nome: g.nome });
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

  function congeda(c) {
    if (!clienti.delete(c)) return;
    try { c.conn.close(); } catch (_) {}
    controllaTutti();
    trasmetti();
  }

  // I telefoni mandano un "ping" ogni 4 secondi: chi tace da 15 secondi è considerato scollegato
  // (telefono bloccato, uscito dal Wi-Fi…). Quando torna, si ricollega da solo.
  setInterval(() => {
    const ora = Date.now();
    for (const c of [...clienti]) if (ora - (c.ultimo || 0) > 15000) congeda(c);
  }, 3000);

  // ------------------------------------------------------------ rete

  function opzioniPeer() {
    const o = { debug: 1 };
    if (SERVER) {
      const [host, porta] = SERVER.split(':');
      Object.assign(o, { host, port: Number(porta) || 443, path: '/', secure: !/^(localhost|127\.|192\.168\.|10\.)/.test(host) });
    }
    return o;
  }

  function apriStanza(tentativo = 0) {
    rete = 'collegamento';
    alCambio();
    peer = new Peer(PREFISSO + codice, opzioniPeer());
    peer.on('open', () => { rete = 'pronto'; alCambio(); });
    peer.on('connection', (conn) => {
      const c = { conn, id: null, ultimo: Date.now() };
      conn.on('data', (m) => ricevi(c, m));
      conn.on('close', () => congeda(c));
      conn.on('error', () => congeda(c));
    });
    peer.on('disconnected', () => {
      // persa la linea col "centralino": le partite in corso continuano, ma i nuovi telefoni non entrano
      rete = 'collegamento';
      alCambio();
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000);
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {
        // il codice è ancora "occupato" (es. pagina appena ricaricata): riprovo, poi ne scelgo un altro
        peer.destroy();
        if (tentativo >= 4) { codice = nuovoCodice(); salva(); }
        setTimeout(() => apriStanza(tentativo >= 4 ? 0 : tentativo + 1), 2500);
        return;
      }
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(e.type)) {
        rete = 'errore';
        alCambio();
        setTimeout(() => {
          if (peer.destroyed) apriStanza();
          else if (peer.disconnected) peer.reconnect();
        }, 4000);
      }
    });
  }

  function urlGioco() {
    let base = quiz.indirizzo || location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
    if (!base.endsWith('/')) base += '/';
    return `${base}gioca.html${SERVER ? '?server=' + encodeURIComponent(SERVER) : ''}#${codice}`;
  }

  function avvia(fn) {
    alCambio = fn;
    if (!ripristina() || !codice) codice = nuovoCodice();
    salva();
    if (typeof Peer === 'undefined') { rete = 'errore'; alCambio(); return; }
    apriStanza();
    trasmetti();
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
