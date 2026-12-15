// Anime4K v3.2 CNN x2 S, bloc97, MIT. Arquivo original com pesos e licença.
// https://github.com/bloc97/Anime4K/tree/7684e9586f8dcc738af08a1cdceb024cc184f426/glsl/Upscale
import model from "./Anime4K_Upscale_CNN_x2_S.glsl?raw";

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

// Cada camada lê a textura anterior. Só a última inverte o eixo Y
// para apresentar a imagem. Os mapas intermediários têm valores negativos.
function program(gl, layer, final, resources) {
  const fragment = `#version 300 es
 precision highp float;
 in vec2 uv;
 out vec4 color;
 uniform sampler2D source;
 uniform sampler2D features;
 uniform vec2 stepSize;
 #define MAIN_pos vec2(uv.x,1.-uv.y)
 #define MAIN_tex(p) texture(source,p)
 #define MAIN_texOff(d) texture(source,uv+stepSize*(d))
 #define conv2d_tf_texOff(d) texture(features,uv+stepSize*(d))
 #define conv2d_1_tf_texOff(d) conv2d_tf_texOff(d)
 #define conv2d_2_tf_texOff(d) conv2d_tf_texOff(d)
 #define conv2d_last_tf_pos MAIN_pos
 #define conv2d_last_tf_size (vec2(1.)/stepSize)
 #define conv2d_last_tf_pt stepSize
 #define conv2d_last_tf_tex(p) texture(features,p)
 ${layer}
 void main(){color=hook();${final ? "color.a=1.;" : ""}}
 `;
  const p = gl.createProgram();
  resources.push(() => gl.deleteProgram(p));
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("Anime4K shader");
  gl.useProgram(p);
  gl.uniform1i(gl.getUniformLocation(p, "source"), 0);
  gl.uniform1i(gl.getUniformLocation(p, "features"), 1);
  gl.uniform2f(
    gl.getUniformLocation(p, "stepSize"),
    2 / gl.canvas.width,
    2 / gl.canvas.height,
  );
  return p;
}
export function neuralRenderer(canvas, video) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
  });
  if (!gl?.getExtension("EXT_color_buffer_float")) throw Error("WebGL 2 float");
  const w = canvas.width / 2,
    h = canvas.height / 2;
  const resources = [];
  const close = () => {
    for (const release of resources.splice(0)) release();
  };
  function texture(filter) {
    const tex = gl.createTexture();
    resources.push(() => gl.deleteTexture(tex));
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    for (const kind of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, kind, filter);
    return tex;
  }
  try {
    const layers = model
      .split("//!DESC")
      .slice(1)
      .map((part, i) =>
        program(gl, part.slice(part.indexOf("\n")), i === 4, resources),
      );
    const buffers = [0, 1].map(() => {
      const tex = texture(gl.NEAREST);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      const fbo = gl.createFramebuffer();
      resources.push(() => gl.deleteFramebuffer(fbo));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0,
      );
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error("Anime4K framebuffer");
      return { tex, fbo };
    });
    // Amostragem inicial em meia resolução, seguida pela reconstrução neural 2×.
    const input = texture(gl.LINEAR);
    let first = true;
    return {
      close,
      draw() {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, input);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          video,
        );
        gl.activeTexture(gl.TEXTURE1);
        for (let i = 0; i < layers.length; i++) {
          const final = i === layers.length - 1;
          gl.bindFramebuffer(gl.FRAMEBUFFER, final ? null : buffers[i % 2].fbo);
          gl.bindTexture(gl.TEXTURE_2D, buffers[1 - (i % 2)].tex);
          gl.viewport(
            0,
            0,
            final ? canvas.width : w,
            final ? canvas.height : h,
          );
          gl.useProgram(layers[i]);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        if (first && gl.getError() !== gl.NO_ERROR)
          throw Error("Anime4K frame");
        first = false;
      },
    };
  } catch (err) {
    close();
    throw err;
  }
}
