import { neuralRenderer } from "./movieAI";
// AMD FidelityFX CAS (Contrast Adaptive Sharpening) adaptado para WebGL 1.
// Realça detalhes reais e micro-contraste respeitando as bordas locais,
// sem criar halos fortes nem amplificar ruído em áreas uniformes.
const vertex = `
 attribute vec2 pos;
 varying vec2 uv;
 void main(){
   gl_Position=vec4(pos,0.,1.);
   uv=vec2(.5,.5)+pos*vec2(.5,-.5);
 }`;
const fragment = `
 precision mediump float;
 uniform sampler2D frame;
 uniform vec2 pixel;
 uniform float amount;
 varying vec2 uv;
 void main(){
   vec3 e=texture2D(frame,uv).rgb;
   if(amount<=.001){gl_FragColor=vec4(e,1.);return;}
   vec2 x=vec2(pixel.x,0.), z=vec2(0.,pixel.y);
   vec3 b=texture2D(frame,uv-z).rgb;
   vec3 d=texture2D(frame,uv-x).rgb;
   vec3 f=texture2D(frame,uv+x).rgb;
   vec3 h=texture2D(frame,uv+z).rgb;
   vec3 a=texture2D(frame,uv-x-z).rgb;
   vec3 c=texture2D(frame,uv+x-z).rgb;
   vec3 g=texture2D(frame,uv-x+z).rgb;
   vec3 i=texture2D(frame,uv+x+z).rgb;
   vec3 mnRGB=min(min(min(d,e),min(f,b)),h);
   vec3 mnRGB2=min(min(min(mnRGB,a),min(g,c)),i);
   mnRGB+=mnRGB2;
   vec3 mxRGB=max(max(max(d,e),max(f,b)),h);
   vec3 mxRGB2=max(max(max(mxRGB,a),max(g,c)),i);
   mxRGB+=mxRGB2;
   vec3 ampRGB=clamp(min(mnRGB,2.-mxRGB)/max(mxRGB,vec3(.0001)),0.,1.);
   ampRGB=sqrt(ampRGB);
   float peak=-1./mix(8.0,3.8,clamp(amount,0.,1.5));
   vec3 wRGB=ampRGB*peak;
   vec3 rcpWeight=1./(1.+4.*wRGB);
   vec3 outRGB=((b+d+f+h)*wRGB+e)*rcpWeight;
   // Evita ultrapassar o contraste local extremo em cenas escuras.
   vec3 lo=mnRGB*.5, hi=mxRGB*.5;
   gl_FragColor=vec4(clamp(outRGB,lo-.04,hi+.04),1.);
 }`;

function sharpen(canvas, video, strength) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) throw Error("WebGL");
  if (
    Math.max(video.videoWidth, video.videoHeight) >
    gl.getParameter(gl.MAX_TEXTURE_SIZE)
  )
    throw Error("Texture size");
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Shader");
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const position = gl.getAttribLocation(program, "pos");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.uniform2f(
    gl.getUniformLocation(program, "pixel"),
    1 / video.videoWidth,
    1 / video.videoHeight,
  );
  const amountLoc = gl.getUniformLocation(program, "amount");
  gl.uniform1f(amountLoc, strength);
  gl.viewport(0, 0, canvas.width, canvas.height);
  let first = true;
  return {
    setStrength(value) {
      gl.useProgram(program);
      gl.uniform1f(amountLoc, value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    draw() {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        video,
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (first && gl.getError() !== gl.NO_ERROR) throw Error("Video texture");
      first = false;
    },
    close() {
      gl.deleteBuffer(buffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

export function renderMovie(video, canvas, plan, unavailable) {
  let renderer,
    frame,
    closed = false,
    last = -1;
  const native = !!video.requestVideoFrameCallback;
  const close = () => {
    if (closed) return;
    closed = true;
    canvas.hidden = true;
    canvas.removeEventListener("webglcontextlost", fallback);
    video.removeEventListener("emptied", hide);
    if (frame !== undefined) {
      if (native) video.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
    }
    renderer?.close();
  };
  function hide() {
    canvas.hidden = true;
  }
  function fallback() {
    close();
    unavailable();
  }
  let sample = null,
    shown = 0,
    dropped = 0;
  function draw(now, meta) {
    if (
      plan.ai &&
      meta &&
      !video.paused &&
      !video.seeking &&
      !document.hidden
    ) {
      if (sample === null) {
        sample = meta.presentedFrames;
        dropped = video.getVideoPlaybackQuality?.().droppedVideoFrames || 0;
      } else if (++shown >= 60) {
        const lost = video.getVideoPlaybackQuality?.().droppedVideoFrames || 0;
        if (
          meta.presentedFrames - sample > shown * 1.25 ||
          lost - dropped > shown * 0.2
        )
          return fallback();
        dropped = lost;
        sample = meta.presentedFrames;
        shown = 0;
      }
    } else {
      sample = null;
      shown = 0;
    }
    if (closed) return;
    if (video.readyState >= 2 && (native || last !== video.currentTime)) {
      try {
        renderer.draw();
        canvas.hidden = false;
        last = video.currentTime;
      } catch {
        return fallback();
      }
    }
    frame = native
      ? video.requestVideoFrameCallback(draw)
      : requestAnimationFrame(draw);
  }
  try {
    canvas.width = plan.width;
    canvas.height = plan.height;
    if (plan.ai || plan.strength) {
      canvas.addEventListener("webglcontextlost", fallback);
      renderer = plan.ai
        ? neuralRenderer(canvas, video)
        : sharpen(canvas, video, plan.strength);
    } else {
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.imageSmoothingQuality = "high";
      renderer = {
        draw: () => ctx.drawImage(video, 0, 0, plan.width, plan.height),
        close() {},
      };
    }
    video.addEventListener("emptied", hide);
    draw();
  } catch {
    fallback();
  }
  close.setStrength = (value) => {
    if (!closed && renderer?.setStrength) renderer.setStrength(value);
  };
  return close;
}
