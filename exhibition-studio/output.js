import { GLTFExporter, OBJExporter, zipSync, strToU8 } from "./engine.js";
export function save(blob, file) {
  let a = document.createElement("a");
  a.download = file;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const encode = (c, type = "png") =>
  new Promise((resolve, reject) =>
    c.toBlob(
      (b) =>
        b && b.type === "image/" + type
          ? resolve(b)
          : reject(Error("인코딩 실패 · 해상도를 낮춰 주세요.")),
      "image/" + type,
      0.96,
    ),
  );
function tiff(c) {
  let { width: w, height: h } = c,
    p = c.getContext("2d").getImageData(0, 0, w, h).data,
    b = new Uint8Array(152 + w * h * 3),
    d = new DataView(b.buffer);
  const u = (i, x) => d.setUint16(i, x, true),
    v = (i, x) => d.setUint32(i, x, true);
  u(0, 18761);
  u(2, 42);
  v(4, 8);
  u(8, 10);
  [
    [256, 4, w],
    [257, 4, h],
    [258, 3, 134, 3],
    [259, 3, 1],
    [262, 3, 2],
    [273, 4, 152],
    [277, 3, 3],
    [278, 4, h],
    [279, 4, w * h * 3],
    [284, 3, 1],
  ].forEach(([tag, type, val, n = 1], i) => {
    let j = 10 + i * 12;
    u(j, tag);
    u(j + 2, type);
    v(j + 4, n);
    v(j + 8, val);
  });
  u(134, 8);
  u(136, 8);
  u(138, 8);
  for (let i = 0, j = 152; i < p.length; i += 4) {
    b[j++] = p[i];
    b[j++] = p[i + 1];
    b[j++] = p[i + 2];
  }
  return new Blob([b], { type: "image/tiff" });
}
async function pdf(c) {
  let img = await encode(c, "jpeg"),
    w = 842,
    h = +((w * c.height) / c.width).toFixed(3),
    paint = "q " + w + " 0 0 " + h + " 0 0 cm /I Do Q";
  let out = ["%PDF-1.4\n"],
    offsets = [],
    size = () => out.reduce((a, x) => a + (x.size || x.length), 0);
  function object(...body) {
    offsets.push(size());
    out.push(offsets.length + " 0 obj\n", ...body, "\nendobj\n");
  }
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
  object(
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
      w +
      " " +
      h +
      "] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>",
  );
  object(
    "<< /Type /XObject /Subtype /Image /Width " +
      c.width +
      " /Height " +
      c.height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
      img.size +
      " >>\nstream\n",
    img,
    "\nendstream",
  );
  object(
    "<< /Length " + paint.length + " >>\nstream\n" + paint + "\nendstream",
  );
  out.push(
    "xref\n0 6\n0000000000 65535 f \n" +
      offsets.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      size() +
      "\n%%EOF",
  );
  return new Blob(out, { type: "application/pdf" });
}
export function capable({ renderer: r }) {
  let gl = r.getContext();
  return (
    navigator.deviceMemory >= 8 &&
    navigator.hardwareConcurrency >= 8 &&
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) >= 7680 &&
    r.capabilities.maxTextureSize >= 7680
  );
}
function capture(e, s, w, h, labels) {
  let { renderer: r, cam, scene } = e,
    gl = r.getContext();
  if (
    ![w, h].every(
      (n) =>
        Number.isInteger(n) &&
        n >= 256 &&
        n <= Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 8192),
    ) ||
    w * h > (capable(e) ? 33177600 : 10000000)
  )
    throw Error(
      "이 기기에서 지원하는 해상도를 초과했습니다. 각 변 256px 이상, 기본 최대 1천만 화소입니다.",
    );
  let c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  let ctx = c.getContext("2d");
  try {
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    r.setSize(w, h, false);
    e.cutaway();
    r.render(scene, cam);
    if (
      gl.isContextLost() ||
      gl.drawingBufferWidth !== w ||
      gl.drawingBufferHeight !== h
    )
      throw Error("그래픽 메모리 부족 · 해상도를 낮춰 주세요.");
    ctx.drawImage(r.domElement, 0, 0);
    if (labels) {
      let fs = Math.max(10, Math.min(w / 32, h / 46));
      ctx.font = "500 " + fs + "px sans-serif";
      ctx.textAlign = "center";
      let rects = [];
      scene.updateMatrixWorld(true);
      scene.traverse((m) => {
        if (!m.visible || m.userData.key !== "art") return;
        let o = s.art[m.userData.i],
          p = m.position.clone();
        p.y -= o.h / 200;
        p = m.parent.localToWorld(p).project(cam);
        if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1)
          return;
        let x = ((1 + p.x) * w) / 2,
          y = ((1 - p.y) * h) / 2 + fs * 1.6,
          txt = o.name + "   " + o.h + " × " + o.w + " × " + o.t + " cm",
          b = Math.min(w * 0.38, ctx.measureText(txt).width + fs);
        x = Math.max(b / 2, Math.min(w - b / 2, x));
        y = Math.min(h - fs, y);
        while (
          rects.some(
            (r) =>
              Math.abs(r.x - x) < (r.b + b) / 2 + 2 &&
              Math.abs(r.y - y) < fs * 1.8,
          )
        )
          y -= fs * 2;
        rects.push({ x, y, b });
        ctx.fillStyle = "#ffffffed";
        ctx.fillRect(x - b / 2, y - fs * 1.15, b, fs * 1.6);
        ctx.fillStyle = "#222";
        ctx.fillText(txt, x, y, b - fs * 0.7);
      });
    }
    return c;
  } finally {
    e.resize();
  }
}
export async function output(e, s, opts, format, project) {
  let { w, h, labels } = opts,
    f = "Exhibition." + format;
  if (format === "json") return save(project(), f);
  if (format === "obj")
    return save(new Blob([new OBJExporter().parse(e.scene)]), f);
  if (["glb", "gltf"].includes(format)) {
    if (s.proj.some((o) => o.src.startsWith("data:video")))
      throw Error("3D 파일 저장 전 영상 투사를 삭제하세요.");
    let bin = format === "glb",
      data;
    const objects = [];
    e.scene.traverse((o) => {
      if (o.isHemisphereLight || o.userData.key || o.parent?.isMesh) {
        objects.push([o, o.visible]);
        o.visible = !o.isHemisphereLight;
      }
    });
    try {
      data = await new GLTFExporter().parseAsync(e.scene, {
        binary: bin,
        maxTextureSize: 3072,
      });
    } finally {
      for (let [o, v] of objects) o.visible = v;
      e.invalidate();
    }
    return save(new Blob([bin ? data : JSON.stringify(data)]), f);
  }
  if (format === "zip") {
    let current = e.snapshot(),
      files = { "project.json": new Uint8Array(await project().arrayBuffer()) };
    try {
      for (let [i, v] of [
        current,
        ...(s.views.length ? s.views : ["home", "angle", "plan"]),
      ].entries()) {
        e.view(v);
        let c = capture(e, s, w, h, labels);
        files["view-" + (i + 1) + ".png"] = new Uint8Array(
          await (await encode(c)).arrayBuffer(),
        );
        c.width = 1;
      }
      save(new Blob([zipSync(files, { level: 0 })]), f);
    } finally {
      e.view(current);
    }
    return;
  }
  let c = capture(e, s, w, h, labels);
  switch (format) {
    case "print": {
      let win = window.open("", "_blank");
      if (!win) throw Error("인쇄 창을 허용해 주세요.");
      let im = win.document.createElement("img");
      im.style.width = "100%";
      im.src = c.toDataURL();
      win.document.body.append(im);
      await im.decode();
      win.print();
      return;
    }
    case "copy":
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": encode(c) }),
      ]);
      return;
    case "pdf":
      return save(await pdf(c), f);
    case "tiff":
      return save(tiff(c), f);
    case "pptx": {
      let P = (await import("./slides.js")).default,
        p = new P();
      p.defineLayout({ name: "Studio", width: 10, height: (10 * h) / w });
      p.layout = "Studio";
      p.addSlide().addImage({
        data: c.toDataURL(),
        x: 0,
        y: 0,
        w: 10,
        h: (10 * h) / w,
      });
      return save(await p.write({ outputType: "blob" }), f);
    }
    case "svg":
      return save(
        new Blob(
          [
            '<svg xmlns="http://www.w3.org/2000/svg" width="' +
              w +
              '" height="' +
              h +
              '"><image width="' +
              w +
              '" height="' +
              h +
              '" href="' +
              c.toDataURL() +
              '"/></svg>',
          ],
          { type: "image/svg+xml" },
        ),
        f,
      );
    default:
      return save(await encode(c, format === "jpg" ? "jpeg" : format), f);
  }
}
