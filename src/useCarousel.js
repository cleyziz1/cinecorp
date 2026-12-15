import { useState, useEffect, useRef } from "react";

const delay = 7000;
const reducedMotion = "(prefers-reduced-motion: reduce)";

export function useCarousel(count, enabled) {
  const heroRef = useRef(null);
  const [position, setPosition] = useState(0);
  const [paused, setPaused] = useState(() => matchMedia(reducedMotion).matches);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const index = position < count ? position : 0;
  const running = enabled && visible && !paused && !focused && count > 1;

  useEffect(() => {
    const preference = matchMedia(reducedMotion);
    const change = () => setPaused(preference.matches);
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);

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
    const timer = setTimeout(() => setPosition((index + 1) % count), delay);
    return () => clearTimeout(timer);
  }, [running, index, count]);

  return {
    heroRef,
    index,
    paused,
    setFocused,
    toggle: () => setPaused((value) => !value),
    goTo: (i) => setPosition((i + count) % count),
  };
}
