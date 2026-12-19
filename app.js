"use strict";

/* =========================================================================
 * Robot Navigation Studio — frontend
 * Pure vanilla JS + Canvas; all algorithms run on the Python backend.
 * ========================================================================= */

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const ctx = canvas.getContext("2d");

const ROBOT_COLORS = ["#1974ef", "#00866e", "#dd7907", "#cc409d", "#7951dc", "#d04138"];
const COLORS = {
  obstacle: "#365e96",
  free: "#fafdff",
  explored: "rgba(42, 154, 255, 0.36)",
  cpath: "#dd7907",
  fpath: "#e02c60",
  start: "#00866e",
  goal: "#e02c60",
  robot: "#ffffff",
};

const SPEEDS = [5, 20, 80, 300, 1200, 5000, 20000, 80000];

/* ------------------------------------------------------------ global state */

const S = {
  maze: null,           // {rows, cols, grid, start, goal}
  cell: 10,
  tab: "search",
  tool: "obstacle",
  raf: null,            // current animation loop handle
  anim: null,           // active animation controller
  editingEnabled: true,
  ql: null,             // last q-learning result (for policy overlay)
  bench: null,
};

/* ------------------------------------------------------------------- utils */

function algorithmName(label) {
  return label.replace(/ \((Breadth-First|Depth-First|Uniform-Cost|Greedy)\)/, "")
    .replace(" (Manhattan)", "（曼哈顿距离）").replace(" (Euclidean)", "（欧氏距离）");
}

function mazeName(name) {
  const types = {example: "示例", small: "小型", medium: "中型", large: "大型",
    rooms: "房间", walls: "墙体", lattice: "点阵"};
  const match = name.match(/^(\w+?)[_ ](\d+)x(\d+)(?:[_ ](rnd )?(\d+)%?)?(?:\.txt)?$/);
  if (!match || !types[match[1]]) return name;
  const [, type, rows, cols, random, density] = match;
  return types[type] + " " + rows + "×" + cols + (random ? " 随机" : "") + (density ? " " + density + "%" : "");
}

const coordinationNotes = {
  "highest priority: keeps its chosen algorithm": "优先级最高，沿用所选算法",
  "no collision-free schedule found; showing uncoordinated path": "未找到无碰撞方案，显示原始路径",
  "re-planned with space-time A* (waits for earlier robots)": "使用时空 A* 重新规划，等待高优先级小老鼠通过",
};

function errorMessage(err) {
  const msg = err.message;
  if (/Failed to fetch|NetworkError|Load failed/.test(msg)) return "请检查网络连接";
  if (/too large|120x120/.test(msg)) return "数据量过大，请缩小迷宫尺寸";
  if (/unknown maze file/.test(msg)) return "找不到该迷宫文件，请刷新页面";
  if (/outside the grid/.test(msg)) return "起点或终点超出迷宫范围";
  if (/is an obstacle/.test(msg)) return "起点或终点不能位于障碍物上";
  if (/only 0|invalid literal/.test(msg)) return "请检查数字格式，迷宫格子只能填写 0 或 1";
  if (/grid line|expected|maze file|unpack/.test(msg)) return "请检查迷宫行列数及起点、终点坐标的格式";
  console.error(err);
  return "操作失败，请检查输入参数和服务状态";
}

function toast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), ms);
}


const engine = new Worker('engine.js');
const requests = new Map();
let nextId = 0, failure;
function failEngine(message) {
  failure = new Error(message);
  for (const task of requests.values()) task.reject(failure);
  requests.clear();
  $('server-status').textContent = '加载失败，请刷新页面';
  $('server-status').className = 'badge err';
}
engine.onerror = () => failEngine('加载失败');
engine.onmessage = ({data}) => {
  if (data.failure) return failEngine(data.failure);
  if (data.ready) { $('server-status').textContent = '已就绪'; return; }
  const task = requests.get(data.id);
  requests.delete(data.id);
  if (data.error) task.reject(new Error(data.error));
  else task.resolve(data.result);
};
function api(path, body) {
  if (failure) return Promise.reject(failure);
  return new Promise((resolve,reject) => {
    const id = ++nextId;
    requests.set(id,{resolve,reject});
    engine.postMessage({id,path,body});
  });
}
function stopAnimation() {
  if (S.raf) cancelAnimationFrame(S.raf);
  S.raf = null;
  S.anim = null;
  setRunButtons(null);
}

function speedFromSlider(id) {
  return SPEEDS[parseInt($(id).value, 10)];
}

function setRunButtons(kind) {
  // kind: 'search' | 'multi' | 'rrt' | 'dyn' | 'dynmanual' | null
  $("btn-search-pause").disabled = kind !== "search";
  $("btn-search-step").disabled = kind !== "search";
  $("btn-search-instant").disabled = kind !== "search";
  $("btn-multi-pause").disabled = kind !== "multi";
  $("btn-multi-instant").disabled = kind !== "multi";
  $("btn-rrt-pause").disabled = kind !== "rrt";
  $("btn-rrt-instant").disabled = kind !== "rrt";
  $("btn-dyn-pause").disabled = !(kind === "dyn" || kind === "dynmanual");
  $("btn-dyn-stop").disabled = !(kind === "dyn" || kind === "dynmanual");
}

/* =====================================================================
 * Maze handling
 * ===================================================================== */

function baseCanvas() { return baseCanvas.c || (baseCanvas.c = document.createElement("canvas")); }
function exploredCanvas() { return exploredCanvas.c || (exploredCanvas.c = document.createElement("canvas")); }

function layoutCanvas(rows, cols) {
  const wrap = $("canvas-wrap");
  const availW = Math.max(320, wrap.clientWidth - 24);
  const availH = 620;
  S.cell = Math.max(1, Math.floor(Math.min(availW / cols, availH / rows)));
  canvas.width = S.cell * cols;
  canvas.height = S.cell * rows;
  canvas.style.setProperty("--ratio", canvas.width / canvas.height);
  for (const c of [baseCanvas(), exploredCanvas()]) {
    c.width = canvas.width;
    c.height = canvas.height;
  }
  ctx.imageSmoothingEnabled = false;
}

function setMaze(m) {
  S.maze = m;
  S.ql = null;
  layoutCanvas(m.rows, m.cols);
  paintBase();
  clearExplored();
  render();
  $("maze-info").textContent = `${m.rows}×${m.cols} · 起点 (${m.start}) · 终点 (${m.goal})`;
}

function paintBase() {
  const m = S.maze, cell = S.cell, b = baseCanvas().getContext("2d");
  b.fillStyle = COLORS.free;
  b.fillRect(0, 0, canvas.width, canvas.height);
  b.fillStyle = COLORS.obstacle;
  for (let r = 0; r < m.rows; r++)
    for (let c = 0; c < m.cols; c++)
      if (m.grid[r][c] === 1) b.fillRect(c * cell, r * cell, cell, cell);
  if (cell >= 8) {                      // subtle grid lines on small mazes
    b.strokeStyle = "rgba(54,105,169,0.18)";
    b.lineWidth = 1;
    b.beginPath();
    for (let r = 0; r <= m.rows; r++) { b.moveTo(0, r * cell + 0.5); b.lineTo(canvas.width, r * cell + 0.5); }
    for (let c = 0; c <= m.cols; c++) { b.moveTo(c * cell + 0.5, 0); b.lineTo(c * cell + 0.5, canvas.height); }
    b.stroke();
  }
  // start / goal markers live on the base layer
  markCell(b, m.start, COLORS.start);
  markCell(b, m.goal, COLORS.goal);
}

function markCell(g, cell, color, symbol = color === COLORS.start ? "起" : "终") {
  const m = S.maze, sz = S.cell;
  g.strokeStyle = color;
  g.lineWidth = 2;
  const x = cell[1] * sz + 1, y = cell[0] * sz + 1, w = sz - 2, h = sz - 2;
  g.strokeRect(x, y, w, h);
  if (sz >= 10) {
    g.font = `${Math.floor(sz * 0.45)}px system-ui`;
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(symbol, x + w / 2, y + h / 2 + 1);
  }
}

function paintCellOn(g, cell, color) {
  g.fillStyle = color;
  g.fillRect(cell[1] * S.cell, cell[0] * S.cell, S.cell, S.cell);
}

function clearExplored() {
  exploredCanvas().getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
}

function drawPath(g, path, color, width) {
  if (!path || path.length < 2) return;
  const cell = S.cell;
  g.strokeStyle = color;
  g.lineWidth = width || Math.max(2, cell * 0.32);
  g.lineJoin = "round";
  g.lineCap = "round";
  g.beginPath();
  g.moveTo((path[0][1] + 0.5) * cell, (path[0][0] + 0.5) * cell);
  for (let i = 1; i < path.length; i++)
    g.lineTo((path[i][1] + 0.5) * cell, (path[i][0] + 0.5) * cell);
  g.stroke();
}

function drawRobot(g, cell, color) {
  const x = (cell[1] + 0.5) * S.cell, y = (cell[0] + 0.5) * S.cell;
  const rad = Math.max(3, S.cell * 0.36);
  if (S.cell >= 20) {
    g.save();
    g.translate(x, y);
    g.scale(rad / 20, rad / 20);
    g.strokeStyle = "#183b68";
    g.lineWidth = 1.6;
    function oval(x, y, w, h, fill, outline = true) {
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      if (outline) g.stroke();
    }
    for (const side of [-1, 1]) {
      oval(side * 13, -11, 10, 10, color);
      oval(side * 13, -11, 6, 6, "#ffb2c3", false);
    }
    oval(0, 2, 16, 16, color);
    oval(0, 10, 10, 7, "#fff4ee", false);
    for (const side of [-1, 1]) {
      oval(side * 6, 0, 2.5, 3.5, "#15345c", false);
      oval(side * 6 - .6, -1, .9, .9, "white", false);
      oval(side * 11, 6, 3, 2, "#ffafbd", false);
    }
    oval(0, 8, 3, 2, "#e66586");
    g.restore();
    return;
  }
  g.beginPath();
  g.arc(x, y, rad, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = "#143968";
  g.lineWidth = 1.5;
  g.stroke();
}

function pathFromParents(parents, node) {
  const path = [];
  let cur = node ? `${node[0]},${node[1]}` : null;
  const seen = new Set();
  while (cur != null && !seen.has(cur)) {
    seen.add(cur);
    const [r, c] = cur.split(",").map(Number);
    path.push([r, c]);
    cur = parents.get(cur);
  }
  return path.reverse();
}

/* grid-mode composite: base + explored + overlays are drawn by the caller */
function render(overlayFn) {
  ctx.drawImage(baseCanvas(), 0, 0);
  if ($("show-explored") && $("show-explored").checked) ctx.drawImage(exploredCanvas(), 0, 0);
  if (overlayFn) overlayFn(ctx);
  else if (S.maze && S.tab === "search") drawRobot(ctx, S.maze.start, COLORS.robot);
}

/* ------------------------------------------------------- maze interaction */

canvas.addEventListener("pointerdown", (e) => { canvas._painting = true; applyTool(e); });
canvas.addEventListener("pointermove", (e) => { if (canvas._painting) applyTool(e); });
window.addEventListener("pointerup", () => { canvas._painting = false; });

function cellFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / (rect.width / S.maze.cols));
  const y = Math.floor((e.clientY - rect.top) / (rect.height / S.maze.rows));
  return (x < 0 || y < 0 || x >= S.maze.cols || y >= S.maze.rows) ? null : [y, x];
}

function applyTool(e) {
  if (!S.editingEnabled && !S.anim?.manualEdit) return;
  const cellPos = cellFromEvent(e);
  if (!cellPos) return;
  const m = S.maze;
  const [r, c] = cellPos;
  const tool = document.querySelector("input[name=tool]:checked").value;

  if (tool === "start" || tool === "goal") {
    if (m.grid[r][c] === 1) return;
    if (tool === "start" && m.goal[0] === r && m.goal[1] === c) return;
    if (tool === "goal" && m.start[0] === r && m.start[1] === c) return;
    if (tool === "start") m.start = [r, c]; else m.goal = [r, c];
    paintBase();
    render();
    if (S.anim?.manualEdit) manualGridChanged();
    return;
  }

  const newVal = tool === "obstacle" ? 1 : 0;
  if (m.grid[r][c] === newVal) return;
  if (S.anim?.manualEdit && sameCell(S.anim.pos || m.start, [r, c])) return;
  if (r === m.goal[0] && c === m.goal[1]) return;
  m.grid[r][c] = newVal;
  paintCellOn(baseCanvas().getContext("2d"), [r, c], newVal ? COLORS.obstacle : COLORS.free);
  markCell(baseCanvas().getContext("2d"), m.start, COLORS.start);
  markCell(baseCanvas().getContext("2d"), m.goal, COLORS.goal);
  if (S.cell >= 8) {  // restore grid line under the cell
    const b = baseCanvas().getContext("2d");
    b.strokeStyle = "rgba(54,105,169,0.18)";
    b.strokeRect(c * S.cell + 0.5, r * S.cell + 0.5, S.cell, S.cell);
  }
  render();
  if (S.anim?.manualEdit) manualGridChanged();
}

/* ============================================================ tabs */

const TABS = ["search", "dynamic", "multi", "ql", "rrt", "bench"];
const LEGENDS = {
  search: [["已探索区域", COLORS.explored], ["当前路径", COLORS.cpath], ["最终路径", COLORS.fpath],
           ["起点", COLORS.start], ["终点", COLORS.goal]],
  dynamic: [["重规划时探索的区域", COLORS.explored], ["当前路线", COLORS.cpath],
            ["动态障碍物", "#d04138"], ["起点", COLORS.start], ["终点", COLORS.goal]],
  multi: ROBOT_COLORS.map((c, i) => [`小老鼠 ${i + 1}`, c]),
  ql: [["贪心路径", COLORS.fpath], ["策略箭头", "#466589"], ["起点", COLORS.start], ["终点", COLORS.goal]],
  rrt: [["搜索树", "#1974ef"], ["原始路径", COLORS.cpath], ["平滑路径", COLORS.fpath], ["起点", COLORS.start], ["终点", COLORS.goal]],
  bench: [],
};

function switchTab(tab) {
  stopAnimation();
  S.tab = tab;
  S.ql = null;
  for (const t of TABS) {
    $(`panel-${t === "search" ? "search" : t}`).classList.toggle("hidden", t !== tab);
    $(`stats-${t === "search" ? "search" : t}`).classList.add("hidden");
  }
  for (const t of ["dynamic", "multi", "ql", "rrt", "bench"])
    $(`stats-${t}`).classList.add("hidden");
  $("stats-search").classList.add("hidden");
  $("compare-wrap").classList.add("hidden");
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $("legend").innerHTML = LEGENDS[tab]
    .map(([name, col]) => `<div><span class="swatch" style="background:${col}"></span>${name}</div>`)
    .join("");
  if (tab === "rrt") setMazeContinuousPlaceholder();
  else setMaze(S.maze);
}

document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

/* continuous mode (RRT) renders on a plain canvas */
function setMazeContinuousPlaceholder() {
  canvas.width = 1000;
  canvas.height = 620;
  canvas.style.setProperty("--ratio", canvas.width / canvas.height);
  const g = ctx;
  g.fillStyle = "#fafdff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#466589";
  g.textAlign = "center";
  g.font = "18px system-ui";
  g.fillText("点击“生成搜索树”，开始连续空间路径规划", canvas.width / 2, canvas.height / 2);
}

/* ============================================================ SEARCH tab */

async function runSearch(algoKey) {
  stopAnimation();
  const algo = algoKey || $("search-algo").value;
  let res;
  try {
    res = await api("/api/solve", { maze: S.maze, algorithm: algo });
  } catch (err) { toast(errorMessage(err)); return; }
  if (!res.found) {
    toast("无法从起点到达终点，请尝试擦除部分障碍物");
    return;
  }
  $("stats-search").classList.remove("hidden");
  const players = [{
    res, idx: 0, parents: new Map(), path: null,
    walkIdx: 0, color: COLORS.exploredEdge || "#1974ef",
  }];
  const sp = {
    players, phase: "search", playing: true, speed: speedFromSlider("search-speed"),
    done: false, manualEdit: false, isSearch: true,
  };
  S.anim = sp;
  setRunButtons("search");
  renderSearchStats(sp);

  const tick = (ts) => {
    const dt = Math.min(0.1, (ts - (tick.last || ts)) / 1000);
    tick.last = ts;
    if (sp.playing) advanceSearch(sp, dt);
    renderSearch(sp);
    renderSearchStats(sp);
    if (!sp.done) S.raf = requestAnimationFrame(tick);
    else setRunButtons(null);
  };
  S.raf = requestAnimationFrame(tick);
}

function advanceSearch(sp, dt) {
  if (sp.phase === "search") {
    let n = Math.min(Math.max(1, Math.round(sp.speed * dt)), 24000);
    const p = sp.players[0], ex = p.res.explored;
    const g = exploredCanvas().getContext("2d");
    while (n-- > 0 && p.idx < ex.length) {
      const ev = ex[p.idx++];
      p.parents.set(`${ev[0]},${ev[1]}`, ev[2] >= 0 ? `${ev[2]},${ev[3]}` : null);
      paintCellOn(g, [ev[0], ev[1]], COLORS.explored);
    }
    if (p.idx >= ex.length) sp.phase = "walk";
  } else {
    const p = sp.players[0];
    p.walkIdx = Math.min(p.res.path.length - 1, p.walkIdx + Math.max(1, sp.speed * dt) / 12);
    if (p.walkIdx >= p.res.path.length - 1) sp.done = true;
  }
}

function renderSearch(sp) {
  render((g) => {
    const p = sp.players[0];
    if (sp.phase === "search" && $("show-cpath").checked) {
      const last = p.res.explored[p.idx - 1];
      if (last) drawPath(g, pathFromParents(p.parents, [last[0], last[1]]), COLORS.cpath);
    } else {
      const upto = p.res.path.slice(0, Math.floor(p.walkIdx) + 1);
      drawPath(g, upto, COLORS.fpath);
      drawRobot(g, upto[upto.length - 1], COLORS.robot);
    }
  });
}

function renderSearchStats(sp) {
  const p = sp.players[0];
  const searchTotal = p.res.explored.length;
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  if (sp.phase === "search") {
    $("search-stats").innerHTML =
      row("算法", algorithmName(p.res.label)) +
      row("扩展进度", `${p.idx} / ${searchTotal}`) +
      row("扩展节点数", searchTotal) +
      row("搜索耗时", p.res.time_ms + " 毫秒");
  } else {
    $("search-stats").innerHTML =
      row("算法", algorithmName(p.res.label)) +
      row("找到路径", "是") +
      row("路径长度", p.res.path_cost + " 步") +
      row("扩展节点数", p.res.nodes_expanded) +
      row("搜索耗时", p.res.time_ms + " 毫秒") +
      row("候选节点数峰值", p.res.max_frontier) +
      row("访问节点总数", p.res.visited_count);
  }
}

$("btn-run-search").addEventListener("click", () => runSearch());
$("btn-search-pause").addEventListener("click", () => {
  const sp = S.anim; if (!sp) return;
  sp.playing = !sp.playing;
  $("btn-search-pause").textContent = sp.playing ? "暂停" : "继续";
});
$("btn-search-step").addEventListener("click", () => {
  const sp = S.anim; if (!sp) return;
  sp.playing = false; $("btn-search-pause").textContent = "继续";
  advanceSearch(sp, 1 / 30);
  renderSearch(sp); renderSearchStats(sp);
});
$("btn-search-instant").addEventListener("click", () => {
  const sp = S.anim; if (!sp) return;
  const p = sp.players[0];
  if (sp.phase === "search") {
    const g = exploredCanvas().getContext("2d");
    const ex = p.res.explored;
    while (p.idx < ex.length) {
      const ev = ex[p.idx++];
      p.parents.set(`${ev[0]},${ev[1]}`, ev[2] >= 0 ? `${ev[2]},${ev[3]}` : null);
      paintCellOn(g, [ev[0], ev[1]], COLORS.explored);
    }
    sp.phase = "walk";
  }
  p.walkIdx = p.res.path.length - 1;
  sp.done = true;
  renderSearch(sp); renderSearchStats(sp);
  setRunButtons(null);
});
$("search-speed").addEventListener("input", () => {
  $("search-speed-label").textContent = SPEEDS[+$("search-speed").value].toLocaleString() + " 步/秒";
  if (S.anim?.isSearch) S.anim.speed = speedFromSlider("search-speed");
});
$("search-speed").dispatchEvent(new Event("input"));

async function compareAll() {
  toast("正在运行全部 6 种算法…");
  const keys = ["bfs", "dfs", "ucs", "greedy", "astar_man", "astar_euc"];
  const jobs = keys.map((k) => api("/api/solve", { maze: S.maze, algorithm: k }));
  const results = await Promise.all(jobs);
  $("stats-search").classList.remove("hidden");
  $("compare-wrap").classList.remove("hidden");
  const th = `<tr><th>算法</th><th>找到路径</th><th>路径长度</th><th>扩展节点数</th><th>候选节点峰值</th><th>访问节点数</th><th>耗时（毫秒）</th></tr>`;
  const rows = results.map((r) =>
    `<tr><td>${algorithmName(r.label)}</td><td>${r.found ? "✓" : "✗"}</td><td>${r.path_cost}</td>` +
    `<td>${r.nodes_expanded}</td><td>${r.max_frontier}</td><td>${r.visited_count}</td>` +
    `<td>${r.time_ms.toFixed(2)}</td></tr>`).join("");
  $("compare-table").innerHTML = th + rows;
  const best = results.filter((r) => r.found).reduce((a, b) => (b.nodes_expanded < a.nodes_expanded ? b : a));
  toast(`扩展节点最少的是 ${algorithmName(best.label)}（${best.nodes_expanded} 个）`, 4000);
}
$("btn-compare").addEventListener("click", compareAll);

/* ============================================================ DYNAMIC tab */

async function runDynamicSim() {
  stopAnimation();
  let out;
  try {
    out = await api("/api/dynamic/simulate", {
      maze: S.maze,
      strategy: $("dyn-strategy").value,
      spawn_prob: parseFloat($("dyn-spawn").value),
      despawn_prob: parseFloat($("dyn-despawn").value),
      seed: parseInt($("dyn-seed").value, 10),
    });
  } catch (err) { toast(errorMessage(err)); return; }

  $("stats-dynamic").classList.remove("hidden");
  const dp = {
    events: out.events, ei: 0, t: 0, grid: S.maze.grid.map((r) => r.slice()),
    pos: S.maze.start.slice(), plan: [], replanCells: [], replanIdx: 0,
    playing: true, manualEdit: false, isDynamic: true, replans: 0, expansions: 0,
    phase: "run", done: false, log: [],
  };
  S.anim = dp;
  setRunButtons("dyn");
  addLog(dp, `本回合使用 ${$("dyn-strategy").selectedOptions[0].text}，共 ${out.events.length} 个事件`, "");
  const eps = Math.max(3, out.events.length / 14);   // events per second

  const tick = (ts) => {
    const dt = Math.min(0.15, (ts - (tick.last || ts)) / 1000);
    tick.last = ts;
    if (dp.playing) {
      let n = Math.max(1, Math.round(eps * dt));
      while (n-- > 0 && !dp.done) stepDynamic(dp);
    }
    renderDynamic(dp);
    updateDynamicStats(dp, out);
    if (!dp.done) S.raf = requestAnimationFrame(tick);
    else setRunButtons(null);
  };
  S.raf = requestAnimationFrame(tick);
}

function stepDynamic(dp) {
  // finish the replan flash first
  if (dp.replanIdx < dp.replanCells.length) {
    const g = exploredCanvas().getContext("2d");
    let n = 300;
    while (n-- > 0 && dp.replanIdx < dp.replanCells.length)
      paintCellOn(g, dp.replanCells[dp.replanIdx++], COLORS.explored);
    return;
  }
  const ev = dp.events[dp.ei++];
  if (!ev) { dp.done = true; return; }
  dp.t = ev.t;
  if (ev.type === "obstacle") {
    dp.grid[ev.cell[0]][ev.cell[1]] = ev.value;
    const b = baseCanvas().getContext("2d");
    paintCellOn(b, ev.cell, ev.value ? "#d04138" : COLORS.free);
    if (S.cell >= 8) b.strokeStyle = "rgba(54,105,169,0.18)",
      b.strokeRect(ev.cell[1] * S.cell + 0.5, ev.cell[0] * S.cell + 0.5, S.cell, S.cell);
    addLog(dp, `第 ${ev.t} 步，坐标 (${ev.cell}) 的障碍物${ev.value ? "出现" : "消失"}`, "ev-obstacle");
  } else if (ev.type === "replan") {
    dp.replans++; dp.expansions += ev.expanded;
    dp.plan = ev.plan;
    dp.replanCells = ev.explored; dp.replanIdx = 0;
    clearExplored();
    addLog(dp, `第 ${ev.t} 步，第 ${dp.replans} 次重规划，扩展 ${ev.expanded} 个节点，耗时 ${ev.time_ms} 毫秒`, "ev-replan");
  } else if (ev.type === "move") {
    dp.pos = ev.to;
  } else if (ev.type === "wait") {
    addLog(dp, `第 ${ev.t} 步，暂无可行路径，等待中`, "ev-obstacle");
  } else if (ev.type === "done" || ev.type === "failed") {
    dp.done = true;
    dp.finalStats = ev.stats;
    addLog(dp, `第 ${ev.t} 步，${ev.type === "done" ? "已到达终点" : "无可行路径，已停止"}`, ev.type === "done" ? "ev-done" : "ev-obstacle");
  }
}

function renderDynamic(dp) {
  render((g) => {
    drawPath(g, dp.plan, COLORS.cpath);
    drawRobot(g, dp.pos, COLORS.robot);
  });
}

function updateDynamicStats(dp, out) {
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const st = dp.finalStats || out.stats || {};
  $("dynamic-stats").innerHTML =
    row("规划策略", $("dyn-strategy").selectedOptions[0].text) +
    row("已回放事件", `${dp.ei} / ${dp.events.length}`) +
    row("当前重规划次数", dp.replans) +
    row("当前扩展节点数", dp.expansions) +
    (dp.finalStats
      ? row("状态", st.success ? "已到达终点" : "未到达终点") +
        row("行走步数", st.steps) + row("重规划总次数", st.replans) +
        row("扩展节点总数", st.nodes_expanded) +
        row("规划耗时", st.planning_ms + " 毫秒")
      : "");
}

function addLog(dp, msg, cls) {
  dp.log.push(`<div class="${cls}">${msg}</div>`);
  if (dp.log.length > 300) dp.log.shift();
  $("dynamic-log").innerHTML = dp.log.join("");
}

$("btn-run-dynamic").addEventListener("click", runDynamicSim);
$("btn-dyn-pause").addEventListener("click", () => {
  const dp = S.anim;
  if (dp?.isDynamic) { dp.playing = !dp.playing; $("btn-dyn-pause").textContent = dp.playing ? "暂停" : "继续"; }
  if (dp?.isManual) { dp.playing = !dp.playing; $("btn-dyn-pause").textContent = dp.playing ? "暂停" : "继续"; }
});
$("btn-dyn-stop").addEventListener("click", () => { stopAnimation(); clearExplored(); render(); });
$("dyn-spawn").addEventListener("input", () => $("dyn-spawn-label").textContent = parseFloat($("dyn-spawn").value).toFixed(2));
$("dyn-despawn").addEventListener("input", () => $("dyn-despawn-label").textContent = parseFloat($("dyn-despawn").value).toFixed(2));

/* --------------------------------------------- manual interactive walking */

function startManualWalk() {
  stopAnimation();
  const dm = {
    playing: true, pos: S.maze.start.slice(), plan: [], walkT: 0,
    replans: 0, expansions: 0, planningMs: 0, replanning: false, moved: 0,
    manualEdit: true, isManual: true, done: false, gridEdits: 0,
  };
  S.anim = dm;
  setRunButtons("dynmanual");
  $("stats-dynamic").classList.remove("hidden");
  $("dynamic-log").innerHTML = "";
  dm.log = [];
  addLog(dm, "手动模拟已开始。可在画布上绘制障碍物，小老鼠会自动重新规划。", "ev-replan");
  manualReplan(dm);
  const tick = (ts) => {
    const dt = Math.min(0.12, (ts - (tick.last || ts)) / 1000);
    tick.last = ts;
    if (dm.playing && !dm.replanning) {
      dm.walkT += dt * 7;                       // 7 cells per second
      while (dm.walkT >= 1) {
        dm.walkT -= 1;
        if (dm.plan.length && sameCell(dm.pos, S.maze.goal)) break;
        if (dm.plan.length > 1) {
          dm.pos = dm.plan[1].slice();
          dm.plan = dm.plan.slice(1);
          dm.moved++;
        } else break;
      }
    }
    renderManual(dm);
    updateManualStats(dm);
    if (!sameCell(dm.pos, S.maze.goal)) S.raf = requestAnimationFrame(tick);
    else {
      addLog(dm, "已到达终点 🎉", "ev-done");
      updateManualStats(dm);
      setRunButtons(null);
      toast("已到达终点!");
    }
  };
  S.raf = requestAnimationFrame(tick);
}

function sameCell(a, b) { return a[0] === b[0] && a[1] === b[1]; }

async function manualReplan(dm) {
  dm.replanning = true;
  try {
    const res = await api("/api/solve", {
      maze: { rows: S.maze.rows, cols: S.maze.cols, grid: S.maze.grid,
              start: dm.pos, goal: S.maze.goal },
      algorithm: "astar_man",
    });
    dm.replans++; dm.expansions += res.nodes_expanded; dm.planningMs += res.time_ms;
    if (res.found) {
      dm.plan = res.path;
      addLog(dm, `第 ${dm.replans} 次重规划，扩展 ${res.nodes_expanded} 个节点，耗时 ${res.time_ms.toFixed(2)} 毫秒`, "ev-replan");
    } else {
      dm.plan = [];
      addLog(dm, `第 ${dm.replans} 次重规划，暂无可行路径，等待中`, "ev-obstacle");
    }
  } catch (err) {
    dm.plan = [];
    addLog(dm, "重规划失败，" + errorMessage(err), "ev-obstacle");
  }
  dm.replanning = false;
}

function manualGridChanged() {
  const dm = S.anim;
  if (!dm?.isManual || dm.replanning) return;
  manualReplan(dm);
}

function renderManual(dm) {
  render((g) => {
    drawPath(g, dm.plan, COLORS.cpath);
    drawRobot(g, dm.pos, COLORS.robot);
  });
}

function updateManualStats(dm) {
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  $("dynamic-stats").innerHTML =
    row("模式", "手动模式（A* 实时重规划）") +
    row("当前位置", `(${dm.pos})`) +
    row("已走步数", dm.moved) +
    row("重规划次数", dm.replans) +
    row("扩展节点数", dm.expansions) +
    row("规划耗时", dm.planningMs.toFixed(2) + " 毫秒");
}

$("btn-dyn-manual").addEventListener("click", startManualWalk);

/* ============================================================ MULTI tab */

const MULTI_KEYS = ["bfs", "dfs", "ucs", "greedy", "astar_man", "astar_euc"];
const MULTI_LABELS = {
  bfs: "BFS", dfs: "DFS", ucs: "UCS", greedy: "Best-First",
  astar_man: "A*（曼哈顿距离）", astar_euc: "A*（欧氏距离）",
};

function buildMultiChecks() {
  $("multi-algos").innerHTML = MULTI_KEYS.map((k, i) =>
    `<label><span class="robot-swatch" style="background:${ROBOT_COLORS[i]}"></span>` +
    `<input type="checkbox" value="${k}" ${["bfs", "greedy", "astar_man", "dfs"].includes(k) ? "checked" : ""}>` +
    `${MULTI_LABELS[k]}</label>`).join("");
}
buildMultiChecks();

async function runMulti() {
  stopAnimation();
  const algos = [...document.querySelectorAll("#multi-algos input:checked")].map((x) => x.value);
  if (algos.length < 2) { toast("请至少选择 2 只小老鼠"); return; }
  const coordinate = document.querySelector("input[name=multi-mode]:checked").value === "coordinated";
  let out;
  try {
    out = await api("/api/multi/solve", { maze: S.maze, algos, coordinate });
  } catch (err) { toast(errorMessage(err)); return; }

  if (coordinate) toast("为避免碰撞，已为每只小老鼠分配不同的起点和终点");
  $("stats-multi").classList.remove("hidden");

  // reset base for coordinated mode (new starts/goals markers)
  if (coordinate) {
    const m = S.maze;
    m.start = out.robots[0].start;
    m.goal = out.robots[0].goal;
    paintBase();
    for (const r of out.robots) {
      markCell(baseCanvas().getContext("2d"), r.start, ROBOT_COLORS[r.index], "起");
      markCell(baseCanvas().getContext("2d"), r.goal, ROBOT_COLORS[r.index], "终");
    }
  }
  clearExplored();

  const players = out.robots.map((r) => ({
    data: r, idx: 0, parents: new Map(), walkT: 0,
  }));
  const mp = {
    players, coordinate, phase: "search", playing: true,
    speed: speedFromSlider("multi-speed"), done: false,
    manualEdit: false, isMulti: true,
  };
  S.anim = mp;
  setRunButtons("multi");
  renderMultiStats(mp);

  const tick = (ts) => {
    const dt = Math.min(0.1, (ts - (tick.last || ts)) / 1000);
    tick.last = ts;
    if (mp.playing) advanceMulti(mp, dt);
    renderMulti(mp);
    renderMultiStats(mp);
    if (!mp.done) S.raf = requestAnimationFrame(tick);
    else setRunButtons(null);
  };
  S.raf = requestAnimationFrame(tick);
}

function advanceMulti(mp, dt) {
  const g = exploredCanvas().getContext("2d");
  if (mp.phase === "search") {
    let n = Math.max(mp.players.length, Math.round(mp.speed * dt));
    while (n-- > 0) {
      let p = null;
      for (const q of mp.players)
        if (q.idx < q.data.explored.length && (p === null || q.idx < p.idx)) p = q;
      if (!p) { mp.phase = "walk"; break; }
      const ev = p.data.explored[p.idx++];
      p.parents.set(`${ev[0]},${ev[1]}`, ev[2] >= 0 ? `${ev[2]},${ev[3]}` : null);
      paintCellOn(g, [ev[0], ev[1]], hexAlpha(ROBOT_COLORS[p.data.index], 0.35));
    }
  } else {
    let allDone = true;
    for (const p of mp.players) {
      const pathLen = p.data.path.length;
      if (pathLen < 2) continue;
      const target = Math.min(pathLen - 1, p.walkT + (mp.speed * dt) / 14);
      p.walkT = target;
      if (target < pathLen - 1) allDone = false;
    }
    if (allDone) mp.done = true;
  }
}

function renderMulti(mp) {
  render((g) => {
    for (const p of mp.players) {
      const col = ROBOT_COLORS[p.data.index];
      if (mp.phase === "search") {
        const last = p.data.explored[p.idx - 1];
        if (last) {
          g.strokeStyle = col; g.lineWidth = 1.6;
          const path = pathFromParents(p.parents, [last[0], last[1]]);
          if (path.length > 1) {
            g.beginPath();
            g.moveTo((path[0][1] + 0.5) * S.cell, (path[0][0] + 0.5) * S.cell);
            for (let i = 1; i < path.length; i++) g.lineTo((path[i][1] + 0.5) * S.cell, (path[i][0] + 0.5) * S.cell);
            g.stroke();
          }
        }
      } else {
        const upto = p.data.path.slice(0, Math.floor(p.walkT) + 1);
        drawPath(g, upto, col, Math.max(2, S.cell * 0.3));
        if (upto.length) drawRobot(g, upto[upto.length - 1], col);
      }
    }
  });
}

function renderMultiStats(mp) {
  const th = `<tr><th>小老鼠</th><th>算法</th><th>路径长度</th><th>扩展节点数</th><th>耗时（毫秒）</th><th>说明</th></tr>`;
  const rows = mp.players.map((p) =>
    `<tr><td><span class="robot-swatch" style="background:${ROBOT_COLORS[p.data.index]}"></span></td>` +
    `<td>${MULTI_LABELS[p.data.algorithm] || p.data.label}</td>` +
    `<td>${p.data.path_cost}</td><td>${p.data.nodes_expanded}</td>` +
    `<td>${p.data.time_ms.toFixed(2)}</td><td class="small">${coordinationNotes[p.data.coordination_note] || ""}</td></tr>`).join("");
  $("multi-stats").innerHTML = th + rows;
}

function hexAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

$("btn-run-multi").addEventListener("click", runMulti);
$("btn-multi-pause").addEventListener("click", () => {
  const mp = S.anim; if (!mp?.isMulti) return;
  mp.playing = !mp.playing;
  $("btn-multi-pause").textContent = mp.playing ? "暂停" : "继续";
});
$("btn-multi-instant").addEventListener("click", () => {
  const mp = S.anim; if (!mp?.isMulti) return;
  const g = exploredCanvas().getContext("2d");
  for (const p of mp.players) {
    const ex = p.data.explored;
    while (p.idx < ex.length) {
      const ev = ex[p.idx++];
      p.parents.set(`${ev[0]},${ev[1]}`, ev[2] >= 0 ? `${ev[2]},${ev[3]}` : null);
      paintCellOn(g, [ev[0], ev[1]], hexAlpha(ROBOT_COLORS[p.data.index], 0.35));
    }
    p.walkT = p.data.path.length - 1;
  }
  mp.phase = "walk"; mp.done = true;
  renderMulti(mp); renderMultiStats(mp);
  setRunButtons(null);
});
$("multi-speed").addEventListener("input", () => {
  $("multi-speed-label").textContent = SPEEDS[+$("multi-speed").value].toLocaleString() + " 步/秒";
  if (S.anim?.isMulti) S.anim.speed = speedFromSlider("multi-speed");
});
$("multi-speed").dispatchEvent(new Event("input"));

/* ============================================================ Q-LEARNING tab */

async function runQL() {
  stopAnimation();
  const ep = parseInt($("ql-episodes").value, 10);
  if (S.maze.rows * S.maze.cols > 120 * 120) { toast("迷宫过大，Q-learning 演示最多支持 14,400 个格子"); return; }
  toast(`正在训练，共 ${ep} 回合…`);
  let out;
  try {
    out = await api("/api/qlearning/train", {
      maze: S.maze,
      episodes: ep,
      alpha: parseFloat($("ql-alpha").value),
      gamma: parseFloat($("ql-gamma").value),
      epsilon: parseFloat($("ql-epsilon").value),
      decay: parseFloat($("ql-decay").value),
      seed: parseInt($("ql-seed").value, 10),
    });
  } catch (err) { toast(errorMessage(err)); return; }
  S.ql = out;
  $("stats-ql").classList.remove("hidden");
  drawQLChart(out);
  const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  $("ql-stats").innerHTML =
    row("训练回合数", out.episodes) +
    row("训练耗时", out.train_ms.toFixed(1) + " 毫秒") +
    row("Q 表条目数", out.q_table_size) +
    row("最后 10% 回合的成功率", (out.success_rate_last * 100).toFixed(1) + "%") +
    row("贪心策略执行结果", out.reached_goal ? "到达终点" : "未到达终点") +
    row("贪心路径长度", out.reached_goal ? (out.greedy_path.length - 1) + " 步" : "—");
  if (!out.reached_goal) toast("贪心策略未能到达终点，请增加训练回合数或调高学习率 α");

  // animate the greedy walk
  if (!$("ql-animate").checked) { drawQLFrame(out.greedy_path, out.greedy_path.length - 1, null); return; }
  const qp = { path: out.greedy_path, i: 0, playing: true, manualEdit: false, isQL: true };
  S.anim = qp;
  const tick = (ts) => {
    const dt = (ts - (tick.last || ts)) / 1000;
    tick.last = ts;
    qp.i = Math.min(qp.path.length - 1, qp.i + dt * 14);
    drawQLFrame(qp.path, qp.i, out);
    if (qp.i < qp.path.length - 1) S.raf = requestAnimationFrame(tick);
    else { S.anim = null; drawQLFrame(qp.path, qp.i, out); }
  };
  S.raf = requestAnimationFrame(tick);
}

function drawQLFrame(path, uptoIdx, out) {
  render((g) => {
    // policy arrows (small mazes only)
    if (out && $("ql-policy").checked && S.maze.rows <= 45 && S.maze.cols <= 45) {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      g.fillStyle = "rgba(45, 81, 132, 0.72)";
      for (const [key, a] of Object.entries(out.policy)) {
        const [r, c] = key.split(",").map(Number);
        if (S.maze.grid[r][c] === 1) continue;
        const x = (c + 0.5) * S.cell, y = (r + 0.5) * S.cell;
        const [dr, dc] = dirs[a];
        g.beginPath();
        g.moveTo(x + dc * S.cell * 0.22, y + dr * S.cell * 0.22);
        g.lineTo(x - dc * S.cell * 0.14 - dr * S.cell * 0.1, y - dr * S.cell * 0.14 + dc * S.cell * 0.1);
        g.lineTo(x - dc * S.cell * 0.14 + dr * S.cell * 0.1, y - dr * S.cell * 0.14 - dc * S.cell * 0.1);
        g.fill();
      }
    }
    const upto = path.slice(0, Math.floor(uptoIdx) + 1);
    drawPath(g, upto, COLORS.fpath);
    drawRobot(g, upto[upto.length - 1], COLORS.robot);
  });
}

function drawQLChart(out) {
  const ch = $("ql-chart"), g = ch.getContext("2d");
  const W = ch.width, H = ch.height;
  g.clearRect(0, 0, W, H);
  const pad = { l: 46, r: 14, t: 16, b: 30 };
  const n = out.learning_curve.length;
  const maxSteps = Math.max(...out.learning_curve.map((c) => c[1]));
  const xs = (i) => pad.l + (i / Math.max(1, n - 1)) * (W - pad.l - pad.r);
  const ys = (v) => pad.t + (1 - v / (maxSteps || 1)) * (H - pad.t - pad.b);
  g.strokeStyle = "#a6c1de";
  g.beginPath();
  g.moveTo(pad.l, pad.t); g.lineTo(pad.l, H - pad.b); g.lineTo(W - pad.r, H - pad.b);
  g.stroke();
  g.fillStyle = "#466589";
  g.font = "11px system-ui";
  g.fillText("每回合步数", 8, 14);
  g.fillText(maxSteps, 8, pad.t + 8);
  g.fillText("回合 0", pad.l, H - 8);
  g.fillText("回合 " + n, W - pad.r - 80, H - 8);
  // raw
  g.strokeStyle = "rgba(139,149,171,0.30)";
  g.beginPath();
  out.learning_curve.forEach((c, i) => { i ? g.lineTo(xs(i), ys(c[1])) : g.moveTo(xs(i), ys(c[1])); });
  g.stroke();
  // smoothed
  g.strokeStyle = "#00866e";
  g.lineWidth = 2;
  g.beginPath();
  out.smoothed_steps.forEach((v, i) => { i ? g.lineTo(xs(i), ys(v)) : g.moveTo(xs(i), ys(v)); });
  g.stroke();
  g.lineWidth = 1;
}

$("btn-run-ql").addEventListener("click", runQL);

/* ============================================================ RRT tab */

async function runRRT() {
  stopAnimation();
  const mode = $("rrt-mode").value;
  const body = {
    mode,
    max_iter: parseInt($("rrt-iters").value, 10),
    step: parseFloat($("rrt-step").value),
    goal_bias: parseFloat($("rrt-bias").value),
    star: $("rrt-star").checked,
    seed: parseInt($("rrt-seed").value, 10),
  };
  if (mode === "circles") body.n_circles = parseInt($("rrt-circles").value, 10);
  else body.maze = S.maze;
  let out;
  try { out = await api("/api/rrt/plan", body); }
  catch (err) { toast(errorMessage(err)); return; }

  $("stats-rrt").classList.remove("hidden");
  if (!out.found) {
    toast(`迭代 ${out.iterations} 次后仍未找到路径，请增大最大迭代次数或步长`);
    const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
    $("rrt-stats").innerHTML = row("迭代次数", out.iterations) + row("搜索树节点数", out.node_count) +
      row("耗时", out.time_ms + " 毫秒") + row("状态", "未找到路径");
    return;
  }

  const rp = { out, ni: 0, playing: true, speed: 220, manualEdit: false, isRRT: true, done: false };
  S.anim = rp;
  setRunButtons("rrt");

  const tick = (ts) => {
    const dt = Math.min(0.1, (ts - (tick.last || ts)) / 1000);
    tick.last = ts;
    if (rp.playing) {
      rp.ni = Math.min(out.nodes.length, rp.ni + Math.max(4, Math.round(rp.speed * dt)));
      if (rp.ni >= out.nodes.length) rp.done = true;
    }
    drawRRT(rp);
    if (!rp.done) S.raf = requestAnimationFrame(tick);
    else {
      const row = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
      $("rrt-stats").innerHTML =
        row("算法版本", out.star ? "RRT*" : "RRT") +
        row("迭代次数", out.iterations) +
        row("搜索树节点数", out.node_count) +
        row("规划耗时", out.time_ms + " 毫秒") +
        row("路径长度", out.path_length.toFixed(2) + "（平滑后）");
      setRunButtons(null);
    }
  };
  S.raf = requestAnimationFrame(tick);
}

function rrtTransform(out) {
  const w = out.world;
  const scale = Math.min((canvas.width - 60) / w.width, (canvas.height - 60) / w.height);
  const ox = (canvas.width - w.width * scale) / 2;
  const oy = (canvas.height - w.height * scale) / 2;
  return {
    p: (pt) => [ox + pt[0] * scale, oy + pt[1] * scale],
    scale,
  };
}

function drawRRT(rp) {
  const out = rp.out, { p, scale } = rrtTransform(out);
  const g = ctx;
  g.fillStyle = "#fafdff";
  g.fillRect(0, 0, canvas.width, canvas.height);

  // world bounds
  const [bx, by] = p([0, 0]);
  g.strokeStyle = "#a6c1de";
  g.strokeRect(bx, by, out.world.width * scale, out.world.height * scale);

  // obstacles
  if (out.world.circles) {
    g.fillStyle = "#365e96";
    for (const [cx, cy, cr] of out.world.circles) {
      const [x, y] = p([cx, cy]);
      g.beginPath();
      g.arc(x, y, cr * scale, 0, Math.PI * 2);
      g.fill();
    }
  } else if (out.world.grid) {
    g.fillStyle = "#365e96";
    const rows = out.world.grid.length, cols = out.world.grid[0].length;
    const cw = (out.world.width * scale) / cols, chh = (out.world.height * scale) / rows;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        if (out.world.grid[r][c] === 1) {
          const [x, y] = p([c * out.world.width / cols, r * out.world.height / rows]);
          g.fillRect(x, y, cw + 0.5, chh + 0.5);
        }
  }

  // tree edges drawn so far
  g.strokeStyle = "rgba(26,116,238,0.55)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < rp.ni; i++) {
    const [x, y, parent] = out.nodes[i];
    const [px, py] = out.nodes[parent];
    const a = p([px, py]), b = p([x, y]);
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
  }
  g.stroke();
  g.fillStyle = "rgba(26,116,238,0.8)";
  for (let i = 0; i < rp.ni; i++) {
    const b = p(out.nodes[i]);
    g.fillRect(b[0] - 1, b[1] - 1, 2, 2);
  }

  // full path once the tree is complete
  if (rp.ni >= out.nodes.length) {
    g.lineWidth = 2.5;
    g.strokeStyle = COLORS.cpath;
    g.beginPath();
    out.path.forEach((pt, i) => { const q = p(pt); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = COLORS.fpath;
    g.beginPath();
    out.smoothed.forEach((pt, i) => { const q = p(pt); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); });
    g.stroke();
  }

  // start / goal
  for (const [pt, col] of [[out.start, COLORS.start], [out.goal, COLORS.goal]]) {
    const q = p(pt);
    g.beginPath();
    g.arc(q[0], q[1], 5, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
    g.strokeStyle = "#143968";
    g.stroke();
  }
}

$("btn-run-rrt").addEventListener("click", runRRT);
$("btn-rrt-pause").addEventListener("click", () => {
  const rp = S.anim; if (!rp?.isRRT) return;
  rp.playing = !rp.playing;
  $("btn-rrt-pause").textContent = rp.playing ? "暂停" : "继续";
});
$("btn-rrt-instant").addEventListener("click", () => {
  const rp = S.anim; if (!rp?.isRRT) return;
  rp.ni = rp.out.nodes.length;
  rp.done = true;
  drawRRT(rp);
  setRunButtons(null);
});

/* ============================================================ BENCHMARK tab */

async function runBench() {
  const btn = $("btn-run-bench");
  btn.disabled = true;
  btn.textContent = "测试中（含 500×500 迷宫）…";
  toast("正在运行基准测试，用时取决于设备性能");
  try {
    const out = await api("/api/benchmark", {});
    S.bench = out.rows;
    renderBench(out.rows);
    $("btn-bench-csv").disabled = false;
  } catch (err) { toast(errorMessage(err)); }
  btn.disabled = false;
  btn.textContent = "运行测试";
}

function renderBench(rows) {
  $("stats-bench").classList.remove("hidden");
  const mazes = [...new Set(rows.map((r) => r.maze))];
  const algos = [...new Set(rows.map((r) => r.algorithm))];
  const th = `<tr><th>迷宫</th><th>算法</th><th>路径长度</th><th>扩展节点数</th>` +
    `<th>耗时（毫秒）</th><th>候选节点峰值</th><th>访问节点数</th></tr>`;
  const tr = rows.map((r) =>
    `<tr><td>${mazeName(r.maze)}</td><td>${algorithmName(r.algorithm)}</td><td>${r.path_len}</td>` +
    `<td>${r.nodes_expanded}</td><td>${r.time_ms.toFixed(2)}</td>` +
    `<td>${r.max_frontier}</td><td>${r.visited}</td></tr>`).join("");
  $("bench-table-wrap").innerHTML = `<table class="stats-table">${th + tr}</table>`;
  drawBenchChart($("bench-chart1"), rows, mazes, algos, "扩展节点数（对数刻度）", "nodes_expanded");
  drawBenchChart($("bench-chart2"), rows, mazes, algos, "运行耗时（毫秒，对数刻度）", "time_ms");
}

function drawBenchChart(ch, rows, mazes, algos, title, field) {
  const g = ch.getContext("2d");
  const W = ch.width, H = ch.height;
  const pad = { l: 60, r: 12, t: 44, b: 34 };
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#17375e";
  g.font = "12px system-ui";
  g.fillText(title, pad.l, 16);

  const max = Math.max(...rows.map((r) => Math.log10(Math.max(1, r[field]))));
  const groupW = (W - pad.l - pad.r) / mazes.length;
  const barW = Math.max(3, (groupW - 10) / algos.length);

  mazes.forEach((mz, gi) => {
    algos.forEach((al, ai) => {
      const row = rows.find((r) => r.maze === mz && r.algorithm === al);
      const v = Math.log10(Math.max(1, row[field]));
      const h = (v / max) * (H - pad.t - pad.b);
      const x = pad.l + gi * groupW + 5 + ai * barW;
      const y = H - pad.b - h;
      g.fillStyle = ROBOT_COLORS[ai % ROBOT_COLORS.length];
      g.fillRect(x, y, barW - 1, h);
      if (barW > 26) {
        g.fillStyle = "#fafdff";
        g.font = "10px system-ui";
        g.textAlign = "center";
        g.fillText(row[field].toLocaleString(), x + barW / 2 - 1, Math.max(y - 3, pad.t + 8));
      }
    });
  });
  // axis + labels
  g.strokeStyle = "#a6c1de";
  g.beginPath();
  g.moveTo(pad.l, pad.t); g.lineTo(pad.l, H - pad.b); g.lineTo(W - pad.r, H - pad.b);
  g.stroke();
  g.fillStyle = "#466589";
  g.font = "10px system-ui";
  g.textAlign = "center";
  mazes.forEach((mz, gi) => g.fillText(mazeName(mz).split(" ").slice(0, 2).join(" "), pad.l + gi * groupW + groupW / 2, H - pad.b + 14));
  g.textAlign = "left";
  algos.forEach((al, ai) => {
    g.fillStyle = ROBOT_COLORS[ai % ROBOT_COLORS.length];
    g.fillRect(pad.l + ai * 130, 24, 9, 9);
    g.fillStyle = "#466589";
    g.fillText(algorithmName(al), pad.l + ai * 130 + 13, 32);
  });
}

function downloadCSV() {
  const rows = S.bench;
  if (!rows) return;
  const head = "迷宫,算法,找到路径,路径长度,扩展节点数,耗时（毫秒）,候选节点峰值,访问节点数";
  const csv = [head, ...rows.map((r) => [mazeName(r.maze), algorithmName(r.algorithm),
    r.found ? "是" : "否", r.path_len, r.nodes_expanded, r.time_ms, r.max_frontier, r.visited].join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv" }));
  a.download = "基准测试.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

$("btn-run-bench").addEventListener("click", runBench);
$("btn-bench-csv").addEventListener("click", downloadCSV);

/* ============================================================ maze I/O */

async function refreshMazeList() {
  const out = await api("/api/mazes");
  $("maze-select").replaceChildren(...out.names.map(n => new Option(mazeName(n), n)));
  $("maze-select").value = out.names.includes("example_6x7.txt") ? "example_6x7.txt" : out.names[0];
}

async function loadSelected() {
  try {
    const out = await api("/api/maze/load?name=" + encodeURIComponent($("maze-select").value));
    setMaze(out.maze);
  } catch (err) { toast(errorMessage(err)); }
}
$("btn-load-maze").addEventListener("click", loadSelected);

$("file-input").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const text = await f.text();
  try {
    const out = await api("/api/maze/parse", { text });
    setMaze(out.maze);
    toast(`已加载 ${f.name}`);
  } catch (err) { toast("迷宫解析失败，" + errorMessage(err)); }
  e.target.value = "";
});

$("btn-save-maze").addEventListener("click", () => {
  const m = S.maze;
  const lines = [`${m.rows} ${m.cols}`];
  lines.push(...m.grid.map((r) => r.join("")));
  lines.push(m.start.join(" "));
  lines.push(m.goal.join(" "));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/plain" }));
  a.download = "迷宫.txt";
  a.click();
  URL.revokeObjectURL(a.href);
});

async function generateMaze() {
  try {
    const out = await api("/api/maze/generate", {
      rows: parseInt($("gen-rows").value, 10),
      cols: parseInt($("gen-cols").value, 10),
      density: parseFloat($("gen-density").value),
      pattern: $("gen-pattern").value,
      seed: parseInt($("gen-seed").value, 10),
    });
    setMaze(out.maze);
  } catch (err) { toast(errorMessage(err)); }
}
$("btn-generate").addEventListener("click", generateMaze);
$("gen-density").addEventListener("input", () =>
  $("gen-density-label").textContent = parseFloat($("gen-density").value).toFixed(2));

document.querySelectorAll("input[name=tool]").forEach((r) =>
  r.addEventListener("change", () => { S.tool = r.value; }));

/* ============================================================ boot */

(async function boot() {
  try {
    await refreshMazeList();
    await loadSelected();
  } catch (err) {
    $("server-status").textContent = "加载失败";
    $("server-status").className = "badge err";
    toast("加载失败，请检查网络后刷新页面");
  }
  switchTab("search");
})();
