import { neuralRenderer } from "./movieAI";
// Realça variações de luminância sem aumentar a saturação. Limita halos
// nos contornos fortes e evita amplificar o ruído em áreas quase uniformes.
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
 float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
 void main(){
   vec3 rgb=texture2D(frame,uv).rgb;
   float y=luma(rgb);
   vec2 x=vec2(pixel.x,0.), z=vec2(0.,pixel.y);
   float a=luma(texture2D(frame,uv-x).rgb);
   float b=luma(texture2D(frame,uv+x).rgb);
   float c=luma(texture2D(frame,uv-z).rgb);
   float d=luma(texture2D(frame,uv+z).rgb);
   float lo=min(min(a,b),min(c,d)), hi=max(max(a,b),max(c,d));
   float delta=y-.25*(a+b+c+d);
   float gain=amount*smoothstep(.015,.09,max(y,hi)-min(y,lo));
   float lift=clamp(delta*gain*1.6,-.065,.065);
   lift=clamp(lift,min(lo-y,0.)-.022,max(hi-y,0.)+.022);
   gl_FragColor=vec4(rgb+lift,1.);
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
  gl.uniform1f(gl.getUniformLocation(program, "amount"), strength);
  gl.viewport(0, 0, canvas.width, canvas.height);
  let first = true;
  return {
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
  return close;
}
