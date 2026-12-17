import React, { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { getPlan } from "./playbackPlan";
import { attachAudio } from "./portuguese";
import { mediaOrigin } from "./settings";

export default function HeroPreview({ movie, fading, onStart }) {
  const [sound, setSound] = useState(false);
  const [reduce, setReduce] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  if (reduce || navigator.connection?.saveData) return null;
  return (
    <Clip
      key={movie.id}
      id={movie.id}
      onStart={onStart}
      fading={fading}
      sound={sound}
      setSound={setSound}
    />
  );
}

function Clip({ id, onStart, fading, sound, setSound }) {
  const video = useRef(null);
  const [ready, show] = useState(false);
  const [failed, fail] = useState(false);
  const [track, setTrack] = useState("");
  useEffect(() => {
    if (failed) return;
    const el = video.current;
    let disposed = false;
    const timer = setTimeout(async () => {
      try {
        const plan = await getPlan(id);
        if (disposed || plan.converting || plan.drivePending) return;
        const url = mediaOrigin(location.origin) + "/api/play/" + id;
        if (plan.audio) setTrack(url + "/" + plan.audio);
        el.src = url + (plan.compat ? "/compat.mp4" : "");
      } catch {
        if (!disposed) fail(true);
      }
    }, 1500);
    return () => {
      disposed = true;
      clearTimeout(timer);
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [id, failed]);

  useEffect(() => {
    if (!ready || failed) return;
    const el = video.current;
    el.muted = !sound || !!track;
    if (!sound || !track) return;
    const stop = attachAudio(
      el,
      track,
      () => {},
      () => {
        el.muted = true;
        setTrack("");
      },
    );
    return () => {
      stop();
      el.muted = true;
    };
  }, [ready, sound, track, failed]);

  if (failed) return null;
  return (
    <>
      <video
        ref={video}
        muted
        playsInline
        aria-hidden="true"
        preload="metadata"
        className={"heroClip" + (ready && !fading ? " visible" : "")}
        onLoadedMetadata={({ currentTarget: el }) => {
          if (!Number.isFinite(el.duration)) return fail(true);
          el.currentTime = Math.min(120, el.duration * 0.12);
          el.play().catch(() => fail(true));
        }}
        onPlaying={() => {
          show(true);
          if (!fading) onStart(id);
        }}
        onPause={() => fail(true)}
        onEnded={() => fail(true)}
        onError={() => fail(true)}
        onTimeUpdate={({ currentTarget: el }) => {
          if (el.currentTime >= Math.min(120, el.duration * 0.12) + 12)
            fail(true);
        }}
      />
      {ready && (
        <button
          className="heroSound"
          aria-label={sound ? "Silenciar prévia" : "Ativar som da prévia"}
          onClick={() => setSound(!sound)}
        >
          {sound ? <Volume2 size={21} /> : <VolumeX size={21} />}
        </button>
      )}
    </>
  );
}
