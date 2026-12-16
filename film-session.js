// Sinais efêmeros de filmes, sem acesso ao relógio ou ao banco de contas.
export function filmSession(peers, read, write) {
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
    if (s.sent && now - s.sent < 250) return false;
    if (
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
    )
      s.until = now + value * 60000;
    else return false;
    write(peer, { ...s, sent: now });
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
  return { snapshot, update };
}
