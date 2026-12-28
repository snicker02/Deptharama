/* gl.js — the few WebGL 2 helpers that photo.js needs. MIT, Brad Stefanov */
export const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\n';

export function bench(gl) {
  const quad = gl.createVertexArray(), qb = gl.createBuffer();
  gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  function prog(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s); gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('Program: ' + gl.getProgramInfoLog(p));
    const u = {}, kind = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i), name = a.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, a.name); kind[name] = a.type;
    }
    return { p, u, kind };
  }
  function tex(w, h, inner, format, type, linear) {
    const x = gl.createTexture(), f = linear ? gl.LINEAR : gl.NEAREST;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return x;
  }
  function fbo(colors, depth) {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    colors.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers(colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) throw new Error(gl.isContextLost() ? 'The graphics card ran out of room. Try a smaller size.' : 'This device cannot follow light: its graphics lack floating-point pictures.');
    return f;
  }
  /* uniforms by name; what a shader does not use is skipped */
  function uni(P, values) {
    for (const k in values) {
      const at = P.u[k], v = values[k]; if (!at) continue;
      switch (P.kind[k]) {
        case gl.FLOAT: gl.uniform1f(at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(at, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(at, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(at, v); break;
        case gl.UNSIGNED_INT: gl.uniform1ui(at, v); break;
      }
    }
  }
  function bind(P, name, unit, t, solid) { if (!P.u[name]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(solid ? gl.TEXTURE_3D : gl.TEXTURE_2D, t); gl.uniform1i(P.u[name], unit); }
  function tri() { gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
  /* resolves when the card has done everything it was given */
  function caughtUp() {
    return new Promise(ok => {
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!s) return ok();
      const look = () => {
        const r = gl.clientWaitSync(s, 0, 0);
        if (r === gl.TIMEOUT_EXPIRED && !gl.isContextLost()) return setTimeout(look, 1);
        gl.deleteSync(s); ok();
      }; look();
    });
  }
  return { prog, tex, fbo, uni, bind, tri, caughtUp };
}
