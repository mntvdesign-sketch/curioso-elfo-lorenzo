'use strict';
// Il Curioso Elfo Lorenzo — comunicazione tra schermo grande e telefoni.
//
// Schermo e telefoni non si collegano direttamente: si scambiano messaggi attraverso un
// "postino" pubblico e gratuito (un server MQTT raggiungibile via WebSocket sicuro, come una chat).
// Funziona su qualsiasi rete: Wi-Fi di casa, 4G/5G, reti diverse tra loro.
// I messaggi sono CIFRATI (AES-GCM) con una chiave casuale che sta solo nel QR code:
// il postino e chiunque altro vedono solo dati illeggibili.

const Rete = (() => {
  // Postini pubblici, in ordine di preferenza: se il primo non risponde, si prova il successivo.
  const POSTINI = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
  ];
  const BASE = 'curiosoelfo/v2/';
  const POSTINO_PROPRIO = new URLSearchParams(location.search).get('broker'); // per test o per un server proprio

  const urlPostino = (i) => POSTINO_PROPRIO || POSTINI[i] || POSTINI[0];

  const b64 = {
    da(bytes) {
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    a(testo) {
      const s = atob(testo.replace(/-/g, '+').replace(/_/g, '/'));
      return Uint8Array.from(s, (c) => c.charCodeAt(0));
    },
  };

  const casuale = (n) => crypto.getRandomValues(new Uint8Array(n));
  const esadecimale = (n) => [...casuale(n)].map((b) => b.toString(16).padStart(2, '0')).join('');

  const importaChiave = (testo) => crypto.subtle.importKey('raw', b64.a(testo), 'AES-GCM', false, ['encrypt', 'decrypt']);

  async function cifra(chiave, oggetto) {
    const iv = casuale(12);
    const dati = new TextEncoder().encode(JSON.stringify(oggetto));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chiave, dati));
    const out = new Uint8Array(12 + c.length);
    out.set(iv);
    out.set(c, 12);
    return out;
  }

  async function decifra(chiave, bytes) {
    try {
      const b = new Uint8Array(bytes);
      const chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, chiave, b.slice(12));
      return JSON.parse(new TextDecoder().decode(chiaro));
    } catch (_) {
      return null; // messaggio non nostro o rovinato: si ignora
    }
  }

  // Collegamento a un postino. I messaggi in arrivo vengono decifrati e consegnati in ordine.
  // eventi: { collegato(), scollegato(), messaggio(argomento, oggetto), fallito() }
  function collega({ url, chiave, iscrizioni, eventi, riprova = true }) {
    const client = mqtt.connect(url, {
      clientId: 'ce_' + esadecimale(8),
      keepalive: 20,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: riprova ? 2500 : 0,
      protocolVersion: 4,
    });
    let coda = Promise.resolve();
    let maiCollegato = true;
    client.on('connect', () => {
      maiCollegato = false;
      client.options.reconnectPeriod = 2500; // da qui in poi si ricollega da solo
      client.subscribe(iscrizioni, { qos: 0 }, () => eventi.collegato && eventi.collegato());
    });
    client.on('message', (argomento, bytes) => {
      coda = coda.then(() => decifra(chiave, bytes)).then((m) => { if (m) eventi.messaggio(argomento, m); });
    });
    let finito = false;
    const giu = () => {
      if (finito) return;
      if (maiCollegato && !riprova) { finito = true; client.end(true); eventi.fallito && eventi.fallito(); }
      else eventi.scollegato && eventi.scollegato();
    };
    client.on('close', giu);
    client.on('error', () => {});
    return {
      client,
      async invia(argomento, oggetto) {
        if (!client.connected) return false;
        client.publish(argomento, await cifra(chiave, oggetto), { qos: 0 });
        return true;
      },
      get collegato() { return client.connected; },
      chiudi() { finito = true; client.end(true); },
    };
  }

  return { POSTINI, BASE, POSTINO_PROPRIO, urlPostino, b64, casuale, esadecimale, importaChiave, collega };
})();
