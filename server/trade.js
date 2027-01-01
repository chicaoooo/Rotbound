// Troca entre dois jogadores. O que se põe na janela sai logo do inventário e fica guardado na troca
// (por isso nunca se duplica); só muda de mãos quando os dois confirmam a mesma oferta.
export const TRADE_SLOTS = 8;
const DIST = 3.5, LOCK_MS = 1200, ASK_MS = 20000;

export class Trades {
  constructor(game) { this.game = game; this.asks = new Map(); } // asks: id de quem pede → { to, at }
  offer(p) { return p.trade ? p.trade.side[p.id].offer : null; }
  slotRef(p, i) { const o = this.offer(p); return o && i >= 0 && i < o.length ? { arr: o, i, trade: true } : null; }
  other(t, p) { return t.a === p ? t.b : t.a; }
  handle(p, m) {
    if (m.a === 'ask') return p.trade ? null : this.ask(p);
    if (m.a === 'cancel') return this.cancel(p, `${p.name} cancelou a troca.`);
    if (m.a === 'ok') return this.confirm(p, !!m.on, m.v);
  }
  ask(p) {
    const g = this.game; if (p.dead || p.downed) return;
    let best = null, bd = DIST;
    for (const q of g.players.values()) if (q !== p && !q.dead && !q.downed) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    if (!best) return g.notice(p, 'Nenhum companheiro perto para trocar');
    if (best.trade) return g.notice(p, `${best.name} já está a trocar`);
    const back = this.asks.get(best.id);
    if (back && back.to === p.id && Date.now() - back.at < ASK_MS) { this.asks.delete(best.id); this.asks.delete(p.id); return this.open(best, p); }
    const mine = this.asks.get(p.id); if (mine && mine.to === best.id && Date.now() - mine.at < 3000) return;
    this.asks.set(p.id, { to: best.id, at: Date.now() });
    g.notice(best, `${p.name} quer trocar contigo: carrega em T para aceitar`, 'good');
    g.toast(p, `Pedido de troca enviado a ${best.name}`);
  }
  open(a, b) {
    for (const p of [a, b]) if (p.openChest) { p.openChest = null; p.send({ t: 'chestClose' }); }
    const t = { a, b, v: 1, at: 0, side: { [a.id]: { offer: new Array(TRADE_SLOTS).fill(null), ok: false }, [b.id]: { offer: new Array(TRADE_SLOTS).fill(null), ok: false } } };
    a.trade = b.trade = t; this.sync(t);
  }
  sync(t) {
    for (const p of [t.a, t.b]) { const o = this.other(t, p); p.send({ t: 'trade', with: o.name, c: o.color, v: t.v, mine: t.side[p.id].offer, theirs: t.side[o.id].offer, ok: t.side[p.id].ok, ok2: t.side[o.id].ok }); }
  }
  // qualquer alteração anula as confirmações
  changed(p) { const t = p.trade; if (!t) return; t.v++; t.at = Date.now(); t.side[t.a.id].ok = t.side[t.b.id].ok = false; p.invDirty = true; this.sync(t); }
  confirm(p, on, v) {
    const t = p.trade; if (!t) return;
    // só conta se viu a oferta atual e ela não mudou no último segundo (evita trocas à pressa)
    if (on && (v !== t.v || Date.now() - t.at < LOCK_MS)) return this.game.toast(p, 'A oferta acabou de mudar: confirma outra vez');
    t.side[p.id].ok = on;
    if (!(t.side[t.a.id].ok && t.side[t.b.id].ok)) return this.sync(t);
    const g = this.game, A = t.side[t.a.id].offer, B = t.side[t.b.id].offer, any = [...A, ...B].some(Boolean);
    this.end(t, null);
    for (const it of B) if (it) g.addItemObj(t.a, it);
    for (const it of A) if (it) g.addItemObj(t.b, it);
    for (const q of [t.a, t.b]) { q.invDirty = true; g.toast(q, 'Troca feita!'); q.send({ t: 'fx', l: [{ k: 'snd', s: 'trade' }] }); }
    if (any) g.ev('trade');
  }
  end(t, reason) { t.a.trade = t.b.trade = null; for (const q of [t.a, t.b]) { q.send({ t: 'tradeClose' }); if (reason) this.game.toast(q, reason); } }
  cancel(p, reason) {
    const t = p.trade; if (!t) return;
    this.end(t, reason);
    for (const q of [t.a, t.b]) { for (const it of t.side[q.id].offer) if (it) this.game.addItemObj(q, it); q.invDirty = true; }
  }
  update() {
    for (const p of this.game.players.values()) {
      const t = p.trade; if (!t || t.a !== p) continue;
      if (t.a.downed || t.b.downed || Math.hypot(t.a.x - t.b.x, t.a.y - t.b.y) > DIST + 1) this.cancel(p, 'Troca cancelada: estão longe um do outro.');
    }
  }
}
