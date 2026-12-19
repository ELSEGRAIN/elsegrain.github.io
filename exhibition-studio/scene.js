import * as T from "./engine.js";
const V = T.Vector3,
  pi = Math.PI;
export const clamp = (n, l, h) => Math.max(l, Math.min(h, n));
export const wallNames = ["정면", "오른쪽", "뒤쪽", "왼쪽"];
export const width = (s, i) => (i % 2 ? s.d : s.w);
export function align(s, i) {
  let a = s.art.filter((o) => o.wall === i),
    total = a.reduce((n, o) => n + o.w, 0) + s.gap * (a.length - 1);
  if (total > width(s, i) + 0.001)
    throw Error("벽 폭이 부족합니다. 간격을 줄이거나 다른 벽으로 옮겨 주세요.");
  let x = -total / 2;
  for (let o of a) {
    o.x = x + o.w / 2;
    o.y = s.center;
    x += o.w + s.gap;
  }
}
export function constrain(s) {
  for (let o of [...s.art, ...s.proj]) {
    let m = (width(s, o.wall) - o.w) / 2;
    if (m < 0 || o.h > s.h) throw Error("작품 또는 투사 크기가 벽보다 큽니다.");
    o.x = clamp(o.x, -m, m);
    o.y = clamp(o.y, o.h / 2, s.h - o.h / 2);
  }
  for (let o of [...s.people, ...s.models, ...s.lights]) {
    o.x = clamp(o.x, -s.w / 2, s.w / 2);
    o.z = clamp(o.z, 0, s.d);
    if (o.tx != null) {
      o.y = clamp(o.y, 1, s.h);
      o.ty = clamp(o.ty, 0, s.h);
      o.tx = clamp(o.tx, -width(s, o.wall) / 2, width(s, o.wall) / 2);
    }
  }
}
function texture(paint, w = 512, h = w) {
  let c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d"), w, h);
  let t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
const cached = new Map();
function reuse(key, fn) {
  if (!cached.has(key)) cached.set(key, fn());
  return cached.get(key);
}
function demo(i) {
  return texture(
    (c) => {
      let seed = 124;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      c.fillStyle = i ? "#e6d4b3" : "#eadac5";
      c.fillRect(0, 0, 800, 1000);
      function shape(color, path) {
        c.fillStyle = color;
        c.fill(new Path2D(path));
      }
      if (i) {
        shape("#2b4944", "M0 330 Q310 440 580 0H800V690L210 1000H0Z");
        shape("#cf552f", "M-30 720 L570 240 Q380 870 800 780 L800 1020H0Z");
        shape("#efa447", "M140 0 Q-230 560 460 570L355 0Z");
        shape("#152934", "M480 0Q780 330 590 930L820 990V0Z");
      } else {
        shape("#c7472d", "M0 0H640Q750 520 160 620L0 500Z");
        shape("#dfa643", "M0 170Q500 600 820 90V330L600 810H0Z");
        shape("#192f39", "M0 740Q650 240 560 80L790 450Q470 630 210 1030H0Z");
        shape("#778878", "M390 1000Q430 680 800 610V1000Z");
      }
      for (let j = 0; j < 90000; j++) {
        c.fillStyle = j % 2 ? "#fff2" : "#0001";
        c.fillRect(rnd() * 800, rnd() * 1000, 2, 3);
      }
    },
    800,
    1000,
  );
}
function surface(type, w, h) {
  if (type === 0) return null;
  let t = reuse("material" + type, () =>
    texture((c) => {
      let seed = 137;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 512, 512);
      for (let j = 0; j < 50000; j++) {
        c.fillStyle =
          "rgba(50,40,30," + rnd() * (type === 1 ? 0.14 : 0.032) + ")";
        c.fillRect(rnd() * 512, rnd() * 512, type === 1 ? 2 : rnd() * 65, 2);
      }
      c.fillStyle = "#66533f40";
      if (type === 2)
        for (let j = 0; j < 512; j += 64) {
          c.fillRect(0, j, 512, 2);
          c.fillRect((j * 3) % 512, j, 2, 64);
        }
      if (type === 3) {
        c.fillRect(0, 0, 512, 3);
        c.fillRect(0, 0, 3, 512);
      }
    }),
  ).clone();
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(w / (type === 3 ? 0.75 : 1.6), h / (type === 3 ? 0.75 : 1.6));
  return t;
}
export function release(root, keep = new Set()) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (let m of [o.material].flat()) {
      if (!m) continue;
      for (let v of Object.values(m))
        if (v?.isTexture && !keep.has(v)) v.dispose();
      m.dispose();
    }
    o.map?.dispose();
    o.shadow?.dispose();
  });
}
export async function decode(o, kind) {
  let src = o.src;
  if (kind === "models") {
    let b = await (await fetch(src)).arrayBuffer(),
      r;
    if (o.ext === "glb") {
      let manager = new T.LoadingManager();
      manager.setURLModifier((url) => {
        if (!/^(data:|blob:)/.test(url))
          throw Error("외부 파일이 없는 GLB를 선택하세요.");
        return url;
      });
      r = (await new T.GLTFLoader(manager).parseAsync(b, "")).scene;
    } else if (o.ext === "obj")
      r = new T.OBJLoader().parse(new TextDecoder().decode(b));
    else
      r = new T.Mesh(
        new T.STLLoader().parse(b),
        new T.MeshStandardMaterial({ color: 0xb6aaa0 }),
      );
    let box = new T.Box3().setFromObject(r),
      h = box.max.y - box.min.y;
    if (!(h > 0 && Number.isFinite(h))) throw Error("모델 높이를 확인하세요.");
    let c = box.getCenter(new V());
    r.position.sub(new V(c.x, box.min.y, c.z));
    let g = new T.Group();
    g.add(r);
    g.scale.setScalar(1 / h);
    return g;
  }
  if (src.startsWith("data:video/")) {
    let v = document.createElement("video");
    v.muted = v.loop = v.playsInline = true;
    v.src = src;
    await v.play();
    let t = new T.VideoTexture(v);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  let im = new Image();
  im.src = src;
  await im.decode();
  let f = Math.min(1, 3072 / Math.max(im.width, im.height));
  return texture(
    (c, w, h) => c.drawImage(im, 0, 0, w, h),
    Math.max(1, Math.round(im.width * f)),
    Math.max(1, Math.round(im.height * f)),
  );
}
export function disposeAsset(a) {
  if (a.isVideoTexture) {
    a.image.pause();
    a.image.removeAttribute("src");
    a.image.load();
  }
  if (a.isTexture) a.dispose();
  else release(a);
}
function kelvin(k) {
  let n = k / 100,
    f = (x) => clamp(x, 0, 255) / 255;
  return new T.Color().setRGB(
    f(n <= 66 ? 255 : 329.7 * (n - 60) ** -0.133),
    f(n <= 66 ? 99.47 * Math.log(n) - 161.12 : 288 * (n - 60) ** -0.0755),
    f(n >= 66 ? 255 : n <= 19 ? 0 : 138.52 * Math.log(n - 10) - 305),
    T.SRGBColorSpace,
  );
}
export function engine(stage, assets) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false }),
    canvas = renderer.domElement,
    scene = new T.Scene(),
    cam = new T.PerspectiveCamera(45, 1, 0.01, 500),
    controls = new T.OrbitControls(cam, canvas);
  stage.append(canvas);
  scene.background = new T.Color("#dedfd9");
  controls.maxPolarAngle = pi / 2;
  controls.minDistance = 0.12;
  controls.maxDistance = 140;
  let dirty = true,
    walls = [],
    pieces = [],
    foreign = [],
    s,
    playing = false,
    last = 0;
  function invalidate() {
    dirty = true;
  }
  controls.addEventListener("change", invalidate);
  function resize() {
    let w = stage.clientWidth,
      h = stage.clientHeight;
    if (!h || !w) return;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    renderer.setSize(
      Math.round(w * Math.min(1.5, devicePixelRatio)),
      Math.round(h * Math.min(1.5, devicePixelRatio)),
      false,
    );
    invalidate();
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  function cutaway() {
    walls.forEach((wall, i) => {
      let inside = wall.worldToLocal(cam.position.clone()).z > 0;
      for (let m of wall.children) m.visible = inside;
    });
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (dirty || (playing && now - last > 32)) {
      cutaway();
      renderer.render(scene, cam);
      dirty = false;
      last = now;
    }
  }
  requestAnimationFrame(loop);
  function snapshot() {
    return {
      eye: cam.position.toArray(),
      target: controls.target.toArray(),
      fov: cam.fov,
    };
  }
  function view(v) {
    let w = s.w / 100,
      h = s.h / 100,
      d = s.d / 100,
      z = Math.max(w / cam.aspect, h) * 1.26;
    cam.fov = 45;
    controls.target.set(0, h / 2, -d / 2);
    if (v === "plan") {
      cam.position.set(0, Math.max(w / cam.aspect, d) * 1.35, 0.001);
      controls.target.set(0, 0, 0);
    } else if (v === "angle") {
      controls.target.z = -d * 0.26;
      cam.position.set(w * 0.61, h * 1.18, Math.max(w * 0.8, d * 0.5));
    } else if (typeof v === "number") {
      let o = s.people[v];
      cam.position.set(o.x / 100, o.h * 0.00935, o.z / 100 - d / 2);
      controls.target
        .copy(cam.position)
        .add(
          new V(
            -Math.sin((o.rot * pi) / 180),
            0,
            -Math.cos((o.rot * pi) / 180),
          ).multiplyScalar(0.5),
        );
      cam.fov = 70;
    } else if (v?.eye) {
      cam.position.fromArray(v.eye);
      controls.target.fromArray(v.target);
      cam.fov = v.fov;
    } else cam.position.set(0, h / 2, z - d / 2);
    cam.updateProjectionMatrix();
    controls.update();
    invalidate();
  }
  function mesh(parent, geo, m, x = 0, y = 0, z = 0) {
    let obj = new T.Mesh(geo, m.isMaterial ? m : new T.MeshStandardMaterial(m));
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  function plane(p, w, h, m, ...xyz) {
    return mesh(p, new T.PlaneGeometry(w, h), m, ...xyz);
  }
  function shadow(p, w, h, x, y, z, floor = false) {
    let map = texture((c) => {
      let g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, "#0009");
      g.addColorStop(1, "#0000");
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
    }, 256);
    let a = plane(
      p,
      w,
      h,
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      x,
      y,
      z,
    );
    if (floor) a.rotation.x = -pi / 2;
  }
  function human(p) {
    function part(a, b, r, t, col) {
      let v = new V(...a),
        u = new V(...b),
        q = mesh(p, new T.CylinderGeometry(t, r, u.distanceTo(v), 18), {
          color: col,
        });
      q.position.lerpVectors(v, u, 0.5);
      q.quaternion.setFromUnitVectors(new V(0, 1, 0), u.sub(v).normalize());
    }
    let ink = "#353b39",
      coat = "#59635e",
      skin = "#a08470";
    for (let i of [-1, 1]) {
      let x = i * 0.053;
      part([x, 0.035, i * 0.028], [x, 0.29, 0], 0.024, 0.038, ink);
      part([x, 0.29, 0], [x * 0.8, 0.53, 0], 0.038, 0.051, ink);
      part([i * 0.122, 0.63, 0], [i * 0.093, 0.79, 0], 0.028, 0.036, coat);
      part(
        [i * 0.122, 0.63, 0],
        [i * 0.115, 0.485, -0.045],
        0.028,
        0.018,
        coat,
      );
      part(
        [i * 0.115, 0.485, -0.045],
        [i * 0.114, 0.44, -0.05],
        0.016,
        0.012,
        skin,
      );
      mesh(
        p,
        new T.SphereGeometry(1, 20, 16),
        { color: "#242625" },
        x,
        0.022,
        i * 0.028 - 0.02,
      ).scale.set(0.03, 0.022, 0.067);
    }
    part([0, 0.47, 0], [0, 0.78, 0], 0.11, 0.123, coat);
    p.children.at(-1).scale.z = 0.64;
    part([0, 0.78, 0], [0, 0.83, 0], 0.123, 0.04, coat);
    p.children.at(-1).scale.z = 0.64;
    part([0, 0.82, 0], [0, 0.9, 0], 0.031, 0.034, skin);
    mesh(
      p,
      new T.SphereGeometry(1, 24, 20),
      { color: skin },
      0,
      0.932,
      -0.009,
    ).scale.set(0.052, 0.068, 0.057);
    mesh(
      p,
      new T.SphereGeometry(1, 24, 20),
      { color: "#302c28" },
      0,
      0.945,
      0.004,
    ).scale.set(0.055, 0.055, 0.056);
    shadow(p, 0.55, 0.28, 0, 0.002, 0, true);
  }
  function adjust(o) {
    let l = scene.children.filter((q) => q.isSpotLight)[s.lights.indexOf(o)];
    if (!l || (o.shape && l.penumbra !== o.edge / 100)) {
      build(s);
      return;
    }
    l.color.copy(kelvin(o.k)).multiply(new T.Color(o.color));
    l.intensity = o.power / 10;
    l.angle = (o.angle * pi) / 360;
    l.penumbra = o.edge / 100;
    invalidate();
  }
  function build(state) {
    s = state;
    for (let o of foreign) o.removeFromParent();
    foreign = [];
    release(scene, new Set([...assets.values(), ...cached.values()]));
    scene.clear();
    walls = [];
    pieces = [];
    let w = s.w / 100,
      d = s.d / 100,
      h = s.h / 100;
    scene.add(new T.HemisphereLight(0xffffff, 0xeee9df, s.ambient * 0.0314));
    plane(
      scene,
      w,
      d,
      { color: s.floor, map: surface(s.fm, w, d) },
      0,
      0,
      0,
    ).rotation.x = -pi / 2;
    for (let i = 0; i < 4; i++) {
      let len = width(s, i) / 100,
        o = plane(
          scene,
          len,
          h,
          { color: s.wallColor, map: surface(s.wm, len, h) },
          0,
          h / 2,
          0,
        );
      o.rotation.y = (-i * pi) / 2;
      o.translateZ(-(i % 2 ? w : d) / 2);
      walls.push(o);
    }
    for (let [key, arr] of [
      ["art", s.art],
      ["proj", s.proj],
    ])
      arr.forEach((o, i) => {
        let p = walls[o.wall],
          x = o.x / 100,
          y = o.y / 100 - h / 2,
          b = o.w / 100,
          a = o.h / 100,
          t = o.t / 100,
          map = assets.get(o.id);
        if (key === "art") {
          mesh(
            p,
            new T.BoxGeometry(b, a, t),
            { color: "#f8f4e8" },
            x,
            y,
            t / 2,
          );
          let shade = reuse("shade", () =>
            texture((c) => {
              c.shadowColor = "#000b";
              c.shadowBlur = 10;
              c.fillRect(20, 20, 472, 472);
            }),
          );
          plane(
            p,
            b * 1.09,
            a * 1.09,
            new T.MeshBasicMaterial({
              map: shade,
              transparent: true,
              depthWrite: false,
            }),
            x + 0.008,
            y - 0.015,
            0.001,
          );
          if (o.demo != null) map = reuse("demo" + o.demo, () => demo(o.demo));
        }
        let asp = map
          ? (map.image.videoWidth || map.image.width) /
            (map.image.videoHeight || map.image.height)
          : b / a;
        let mat =
          key === "art"
            ? { map: map || null, color: "#ffffff" }
            : new T.MeshBasicMaterial({
                map,
                transparent: true,
                opacity: o.alpha / 100,
                depthWrite: false,
              });
        let q = plane(
          p,
          Math.min(b, a * asp),
          Math.min(a, b / asp),
          mat,
          x,
          y,
          key === "art"
            ? t + 0.0005
            : Math.max(
                0.002,
                ...s.art
                  .filter((item) => item.wall === o.wall)
                  .map((item) => item.t / 100 + 0.002),
              ),
        );
        q.userData = { key, i };
        pieces.push(q);
      });
    for (let key of ["people", "models"])
      for (let o of s[key]) {
        let g = new T.Group();
        scene.add(g);
        g.position.set(o.x / 100, 0, o.z / 100 - d / 2);
        g.rotation.y = (o.rot * pi) / 180;
        g.scale.setScalar(o.h / 100);
        if (key === "people") human(g);
        else {
          let a = assets.get(o.id);
          foreign.push(a);
          g.add(a);
        }
      }
    scene.updateMatrixWorld(true);
    for (let o of s.lights) {
      let l = new T.SpotLight(
        kelvin(o.k).multiply(new T.Color(o.color)),
        o.power / 10,
        0,
        (o.angle * pi) / 360,
        o.edge / 100,
        2,
      );
      l.position.set(o.x / 100, o.y / 100, o.z / 100 - d / 2);
      l.target.position.copy(
        walls[o.wall].localToWorld(new V(o.tx / 100, o.ty / 100 - h / 2, 0)),
      );
      if (o.shape) {
        l.map = texture((c) => {
          c.fillStyle = "black";
          c.fillRect(0, 0, 512, 512);
          c.fillStyle = "white";
          c.filter = "blur(" + o.edge * 0.4 + "px)";
          if (o.shape === 1) {
            c.beginPath();
            c.ellipse(256, 256, 229, 119, 0, 0, pi * 2);
            c.fill();
          } else c.fillRect(72, 128, 368, 256);
        });
      }
      if (l.position.distanceTo(l.target.position) < 0.001)
        l.target.position.z += 0.001;
      l.lookAt(l.target.position);
      l.add(l.target);
      l.target.position.set(0, 0, -1);
      scene.add(l);
    }
    playing = s.proj.some((o) => assets.get(o.id)?.isVideoTexture);
    invalidate();
  }
  function pick(e, targets) {
    let r = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    ray.setFromCamera(
      {
        x: ((e.clientX - r.left) / r.width) * 2 - 1,
        y: 1 - ((e.clientY - r.top) / r.height) * 2,
      },
      cam,
    );
    return ray.intersectObjects(targets, false)[0];
  }
  let drag;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button || !e.isPrimary) return;
      let hit = pick(
        e,
        pieces.filter((q) => q.visible),
      );
      if (!hit) return;
      let { key, i } = hit.object.userData,
        o = s[key][i],
        pt = walls[o.wall].worldToLocal(hit.point.clone());
      drag = {
        o,
        key,
        i,
        dx: pt.x * 100 - o.x,
        dy: pt.y * 100 + s.h / 2 - o.y,
      };
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
    },
    true,
  );
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || !e.isPrimary) return;
    let hit = pick(e, walls);
    if (!hit) return;
    let i = walls.indexOf(hit.object),
      { o, dx, dy } = drag;
    if (width(s, i) < o.w) return;
    let p = hit.object.worldToLocal(hit.point);
    o.wall = i;
    o.x = Math.round(p.x * 100 - dx);
    o.y = Math.round(p.y * 100 + s.h / 2 - dy);
    constrain(s);
    let q = pieces.find(
      (q) => q.userData.key === drag.key && q.userData.i === drag.i,
    );
    for (let m of (drag.parts ??=
      q.userData.key === "art"
        ? q.parent.children.slice(
            q.parent.children.indexOf(q) - 2,
            q.parent.children.indexOf(q) + 1,
          )
        : [q])) {
      hit.object.add(m);
      let sh = m.material.transparent && drag.key === "art";
      m.position.x = o.x / 100 + (sh ? 0.008 : 0);
      m.position.y = (o.y - s.h / 2) / 100 - (sh ? 0.015 : 0);
    }
    invalidate();
  });
  for (let event of ["pointercancel", "pointerup", "lostpointercapture"])
    canvas.addEventListener(event, (e) => {
      if (drag && e.isPrimary) {
        let d = drag;
        drag = null;
        controls.enabled = true;
        build(s);
        stage.dispatchEvent(new CustomEvent("selected", { detail: d }));
      }
    });
  return {
    adjust,
    cutaway,
    renderer,
    scene,
    cam,
    controls,
    build,
    view,
    snapshot,
    resize,
    invalidate,
  };
}
