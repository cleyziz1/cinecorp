// Estado efêmero da sessão, mantido nos participantes conectados.
export function filmSession(peers, read, write, promote) {
  const snapshot = () => {
    const votes = new Map(),
      scores = [],
      queue = [];
    let ready = 0,
      until = 0;
    for (const peer of peers) {
      const s = read(peer) || {};
      if (s.vote) votes.set(s.vote, (votes.get(s.vote) || 0) + 1);
      if (s.score) scores.push(s.score);
      if (s.ready) ready++;
      if (s.suggestion && !queue.includes(s.suggestion))
        queue.push(s.suggestion);
      if (peer === peers[0] && s.until > Date.now()) until = s.until;
    }
    return {
      members: peers.map((p, i) => {
        const s = read(p) || {};
        return {
          id: s.memberId,
          name: s.name || "Convidado " + (i + 1),
          avatar: s.avatar ?? i % 9,
          ready: !!s.ready,
          loading: !!s.loading,
          reaction: s.reactionUntil > Date.now() ? s.reaction : "",
          reactionUntil: s.reactionUntil || 0,
        };
      }),
      startAt:
        peers.length && read(peers[0])?.startAt > Date.now()
          ? read(peers[0]).startAt
          : 0,
      shared: !!(peers.length && read(peers[0])?.shared),
      nextRoom: peers.length ? read(peers[0])?.nextRoom : undefined,
      publicKey: peers.length ? read(peers[0])?.listing : undefined,
      public: !!(peers.length && read(peers[0])?.listing),
      locked: peers.length > 0 && !!read(peers[0])?.locked,
      votes: [...votes].sort((a, b) => b[1] - a[1]),
      queue,
      scores,
      ready,
      until,
    };
  };
  function update(peer, action, now = Date.now()) {
    if (!peers.includes(peer) || !action || typeof action !== "object")
      return false;
    const { kind, value } = action;
    const s = { ...read(peer) };
    if (kind === "loading") {
      if (
        typeof value !== "boolean" ||
        s.loading === value ||
        (s.lastLoad && now - s.lastLoad < 500)
      )
        return false;
      s.lastLoad = now;
    } else if (s.sent && now - s.sent < 250) return false;
    if (
      peer === peers[0] &&
      ["transfer", "remove"].includes(kind) &&
      typeof value === "string"
    ) {
      const target = peers.slice(1).find((x) => read(x)?.memberId === value);
      if (!target) return false;
      if (kind === "remove") {
        target.close(4001, "Saída da sala");
        return true;
      }
      if (!promote) return false;
      write(target, {
        ...read(target),
        clock: s.clock,
        gate: s.gate,
        nextRoom: s.nextRoom,
        listing: s.listing,
        locked: !!s.locked,
        shared: !!s.shared,
        until: s.until || 0,
      });
      write(peer, {
        ...s,
        clock: null,
        gate: null,
        listing: null,
        locked: false,
        shared: false,
        until: 0,
        sent: now,
      });
      promote(target);
      return true;
    }
    if (
      peer === peers[0] &&
      kind === "next" &&
      typeof value === "string" &&
      snapshot().queue.includes(value)
    ) {
      write(peer, { ...s, sent: now });
      const nextRoom = s.nextRoom;
      for (const p of peers)
        p.send(
          JSON.stringify({
            host: p === peers[0],
            count: peers.length,
            next: value,
            nextRoom,
          }),
        );
      return true;
    }
    if (
      peer === peers[0] &&
      kind === "countdown" &&
      typeof value === "boolean"
    ) {
      s.startAt = value ? now + 5000 : 0;
      s.until = 0;
    } else if (
      peer === peers[0] &&
      kind === "shared" &&
      typeof value === "boolean"
    )
      s.shared = value;
    else if (
      kind === "profile" &&
      typeof value?.name === "string" &&
      value.name.trim().length > 0 &&
      value.name.length <= 40 &&
      Number.isInteger(value.avatar) &&
      value.avatar >= 0 &&
      value.avatar < 9
    ) {
      s.name = value.name
        .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim();
      s.avatar = value.avatar;
    } else if (
      kind === "lock" &&
      peer === peers[0] &&
      typeof value === "boolean"
    ) {
      s.locked = value;
      if (value) s.listing = null;
    } else if (
      kind === "public" &&
      peer === peers[0] &&
      typeof value === "boolean" &&
      !s.locked
    ) {
      // A fila precisa de um convite comum sem revelar a chave privada atual.
      if (value && !s.nextRoom) {
        s.nextRoom = crypto.randomUUID();
        for (const guest of peers.slice(1))
          write(guest, { ...read(guest), nextRoom: s.nextRoom });
      }
      s.listing = value ? s.listing || "public-" + crypto.randomUUID() : null;
    } else if (kind === "loading" && typeof value === "boolean")
      s.loading = value;
    else if (
      kind === "reaction" &&
      ["😂", "❤️", "😱", "👏", "🔥"].includes(value)
    ) {
      s.reaction = value;
      s.reactionUntil = now + 3500;
    } else if (
      ["vote", "suggestion"].includes(kind) &&
      typeof value === "string" &&
      /^[a-f0-9]{12}$/.test(value)
    )
      s[kind] = value;
    else if (
      kind === "score" &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= 5
    )
      s.score = value;
    else if (kind === "ready" && typeof value === "boolean") s.ready = value;
    else if (
      kind === "break" &&
      peer === peers[0] &&
      [0, 5, 10].includes(value)
    ) {
      s.until = now + value * 60000;
      s.startAt = 0;
    } else return false;
    write(peer, {
      ...s,
      memberId: s.memberId || crypto.randomUUID(),
      sent: kind === "loading" ? s.sent : now,
    });
    const session = snapshot();
    // Clientes antigos só distinguem avisos de presença e o relógio.
    for (const p of peers)
      p.send(
        JSON.stringify({
          host: p === peers[0],
          count: peers.length,
          session,
          activity: true,
        }),
      );
    return true;
  }

  // A geração muda a cada play. Confirmações antigas não liberam outra cena.
  const send = (p, data) => p.send(JSON.stringify(data));
  function roster(joined, now = Date.now()) {
    if (!peers.length) return;
    const leader = read(peers[0]);
    const gate = leader.gate;
    if (!gate) {
      if (joined && leader.clock) {
        const { time, paused, at, transit } = leader.clock;
        send(joined, {
          time: time + (paused ? 0 : Math.max(0, now - at) / 1000),
          paused,
          transit,
        });
      }
      return;
    }
    const ready = peers.filter((p) => read(p).bufferedFor === gate.id).length;
    const complete = ready === peers.length;
    if (complete) {
      write(peers[0], {
        ...leader,
        gate: null,
        clock: { time: gate.time, paused: false, at: now + 500 },
      });
    }
    for (const p of peers)
      send(p, {
        prepare: gate.id,
        time: gate.time,
        ready,
        total: peers.length,
        lead: complete ? 500 : 0,
      });
  }
  function playback(peer, packet, now = Date.now()) {
    if (!peers.includes(peer)) return;
    const leader = read(peers[0]);
    const { gate } = leader;
    if (packet.bufferedFor) {
      if (
        !gate ||
        packet.bufferedFor !== gate.id ||
        typeof packet.ready !== "boolean"
      )
        return;
      const state = read(peer);
      if ((state.bufferedFor === gate.id) === packet.ready) return;
      write(peer, { ...state, bufferedFor: packet.ready ? gate.id : null });
      roster(null, now);
      return;
    }
    if (peer !== peers[0] && !leader.shared) return;
    if (packet.cancelStart && gate) {
      write(peers[0], { ...leader, gate: null });
      for (const p of peers)
        send(p, { cancelStart: true, time: gate.time, paused: true });
      return;
    }
    const { time, paused } = packet;
    if (gate || !Number.isFinite(time) || time < 0 || time >= 86400) return;
    if (packet.prepare === true) {
      write(peers[0], {
        ...leader,
        gate: { id: crypto.randomUUID(), time },
        clock: { time, paused: true, at: now },
      });
      roster(null, now);
      return;
    }
    if (typeof paused !== "boolean") return;
    const clock = { time, paused, ...filmTransit(packet) };
    write(peers[0], { ...leader, clock: { ...clock, at: now } });
    for (const p of peers) if (p !== peer) send(p, clock);
  }
  return { snapshot, update, roster, playback };
}

// A amostra de trânsito nunca autoriza controle da sala.
export function filmTransit(message) {
  return Number.isFinite(message.transit) &&
    message.transit >= 0 &&
    message.transit <= 0.5
    ? { transit: message.transit }
    : {};
}
