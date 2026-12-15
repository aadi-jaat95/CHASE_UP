const J = JSON.stringify;

export class Room {
  constructor() { this.c = new Map(); this.reset(); }
  reset() { this.ph = "menu"; this.st = { step: 1, cfg: {} }; this.dv = {}; this.host = -1; }
  bc(m, except) {
    const s = J(m);
    for (const [k, w] of this.c) if (k !== except) { try { w.send(s); } catch {} }
  }
  lobby() { this.bc({ t: "lobby", st: this.st, dv: this.dv, host: this.host }); }
  fetch(req) {
    const mode = new URL(req.url).searchParams.get("mode");
    const [cl, sv] = Object.values(new WebSocketPair());
    sv.accept();
    let slot = -1;
    const bad = (m) => { sv.send(J({ t: "err", m })); sv.close(); };
    sv.addEventListener("message", (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "ping") return;
      if (slot < 0) {
        if (m.t !== "join") return;
        if (mode === "create" ? this.c.size > 0 : this.c.size === 0) return bad(mode === "create" ? "Code taken, try again" : "Room not found");
        if (this.ph === "play") return bad("A match is running. Try again when it ends.");
        const s = [0, 1, 2, 3].find((i) => !this.c.has(i));
        if (s === undefined) return bad("Room is full (4 devices max)");
        slot = s; this.c.set(slot, sv);
        if (!this.c.has(this.host)) this.host = slot;
        sv.send(J({ t: "ok", slot }));
        return this.lobby();
      }
      if (m.t === "cfg" && slot === this.host) { this.st = { step: m.step, cfg: m.cfg }; this.lobby(); }
      else if (m.t === "me") {
        let o = 0; for (const [k, v] of Object.entries(this.dv)) if (+k !== slot) o += v.length;
        const n = Math.max(1, Math.min(3, 6 - o));
        this.dv[slot] = (Array.isArray(m.names) ? m.names : [""]).slice(0, n).map((x) => String(x).slice(0, 10));
        this.lobby();
      }
      else if (slot === this.host && (m.t === "start" || m.t === "ph")) {
        this.ph = m.t === "start" ? "play" : m.v;
        this.bc({ ...m, f: slot }, slot);
      }
      else if (["pos", "gs", "ptl", "orb", "boom", "fin"].includes(m.t)) this.bc({ ...m, f: slot }, slot);
    });
    sv.addEventListener("close", () => {
      if (slot < 0) return;
      this.c.delete(slot); delete this.dv[slot];
      if (!this.c.size) return this.reset();
      if (this.host === slot) this.host = Math.min(...this.c.keys());
      this.bc({ t: "left", slot }); this.lobby();
    });
    return new Response(null, { status: 101, webSocket: cl });
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/ws" && req.headers.get("Upgrade") === "websocket")
      {
      const room = (u.searchParams.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
      if (room.length !== 4) return new Response("Bad room code", { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(room), { locationHint: "apac" }).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};
