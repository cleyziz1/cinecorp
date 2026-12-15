// Compartilha somente o elemento do player. Nunca envia a aba inteira.
export async function capturePlayer(element) {
  if (!navigator.mediaDevices?.getDisplayMedia || !window.RestrictionTarget)
    throw Error(
      "Para criar a sala, use Chrome ou Edge atualizado no computador.",
    );
  const stream = await navigator.mediaDevices.getDisplayMedia({
    preferCurrentTab: true,
    video: { displaySurface: "browser", frameRate: 30 },
    audio: true,
    surfaceSwitching: "exclude",
    systemAudio: "exclude",
    monitorTypeSurfaces: "exclude",
  });
  try {
    const [track] = stream.getVideoTracks();
    if (!stream.getAudioTracks().length)
      throw Error(
        "Selecione esta aba e marque a opção de compartilhar o áudio.",
      );
    if (!track.restrictTo || track.getSettings().displaySurface !== "browser")
      throw Error("Escolha a aba atual do CineCorp.");
    await track.restrictTo(await RestrictionTarget.fromElement(element));
    return stream;
  } catch (e) {
    stopCapture(stream);
    throw e;
  }
}
export function stopCapture(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function animePeer(send, stream, video, status) {
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  });
  const incoming = new MediaStream();
  const failed = () =>
    status("Falha na conexão direta. Tente outra rede ou entre novamente.");
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "connected") status("Em dupla · ao vivo");
    if (pc.connectionState === "failed") failed();
    if (pc.connectionState === "disconnected") status("Conexão interrompida…");
  };
  pc.onicecandidate = ({ candidate }) => {
    if (candidate)
      send({
        type: "ice",
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
      });
  };
  if (stream) {
    for (const track of stream.getTracks())
      pc.addTransceiver(track, { direction: "sendonly", streams: [stream] });
  } else {
    pc.ontrack = (e) => {
      incoming.addTrack(e.track);
      if (video.srcObject !== incoming) video.srcObject = incoming;
      video.play().catch(() => status("Toque em reproduzir para acompanhar."));
    };
  }
  const describe = async () => {
    await pc.setLocalDescription();
    send(pc.localDescription.toJSON());
  };
  let queue = stream ? describe().catch(failed) : Promise.resolve();
  return {
    receive(m) {
      queue = queue
        .then(async () => {
          if (pc.signalingState === "closed") return;
          if (m.type === "ice")
            await pc.addIceCandidate({
              candidate: m.candidate,
              sdpMid: m.sdpMid,
            });
          else if (m.type === (stream ? "answer" : "offer")) {
            await pc.setRemoteDescription(m);
            if (!stream) await describe();
          }
        })
        .catch(failed);
    },
    close() {
      pc.close();
      if (video) video.srcObject = null;
    },
  };
}
