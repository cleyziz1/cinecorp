"""Verifica o áudio selecionado em memória, sem guardar falas ou conteúdo."""
import json
import re
import subprocess
import sys
import os

import numpy as np
from faster_whisper import WhisperModel

# O processo não usa as credenciais do workflow.
for name in list(os.environ):
    if name.startswith(("ACTIONS_", "GITHUB_")):
        del os.environ[name]

movie, asset, track = sys.argv[1:]
if not re.fullmatch("[a-f0-9]{12}", movie) or asset not in ("", "/audio-pt.m4a", "/compat.mp4"):
    raise ValueError("Origem inválida")
if not track.isdecimal():
    raise ValueError("Faixa inválida")
url = "https://cinecorp.cz-santosf.workers.dev/api/play/" + movie + asset
options = ["-v","error","-protocol_whitelist","https,tls,tcp","-format_whitelist",
           "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi","-rw_timeout","20000000"]
def run(args):
    return subprocess.check_output(args, timeout=70, stderr=subprocess.PIPE)

duration = float(run(["ffprobe", *options, "-show_entries","format=duration",
                      "-of","default=nw=1:nk=1",url]))
model = None
signal = False
for ratio in (.31,.57,.78,.16,.41,.65,.50,.09):
    raw = run(["ffmpeg","-nostdin",*options,"-ss",str(round(duration*ratio,2)),
               "-i",url,"-map","0:a:"+track,"-t","27","-vn","-ac","1","-ar","16000",
               "-f","s16le","pipe:1"])
    x = np.frombuffer(raw,dtype=np.int16).astype(np.float32)/32768
    if not len(x):
        raise RuntimeError("Amostra incompleta")
    if np.max(np.abs(x)) < .001:
        continue
    signal = True
    if model is None:
        model = WhisperModel("base",device="cpu",compute_type="int8",cpu_threads=3)
    _, info = model.transcribe(x,beam_size=1)
    if info.language == "pt" and info.language_probability >= .80:
        print("pt")
        break
else:
    print("review" if signal else "silent")
