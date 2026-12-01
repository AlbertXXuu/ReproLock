const Re = `
float lensDepth(vec2 normal) {
  return max(0.0, 1.0 - dot(normal, normal));
}

vec2 lensDisplacement(vec2 normal, float strength) {
  float depth = lensDepth(normal);
  float influence = depth * depth * (3.0 - 2.0 * depth);
  return normal * vec2(.84375, .53515625) * influence * strength;
}

vec4 lensFastBlur(sampler2D image, vec2 uv, vec2 stepSize) {
  vec4 center = texture2D(image, uv);
  if (stepSize.x <= 0.0) return center;
  vec2 horizontal = vec2(stepSize.x, 0.0);
  vec2 vertical = vec2(0.0, stepSize.y);
  return center / 3.0 + (
    texture2D(image, uv + horizontal) + texture2D(image, uv - horizontal) +
    texture2D(image, uv + vertical) + texture2D(image, uv - vertical)
  ) / 6.0;
}

vec4 lensSamplePair(sampler2D image, vec2 uv, vec2 delta) {
  return texture2D(image, uv + delta) + texture2D(image, uv - delta);
}

vec4 lensGaussianRow(sampler2D image, vec2 uv, vec2 stepX, vec3 weights) {
  return texture2D(image, uv) +
    weights.x * lensSamplePair(image, uv, stepX) +
    weights.y * lensSamplePair(image, uv, stepX * 2.0) +
    weights.z * lensSamplePair(image, uv, stepX * 3.0);
}

vec4 lensWideBlur(sampler2D image, vec2 uv, vec2 pixelUV, float sigma) {
  // Dense, symmetrical samples avoid discrete copies of thin lettering at
  // the largest radii. Limit the spacing in CSS pixels independent of DPR.
  float spacing = min(1.2, .75 * sigma);
  float ratio = spacing / sigma;
  vec3 weights = exp(-.5 * ratio * ratio * vec3(1.0, 4.0, 9.0));
  vec2 stepX = vec2(pixelUV.x * spacing, 0.0);
  vec2 stepY = vec2(0.0, pixelUV.y * spacing);
  vec4 result = lensGaussianRow(image, uv, stepX, weights) +
    weights.x * (lensGaussianRow(image, uv + stepY, stepX, weights) +
                 lensGaussianRow(image, uv - stepY, stepX, weights)) +
    weights.y * (lensGaussianRow(image, uv + 2.0 * stepY, stepX, weights) +
                 lensGaussianRow(image, uv - 2.0 * stepY, stepX, weights)) +
    weights.z * (lensGaussianRow(image, uv + 3.0 * stepY, stepX, weights) +
                 lensGaussianRow(image, uv - 3.0 * stepY, stepX, weights));
  float normalizer = 1.0 + 2.0 * (weights.x + weights.y + weights.z);
  return result / (normalizer * normalizer);
}

vec4 lensLocalBlur(sampler2D image, vec2 uv, vec2 pixelUV, float sigma) {
  if (sigma <= .001) return texture2D(image, uv);
  vec2 sampleStep = pixelUV * sigma;
  if (sigma >= .72) return lensWideBlur(image, uv, pixelUV, sigma);
  vec4 fast = lensFastBlur(image, uv, sampleStep * sqrt(3.0));
  if (sigma <= .4) return fast;
  return mix(fast, lensWideBlur(image, uv, pixelUV, sigma), smoothstep(.4, .72, sigma));
}

vec4 lensTransmission(sampler2D image, sampler2D base, sampler2D deep,
    vec2 uv, vec2 pixelUV, vec2 normal, vec2 sigmas, vec2 filtered) {
  // The progressive term starts at the inner shoulder. Blend to a cached
  // Gaussian as the support grows beyond the small, per-fragment kernel.
  float shoulder = smoothstep(.12, .68, dot(normal, normal));
  float sigma = length(vec2(sigmas.x, sigmas.y * shoulder));
  if ((filtered.x == 0.0 && filtered.y == 0.0) || sigma <= 1.0) {
    return lensLocalBlur(image, uv, pixelUV, sigma);
  }
  vec4 center = filtered.x > .5 ? texture2D(base, uv) : lensLocalBlur(image, uv, pixelUV, sigmas.x);
  vec4 outer = filtered.y > .5 ? texture2D(deep, uv) : center;
  vec4 wide = mix(center, outer, shoulder);
  if (sigma >= 1.7) return wide;
  return mix(lensLocalBlur(image, uv, pixelUV, sigma), wide, smoothstep(1.0, 1.7, sigma));
}`;
function Le(t, e) {
  const n = (r) => Math.max(0, Math.min(r, 6) - 1.6) ** 1.75;
  return [0.12 * Math.min(t, 6) + 0.37 * n(t), 0.04 * Math.min(e, 6) + 0.48 * n(e)];
}
function Pe(t, e) {
  return [0.07 * Math.min(t, 6), 0.052 * Math.min(e, 6)];
}
function Me(t, e) {
  const n = Math.hypot(t, e);
  return [t > 1 ? t : 0, e > 1e-3 && n > 1 ? n : 0];
}
const De = `
precision highp float;
uniform sampler2D image;
uniform vec2 stepSize;
uniform float sigma;
varying vec2 uv;
void main() {
  vec4 total = texture2D(image, uv);
  float count = 1.0;
  for (int j = 0; j < 32; j++) {
    float x = 1.0 + 2.0 * float(j);
    if (x > ceil(sigma * 3.0)) break;
    float y = x + 1.0;
    float wx = exp(-.5 * x * x / (sigma * sigma));
    float wy = y <= ceil(sigma * 3.0) ? exp(-.5 * y * y / (sigma * sigma)) : 0.0;
    float weight = wx + wy;
    float offset = (x * wx + y * wy) / max(weight, .000001);
    total += (texture2D(image, uv + stepSize * offset) + texture2D(image, uv - stepSize * offset)) * weight;
    count += 2.0 * weight;
  }
  gl_FragColor = total / count;
}`, we = 8e6, le = 2e6, R = { draws: 0, uploads: 0, blurPasses: 0, contexts: 0, disposed: 0, clients: 0, cachePixels: 0, peakCachePixels: 0, copyFailures: 0 }, Be = "attribute vec2 a;varying vec2 uv;void main(){uv=(a+1.)*.5;gl_Position=vec4(a,0.,1.);}", Ae = `precision highp float;varying vec2 uv;
uniform sampler2D image;uniform sampler2D soft;uniform sampler2D deep;
uniform vec2 sourceSize;uniform vec2 targetSize;uniform vec2 outputSize;uniform vec2 origin;uniform vec2 center;uniform vec2 halfSize;
uniform float exponent;uniform float panel;uniform float level;uniform float baseBlur;uniform float progressive;uniform float saturation;uniform float specular;uniform float opacity;
vec3 readImage(sampler2D tex,vec2 p){return texture2D(tex,vec2(p.x/sourceSize.x,1.-p.y/sourceSize.y)).rgb;}
vec4 sampleScene(vec2 p){
 vec2 delta=p-center;vec2 a=abs(delta/halfSize);float q=pow(pow(a.x,exponent)+pow(a.y,exponent),1./exponent);
 float t=max(0.,1.-q*q);float f=t*t*t*(4.-3.*t);float k=1.-1./(1.+level/6.);
 vec2 point=origin+p-delta*k*f;float depth=t;float volume=pow(min(q,1.),3.)*max(0.,1.-q)*8.;vec2 normal=delta/halfSize;
 if(panel>.5){
  vec2 halfBox=targetSize*.5-vec2(12.);float r=min(28.,min(halfBox.x,halfBox.y)*.3);vec2 v=abs(p-targetSize*.5)-(halfBox-vec2(r)),pos=max(v,0.);
  float n=2.4;float l=pow(pow(pos.x,n)+pow(pos.y,n),1./n);float sd=l+min(max(v.x,v.y),0.)-r;
  if(sd>=0.)return vec4(0.);
  vec2 g=l>.001?pow(pos,vec2(n-1.))*pow(l,1.-n):(v.x>v.y?vec2(1.,0.):vec2(0.,1.));
  float distance=-sd/max(length(g),.001);float band=min(16.,min(r*.8,min(halfBox.x,halfBox.y)*.2));
  depth=clamp(distance/max(band,.01),0.,1.);volume=64.*pow(depth*(1.-depth),3.);normal=normalize(g)*sign(p-targetSize*.5);
  point=origin+p-normal*(level/3.)*band*.18*volume;q=1.-depth;
 }
 vec3 color=readImage(image,point);
 if(baseBlur>.001||progressive>.001){vec3 b=baseBlur>.001?readImage(soft,point):color;vec3 d=progressive>.001?readImage(deep,point):b;color=mix(color,mix(b,d,depth),smoothstep(0.,.4,depth));}
 vec3 tint=mix(vec3(.97),mix(vec3(.79,.88,1.),vec3(.94,.81,.98),clamp(normal.y*.5+.5,0.,1.)),saturation/3.);
 if(panel>.5){color=mix(color,vec3(.94,.95,1.),opacity*smoothstep(0.,.08,depth));color+=specular*volume*(dot(normal,normalize(vec2(-.55,-.8)))*.035+.008)*vec3(.86,.9,1.);}
 color=mix(color,tint,specular*.09*volume);
 return vec4(color,1.);
}
void main(){vec2 p=vec2(uv.x,1.-uv.y)*targetSize,d=targetSize/outputSize*.25;
gl_FragColor=(sampleScene(p+vec2(-d.x,-d.y))+sampleScene(p+vec2(d.x,-d.y))+sampleScene(p+vec2(-d.x,d.y))+sampleScene(p+d))*.25;}`, Fe = `
precision highp float;
varying vec2 uv;
uniform sampler2D image;
uniform sampler2D soft;
uniform sampler2D deep;
uniform vec2 sourceSize;
uniform vec2 targetSize;
uniform vec2 origin;
uniform vec2 center;
uniform vec2 halfSize;
uniform float strength;
uniform vec2 blurSigmas;
uniform vec2 filtered;
uniform float preserveAlpha;
uniform float saturation;
uniform float specular;
${Re}
void main() {
  vec2 position = vec2(uv.x, 1.0 - uv.y) * targetSize;
  vec2 normal = (position - center) / halfSize;
  vec2 samplePosition = origin + position - lensDisplacement(normal, strength);
  vec2 sampleUV = vec2(samplePosition.x, sourceSize.y - samplePosition.y) / sourceSize;
  vec4 color = lensTransmission(image, soft, deep, sampleUV, 1.0 / sourceSize, normal, blurSigmas, filtered);
  if (preserveAlpha > .5) {
    gl_FragColor = color;
    return;
  }
  vec3 tint = mix(vec3(.97), mix(vec3(.79, .88, 1.0), vec3(.94, .81, .98),
    clamp(normal.y * .5 + .5, 0.0, 1.0)), saturation / 3.0);
  float distance = min(length(normal), 1.0);
  float reflection = distance * distance * distance * (1.0 - distance);
  gl_FragColor = vec4(mix(color.rgb, tint, specular * .72 * reflection), 1.0);
}`;
function _e() {
  const t = document.createElement("canvas");
  t.dataset.balancedGpu = "true", t.width = t.height = 2;
  const e = t.getContext("webgl", { alpha: !0, antialias: !1, depth: !1, stencil: !1, premultipliedAlpha: !0, preserveDrawingBuffer: !1 });
  if (!e) throw Error("Balanced optics: WebGL unavailable");
  R.contexts++;
  let n = !1, r = !1, a = 0;
  const m = [], f = [], l = /* @__PURE__ */ new Set(), c = /* @__PURE__ */ new Map();
  let h = null, T = null, y = null, x = 0, L = 0;
  const w = (p) => {
    e.deleteTexture(p), l.delete(p);
  }, g = (p) => {
    const S = c.get(p);
    S && (w(S.image), w(S.base), w(S.deep), R.cachePixels -= S.pixels, c.delete(p));
  }, P = (p) => {
    p.preventDefault(), r = !0;
  };
  t.addEventListener("webglcontextlost", P);
  const _ = () => {
    if (!n) {
      n = !0, t.removeEventListener("webglcontextlost", P);
      for (const p of c.keys()) g(p);
      for (const p of l) e.deleteTexture(p);
      l.clear();
      for (const p of m) e.deleteShader(p);
      for (const p of f) e.deleteProgram(p);
      h && e.deleteBuffer(h), T && e.deleteFramebuffer(T), e.getExtension("WEBGL_lose_context")?.loseContext(), R.disposed++;
    }
  };
  try {
    const p = document.createElement("canvas");
    p.width = p.height = 2;
    const S = p.getContext("2d", { willReadFrequently: !0 });
    if (!S) throw Error("Balanced optics: 2D canvas unavailable");
    for (const d of [0.25, 0.75]) {
      e.clearColor(d, 0.5, 1 - d, 1), e.clear(e.COLOR_BUFFER_BIT), S.clearRect(0, 0, 2, 2), S.drawImage(t, 0, 0);
      const i = S.getImageData(0, 0, 1, 1).data;
      if (Math.abs(i[0] - d * 255) > 3 || i[3] !== 255)
        throw R.copyFailures++, Error("Balanced optics: immediate canvas copy unsupported");
    }
    if (!e.getShaderPrecisionFormat(e.FRAGMENT_SHADER, e.HIGH_FLOAT)?.precision) throw Error("Balanced optics: fragment precision unavailable");
    const I = (d, i) => {
      const o = e.createShader(d);
      if (!o) throw Error("Shader allocation failed");
      if (m.push(o), e.shaderSource(o, i), e.compileShader(o), !e.getShaderParameter(o, e.COMPILE_STATUS)) throw Error(e.getShaderInfoLog(o) || "Shader compilation failed");
      return o;
    }, V = (d) => {
      const i = e.createProgram();
      if (!i) throw Error("Program allocation failed");
      if (f.push(i), e.attachShader(i, I(e.VERTEX_SHADER, Be)), e.attachShader(i, I(e.FRAGMENT_SHADER, d)), e.linkProgram(i), !e.getProgramParameter(i, e.LINK_STATUS)) throw Error(e.getProgramInfoLog(i) || "Program link failed");
      return i;
    }, W = V(Ae), O = V(Fe), U = V(De);
    for (const d of m) e.deleteShader(d);
    if (m.length = 0, h = e.createBuffer(), T = e.createFramebuffer(), !h || !T) throw Error("GPU buffer allocation failed");
    e.bindBuffer(e.ARRAY_BUFFER, h), e.bufferData(e.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), e.STATIC_DRAW);
    const q = e.getParameter(e.MAX_TEXTURE_SIZE), z = e.getParameter(e.MAX_RENDERBUFFER_SIZE), X = e.getParameter(e.MAX_VIEWPORT_DIMS), j = Math.min(q, z, X[0]), J = Math.min(q, z, X[1]), ee = () => {
      const d = e.createTexture();
      if (!d) throw Error("Texture allocation failed");
      return l.add(d), e.bindTexture(e.TEXTURE_2D, d), e.texParameteri(e.TEXTURE_2D, e.TEXTURE_MIN_FILTER, e.LINEAR), e.texParameteri(e.TEXTURE_2D, e.TEXTURE_MAG_FILTER, e.LINEAR), e.texParameteri(e.TEXTURE_2D, e.TEXTURE_WRAP_S, e.CLAMP_TO_EDGE), e.texParameteri(e.TEXTURE_2D, e.TEXTURE_WRAP_T, e.CLAMP_TO_EDGE), e.texImage2D(e.TEXTURE_2D, 0, e.RGBA, 1, 1, 0, e.RGBA, e.UNSIGNED_BYTE, null), d;
    }, H = (d, i, o) => {
      e.bindTexture(e.TEXTURE_2D, d), e.texImage2D(e.TEXTURE_2D, 0, e.RGBA, i, o, 0, e.RGBA, e.UNSIGNED_BYTE, null);
    }, te = (d) => {
      e.useProgram(d), e.bindBuffer(e.ARRAY_BUFFER, h);
      const i = e.getAttribLocation(d, "a");
      e.enableVertexAttribArray(i), e.vertexAttribPointer(i, 2, e.FLOAT, !1, 0, 0);
    }, ne = (d, i, o, M, D, u, E) => {
      if (e.bindFramebuffer(e.FRAMEBUFFER, T), e.framebufferTexture2D(e.FRAMEBUFFER, e.COLOR_ATTACHMENT0, e.TEXTURE_2D, i, 0), e.checkFramebufferStatus(e.FRAMEBUFFER) !== e.FRAMEBUFFER_COMPLETE) throw Error("Blur framebuffer incomplete");
      e.viewport(0, 0, o, M), te(U), e.activeTexture(e.TEXTURE0), e.bindTexture(e.TEXTURE_2D, d), e.uniform1i(e.getUniformLocation(U, "image"), 0), e.uniform2f(e.getUniformLocation(U, "stepSize"), D, u), e.uniform1f(e.getUniformLocation(U, "sigma"), E), e.drawArrays(e.TRIANGLE_STRIP, 0, 4), R.blurPasses++;
    };
    return { render: (d, i, o) => {
      if (n || r || e.isContextLost()) throw Error("Balanced optics: graphics context lost");
      const { width: M, height: D, material: u, transmission: E } = o;
      if (!(M > 0 && D > 0 && i.width > 0 && i.height > 0)) return;
      if (o.panel && (M < 64 || D < 64)) throw Error("Balanced panel requires at least 64 CSS pixels per side");
      const Q = E?.preserveAlpha === !0, N = JSON.stringify([i.id, Q]);
      let s = c.get(N);
      if (!s) {
        const v = [];
        try {
          for (let b = 0; b < 3; b++) v.push(ee());
        } catch (b) {
          for (const K of v) w(K);
          throw b;
        }
        s = { version: -1, canvas: i.canvas, width: 1, height: 1, image: v[0], base: v[1], deep: v[2], blurKey: "", pixels: 3, blurPixels: 2, stamp: 0 }, c.set(N, s), R.cachePixels += 3;
      }
      s.stamp = ++a;
      const Y = E ? Math.min(1, j / i.width, J / i.height, Math.sqrt(1e6 / i.width / i.height)) : Math.min(2, Math.sqrt(2e6 / i.width / i.height)), B = Math.max(1, Math.floor(i.width * Y)), A = Math.max(1, Math.floor(i.height * Y)), de = (E?.protectInk ? Pe : Le)(u.blurLevel, u.progressiveBlur), [ie, re] = E ? Me(...de) : [u.blurLevel, Math.hypot(u.blurLevel, u.progressiveBlur)], ue = ie > 0 || re > 0, me = E ? (ie > 0 ? B * A : 1) + (re > 0 ? B * A : 1) : ue ? 2 * B * A : 2, Se = i.canvas.width * i.canvas.height + me;
      for (; R.cachePixels - s.pixels + Se > we && c.size > 1; ) {
        const v = [...c].filter(([b]) => b !== N).sort((b, K) => b[1].stamp - K[1].stamp)[0];
        if (!v) break;
        g(v[0]);
      }
      if (s.canvas !== i.canvas || s.version !== i.version || s.width !== i.canvas.width || s.height !== i.canvas.height) {
        e.activeTexture(e.TEXTURE0), e.bindTexture(e.TEXTURE_2D, s.image), e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL, 1), e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL, Q ? 1 : 0), e.texImage2D(e.TEXTURE_2D, 0, e.RGBA, e.RGBA, e.UNSIGNED_BYTE, i.canvas);
        const v = e.getError();
        if (v !== e.NO_ERROR) throw Error(`Source upload failed (${v})`);
        const b = i.canvas.width * i.canvas.height - s.width * s.height;
        s.pixels += b, R.cachePixels += b, s.canvas = i.canvas, s.version = i.version, s.width = i.canvas.width, s.height = i.canvas.height, s.blurKey = "", R.uploads++;
      }
      const fe = `${E ? "transmission" : "classic"}:${i.width}:${i.height}:${B}:${A}:${ie}:${re}`;
      if (ue && s.blurKey !== fe) {
        y || (y = ee()), (x !== B || L !== A) && (H(y, B, A), x = B, L = A);
        const v = (he, oe) => {
          if (E && !oe) {
            H(he, 1, 1);
            return;
          }
          H(he, B, A), oe && (ne(s.image, y, B, A, 1 / B, 0, oe * (E ? B / i.width : Y)), ne(y, he, B, A, 0, 1 / A, oe * (E ? A / i.height : Y)));
        };
        v(s.base, ie), v(s.deep, re);
        const b = e.getError();
        if (b !== e.NO_ERROR) throw Error(`Blur failed (${b})`);
        const K = me - s.blurPixels;
        s.pixels += K, R.cachePixels += K, s.blurPixels = me, s.blurKey = fe;
      }
      if (!ue && s.blurPixels !== 2) {
        H(s.base, 1, 1), H(s.deep, 1, 1);
        const v = 2 - s.blurPixels;
        s.pixels += v, R.cachePixels += v, s.blurPixels = 2, s.blurKey = "";
      }
      for (R.peakCachePixels = Math.max(R.peakCachePixels, R.cachePixels); R.cachePixels > we && c.size > 1; ) {
        const v = [...c].filter(([b]) => b !== N).sort((b, K) => b[1].stamp - K[1].stamp)[0];
        if (!v) break;
        g(v[0]);
      }
      const ve = devicePixelRatio || 1, se = E ? Math.min(ve * 2, j / M, J / D, Math.sqrt(le / M / D)) : Math.min(ve, 2.5, Math.sqrt(le / M / D)), k = E ? Math.max(1, Math.min(j, le, Math.ceil(M * se))) : Math.max(1, Math.round(M * se)), G = E ? Math.max(1, Math.min(J, Math.floor(le / k), Math.ceil(D * se))) : Math.max(1, Math.round(D * se));
      (t.width !== k || t.height !== G) && (t.width = k, t.height = G), (d.width !== k || d.height !== G) && (d.width = k, d.height = G);
      const ge = E ? O : W;
      e.bindFramebuffer(e.FRAMEBUFFER, null), e.viewport(0, 0, k, G), te(ge);
      const $ = (v) => e.getUniformLocation(ge, v);
      for (const [v, b] of [s.image, s.base, s.deep].entries())
        e.activeTexture(e.TEXTURE0 + v), e.bindTexture(e.TEXTURE_2D, b), e.uniform1i($(["image", "soft", "deep"][v]), v);
      e.uniform2f($("sourceSize"), i.width, i.height), e.uniform2f($("targetSize"), M, D), e.uniform2f($("origin"), o.origin.x, o.origin.y), e.uniform2f($("center"), o.center.x, o.center.y), e.uniform2f($("halfSize"), Math.max(0.01, o.half.x), Math.max(0.01, o.half.y));
      const Te = E ? {
        strength: E.strength,
        preserveAlpha: Q ? 1 : 0,
        saturation: u.specularSaturation,
        specular: u.specularOpacity
      } : { exponent: o.exponent, panel: o.panel ? 1 : 0, level: u.refractionLevel, baseBlur: u.blurLevel, progressive: u.progressiveBlur, saturation: u.specularSaturation, specular: u.specularOpacity, opacity: u.glassOpacity };
      E ? (e.uniform2f($("blurSigmas"), ...de), e.uniform2f($("filtered"), +(ie > 0), +(re > 0))) : e.uniform2f($("outputSize"), k, G);
      for (const [v, b] of Object.entries(Te)) e.uniform1f($(v), b);
      e.drawArrays(e.TRIANGLE_STRIP, 0, 4);
      const xe = e.getError();
      if (xe !== e.NO_ERROR) throw Error(`Balanced draw failed (${xe})`);
      const F = d.getContext("2d");
      if (!F) throw Error("Balanced optics: target 2D unavailable");
      F.setTransform(1, 0, 0, 1, 0, 0), F.clearRect(0, 0, k, G), F.save(), o.path && (F.scale(k / M, G / D), F.clip(new Path2D(o.path)), F.setTransform(1, 0, 0, 1, 0, 0)), F.drawImage(t, 0, 0), o.path && o.rim && (F.setTransform(k / M, 0, 0, G / D, 0, 0), F.globalCompositeOperation = "multiply", F.globalAlpha = o.rim.opacity, F.strokeStyle = o.rim.color, F.lineWidth = o.rim.width * 2, F.stroke(new Path2D(o.path))), F.restore(), R.draws++, d.dataset.optics = "balanced", d.dataset.outputPixels = String(k * G), d.dataset.profile = "B", E ? d.dataset.sampling = "linear-oversampled" : delete d.dataset.sampling;
    }, dispose: _ };
  } catch (p) {
    throw _(), p;
  }
}
let Z = null, ae = null;
function Ue() {
  R.clients++;
  let t = !1;
  return { render: (e, n, r) => {
    if (t) throw Error("Balanced optics client released");
    if (ae) throw ae;
    if (!Z)
      try {
        Z = _e();
      } catch (a) {
        throw ae = a, a;
      }
    try {
      Z.render(e, n, r);
    } catch (a) {
      throw ae = a, Z.dispose(), Z = null, a;
    }
  }, release: () => {
    t || (t = !0, R.clients--, R.clients || (Z?.dispose(), Z = null, ae = null));
  } };
}
function ze(t, e, n) {
  const r = e.value || e.placeholder;
  if (!r) return !1;
  const a = e.ownerDocument.defaultView;
  if (!a) throw Error("Text lens input view is unavailable.");
  const m = a.getComputedStyle(e), f = e.value ? null : a.getComputedStyle(e, "::placeholder"), l = f ?? m, c = e.getBoundingClientRect(), h = (z) => Number.parseFloat(z) || 0, T = h(m.paddingLeft) + h(m.borderLeftWidth), y = h(m.paddingRight) + h(m.borderRightWidth), x = h(m.paddingTop) + h(m.borderTopWidth), L = h(m.paddingBottom) + h(m.borderBottomWidth), w = c.width - T - y, g = c.height - x - L;
  if (w <= 0 || g <= 0 || m.direction !== "ltr" && m.direction !== "rtl")
    throw Error("Text lens input box or direction is unavailable.");
  const P = c.left - n.left + T, _ = c.top - n.top + x, p = m.textAlign;
  if (!["left", "right", "center", "start", "end"].includes(p)) throw Error("Text lens input alignment is unsupported.");
  const S = m.direction === "rtl", I = p === "right" || p === "end" && !S || p === "start" && S, V = p === "center" ? w / 2 : I ? w : 0;
  t.direction = m.direction, t.textAlign = p === "center" ? "center" : I ? "right" : "left", t.textBaseline = "alphabetic", t.font = `${l.fontStyle} ${l.fontWeight} ${l.fontSize} ${l.fontFamily}`;
  const W = l.letterSpacing === "normal" ? "0px" : l.letterSpacing;
  if ("letterSpacing" in t) {
    if (t.letterSpacing = W, h(t.letterSpacing) !== h(W)) throw Error("Text lens letter spacing is unsupported.");
  } else if (h(W))
    throw Error("Text lens letter spacing is unsupported.");
  const { fontBoundingBoxAscent: O, fontBoundingBoxDescent: U } = t.measureText(r);
  if (!Number.isFinite(O) || !Number.isFinite(U) || O + U <= 0) throw Error("Text lens font metrics are unavailable.");
  t.save(), t.beginPath(), t.rect(P, _, w, g), t.clip(), t.fillStyle = l.color, t.globalAlpha = Number(f?.opacity || 1);
  const q = e.value ? e.scrollLeft : 0;
  return t.fillText(r, P + V - q, _ + (g + O - U) / 2), t.restore(), !0;
}
function Ie(t, e, n) {
  const r = e.ownerDocument, a = r.defaultView;
  if (!a) return !1;
  const m = r.createTreeWalker(e, NodeFilter.SHOW_TEXT), f = r.createRange();
  let l = !1;
  for (let c = m.nextNode(); c; c = m.nextNode()) {
    const h = c.parentElement, T = c.nodeValue ?? "", y = T.trim();
    if (!h || !y || h.closest("svg")) continue;
    const x = a.getComputedStyle(h);
    if (x.visibility !== "visible" || x.display === "none") continue;
    const L = T.indexOf(y);
    f.setStart(c, L), f.setEnd(c, L + y.length);
    const w = f.getClientRects();
    if (!w.length) continue;
    if (w.length > 1 || x.transform !== "none" || !["none", "uppercase", "lowercase"].includes(x.textTransform)) return !1;
    const g = w[0];
    if (!g.width || !g.height) continue;
    const P = x.textTransform === "uppercase" ? y.toUpperCase() : x.textTransform === "lowercase" ? y.toLowerCase() : y;
    t.font = `${x.fontStyle} ${x.fontWeight} ${x.fontSize} ${x.fontFamily}`, t.textBaseline = "alphabetic", t.textAlign = "left", t.direction = x.direction === "rtl" ? "rtl" : "ltr";
    const _ = x.letterSpacing === "normal" ? "0px" : x.letterSpacing;
    if ("letterSpacing" in t) t.letterSpacing = _;
    else if (Number.parseFloat(_)) return !1;
    const p = t.measureText(P), S = p.fontBoundingBoxAscent, I = p.fontBoundingBoxDescent;
    if (!Number.isFinite(S + I) || S + I <= 0) return !1;
    t.fillStyle = x.color, t.fillText(P, g.left - n.left, g.top - n.top + (g.height + S - I) / 2), l = !0;
  }
  return l;
}
function Ce(t, e, n) {
  const r = n.width, a = n.height, m = e.ownerDocument.defaultView?.devicePixelRatio || 1, f = Math.min(2 * m, 4096 / r, 4096 / a, Math.sqrt(65e4 / (r * a)));
  t.width = Math.max(1, Math.round(r * f)), t.height = Math.max(1, Math.round(a * f)), t.lang = e.closest("[lang]")?.getAttribute("lang") ?? e.ownerDocument.documentElement.lang;
  const l = t.getContext("2d");
  if (!l) return !1;
  l.setTransform(t.width / r, 0, 0, t.height / a, 0, 0);
  const c = e.querySelector("input:is([type=text], [type=number], [type=search], :not([type]))");
  return c instanceof HTMLInputElement ? ze(l, c, n) : (e instanceof HTMLButtonElement || e instanceof HTMLAnchorElement) && Ie(l, e, n);
}
const Ee = (t, e = 0, n = 1) => Math.min(n, Math.max(e, t)), C = (t) => String(Math.round(t * 1e3) / 1e3), ke = (t) => `${C(t.x)} ${C(t.y)}`, Xe = Math.PI * 2, be = 32;
Array.from({ length: be }, (t, e) => {
  const n = -Math.PI / 2 + e * Xe / be;
  return { x: Math.cos(n), y: Math.sin(n), cross: Math.sin(n * 2) ** 2 };
});
function Ne(t, e, n, r = 0, a = 0, m) {
  if (![t, e, n, r, a, 0].every(Number.isFinite) || t <= 0 || e <= 0) return "";
  const f = Ee(n, 0, Math.min(t, e) / 2), l = Ee(f, 0, t / 2), c = r + t, h = a + e, T = (y, x, L, w) => {
    const g = (P, _) => ke({
      x: y + (P * L - _ * w) * l,
      y: x + (P * w + _ * L) * f
    });
    return `C ${g(0.28, 0)} ${g(0.64, 0)} ${g(0.82, 0.18)} C ${g(1, 0.36)} ${g(1, 0.72)} ${g(1, 1)}`;
  };
  return [
    `M ${C(r + l)} ${C(a)} L ${C(c - l)} ${C(a)}`,
    T(c - l, a, 1, 0),
    `L ${C(c)} ${C(h - f)}`,
    T(c, h - f, 0, 1),
    `L ${C(r + l)} ${C(h)}`,
    T(r + l, h, -1, 0),
    `L ${C(r)} ${C(a + f)}`,
    T(r, a + f, 0, -1),
    "Z"
  ].join(" ");
}
const ye = { interactionStrength: 2.5, specularOpacity: 1, specularSaturation: 2, refractionLevel: 2, blurLevel: 2, progressiveBlur: 2, glassOpacity: 0.3, ambient: !0, reducedMotion: !1 }, pe = (t) => Number.isFinite(t) && t > 0 ? Math.max(1, Math.min(240, t)) : 60;
class Ge {
  pointer = { x: -1e4, y: -1e4 };
  /** Last primary input family; touch optics must not wait for idle IO tasks. */
  pointerType = "";
  pointerRevision = 0;
  layoutRevision = 0;
  optics;
  maxFps;
  reduced = !1;
  strength = ye.interactionStrength;
  material = ye;
  studioLight;
  frame = 0;
  last = 0;
  phase = 0;
  listening = !1;
  listeners = /* @__PURE__ */ new Set();
  preparers = /* @__PURE__ */ new Set();
  constructor(e = {}) {
    this.optics = e.optics ?? "auto", this.maxFps = pe(e.maxFps);
  }
  move = (e) => {
    e.isPrimary !== !1 && (this.pointerType = e.pointerType, this.pointer = { x: e.clientX, y: e.clientY }, this.pointerRevision++, this.wake());
  };
  leave = () => {
    this.pointer = { x: -1e4, y: -1e4 }, this.pointerRevision++, this.wake();
  };
  releaseTouch = (e) => {
    e.pointerType === "touch" && e.isPrimary !== !1 && this.leave();
  };
  /** Call after host-driven positional layout changes without resize/scroll. */
  invalidateLayout = () => {
    this.layoutRevision++, this.wake();
  };
  visibility = () => {
    document.hidden ? (cancelAnimationFrame(this.frame), this.frame = 0, this.last = 0) : this.wake();
  };
  connect() {
    this.listening || typeof document > "u" || (document.addEventListener("pointermove", this.move, { passive: !0 }), document.addEventListener("pointerdown", this.move, { passive: !0 }), document.addEventListener("pointerup", this.releaseTouch, { passive: !0 }), document.addEventListener("pointercancel", this.releaseTouch, { passive: !0 }), document.addEventListener("pointerleave", this.leave), document.addEventListener("scroll", this.invalidateLayout, { passive: !0, capture: !0 }), window.addEventListener("resize", this.invalidateLayout, { passive: !0 }), window.addEventListener("blur", this.leave), document.addEventListener("visibilitychange", this.visibility), this.listening = !0);
  }
  disconnect() {
    this.frame && cancelAnimationFrame(this.frame), this.frame = 0, this.last = 0, this.listening && (document.removeEventListener("pointermove", this.move), document.removeEventListener("pointerdown", this.move), document.removeEventListener("pointerup", this.releaseTouch), document.removeEventListener("pointercancel", this.releaseTouch), document.removeEventListener("pointerleave", this.leave), document.removeEventListener("scroll", this.invalidateLayout, { capture: !0 }), window.removeEventListener("resize", this.invalidateLayout), window.removeEventListener("blur", this.leave), document.removeEventListener("visibilitychange", this.visibility), this.listening = !1);
  }
  subscribe(e, n = "render") {
    const r = n === "prepare" ? this.preparers : this.listeners;
    return r.add(e), this.connect(), this.wake(), () => {
      r.delete(e), !this.listeners.size && !this.preparers.size && this.disconnect();
    };
  }
  wake = () => {
    !this.frame && (this.listeners.size || this.preparers.size) && typeof document < "u" && !document.hidden && (this.last = performance.now(), this.phase = this.last - 1e3 / pe(this.maxFps), this.frame = requestAnimationFrame(this.tick));
  };
  tick = (e) => {
    if (this.frame = 0, document.hidden) {
      this.last = 0;
      return;
    }
    const n = 1e3 / pe(this.maxFps), r = e - this.phase;
    if (r + 0.2 < n) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    this.phase += Math.max(1, Math.floor((r + 0.2) / n)) * n;
    const a = e - this.last, m = Math.max(0, Math.min(34, a));
    this.last = e;
    let f = !1;
    for (const l of this.preparers) f = l(m, a) || f;
    for (const l of this.listeners) f = l(m, a) || f;
    f && !this.frame && (this.listeners.size || this.preparers.size) && (this.frame = requestAnimationFrame(this.tick));
  };
  /** Idempotent; a later subscription can reactivate the same instance. */
  destroy() {
    this.listeners.clear(), this.preparers.clear(), this.disconnect();
  }
}
function $e(t, e, n, r) {
  const a = 1 - r;
  return a ** 3 * t + 3 * a ** 2 * r * e + r * r * (3 - 2 * r) * n;
}
const Oe = ".ax-glass-nav-item, [data-ax-nav-item]", Ve = ".ax-glass-nav-label, [data-ax-nav-label]", We = 150;
let qe = 0;
function He(t, e, n, r) {
  const m = ["1", "block"].includes(e.getPropertyValue(r.compactProperty ?? "--ax-header-nav-compact").trim()) ? t.querySelector(n) : null;
  if (!m) {
    const y = t.getBoundingClientRect();
    return { box: y, corner: y.height / 2 };
  }
  const f = m.getBoundingClientRect(), l = getComputedStyle(m), c = Number.parseFloat(l.getPropertyValue(r.inlineProperty ?? "--ax-header-pill-inline")) || 11, h = Number.parseFloat(l.getPropertyValue(r.blockProperty ?? "--ax-header-pill-block")) || 10, T = Number.parseFloat(l.getPropertyValue(r.cornerProperty ?? "--ax-glass-corner")) || 16;
  return {
    box: new DOMRect(f.left - c, f.top - h, f.width + c * 2, f.height + h * 2),
    corner: T
  };
}
function Ye(t, e = {}) {
  const n = t.ownerDocument.defaultView;
  if (!n) return () => {
  };
  const r = e.clock ?? new Ge(), a = e.canvas ?? t.ownerDocument.createElement("canvas"), m = !e.canvas;
  a.classList.add("ax-header-ink"), a.setAttribute("aria-hidden", "true"), a.setAttribute("data-header-ink-canvas", ""), m && t.appendChild(a);
  const f = Ue(), l = t.ownerDocument.createElement("canvas"), c = n.matchMedia("(forced-colors: active)"), h = n.matchMedia("(prefers-reduced-motion: reduce)"), T = "header-ink-" + ++qe, y = e.targetSelector ?? Oe, x = e.labelSelector ?? Ve;
  let L = null, w = null, g, P = "", _ = 0, p = r.material, S = -1, I = -1, V = -1, W = 0, O = 0, U = 0, q = !1;
  const z = () => {
    w && delete w.dataset.axHeaderInk, w = null, delete a.dataset.active, delete a.dataset.displacement;
  }, X = () => {
    P = "", r.wake();
  }, j = (i) => {
    L !== i && (i && w !== i && (z(), U = 0, g = void 0, P = ""), O = U, W = performance.now(), L = i, r.wake());
  }, J = (i) => {
    const o = i instanceof Element ? i.closest(y) : null;
    return o instanceof HTMLElement && t.contains(o) && o.matches("a, button") && !o.matches(":disabled") ? o : null;
  }, ee = (i) => {
    i.isPrimary && i.pointerType !== "touch" && j(J(i.target));
  }, H = (i) => {
    i.isPrimary && i.pointerType !== "touch" && j(J(i.relatedTarget));
  }, te = () => {
    j(null), z();
  }, ne = () => {
    if (q || c.matches || h.matches || r.reduced || r.optics !== "auto")
      return z(), !1;
    const i = L ?? w;
    if (!i?.isConnected)
      return z(), !1;
    const o = performance.now() - W, M = Math.min(1, o / We);
    U = $e(O, O, L ? 1 : 0, M);
    const D = getComputedStyle(i), { box: u, corner: E } = He(i, D, x, e), Q = U * Math.min(1.6, r.strength / 2.5), N = Q * r.material.refractionLevel * u.height * 0.056, s = Math.min(1, Q), Y = {
      ...r.material,
      blurLevel: r.material.blurLevel * s,
      progressiveBlur: r.material.progressiveBlur * s
    };
    if (N < 0.025 && Math.max(Y.blurLevel, Y.progressiveBlur) < 0.025 || u.width <= 0 || u.height <= 0)
      return z(), !!L && M < 1;
    const B = t.getBoundingClientRect();
    a.style.left = u.left - B.left - t.clientLeft + "px", a.style.top = u.top - B.top - t.clientTop + "px", a.style.width = u.width + "px", a.style.height = u.height + "px";
    const A = [i.textContent, u.width, u.height, E, n.devicePixelRatio, D.color].join("|");
    try {
      if (P !== A || !g) {
        if (!Ce(l, i, u))
          return z(), !1;
        g = { id: T, version: ++_, canvas: l, width: u.width, height: u.height }, P = A, S = -1;
      }
      (S !== N || I !== s || p !== r.material || V !== r.layoutRevision) && (f.render(a, g, {
        width: u.width,
        height: u.height,
        origin: { x: 0, y: 0 },
        center: { x: u.width / 2, y: u.height / 2 },
        half: { x: u.width / 2, y: u.height / 2 },
        exponent: 2.65,
        path: Ne(u.width, u.height, E),
        material: Y,
        transmission: { strength: N, preserveAlpha: !0, protectInk: !0 }
      }), S = N, I = s, p = r.material, V = r.layoutRevision), w = i, i.dataset.axHeaderInk = "linear", a.dataset.active = "true", a.dataset.displacement = N.toFixed(3);
    } catch {
      z(), q = !0;
    }
    return !q && (M < 1 || !!L && o < 255);
  };
  t.addEventListener("pointerover", ee), t.addEventListener("pointerout", H), n.addEventListener("blur", te), t.ownerDocument.fonts?.addEventListener("loadingdone", X), c.addEventListener("change", X), h.addEventListener("change", X);
  const ce = new MutationObserver(X);
  ce.observe(t, {
    subtree: !0,
    childList: !0,
    attributes: !0,
    attributeFilter: ["open", "data-menu-open", "aria-expanded"]
  });
  const d = r.subscribe(ne);
  return () => {
    z(), ce.disconnect(), d(), f.release(), t.removeEventListener("pointerover", ee), t.removeEventListener("pointerout", H), n.removeEventListener("blur", te), t.ownerDocument.fonts?.removeEventListener("loadingdone", X), c.removeEventListener("change", X), h.removeEventListener("change", X), m && a.remove();
  };
}
export {
  Ye as attachHeaderTransmission
};
