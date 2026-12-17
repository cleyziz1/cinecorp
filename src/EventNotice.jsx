import React, { useEffect, useState } from "react";
export default function EventNotice({ items, replace, open, hidden }) {
  const [now, tick] = useState(Date.now);
  const pending = items
    .filter((v) => v.at && !v.notified)
    .sort((a, b) => a.at - b.at)[0];
  useEffect(() => {
    if (!pending || pending.at <= now) return;
    const refresh = () => tick(Date.now());
    const timer = setTimeout(
      refresh,
      Math.min(2147483647, Math.max(0, pending.at - Date.now())),
    );
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [pending?.at, now]);
  if (!pending || hidden || pending.at > now) return null;
  function dismiss() {
    replace(
      items.map((v) =>
        v === pending ? { ...v, notified: true, at: null, date: "" } : v,
      ),
    );
  }
  return (
    <aside className="liveNotice" aria-label="Lembrete de live">
      <strong role="status">Horário da live · {pending.title}</strong>
      <button
        onClick={() => {
          dismiss();
          open(pending.key);
        }}
      >
        Abrir live
      </button>
      <button onClick={dismiss}>Dispensar</button>
    </aside>
  );
}
