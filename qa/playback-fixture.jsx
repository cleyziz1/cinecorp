import React from "react";
import { createRoot } from "react-dom/client";
import Player from "../src/Player.jsx";

const episodes = ["aaaaaaaaaaaa", "bbbbbbbbbbbb"].map((id, i) => ({
  id,
  title: "Teste " + i,
  episode: i + 1,
  isAnime: true,
}));
const noop = () => {};
createRoot(document.getElementById("root")).render(
  <Player
    preferences={{ volume: 80, speed: 1, quality: 0 }}
    movie={episodes[0]}
    episodes={episodes}
    room="00000000-0000-4000-8000-000000000000"
    options={{ private: true }}
    extras={{}}
    films={episodes}
    start={0}
    patch={noop}
    close={noop}
    playbackSignal={noop}
    switchFilm={(id, key) => {
      window.destination = { id, key };
    }}
  />,
);
