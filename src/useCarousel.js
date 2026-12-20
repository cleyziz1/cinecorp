import { useState, useEffect, useRef, useMemo } from "react";
import { rotation } from "./rotation";

export function useCarousel(films, highlights, enabled) {
  const heroRef = useRef(null);
  const [fading, setFading] = useState(false);
  // A primeira imagem em movimento ganha um ciclo inteiro mesmo com uma busca lenta.
  const [playingId, setPlayingId] = useState(null);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const [current, select] = useState(highlights[0]);
  const last = useRef({ order: [], key: "" });
  const manualSwap = useRef(null);
  useEffect(() => () => clearTimeout(manualSwap.current), []);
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
  const running = enabled && visible && !focused && count > 1;
  useEffect(() => {
    const el = heroRef.current;
    if (!enabled || !el) return;
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting && entry.intersectionRatio >= 0.25;
        update();
      },
      { threshold: 0.25 },
    );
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
    let cancelled = false,
      swap;
    const timer = setTimeout(async () => {
      const image = Array.from(
        heroRef.current?.querySelectorAll(".back") || [],
      ).find((el) => el.dataset.film === next);
      if (image)
        await Promise.race([
          image.decode().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 2500)),
        ]);
      if (cancelled) return;
      setFading(true);
      swap = setTimeout(() => {
        select(next);
        setFading(false);
      }, 350);
    }, 8000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(swap);
      setFading(false);
    };
  }, [running, next, playingId === current]);
  const goTo = (id) => {
    if (!order.includes(id) || id === current) return;
    clearTimeout(manualSwap.current);
    setFading(true);
    manualSwap.current = setTimeout(() => {
      select(id);
      setFading(false);
    }, 180);
  };
  return {
    heroRef,
    order,
    index,
    fading,
    running,
    active: enabled && visible,
    goTo,
    setPlayingId,
    setFocused,
  };
}
