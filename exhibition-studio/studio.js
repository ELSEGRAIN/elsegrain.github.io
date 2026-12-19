import {
  engine,
  align,
  constrain,
  decode,
  disposeAsset,
  wallNames,
  width,
  clamp,
} from "./scene.js";
import { output, save, capable } from "./output.js";
const $ = (id) => document.getElementById(id),
  stage = $("stage"),
  panel = $("panel"),
  assets = new Map(),
  nav = document.querySelector("nav");
let timer;
function notify(msg, delay = 4800) {
  $("notice").textContent = msg;
  clearTimeout(timer);
  if (delay) timer = setTimeout(() => ($("notice").textContent = ""), delay);
}
let e;
try {
  e = engine(stage, assets);
} catch (err) {
  notify(
    "WebGL 2를 시작할 수 없습니다. 브라우저의 그래픽 가속을 확인해 주세요.",
    0,
  );
  throw err;
}
const art = (i = 0) => ({
  name: "Canvas " + (i + 1),
  wall: 0,
  w: 130.3,
  h: 162.2,
  t: 3.5,
  x: 0,
  y: 145,
});
const light = (x) => ({
  wall: 0,
  x,
  z: 165,
  y: 286,
  tx: x,
  ty: 145,
  k: 4100,
  color: "#ffffff",
  power: 82,
  angle: 62,
  edge: 58,
  shape: 0,
});
const person = () => ({ h: 170, x: 195, z: 185, rot: 15 });
let s = {
  version: 1,
  w: 640,
  h: 300,
  d: 550,
  wallColor: "#faf9f6",
  floor: "#bfbab0",
  wm: 0,
  fm: 1,
  ambient: 65,
  art: [
    { ...art(), demo: 0 },
    { ...art(1), demo: 1 },
  ],
  gap: 50,
  center: 145,
  people: [person()],
  lights: [light(-90), light(90)],
  models: [],
  proj: [],
  views: [],
};
let opts = { w: 3840, h: 2160, size: 1, format: 0, labels: false },
  tab = 0,
  idx = { art: 0, proj: 0, people: 0, models: 0, lights: 0 },
  busy = false;
align(s, 0);
const menus = ["공간", "작품", "조명", "관객", "시점", "출력"],
  formats = [
    "png",
    "jpg",
    "webp",
    "tiff",
    "pdf",
    "pptx",
    "svg",
    "glb",
    "gltf",
    "obj",
    "zip",
    "json",
  ],
  mats = ["무광", "콘크리트", "목재", "타일"];
const esc = (str) =>
  String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
function update() {
  constrain(s);
  e.build(s);
  $("info").textContent =
    [s.w / 100, s.d / 100, s.h / 100].join(" × ") +
    " m  ·  작품 " +
    s.art.length +
    "점";
}
function draw() {
  update();
  ui();
}
function project() {
  return new Blob([JSON.stringify({ ...s, camera: e.snapshot() })], {
    type: "application/json",
  });
}
function read(f) {
  return new Promise((resolve, reject) => {
    let r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(f);
  });
}
function choose(accept, multiple, callback) {
  let input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => {
    if (input.files.length) run(() => callback([...input.files]));
  };
  input.click();
}
async function run(fn) {
  if (busy) return;
  busy = true;
  try {
    await fn();
  } catch (err) {
    console.error(err);
    notify(err.message || "파일을 읽을 수 없습니다.", 8000);
  } finally {
    busy = false;
  }
}
function purge() {
  let keep = new Set([...s.art, ...s.models, ...s.proj].map((o) => o.id));
  for (let [id, a] of assets)
    if (!keep.has(id)) {
      disposeAsset(a);
      assets.delete(id);
    }
}
async function restore([file]) {
  notify("프로젝트를 여는 중입니다", 0);
  let next = JSON.parse(await file.text()),
    tmp = new Map();
  if (
    next.version !== 1 ||
    !["w", "h", "d"].every(
      (k) => Number.isFinite(next[k]) && next[k] >= 100 && next[k] <= 5000,
    ) ||
    !Object.keys(idx).every((k) => Array.isArray(next[k])) ||
    !Array.isArray(next.views) ||
    !next.camera?.eye
  )
    throw Error("EXHIBITION STUDIO 프로젝트를 선택하세요.");
  try {
    for (let key of Object.keys(idx))
      for (let o of next[key]) {
        if (
          !Number.isFinite(o.x) ||
          !Number.isFinite(o.h ?? o.y) ||
          ("wall" in o && ![0, 1, 2, 3].includes(o.wall))
        )
          throw Error("잘못된 배치 정보입니다.");
        if (
          ["art", "proj"].includes(key) &&
          (!(o.w > 0 && o.h > 0) || !Number.isFinite(o.y) || !wallNames[o.wall])
        )
          throw Error("작품 치수를 확인하세요.");
      }
    constrain(next);
    for (let key of ["art", "proj", "models"])
      for (let o of next[key])
        if (o.src) {
          if (
            !/^data:[\w+./-]*;base64,/.test(o.src) ||
            tmp.has(o.id) ||
            typeof o.id !== "string"
          )
            throw Error("프로젝트 내 미디어가 올바르지 않습니다.");
          tmp.set(o.id, await decode(o, key));
        } else if (key !== "art") throw Error("미디어가 누락되었습니다.");
    for (let v of [next.camera, ...next.views])
      if (
        ![v.eye, v.target].every(
          (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite),
        ) ||
        !Number.isFinite(v.fov)
      )
        throw Error("시점 정보가 올바르지 않습니다.");
  } catch (err) {
    tmp.forEach(disposeAsset);
    throw err;
  }
  let old = s,
    previous = new Map(assets);
  assets.clear();
  tmp.forEach((a, id) => assets.set(id, a));
  s = next;
  try {
    tab = 0;
    Object.keys(idx).forEach((k) => (idx[k] = 0));
    draw();
    e.view(s.camera);
  } catch (err) {
    s = old;
    assets.clear();
    previous.forEach((a, id) => assets.set(id, a));
    draw();
    tmp.forEach(disposeAsset);
    throw err;
  }
  previous.forEach(disposeAsset);
  notify("프로젝트를 복원했습니다");
}
$("open").onclick = () => choose(".json", false, restore);
$("save").onclick = () => save(project(), "Exhibition.json");
for (let id of ["home", "angle", "plan"]) $(id).onclick = () => e.view(id);
for (let id of ["minus", "plus"])
  $(id).onclick = () => {
    let { cam, controls } = e;
    cam.position
      .sub(controls.target)
      .multiplyScalar(id === "minus" ? 1.2 : 1 / 1.2)
      .add(controls.target);
    controls.update();
  };
function go(i) {
  tab = i;
  panel.scrollTop = 0;
  ui();
}
menus.forEach((m, i) => {
  let b = document.createElement("button");
  b.textContent = m;
  b.onclick = () => go(i);
  nav.append(b);
});
stage.addEventListener("selected", ({ detail: d }) => {
  idx[d.key] = d.i;
  go(d.key === "art" ? 1 : 2);
});
const images = "image/png,image/jpeg,image/webp";
function upload(key, replace = false) {
  choose(
    key === "models"
      ? ".glb,.obj,.stl"
      : images + (key === "proj" ? ",video/mp4,video/webm" : ""),
    key === "art" && !replace,
    async (files) => {
      let errors = [],
        before = s.art.length;
      for (let [i, file] of files.entries()) {
        notify("파일 처리 중  " + (i + 1) + " / " + files.length, 0);
        let o = {
          id: crypto.randomUUID(),
          name: file.name.replace(/\.[^.]*$/, ""),
          ext: file.name.split(".").pop().toLowerCase(),
          src: await read(file),
        };
        try {
          let asset = await decode(o, key);
          assets.set(o.id, asset);
          if (key === "models")
            Object.assign(o, { ...person(), h: 100, x: 0, rot: 0 });
          else {
            let im = asset.image,
              r = (im.videoWidth || im.width) / (im.videoHeight || im.height);
            if (replace) {
              let old = s.art[idx.art];
              o = { ...old, ...o, demo: undefined };
              s.art[idx.art] = o;
              continue;
            }
            let h = Math.min(
              s.h * 0.6,
              (key === "art"
                ? Math.min(125, s.w / (files.length + 1))
                : s.w * 0.65) / r,
              160,
            );
            Object.assign(o, {
              wall: 0,
              w: +(h * r).toFixed(2),
              h: +h.toFixed(2),
              x: 0,
              y: s.center,
              t: 3.5,
              alpha: 85,
            });
            if (key === "art") {
              let a = s.art.filter((q) => q.wall === 0);
              if (a.length) {
                let last = Math.max(...a.map((q) => q.x + q.w / 2));
                o.x = last + s.gap + o.w / 2;
              }
            }
          }
          idx[key] = s[key].push(o) - 1;
        } catch (err) {
          errors.push(file.name);
        }
      }
      let warn = "";
      if (key === "art" && !replace && s.art.length > before) {
        let used = new Set();
        for (let j = before; j < s.art.length; j++) {
          let o = s.art[j],
            wall = [0, 1, 2, 3].find(
              (i) =>
                s.art
                  .slice(0, j)
                  .filter((q) => q.wall === i)
                  .reduce((n, q) => n + q.w + s.gap, o.w) <= width(s, i),
            );
          if (wall === undefined) {
            warn =
              "빈 벽면이 부족해 작품이 겹칠 수 있습니다. 간격과 크기를 확인하세요.";
            continue;
          }
          o.wall = wall;
          used.add(wall);
          if (wall && !warn)
            warn =
              "정면 벽이 차서 다른 벽에도 배치했습니다. 위에서 보기를 이용하세요.";
        }
        for (let i of used)
          try {
            align(s, i);
          } catch {
            warn = "벽 폭이 부족합니다. 크기와 간격을 확인하세요.";
          }
      }
      draw();
      purge();
      notify(
        errors.length
          ? "가져오기 실패 · " + errors.join(", ")
          : warn || "등록했습니다.",
      );
    },
  );
}
const sizes = {
  10: [53, 45.5],
  20: [72.7, 60.6],
  30: [90.9, 72.7],
  40: [100, 80.3],
  50: [116.8, 91],
  60: [130.3, 97],
  80: [145.5, 112.1],
  100: [162.2, 130.3],
  120: [193.9, 130.3],
  150: [227.3, 181.8],
};
function ui() {
  let opened = [...panel.querySelectorAll("details")].map((d) => d.open),
    pos = panel.scrollTop;
  if (panel.dataset.tab != tab) {
    opened = [];
    pos = 0;
  }
  panel.dataset.tab = tab;
  [...nav.children].forEach((b, i) => {
    b.className = tab === i ? "active" : "";
    b.setAttribute("aria-pressed", tab === i);
  });
  let actions = [],
    html =
      "<h2>" +
      [
        "전시장 설정",
        "작품 배치",
        "조명과 투사",
        "관객 설정",
        "시점 관리",
        "내보내기",
      ][tab] +
      "</h2>";
  function bind(fn) {
    return ' data-action="' + (actions.push(fn) - 1) + '"';
  }
  function button(txt, fn, cl = "") {
    return (
      '<button class="' + cl + '"' + bind(fn) + ">" + esc(txt) + "</button>"
    );
  }
  function field(
    txt,
    o,
    k,
    type = "number",
    min = -5000,
    max = 5000,
    step = 0.1,
    after,
  ) {
    let v = o[k],
      sel = Array.isArray(type);
    let attr = bind((el) => {
      let old = o[k],
        val = sel
          ? el.selectedIndex
          : type === "checkbox"
            ? el.checked
            : ["text", "color"].includes(type)
              ? el.value
              : clamp(el.valueAsNumber, min, max);
      if (typeof val === "number" && !Number.isFinite(val)) {
        el.value = old;
        return;
      }
      try {
        o[k] = val;
        after?.(val);
        if (o !== opts && o !== idx && o !== e.cam) {
          if (type === "range" && o.power != null && k !== "shape") e.adjust(o);
          else update();
        }
        if (type === "number" && o !== opts) {
          el.value = o[k];
          if (tab === 1 && ["w", "h"].includes(k))
            panel.querySelectorAll("select")[1].selectedIndex = 0;
          return;
        }
        if (type === "range") {
          el.previousElementSibling.textContent = txt + " " + val;
          return;
        }
        ui();
      } catch (err) {
        o[k] = old;
        update();
        ui();
        throw err;
      }
    });
    return (
      "<label><span>" +
      txt +
      (type === "range" ? " " + esc(v) : "") +
      "</span>" +
      (sel
        ? "<select" +
          attr +
          ">" +
          type
            .map(
              (n, i) =>
                "<option " +
                (v === i ? "selected" : "") +
                ">" +
                esc(n) +
                "</option>",
            )
            .join("") +
          "</select>"
        : "<input" +
          attr +
          ' type="' +
          type +
          '" ' +
          (type === "checkbox"
            ? v
              ? "checked"
              : ""
            : 'value="' + esc(v) + '"') +
          ' min="' +
          min +
          '" max="' +
          max +
          '" step="' +
          step +
          '">') +
      "</label>"
    );
  }
  let row = (...args) => '<div class="row">' + args.join("") + "</div>",
    sub = (t) => "<h3>" + t + "</h3>",
    note = (t) => "<p>" + t + "</p>",
    more = (t, c) => "<details><summary>" + t + "</summary>" + c + "</details>",
    select = (k, t) =>
      field(
        t,
        idx,
        k,
        s[k].map((o, i) => i + 1 + " · " + (o.name || t)),
      ),
    remove = (k) =>
      button(
        "선택 삭제",
        () => {
          s[k].splice(idx[k], 1);
          idx[k] = Math.max(0, idx[k] - 1);
          draw();
          purge();
        },
        "danger",
      );
  let number = (t, o, k, l = 1, h = 5000) => field(t, o, k, "number", l, h),
    range = (t, o, k, l = 0, h = 100, step = 1) =>
      field(t, o, k, "range", l, h, step),
    wall = (o) => field("벽면", o, "wall", wallNames),
    place = (o) =>
      wall(o) +
      field("좌우 중심 (cm)", o, "x") +
      number("중심 높이 (cm)", o, "y", 0, s.h),
    floor = (o) =>
      number("높이 (cm)", o, "h") +
      field("좌우 (cm)", o, "x") +
      number("정면 벽과 거리 (cm)", o, "z", 0, s.d) +
      range("회전 °", o, "rot", -180, 180);
  let dims = (o) =>
    number("가로 (cm)", o, "w", 0.1) + number("세로 (cm)", o, "h", 0.1);
  if (tab === 0) {
    html +=
      note("실내 치수 · cm") +
      number("가로", s, "w", 100) +
      number("깊이", s, "d", 100) +
      number("천장 높이", s, "h", 100, 1500) +
      button("공간에 맞춰 보기", () => e.view("home")) +
      sub("벽과 바닥") +
      field("벽 재질", s, "wm", mats) +
      field("벽 색상", s, "wallColor", "color") +
      field("바닥 재질", s, "fm", mats) +
      field("바닥 색상", s, "floor", "color") +
      note(
        "바깥에서 볼 때 가까운 벽은 열립니다. 예시 작품은 작품 메뉴에서 교체할 수 있습니다.",
      );
  }
  if (tab === 1) {
    html += row(
      button("이미지 추가", () => upload("art"), "primary"),
      button("빈 캔버스", () => {
        let a = art(s.art.length);
        a.w = Math.min(s.w, a.w);
        a.h = Math.min(s.h, a.h);
        idx.art = s.art.push(a) - 1;
        try {
          align(s, 0);
        } catch (err) {
          notify(err.message);
        }
        draw();
      }),
    );
    let o = s.art[idx.art];
    if (o) {
      let preset = {
        size:
          Object.keys(sizes).findIndex(
            (k) =>
              sizes[k][0] === Math.max(o.h, o.w) &&
              sizes[k][1] === Math.min(o.h, o.w),
          ) + 1,
      };
      html +=
        select("art", "작품") +
        field("작품명", o, "name", "text") +
        row(
          button("이미지 교체", () => upload("art", true)),
          remove("art"),
        ) +
        field(
          "캔버스 규격",
          preset,
          "size",
          ["직접 입력", ...Object.keys(sizes).map((n) => n + "호 F")],
          0,
          0,
          1,
          (v) => {
            if (v) {
              let [h, w] = Object.values(sizes)[v - 1];
              if (o.w > o.h) [w, h] = [h, w];
              if (h > s.h || w > width(s, o.wall))
                throw Error("벽면보다 큽니다.");
              Object.assign(o, { w, h });
            }
          },
        ) +
        dims(o) +
        number("두께 (cm)", o, "t", 0.1, 50) +
        button("가로 · 세로 전환", () => {
          if (o.w > s.h || o.h > width(s, o.wall))
            throw Error("벽면보다 큽니다.");
          [o.w, o.h] = [o.h, o.w];
          draw();
        }) +
        note("원본 비율을 유지하며 여백은 흰색으로 남습니다.") +
        place(o) +
        sub("같은 벽 자동 정렬") +
        number("작품 간격 (cm)", s, "gap", 0) +
        number("중심 높이 (cm)", s, "center", 0, s.h) +
        button(
          "벽 중앙에 정렬",
          () => {
            align(s, o.wall);
            draw();
          },
          "primary",
        );
    }
    let m = s.models[idx.models];
    html += more(
      "입체 모델 · GLB / OBJ / STL",
      button("모델 불러오기", () => upload("models")) +
        note("자체 포함 GLB 또는 단일 형상 파일 · Y축 기준") +
        (m ? select("models", "모델") + floor(m) + remove("models") : ""),
    );
  }
  if (tab === 2) {
    let l = s.lights[idx.lights],
      p = s.proj[idx.proj];
    html +=
      range("전체 밝기", s, "ambient", 0, 150) +
      button("조명 추가", () => {
        idx.lights = s.lights.push(light(0)) - 1;
        draw();
      });
    if (l)
      html +=
        select("lights", "조명") +
        range("밝기", l, "power", 0, 500) +
        range("색온도 K", l, "k", 2000, 9000, 100) +
        field("빛 색상", l, "color", "color") +
        field("형태", l, "shape", ["원형", "타원", "사각"]) +
        range("확산각 °", l, "angle", 5, 150) +
        range("경계 부드러움", l, "edge") +
        more(
          "위치와 방향 · cm",
          field("조명 좌우", l, "x") +
            number("설치 높이", l, "y", 1, s.h) +
            number("정면 벽과 거리", l, "z", 0, s.d) +
            wall(l) +
            field("비출 지점 좌우", l, "tx") +
            number("비출 높이", l, "ty", 0, s.h) +
            remove("lights"),
        );
    html +=
      sub("이미지 · 영상 투사") +
      button("투사 파일 추가", () => upload("proj"), "primary") +
      note("이미지 또는 MP4 · WebM / 무음 반복 재생") +
      (p
        ? select("proj", "투사") +
          range("불투명도", p, "alpha") +
          dims(p) +
          place(p) +
          remove("proj")
        : "");
  }
  if (tab === 3) {
    let p = s.people[idx.people];
    if (s.people.length < 2)
      html += button("관객 추가", () => {
        idx.people =
          s.people.push({
            ...person(),
            x: s.people.length ? -165 : 165,
            rot: -15,
          }) - 1;
        draw();
      });
    if (p)
      html +=
        select("people", "관객") +
        floor(p) +
        row(
          button("눈높이로 보기", () => e.view(idx.people), "primary"),
          remove("people"),
        ) +
        note(
          "눈높이는 신장의 약 93.5%입니다. 좌우 위치는 방 중앙, 거리는 정면 벽 기준입니다.",
        );
  }
  if (tab === 4) {
    html +=
      note(
        "빈 공간을 드래그하여 회전합니다. 두 손가락 또는 마우스 오른쪽 버튼으로 이동합니다.",
      ) +
      range("화각 °", e.cam, "fov", 20, 95) +
      button(
        "현재 시점 저장",
        () => {
          s.views.push(e.snapshot());
          ui();
        },
        "primary",
      ) +
      s.people
        .map((p, i) => button("관객 " + (i + 1) + " 시점", () => e.view(i)))
        .join("") +
      s.views
        .map((v, i) =>
          row(
            button("시점 " + (i + 1), () => e.view(v)),
            button("삭제", () => {
              s.views.splice(i, 1);
              ui();
            }),
          ),
        )
        .join("");
  }
  if (tab === 5) {
    let f = formats[opts.format],
      render = !["json", "obj", "glb", "gltf"].includes(f);
    let exec = (k) => async () => {
      notify("출력 준비 중…", 0);
      await output(e, s, opts, k, project);
      notify(k === "copy" ? "복사했습니다." : "출력 처리가 끝났습니다.");
    };
    html +=
      field(
        "파일 형식",
        opts,
        "format",
        formats.map((x) => x.toUpperCase()),
      ) +
      (render
        ? field(
            "해상도",
            opts,
            "size",
            [
              "Full HD",
              "4K UHD",
              "직접 지정",
              ...(capable(e) ? ["8K UHD"] : []),
            ],
            0,
            0,
            1,
            (i) => {
              if (i !== 2) {
                opts.w = [1920, 3840, 0, 7680][i];
                opts.h = (opts.w * 9) / 16;
              }
            },
          ) +
          (opts.size === 2
            ? number("가로 px", opts, "w", 256, 8192) +
              number("세로 px", opts, "h", 256, 8192)
            : note(opts.w + " × " + opts.h + " px")) +
          field("작품명과 치수", opts, "labels", "checkbox")
        : "") +
      button(f.toUpperCase() + " 저장", exec(f), "primary") +
      note(
        {
          svg: "PNG 이미지를 담은 SVG입니다.",
          pdf: "현재 장면 한 페이지 · JPEG 기반",
          pptx: "현재 장면 한 장 · PNG 기반",
          obj: "형상만 저장합니다. 색상과 이미지는 제외됩니다.",
          zip: "현재 화면과 저장 시점 전체를 PNG로 묶습니다. 저장 시점이 없으면 기본 3개를 추가합니다. 원본을 담은 프로젝트도 포함됩니다.",
          json: "원본 이미지와 영상, 모델을 포함합니다. 상단 열기로 복원합니다.",
          glb: "3D 장면 교환용 · 조명과 질감은 달라질 수 있습니다.",
          gltf: "3D 장면 교환용 · 조명과 질감은 달라질 수 있습니다.",
        }[f] || "화면과 출력의 가로세로 비율에 따라 좌우 범위가 달라집니다.",
      );
    if (render)
      html +=
        row(
          navigator.clipboard?.write && window.ClipboardItem
            ? button("이미지 복사", exec("copy"))
            : "",
          button("인쇄", exec("print")),
        ) +
        note(
          "여러 시점은 ZIP으로 저장하세요. 프로젝트를 옮길 때는 상단 저장으로 JSON을 내려받으세요.",
        );
  }
  panel.innerHTML = html;
  panel.querySelectorAll("details").forEach((d, i) => (d.open = !!opened[i]));
  panel.scrollTop = pos;
  panel.querySelectorAll("[data-action]").forEach((el) => {
    el[
      el.tagName === "BUTTON"
        ? "onclick"
        : el.type === "range"
          ? "oninput"
          : "onchange"
    ] = () =>
      run(() => {
        let r = actions[el.dataset.action](el);
        if (tab === 4) {
          e.cam.updateProjectionMatrix();
          e.invalidate();
        }
        return r;
      });
  });
}
draw();
e.view("home");
notify("");
