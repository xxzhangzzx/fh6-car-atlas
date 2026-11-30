let stopHeroMotion;
let stopHeroClock;
// Optional enhancements for the home hero. Both load lazily and never block the page; the static hero art is always visible.
const SCRIPT_LIBS = {
  three:{url:"https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js",
    integrity:"sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu",ready:() => window.THREE?.WebGLRenderer},
  gsap:{url:"https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js",
    integrity:"sha384-g4NTh/Iv5PPU4xPyhEWqPcwtNXOvdaDI8LLnyYfyNZOjKJeYQyjzQ9X5275eBjpt",ready:() => window.gsap?.context}
};
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const desktopMotion = window.matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");
const libRequests = new Map();
let webglSupport;
let glowSprite;
let heroGlBlocked = false;

function loadLibrary(name) {
  const lib = SCRIPT_LIBS[name];
  if (lib.ready()) return Promise.resolve(window[name === "three" ? "THREE" : "gsap"]);
  if (!libRequests.has(name)) {
    libRequests.set(name,new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = lib.url;
      script.integrity = lib.integrity;
      script.crossOrigin = "anonymous";
      script.referrerPolicy = "no-referrer";
      script.async = true;
      script.onload = () => lib.ready() ? resolve(window[name === "three" ? "THREE" : "gsap"]) : reject(new Error(name + " unavailable"));
      script.onerror = () => {
        libRequests.delete(name);
        reject(new Error(name + " failed to load"));
      };
      document.head.append(script);
    }));
  }
  return libRequests.get(name);
}

function heroMotionAllowed() {
  if (reducedMotion.matches || !desktopMotion.matches) return false;
  const device = navigator;
  const link = device.connection;
  if (link?.saveData || /(^|-)2g$|^3g$/.test(link?.effectiveType || "")) return false;
  return (device.hardwareConcurrency || 4) >= 4 && (device.deviceMemory || 8) >= 4;
}

function heroWebGLAllowed() {
  if (heroGlBlocked) return false;
  if (webglSupport === undefined) {
    try {
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl",{failIfMajorPerformanceCaveat:true});
      webglSupport = Boolean(gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

function glowTexture() {
  if (glowSprite) return glowSprite;
  glowSprite = document.createElement("canvas");
  glowSprite.width = glowSprite.height = 64;
  const context = glowSprite.getContext("2d");
  const gradient = context.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,"rgba(255,255,255,1)");
  gradient.addColorStop(.25,"rgba(255,255,255,.55)");
  gradient.addColorStop(1,"rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0,0,64,64);
  return glowSprite;
}

// Additive light layer: anamorphic streaks, bokeh, a lens hotspot, a one-off light sweep and dust, all in one fullscreen shader plus a Points cloud.
function createLightLayer(THREE) {
  const renderer = new THREE.WebGLRenderer({alpha:false,antialias:false,powerPreference:"high-performance",failIfMajorPerformanceCaveat:true});
  renderer.setClearColor(0x000000,1);
  const canvas = renderer.domElement;
  canvas.className = "stage-light";
  canvas.setAttribute("aria-hidden","true");
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0,10);
  camera.position.z = 5;
  const uniforms = {uTime:{value:0},uSweep:{value:0},uGlow:{value:0},uRes:{value:new THREE.Vector2(1,1)},uMouse:{value:new THREE.Vector2()},uScroll:{value:0}};
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader:"varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}",
    fragmentShader:[
      "precision mediump float;varying vec2 vUv;",
      "uniform float uTime,uSweep,uGlow,uScroll;uniform vec2 uRes,uMouse;",
      "float h(float n){return fract(sin(n*127.1+3.7)*43758.5453);}",
      "void main(){",
      "vec2 uv=vUv;float asp=uRes.x/uRes.y;vec3 c=vec3(0.0);",
      "float zone=smoothstep(0.30,0.68,uv.x)*(1.0-uScroll*0.8);",
      "for(int i=0;i<9;i++){float f=float(i);",
      "float y=0.10+h(f+1.0)*0.74+uMouse.y*0.012*(1.0+f*0.15);",
      "float spd=0.045+h(f+9.0)*0.10;float head=fract(uTime*spd+h(f+17.0))*1.5-0.25;",
      "float len=0.14+h(f+23.0)*0.36;float dx=head-uv.x;",
      "float trail=pow(clamp(1.0-dx/len,0.0,1.0),2.2)*step(0.0,dx)*smoothstep(0.0,0.012,dx);",
      "float thick=mix(260.0,900.0,h(f+31.0));float line=exp(-pow((uv.y-y)*thick,2.0));",
      "float tip=exp(-pow(dx*60.0,2.0))*exp(-pow((uv.y-y)*thick*0.35,2.0));",
      "vec3 tint=mix(vec3(1.0,0.22,0.10),vec3(1.0,0.86,0.72),step(0.55,h(f+41.0)));",
      "c+=tint*(line*trail*0.55+tip*0.9)*zone;}",
      "for(int i=0;i<6;i++){float f=float(i);",
      "vec2 p=vec2(0.50+h(f+51.0)*0.48+sin(uTime*0.12+f)*0.012+uMouse.x*0.01*(1.0+f*0.3),0.16+h(f+61.0)*0.66+cos(uTime*0.10+f*1.7)*0.012);",
      "float r=0.012+h(f+71.0)*0.030;vec2 d=(uv-p)*vec2(asp,1.0);float dist=length(d);",
      "float ring=smoothstep(r,r*0.78,dist)*(0.30+0.70*smoothstep(r*0.5,r,dist));",
      "c+=mix(vec3(1.0,0.34,0.16),vec3(1.0,0.8,0.6),h(f+81.0))*ring*(0.07+0.05*sin(uTime*0.6+f*2.0))*zone;}",
      "vec2 hot=vec2(0.72+uMouse.x*0.025,0.44-uMouse.y*0.02);vec2 hd=(uv-hot)*vec2(asp,1.0);",
      "c+=vec3(1.0,0.40,0.24)*exp(-abs(uv.x-hot.x)*2.4)*exp(-pow((uv.y-hot.y)*64.0,2.0))*0.34;",
      "c+=vec3(1.0,0.30,0.16)*exp(-length(hd)*7.0)*0.20;",
      "for(int g=1;g<3;g++){float k=float(g);vec2 gp=mix(hot,vec2(0.5),k*0.55);float gr=0.02+k*0.018;",
      "c+=vec3(0.5,0.75,1.0)*smoothstep(gr,gr*0.8,length((uv-gp)*vec2(asp,1.0)))*0.05;}",
      "float band=(uv.x+uv.y*0.35)-(uSweep*1.9-0.35);c+=vec3(1.0,0.84,0.72)*exp(-pow(band*7.0,2.0))*0.30*(1.0-uSweep*0.6)*step(0.001,uSweep)*step(uSweep,0.999);",
      "gl_FragColor=vec4(min(c*uGlow,vec3(1.0)),1.0);}"
    ].join("\n"),
    depthTest:false,depthWrite:false
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  scene.add(quad);

  const count = 80;
  const base = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    base[i * 3] = Math.random() * 2 - 1;
    base[i * 3 + 1] = Math.random() * 2 - 1;
    base[i * 3 + 2] = .25 + Math.random() * .75;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  const dustTexture = new THREE.CanvasTexture(glowTexture());
  const dustMaterial = new THREE.PointsMaterial({map:dustTexture,color:0xffd2bf,size:5,sizeAttenuation:false,transparent:true,opacity:.55,
    depthWrite:false,blending:THREE.AdditiveBlending});
  const dust = new THREE.Points(dustGeometry,dustMaterial);
  scene.add(dust);

  return {
    canvas,
    uniforms,
    resize(width, height) {
      const ratio = Math.min(window.devicePixelRatio || 1,1.25) * .8;
      renderer.setPixelRatio(ratio);
      renderer.setSize(Math.max(1,width),Math.max(1,height),false);
      uniforms.uRes.value.set(Math.max(1,width),Math.max(1,height));
      dustMaterial.size = 4 * ratio + 2;
    },
    draw(seconds, view) {
      uniforms.uTime.value = seconds;
      uniforms.uSweep.value = view.sweep;
      uniforms.uGlow.value = view.glow;
      uniforms.uScroll.value = view.scroll;
      uniforms.uMouse.value.set(view.px,view.py);
      for (let i = 0; i < count; i++) {
        const depth = base[i * 3 + 2];
        positions[i * 3] = ((base[i * 3] + seconds * .012 * depth + 3) % 2) - 1 - view.px * .03 * depth;
        positions[i * 3 + 1] = ((base[i * 3 + 1] + seconds * .006 * depth + 3) % 2) - 1 + view.py * .02 * depth;
        positions[i * 3 + 2] = 0;
      }
      dustGeometry.attributes.position.needsUpdate = true;
      dustMaterial.opacity = .55 * view.glow;
      renderer.render(scene,camera);
    },
    dispose() {
      dustGeometry.dispose();
      dustMaterial.dispose();
      dustTexture.dispose();
      quad.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}

// Camera moves on the art layer (push-in, pointer parallax, scroll dolly) and the optional light layer run from one frame loop.
function startHeroMotion(stage) {
  if (!window.ResizeObserver || !window.IntersectionObserver) return;
  const view = {px:0,py:0,scroll:0,push:0,sweep:0,glow:0};
  const target = {px:0,py:0};
  const clock = {start:0,seconds:0,introElapsed:0};
  let frame = 0;
  let last = 0;
  let visible = false;
  let stopped = false;
  let enhanced = false;
  let light = null;
  let motion = null;
  let tween = null;
  let width = stage.clientWidth;
  let height = stage.clientHeight;
  let slowFrames = 0;
  let sampled = 0;
  const applied = {};
  const quickX = {};
  stage.dataset.motion = "static";

  const apply = (name, value) => {
    const text = value.toFixed(3);
    if (applied[name] === text) return;
    applied[name] = text;
    stage.style.setProperty(name,text);
  };
  const ease = value => 1 - Math.pow(1 - Math.min(1,value),4);

  function advance(delta, seconds) {
    if (!tween) {
      clock.introElapsed += delta / 1000;
      view.push = ease(clock.introElapsed / 3);
      view.glow = Math.min(1,clock.introElapsed / 1.2);
      view.sweep = Math.min(1,Math.max(0,(clock.introElapsed - .15) / 2.2));
      view.px += (target.px - view.px) * .08;
      view.py += (target.py - view.py) * .08;
    }
    const rect = stage.getBoundingClientRect();
    const progress = Math.max(0,Math.min(1,-rect.top / Math.max(1,rect.height)));
    if (tween) quickX.scroll(progress);
    else view.scroll += (progress - view.scroll) * .12;
    apply("--cx",view.px);
    apply("--cy",view.py);
    apply("--push",view.push);
    apply("--dolly",view.scroll);
    light?.draw(seconds,view);
  }

  function loop(time) {
    frame = requestAnimationFrame(loop);
    const gap = light ? 16 : 24;
    if (last && time - last < gap) return;
    const delta = last ? Math.min(100,time - last) : 16;
    last = time;
    clock.seconds += delta / 1000;
    advance(delta,clock.seconds);
    if (light) {
      if (sampled < 40) sampled += 1;
      else {
        slowFrames += delta > 36 ? 1 : 0;
        sampled += 1;
        if (sampled >= 130) {
          const bad = slowFrames > 45;
          slowFrames = 0;
          sampled = 40;
          if (bad) dropLight(true);
        }
      }
    }
  }

  function dropLight(block) {
    if (!light) return;
    if (block) heroGlBlocked = true;
    const old = light;
    light = null;
    old.canvas.classList.remove("is-live");
    stage.dataset.motion = motion ? "camera" : "static";
    setTimeout(() => old.dispose(),600);
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (stopped) return;
    if (visible && !document.hidden && heroMotionAllowed()) {
      last = 0;
      sampled = 0;
      slowFrames = 0;
      frame = requestAnimationFrame(loop);
      tween?.resume?.();
      if (!enhanced) enhance();
    } else {
      tween?.pause?.();
      if (!heroMotionAllowed() && enhanced) teardownAll();
    }
  }

  function teardownAll() {
    dropLight(false);
    tween?.kill?.();
    tween = null;
    stage.dataset.motion = "static";
    for (const name of ["--cx","--cy","--push","--dolly"]) stage.style.removeProperty(name);
    cancelAnimationFrame(frame);
    frame = 0;
    enhanced = false;
    motion = null;
    clock.introElapsed = 0;
    Object.assign(view,{px:0,py:0,scroll:0,push:0,sweep:0,glow:0});
  }

  function onPointer(event) {
    if (!visible) return;
    const rect = stage.getBoundingClientRect();
    target.px = Math.max(-1,Math.min(1,((event.clientX - rect.left) / rect.width - .5) * 2));
    target.py = Math.max(-1,Math.min(1,((event.clientY - rect.top) / rect.height - .5) * 2));
    if (tween) {
      quickX.px(target.px);
      quickX.py(target.py);
    }
  }

  function onLeave() {
    target.px = target.py = 0;
    if (tween) {
      quickX.px(0);
      quickX.py(0);
    }
  }

  function startGsap(gsap) {
    if (stopped) return;
    quickX.px = gsap.quickTo(view,"px",{duration:1,ease:"power3.out"});
    quickX.py = gsap.quickTo(view,"py",{duration:1,ease:"power3.out"});
    quickX.scroll = gsap.quickTo(view,"scroll",{duration:.6,ease:"power2.out"});
    const timeline = gsap.timeline({defaults:{ease:"power3.out"}});
    timeline.fromTo(view,{push:0},{push:1,duration:3.2,ease:"expo.out"},0)
      .fromTo(view,{glow:0},{glow:1,duration:1.4,ease:"sine.inOut"},0)
      .fromTo(view,{sweep:0},{sweep:1,duration:2.4,ease:"power2.inOut"},.2);
    tween = timeline;
    motion = "gsap";
    if (!visible || document.hidden) timeline.pause();
    stage.dataset.motion = light ? "full" : "camera";
  }

  function startLight(THREE) {
    if (stopped || light || !heroWebGLAllowed() || !heroMotionAllowed()) return;
    let layer;
    try {
      layer = createLightLayer(THREE);
    } catch {
      heroGlBlocked = true;
      return;
    }
    layer.canvas.addEventListener("webglcontextlost",event => {
      event.preventDefault();
      if (light === layer) dropLight(true);
    });
    stage.querySelector(".stage-shade").before(layer.canvas);
    layer.resize(width,height);
    light = layer;
    stage.dataset.motion = tween ? "full" : "light";
    requestAnimationFrame(() => layer.canvas.classList.add("is-live"));
  }

  function enhance() {
    if (stopped || enhanced) return;
    enhanced = true;
    loadLibrary("gsap").then(startGsap).catch(() => { motion = null; });
    // The additive WebGL light layer is not loaded any more: the key art carries its own light, and the camera push stays.
    if (stage.dataset.motion === "static") stage.dataset.motion = "camera";
  }

  const sizing = new ResizeObserver(() => {
    width = stage.clientWidth;
    height = stage.clientHeight;
    light?.resize(width,height);
  });
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  sizing.observe(stage);
  intersection.observe(stage);
  stage.addEventListener("pointermove",onPointer,{passive:true});
  stage.addEventListener("pointerleave",onLeave);
  document.addEventListener("visibilitychange",sync);
  reducedMotion.addEventListener("change",sync);
  desktopMotion.addEventListener("change",sync);
  const begin = () => sync();
  const idle = window.requestIdleCallback ? requestIdleCallback(begin,{timeout:1400}) : setTimeout(begin,400);
  return () => {
    stopped = true;
    if (window.cancelIdleCallback && window.requestIdleCallback) cancelIdleCallback(idle);
    else clearTimeout(idle);
    cancelAnimationFrame(frame);
    tween?.kill?.();
    sizing.disconnect();
    intersection.disconnect();
    stage.removeEventListener("pointermove",onPointer);
    stage.removeEventListener("pointerleave",onLeave);
    document.removeEventListener("visibilitychange",sync);
    reducedMotion.removeEventListener("change",sync);
    desktopMotion.removeEventListener("change",sync);
    light?.dispose();
    light = null;
  };
}
