import { useState, useEffect, useRef, useMemo } from "react";
import { rotation } from "./rotation";

export function useCarousel(films, highlights, enabled) {
  const heroRef = useRef(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const [current, select] = useState(highlights[0]);
  const last = useRef({ order: [], key: "" });
  const pins = highlights.join(",");
  useEffect(() => {
    select(
      highlights.find((id) => films.some((m) => m.id === id)) || films[0]?.id,
    );
  }, [pins]);
  const order = useMemo(
    () =>
      rotation(
        films,
        highlights,
        last.current.key === pins ? last.current.order : [],
        current,
      ),
    [films, highlights, current],
  );
  useEffect(() => {
    last.current = { order, key: pins };
  }, [order]);
  const count = order.length;
  const index = Math.max(0, order.indexOf(current));
  const next = order[(index + 1) % count];
  const running = enabled && visible && !paused && !focused && count > 1;
  useEffect(() => {
    const el = heroRef.current;
    if (!enabled || !el) return;
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      setVisible(false);
      setFocused(false);
    };
  }, [enabled]);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => select(next), 7000);
    return () => clearTimeout(timer);
  }, [running, next]);
  return {
    heroRef,
    order,
    index,
    paused,
    setFocused,
    toggle: () => setPaused((value) => !value),
    goTo: (i) => select(order[(i + count) % count]),
  };
}
