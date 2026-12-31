const $ = (id) => document.getElementById(id),
  world = $("world"),
  view = $("view"),
  panel = $("panel"),
  content = $("content");
const icon = (d) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  d +
  '"/></svg>';
for (let [k, d] of Object.entries({
  roster:
    "M2 20v-2a6 6 0 0 1 12 0v2M8 10a4 4 0 1 1 0-8 4 4 0 1 1 0 8M16 4a3 3 0 0 1 0 6m1 3q5 0 5 7",
  journal: "M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1zM12 5v15",
  data: "M3 6a9 3 0 1 0 18 0 9 3 0 1 0-18 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  home: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M10 10h4v4h-4z",
  close: "M6 6l12 12M6 18 18 6",
}))
  $(k).insertAdjacentHTML("afterbegin", icon(d));
const colors = [
    "#efb137",
    "#e75f39",
    "#b570ff",
    "#60baff",
    "#f07eab",
    "#59ce85",
    "#52d8de",
  ],
  states = {
    active: "#7deaa8",
    blocked: "#ff8569",
    done: "#92bfff",
    idle: "#bbb7b2",
    failed: "#ff6780",
  };
let agents = [],
  log = [],
  demo = true,
  elapsed = 0,
  mult = 1,
  paused = matchMedia("(prefers-reduced-motion: reduce)").matches,
  page = "",
  chosen = -1,
  units = [],
  zx = 0,
  zy = 0,
  w,
  h,
  z = 1,
  offset = 0;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
function sprite(c, i, frame = 0) {
  c.width = 24;
  c.height = 25;
  let ctx = c.getContext("2d"),
    paint = colors[i % 7],
    dark = "#100f20";
  function r(x, y, a, b, col) {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, a, b);
  }
  let hop = frame === 1 ? 1 : 0;
  for (let k = 0; k < 2; k++) {
    let x = 6 + 7 * k,
      y = 21 - ((frame === 1 && !k) || (frame === 2 && k) ? 1 : 0);
    r(x, y, 5, 4, dark);
    r(x + 1, y, 3, 2, "#886050");
  }
  ctx.translate(0, -hop);
  let rows = [
    "     ######",
    "   ##++++++##",
    "  #++ooooooo+#",
    " #+oooooooooss#",
    " #ooo######oos#",
    "#oo##......##os#",
    "#o#..........#s#",
    "#o#..y....y..#s#",
    "#s#..y....y..#s#",
    " #s#........#s#",
    "  #oo######ss#",
    "  #++ooooooos#",
    " #ossssyyssss#",
    " #sooooYYooos#",
    "#ossoooyyoosss#",
    "#os########sss#",
    "#sssoooooossss#",
    "  ############",
  ];
  rows.forEach((row, y) =>
    [...row].forEach((v, x) => {
      if (v != " ")
        r(
          x + 4,
          y + 5,
          1,
          1,
          {
            "#": dark,
            "+": "#fff1cc",
            o: paint,
            s: "#463a58",
            ".": "#201d30",
            y: "#ffda79",
            Y: "#fff9ce",
          }[v],
        );
    }),
  );
  if (!agents[i]?.parentId) {
    r(6, 2, 12, 5, dark);
    r(7, 3, 10, 3, "#ffbc32");
    for (let x of [7, 11, 15]) r(x, 1, 2, 3, "#ffe57d");
    r(11, 4, 2, 2, "#ff5834");
  } else {
    ctx.translate(19, 15);
    ctx.rotate(frame === 2 ? 0.52 : 0.16);
    r(-1, -6, 3, 13, dark);
    r(0, -5, 1, 11, "#db9957");
    if (i % 3 === 1) {
      r(-3, -7, 7, 5, dark);
      r(-2, -6, 5, 3, "#a5b0c7");
      r(-2, -6, 5, 1, "#f7ead1");
    } else if (i % 3 === 2) {
      r(-2, -9, 5, 6, dark);
      r(-1, -9, 3, 5, paint);
      r(0, -8, 1, 2, "white");
    } else {
      r(-1, -9, 3, 8, "#bfdfed");
      r(0, -10, 1, 8, "white");
      r(-3, -2, 7, 2, "#eab54f");
    }
    r(-1, 1, 3, 2, "#ffcb98");
  }
}
function locationAt(i) {
  let a = agents[i],
    v = a.pos || [50, 42];
  return v;
}
function fit(x = 50, y = 50, zoom = 1) {
  z = zoom;
  w = Math.max(innerWidth, (innerHeight * 1672) / 941) * z;
  h = (w * 941) / 1672;
  zx = innerWidth / 2 - (x * w) / 100;
  zy = innerHeight / 2 - (y * h) / 100;
  place();
}
function place() {
  zx = Math.min(0, Math.max(innerWidth - w, zx));
  zy = Math.min(
    0,
    Math.max(innerHeight * (innerWidth < 701 && chosen >= 0 ? 0.4 : 1) - h, zy),
  );
  Object.assign(world.style, {
    width: w + "px",
    height: h + "px",
    transform: "translate(" + zx + "px," + zy + "px)",
  });
  draw();
}
function zoomBy(f) {
  fit(
    ((innerWidth / 2 - zx) * 100) / w,
    ((innerHeight / 2 - zy) * 100) / h,
    Math.max(1, Math.min(2.6, z * f)),
  );
}
$("plus").onclick = () => zoomBy(1.25);
$("minus").onclick = () => zoomBy(0.8);
$("home").onclick = () => {
  hide();
  fit();
};
onresize = () => fit();
let drag,
  moved = false;
view.onpointerdown = (e) => {
  drag = [e.clientX, e.clientY, zx, zy];
  moved = false;
};
window.onpointermove = (e) => {
  if (!drag) return;
  let dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  if (Math.hypot(dx, dy) > 5) moved = true;
  if (moved) {
    zx = drag[2] + dx;
    zy = drag[3] + dy;
    place();
  }
};
window.onpointerup = window.onpointercancel = () => (drag = null);
view.onclick = (e) => {
  if (!moved && !e.target.closest("button")) hide();
};
view.onwheel = (e) => {
  e.preventDefault();
  zoomBy(e.deltaY > 0 ? 0.89 : 1.12);
};
function dot(a) {
  return '<i style="--s:' + states[a.status] + '"></i>';
}
function mount() {
  layout();
  units.forEach((u) => u.remove());
  units = agents.map((a, i) => {
    let b = document.createElement("button");
    b.className =
      "unit " +
      a.status +
      " " +
      (a.status === "blocked" ? "distress " : "") +
      (a.zone || "");
    b.innerHTML =
      "<span class=tag>" +
      dot(a) +
      (a.parentId ? "" : "♛ ") +
      esc(a.name) +
      (a.status === "blocked" || a.status === "failed" ? " !" : "") +
      "</span><canvas></canvas><b class=tool></b>";
    b.title = a.status + " · " + a.title;
    b.onclick = (e) => {
      if (!moved || !e.detail) inspect(i);
    };
    world.append(b);
    return b;
  });
  $("stats").innerHTML = Object.keys(states)
    .map((s) => {
      let n = agents.filter((a) => a.status === s).length;
      return n
        ? "<button data-filter=" +
            s +
            ">" +
            dot({ status: s }) +
            n +
            " " +
            s +
            "</button>"
        : "";
    })
    .filter(Boolean)
    .join("");
  $("stats")
    .querySelectorAll("[data-filter]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          roster();
          $("search").value = b.dataset.filter;
          $("search").dispatchEvent(new Event("input"));
        }),
    );
  label();
  draw();
}
function draw() {
  moveCrew();
  units.forEach((u, i) => {
    u.style.display = !i || Math.floor((i - 1) / 6) === offset ? "" : "none";
    let [x, y] = locationAt(i),
      f =
        !reduce && agents[i].status === "active"
          ? [0, 1, 0, 2][Math.floor(elapsed / 240 + i) % 4]
          : 0;
    u.style.left = x + "%";
    u.style.top = y + "%";
    if (u.frame !== f) {
      sprite(u.querySelector("canvas"), i, f);
      u.frame = f;
    }
    u.classList.toggle("chosen", i === chosen);
  });
}
function hide() {
  page = "";
  chosen = -1;
  panel.hidden = true;
  place();
}
$("close").onclick = hide;
onkeydown = (e) => {
  if (e.key === "Escape") hide();
};
function show(p, html) {
  page = p;
  panel.hidden = false;
  content.innerHTML = html;
  panel.scrollTop = 0;
  content.querySelectorAll("[data-agent]").forEach((b) => {
    b.onclick = () => inspect(+b.dataset.agent, true);
    if (b.querySelector("canvas"))
      sprite(b.querySelector("canvas"), +b.dataset.agent);
  });
}
function inspect(i, focus = false) {
  if (!agents[i]) return hide();
  chosen = i;
  if (i) offset = Math.floor((i - 1) / 6);
  label();
  let a = agents[i];
  if (focus || (innerWidth < 701 && page !== "detail")) {
    let [x, y] = a.target || locationAt(i);
    fit(x, y, z);
    if (innerWidth < 701) zy = innerHeight * 0.33 - (y * h) / 100;
    else zx -= 190;
    place();
  }
  show(
    "detail",
    "<div class=cap>" +
      esc(a.role) +
      "</div><h2>" +
      esc(a.name) +
      "</h2><div>" +
      dot(a) +
      a.status +
      " · " +
      (a.parentId
        ? "Reports to " + esc(agents[a.boss]?.name || a.parentId)
        : "Lead agent") +
      "</div><h3>" +
      esc(a.title) +
      "</h3>" +
      (a.at
        ? "<p class=sub>" +
          esc(new Date(a.at).toLocaleString()) +
          " · " +
          esc(zones[a.zone] || "Guild hall") +
          "</p>"
        : "") +
      ["done", "now", "next"]
        .map(
          (k, j) =>
            "<div class=cap>" +
            [
              "Last result",
              a.status === "blocked" ? "Blocked" : "Current update",
              "Up next",
            ][j] +
            "</div><p>" +
            esc(a[k]) +
            "</p>",
        )
        .join("") +
      "<button class=action id=back>All agents</button>" +
      (a.boss != null
        ? '<button class=action data-agent="' +
          (a.boss || 0) +
          '">Parent agent</button>'
        : ""),
  );
  $("back").onclick = roster;
  draw();
}
function roster() {
  show(
    "roster",
    "<div class=cap>Guild roster</div><h2>Agents (" +
      agents.length +
      ')</h2><input id=search placeholder="Search agents, tasks or status" aria-label="Search agents"><div id=rows>' +
      agents
        .map(
          (a, i) =>
            '<button class=row data-agent="' +
            i +
            '"><canvas></canvas><span>' +
            dot(a) +
            esc(a.name) +
            " · " +
            esc(a.status) +
            "<span class=sub>" +
            esc(a.title) +
            "</span></span></button>",
        )
        .join("") +
      "</div><p id=empty hidden>No matching agents</p>",
  );
  $("search").oninput = (e) => {
    let count = 0;
    [...$("rows").children].forEach((b, i) => {
      let ok = matches(agents[i], e.target.value);
      b.style.display = ok ? "" : "none";
      count += ok;
    });
    $("empty").hidden = !!count;
  };
}
function controls() {
  document.body.classList.toggle("paused", paused || reduce);
  $("pause").innerHTML = icon(paused ? "M7 4l12 8-12 8z" : "M8 5v14M16 5v14");
  $("pause").title = paused ? "Resume" : "Pause";
}

$("speed").onclick = () => {
  mult = mult === 16 ? 1 : mult * 2;
  $("speed").textContent = mult + "×";
};
for (let i = 0; i < 65; i++) {
  let p = document.createElement("div");
  p.className = "spark";
  p.style.cssText =
    "left:" +
    Math.random() * 99 +
    "%;top:" +
    (30 + Math.random() * 69) +
    "%;animation-delay:-" +
    Math.random() * 5 +
    "s";
  world.append(p);
}
let last = performance.now();
const zones = {
  forge: "Forge",
  library: "Library",
  hall: "Guild hall",
  review: "Council",
  test: "Training yard",
  conflict: "Duel",
  tavern: "Tavern",
  gate: "Village gate",
  tower: "Arcane tower",
};
const anchors = {
  forge: [27, 53],
  library: [70, 86],
  hall: [50, 44],
  review: [41, 66],
  test: [22, 81],
  conflict: [51, 69],
  tavern: [60, 69],
  gate: [50, 95],
  tower: [76, 54],
};
function say(msg) {
  $("news").textContent = msg;
  $("news").style.opacity = 1;
  clearTimeout(lastNotice);
  lastNotice = setTimeout(() => ($("news").style.opacity = 0), 3400);
}
function layout() {
  let slots = [];
  agents.forEach((a, i) => {
    let zone =
      a.status === "done"
        ? "tavern"
        : a.zone ||
          ["hall", "forge", "tower", "test", "library", "review", "tavern"][
            i % 7
          ];
    if (i && i % 6 === 1) {
      slots = [agents[0].target];
    }
    let [x, y] = anchors[zone] || anchors.hall;

    let options = [
      [x, y],
      [x - 9, y + 3],
      [x + 9, y + 3],
      [x - 5, y - 13],
      [x + 5, y - 13],
      [x - 14, y - 10],
      [x + 14, y - 10],
      ...Object.values(anchors),
      [35, 43],
      [64, 43],
      [38, 80],
      [53, 81],
    ];
    a.target = options.find(
      ([u, v]) =>
        u > 9 &&
        u < 91 &&
        v > 28 &&
        v < 90 &&
        slots.every(([a, b]) => Math.abs(u - a) > 8 || Math.abs(v - b) > 12),
    ) || [x, y];
    slots.push(a.target);
    a.zone = zone;
    a.pos = a.pos || (a.arrive && !paused ? [50, 95] : [...a.target]);
    a.arrive = false;
  });
}
let lastMove = 0;
function moveCrew() {
  let dt = Math.min(120, Math.max(0, elapsed - lastMove));
  lastMove = elapsed;
  agents.forEach((a, i) => {
    if (!a.target) return;
    let [x, y] = a.pos,
      [tx, ty] = a.target;
    let dx = tx - x,
      dy = ty - y;
    if (!reduce && a.status === "active" && Math.hypot(dx, dy) < 3) {
      dx += Math.sin(elapsed / 1300 + i * 2) * 1.35;
      dy += Math.cos(elapsed / 880 + i) * 0.55;
    }
    let f = Math.min(1, (dt * 0.017) / Math.max(0.1, Math.hypot(dx, dy)));
    a.pos = [x + dx * f, y + dy * f];
  });
}
function refresh() {
  let scroll = panel.scrollTop,
    q = $("search")?.value,
    focused = document.activeElement === $("search");
  mount();
  if (page === "detail") inspect(chosen);
  if (page === "journal") journal();

  if (page === "roster") {
    roster();
    $("search").value = q || "";
    $("search").dispatchEvent(new Event("input"));
    if (focused) $("search").focus();
  }
  panel.scrollTop = scroll;
}
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
paused = false;
const endpoint = "/api/v1/guild";
const locations = {
  coordinate: "hall",
  build: "forge",
  research: "library",
  test: "test",
  review: "review",
  design: "tower",
  wait: "tavern",
};
const demoCrew = [
  [
    "Atlas",
    "Coordinator",
    "Plan the release",
    "coordinate",
    "Split the release into six tasks.",
    "Review the team’s progress.",
    "Check the final build.",
  ],
  [
    "Ember",
    "Developer",
    "Build the importer",
    "build",
    "Mapped the input columns.",
    "Implement duplicate detection.",
    "Hand the build to Rook.",
  ],
  [
    "Iris",
    "Designer",
    "Review the onboarding flow",
    "design",
    "Sketched a shorter setup flow.",
    "Compare two layouts.",
    "Share the selected design.",
  ],
  [
    "Rook",
    "QA",
    "Verify CSV import",
    "test",
    "Prepared ten sample files.",
    "Waiting for the importer build.",
    "Run the sample suite.",
  ],
  [
    "Quill",
    "Researcher",
    "Check format compatibility",
    "research",
    "Catalogued the CSV variants.",
    "Review date formats.",
    "Update the compatibility guide.",
  ],
  [
    "Moss",
    "Reviewer",
    "Review accessibility",
    "review",
    "Checked keyboard navigation.",
    "Test the error states.",
    "Send findings to Iris.",
  ],
  [
    "Echo",
    "Writer",
    "Draft release notes",
    "wait",
    "Wrote the first draft.",
    "Draft ready for review.",
    "Wait for sign-off.",
  ],
].map(([name, role, title, activity, done, now, next], i) => ({
  agentId: name,
  parentId: i === 3 ? "Ember" : i ? "Atlas" : null,
  name,
  role,
  title,
  activity,
  done,
  now,
  next,
  status: i === 3 ? "blocked" : i === 6 ? "done" : "active",
}));
const script = [
  [1, "review", "Reviewing the importer patch."],
  [4, "review", "Shared format findings with Atlas."],
  [1, "build", "Packaged the importer build."],
  [3, "test", "Running ten sample files."],
  [5, "design", "Reviewing the error states with Iris."],
  [4, "wait", "Compatibility guide updated.", "done"],
  [3, "test", "One file has a malformed date.", "blocked"],
  [1, "build", "Adding date validation."],
  [2, "review", "Sent the new layout for review."],
  [6, "research", "Adding the validation change to release notes."],
  [3, "test", "Rerunning the suite."],
  [5, "wait", "Sent accessibility findings.", "done"],
  [3, "wait", "All ten samples passed.", "done"],
  [0, "review", "Checking the final build."],
];
let token = "",
  current = null,
  position = 0,
  live = true,
  connection = "Demo",
  timer = 0,
  epoch = 0,
  clock = 0,
  pending = null,
  lastNotice,
  failures = 0;
function matches(a, q) {
  q = q.trim().toLowerCase();
  return Object.hasOwn(states, q)
    ? q === a.status
    : [a.name, a.agentId, a.role, a.title, a.now, a.status]
        .join(" ")
        .toLowerCase()
        .includes(q);
}
function label() {
  $("source").textContent = !live ? "Replay" : demo ? "Demo" : connection;
  $("runName").textContent = current?.runId || "Select a run";
  $("runName").title = $("runName").textContent;
  $("groups").hidden = agents.length <= 7;
  $("group").textContent =
    offset + 1 + " / " + Math.ceil((agents.length - 1) / 6);
  $("speed").hidden = !demo && live;
  $("time").hidden = !current?.events.length;
  $("edge").textContent = demo ? "End" : "Latest";
  $("clock").textContent = position + " / " + (current?.events.length || 0);
  $("scrub").max = current?.events.length || 1;
  $("scrub").value = position;
  $("scrub").min = current?.base.length ? 0 : 1;
}
function journal() {
  show(
    "journal",
    "<div class=cap>" +
      esc(current?.runId || "Activity") +
      "</div><h2>Activity</h2>" +
      (log
        .map(
          ([i, msg, time, status]) =>
            '<button class=row data-agent="' +
            i +
            '"><span>' +
            dot({ status }) +
            esc(agents[i].name) +
            " · " +
            esc(time) +
            "<span class=sub>" +
            esc(msg) +
            "</span></span></button>",
        )
        .join("") || "<p>No events at this point.</p>"),
  );
}
function render(n, animate = false) {
  if (!current) return;
  let old = new Map(agents.map((a) => [a.agentId, a.pos])),
    selected = agents[chosen]?.agentId;
  position = Math.min(current.events.length, n);
  let rows = new Map(current.base.map((a) => [a.agentId, a]));
  let events = current.events.slice(0, position);
  for (const e of events)
    if (e.agent.status === "retired") rows.delete(e.agent.agentId);
    else rows.set(e.agent.agentId, e.agent);
  const list = Array.from(rows.values()).sort(
    (a, b) => Number(!!a.parentId) - Number(!!b.parentId),
  );
  const ids = new Map(list.map((a, i) => [a.agentId, i]));
  agents = list.map((a) => ({
    ...a,
    boss: ids.get(a.parentId),
    zone: locations[a.activity] || "hall",
    pos: animate ? old.get(a.agentId) : null,
    arrive: animate && !old.has(a.agentId),
    done: a.done || "No completed work reported.",
    now: a.now || "No current update.",
    next: a.next || "No next step reported.",
  }));
  log = events
    .filter(({ agent: a }) => ids.has(a.agentId))
    .map(({ agent: a, revision }) => [
      ids.get(a.agentId),
      a.now || a.done || a.title,
      demo ? "Event " + revision : new Date(a.at).toLocaleTimeString(),
      a.status,
    ])
    .reverse();
  if (selected) {
    chosen = ids.get(selected) ?? -1;
    if (page === "detail" && chosen < 0) {
      page = "";
      panel.hidden = true;
    }
  }
  offset = Math.min(
    offset,
    Math.max(0, Math.ceil((agents.length - 1) / 6) - 1),
  );
  refresh();
}
function demoMode() {
  epoch++;
  clearTimeout(timer);
  token = "";
  demo = true;
  live = true;
  pending = null;
  paused = false;
  clock = 0;
  mult = 1;
  $("speed").textContent = "1×";
  controls();
  hide();
  offset = 0;
  const crew = structuredClone(demoCrew);
  const events = script.map(([i, activity, now, status = "active"], j) => {
    let a = crew[i];
    Object.assign(a, { activity, now, status });
    if (status === "done") {
      a.done = now;
      a.next = "Awaiting a new assignment.";
    }
    return { agent: { ...a }, revision: j + 1 };
  });
  current = { runId: "Demo crew", events, base: demoCrew };
  render(0);
  fit();
}
function seek(n) {
  live = false;
  paused = true;
  clock = 0;
  controls();
  render(n);
}
function catchUp() {
  live = true;
  paused = false;
  clock = 0;
  controls();
  if (pending) {
    current = pending;
    pending = null;
  }
  if (current) render(current.events.length);
  label();
}
$("pause").onclick = () => {
  if (paused && live && !demo) return catchUp();
  paused = !paused;
  controls();
};
$("rewind").onclick = () => {
  seek(current.base.length ? 0 : 1);
  paused = false;
  controls();
};
$("edge").onclick = () => (demo ? seek(current.events.length) : catchUp());
$("scrub").oninput = (e) => seek(+e.target.value);
function tick(t) {
  const delta = Math.min(150, t - last);
  if (delta >= 32) {
    last = t;
    if (!document.hidden && !paused) {
      elapsed += delta;
      if (current && (demo || !live)) {
        clock += delta * mult;
        if (clock >= (demo && live ? 4800 : 1000)) {
          clock = 0;
          if (position < current.events.length) render(position + 1, !reduce);
          else if (demo) {
            live = true;
            render(0);
          } else catchUp();
        }
      }
      draw();
    }
  }
  requestAnimationFrame(tick);
}
function cycle(step) {
  hide();
  offset =
    (offset + step + Math.ceil((agents.length - 1) / 6)) %
    Math.ceil((agents.length - 1) / 6);
  fit();
  label();
}
$("prev").onclick = () => cycle(-1);
$("more").onclick = () => cycle(1);
async function request(run = "", tag = "", key = token) {
  let r = await fetch(
    endpoint + (run ? "?run=" + encodeURIComponent(run) : ""),
    {
      headers: {
        Authorization: "Bearer " + key,
        ...(tag ? { "If-None-Match": '"' + tag + '"' } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (r.status === 304) return null;
  if (!r.ok) {
    let error = new Error(
      (await r.json().catch(() => null))?.error ||
        "API unavailable (" + r.status + ")",
    );
    error.status = r.status;
    throw error;
  }
  return r.json();
}
async function poll(run, rev) {
  if (rev !== epoch || demo) return;
  if (!document.hidden) {
    try {
      let result = await request(run, (pending || current)?.revision);
      if (rev !== epoch) return;
      failures = 0;
      connection = "Live";
      if (result) {
        if (paused || !live) pending = result;
        else {
          let animate = !!current && !reduce;
          current = result;
          render(result.events.length, animate);
        }
      }
    } catch (e) {
      if (rev !== epoch) return;
      failures++;
      connection = "Offline";
      if (e.status === 401) {
        demoMode();
        runs("Read key rejected. Connect again.");
        return;
      }
      if (failures === 1) say("Feed offline · retrying automatically");
    }
    label();
  }
  if (rev === epoch)
    timer = setTimeout(
      () => poll(run, rev),
      Math.min(60000, 5000 * 2 ** failures),
    );
}
function openRun(run, key) {
  clearTimeout(timer);
  epoch++;
  token = key;
  live = true;
  paused = false;
  demo = false;
  failures = 0;
  pending = current = null;
  connection = "Connecting";
  agents = [];
  log = [];
  offset = 0;
  chosen = -1;
  page = "";
  panel.hidden = true;
  mount();
  fit();
  controls();
  poll(run, epoch);
}
function runs(message = "") {
  show(
    "runs",
    '<div class=cap>Agent Guild</div><h2>Connect a run</h2><p>Enter the read key for this deployment. It stays in memory until you reload or return to the demo.</p><label for=read>Read key</label><input id=read type=password autocomplete=off placeholder="' +
      (token ? "Using current key" : "GUILD_READ_KEY") +
      '"><button id=list class=action>Find runs</button><button id=sample class=action>' +
      (token ? "Disconnect" : "Run demo") +
      "</button><p id=error class=sub role=status></p><div id=results></div><p class=sub>Agents send updates to<br><code>POST /api/v1/guild</code></p><button id=api class=action>API example</button>",
  );
  $("error").textContent = message;
  $("sample").onclick = demoMode;
  $("api").onclick = api;
  const btn = $("list"),
    err = $("error"),
    out = $("results"),
    input = $("read");
  btn.onclick = async () => {
    let key = input.value.trim() || token;
    if (!key) {
      err.textContent = "Enter a read key first.";
      return;
    }
    btn.disabled = true;
    err.textContent = "Checking runs…";
    out.replaceChildren();
    try {
      let { runs } = await request("", "", key);
      err.textContent = runs.length
        ? "Select a run to follow."
        : "No runs yet. Send a first event, then choose Find runs again.";
      for (let id of runs) {
        let b = document.createElement("button");
        b.className = "row";
        b.textContent = id;
        b.onclick = () => openRun(id, key);
        out.append(b);
      }
    } catch (e) {
      err.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") btn.click();
  };
  if (token) btn.click();
}
function api() {
  show(
    "api",
    "<div class=cap>HTTP API</div><h2>Send an update</h2><p>Send JSON from a trusted backend. Keep the write key out of browser code.</p><code>POST " +
      esc(location.origin) +
      endpoint +
      "<br>Authorization: Bearer $GUILD_WRITE_KEY<br>Content-Type: application/json</code><pre id=example></pre><p class=sub>Use a unique eventId per update. Keep it unchanged on retries. Later updates can omit unchanged fields.</p><button class=action id=connect>Connect a run</button>",
  );
  $("example").style.whiteSpace = "pre-wrap";
  $("example").textContent = JSON.stringify(
    {
      runId: "release-1",
      events: [
        {
          eventId: "job-1",
          agentId: "lead",
          name: "Atlas",
          title: "Verify release",
          activity: "test",
          status: "active",
          done: "Built package",
          now: "Running checks",
          next: "Review results",
        },
      ],
    },
    null,
    2,
  );
  $("connect").onclick = () => runs();
}
for (let [key, fn] of Object.entries({
  source: runs,
  data: runs,
  roster,
  journal,
}))
  $(key).onclick = () => {
    if (page === fn.name) hide();
    else {
      chosen = -1;
      place();
      fn();
    }
  };
demoMode();
requestAnimationFrame(tick);
