function createChessBoard(canvas, onCell, onLaunch) {
  const R = ChessRules;
  const ctx = canvas.getContext("2d");
  let state, view = {}, hover = null, keyboard = null, layout;
  let pieceHits = [];
  let boardWidth = R.width, boardHeight = R.height;
  let rotation = 0;
  const arrowLayer = document.getElementById("launch-arrows");
  const launchLabels = ["Север", "Восток", "Юг", "Запад"];

  const palette = [
    { light: "#ffffff", middle: "#f2f1e9", dark: "#a6acb4", shadow: "#283039", edge: "#404653" },
    { light: "#575e68", middle: "#20242b", dark: "#06080c", shadow: "#050609", edge: "#c5ccd3" }
  ];
  const atlas = document.body?.dataset?.theme === "atlas";
  const grass = ["#559080", "#599582", "#619c89", "#508d7b", "#5a9685", "#56937e"];
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

  function toCamera(x, y) {
    switch (rotation) {
      case 1: return [boardHeight - y, x];
      case 2: return [boardWidth - x, boardHeight - y];
      case 3: return [y, boardWidth - x];
      default: return [x, y];
    }
  }

  function toBoard(x, y) {
    switch (rotation) {
      case 1: return [y, boardHeight - x];
      case 2: return [boardWidth - x, boardHeight - y];
      case 3: return [boardWidth - y, x];
      default: return [x, y];
    }
  }

  function projectView(x, y, z = 0) {
    return [layout.x + x * layout.unit, layout.y + y * layout.rowHeight - z * layout.unit];
  }

  function project(x, y, z = 0) {
    return projectView(...toCamera(x, y), z);
  }

  const toCameraCell = (x, y) => toCamera(x + .5, y + .5).map(Math.floor);
  const toBoardCell = (x, y) => toBoard(x + .5, y + .5).map(Math.floor);

  function polygon(points, color, line, width = 1) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    if (color) { ctx.fillStyle = color; ctx.fill(); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(); }
  }

  function circle(x, y, rx, ry, color, stroke) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function noise(x, y) {
    const seed = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return seed - Math.floor(seed);
  }

  function cloud(x, y, rx, ry, bright) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const glow = ctx.createRadialGradient(0, 0, 0.03, 0, 0, 1);
    glow.addColorStop(0, `rgba(199,226,228,${bright})`);
    glow.addColorStop(.38, `rgba(178,215,221,${bright * .6})`);
    glow.addColorStop(1, "rgba(157,205,216,0)");
    circle(0, 0, 1, 1, glow);
    ctx.restore();
  }

  function backdrop() {
    const { w, h } = layout;
    if (atlas) {
      ctx.fillStyle = "#302e2b";
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const gradient = ctx.createLinearGradient(0, 0, w * .55, h);
    gradient.addColorStop(0, "#385978");
    gradient.addColorStop(.35, "#304b69");
    gradient.addColorStop(.75, "#1c3656");
    gradient.addColorStop(1, "#101a30");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 38; i++) {
      const x = w * (noise(i, 2) * 1.2 - .1), y = h * noise(i, 8);
      cloud(x, y, w * (.12 + noise(i, 1) * .22), h * (.042 + noise(i, 5) * .10), .08 + noise(i, 7) * .16);
    }
    const vignette = ctx.createRadialGradient(w * .47, h * .38, h * .13, w * .48, h * .43, Math.max(w, h) * .65);
    vignette.addColorStop(0, "rgba(15,35,48,0)");
    vignette.addColorStop(1, "rgba(11,24,39,.63)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 105; i++) {
      const x = w * noise(i, 21), y = h * noise(i, 12);
      circle(x, y, .65 + noise(i, 23), .65, i % 4 ? "#b3cfce25" : "#efd4ab49");
    }
  }

  function cellTop(x, y, margin = 0, projection = project) {
    const a = x + margin, b = y + margin, c = x + 1 - margin, d = y + 1 - margin;
    return [projection(a, b), projection(c, b), projection(c, d), projection(a, d)];
  }

  function terrain(x, y) {
    const type = state.board[y][x];
    const [cx, cy] = toCameraCell(x, y);
    const top = cellTop(cx, cy, atlas ? 0 : .017, projectView);
    if (atlas) {
      const dark = (x + y) % 2;
      ctx.fillStyle = type === "." ? (dark ? "#474942" : "#585b51") : (dark ? "#779556" : "#ebecd0");
      // Cover fractional edges so adjacent squares meet without a hairline.
      ctx.fillRect(...top[0], layout.unit + .5, layout.unit + .5);
    } else {
      drawIsland(top, type, x, y, cx, cy);
    }
    if (type === "A" || type === "B") {
      const inset = atlas ? .055 : .14;
      const row = type === "A" ? y + inset : y + 1 - inset;
      const start = project(x + .13, row), end = project(x + .87, row);
      const thickness = atlas ? 2 : Math.max(3, layout.rowHeight * .11);
      line(start, end, type === "A" ? "#b4d2cb" : "#345450", thickness + 2);
      line(start, end, type === "A" ? "#10151e" : "#fffef3", thickness);
    }
  }

  function drawIsland(top, type, x, y, cx, cy) {
    if (type === ".") {
      polygon(top, "#10243ed4", "#98bee72e", .8);
      return;
    }
    const u = layout.unit;
    const depth = u * .2;
    const [a, b, c, d] = top;
    const [,, belowC, belowD] = top.map(([sx, sy]) => [sx, sy + depth]);
    if (!R.land(state, ...toBoardCell(cx, cy + 1))) {
      polygon([d, c, belowC, belowD], "#1b4848", "#0f2834");
      polygon([d, c, [c[0], c[1] + depth * .23], [d[0], d[1] + depth * .27]], "#397567");
      for (let i = 0; i < 4; i++) {
        const k = .06 + i * .235;
        const qx = d[0] + (c[0] - d[0]) * k, qy = d[1] + (c[1] - d[1]) * k;
        polygon([[qx, qy + depth * .3], [qx + u * .13, qy + depth * .49], [qx + u * .045, qy + depth * .91]], i % 2 ? "#285754" : "#17383e");
      }
    }
    const colorIndex = Math.floor(noise(x + 11, y + 19) * grass.length);
    const surface = ctx.createLinearGradient(...a, ...d);
    surface.addColorStop(0, grass[colorIndex]);
    surface.addColorStop(1, grass[(colorIndex + 2) % grass.length]);
    polygon(top, surface, "#193e43", 1);
    line(a, b, "#d5ffe454", 1.4);
    line(d, c, "#17494175", 1.6);
  }

  function tint(x, y, color, edge, width = 1.6) {
    polygon(cellTop(x, y, .045), color, edge, width);
  }

  function line(a, b, color, width, dashed = false) {
    ctx.beginPath();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dashed ? [3, 5] : []);
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Original flat silhouettes in a 100-unit square, centred on the cell.
  const shapes = atlas && {
    king: new Path2D("M46 8H54V15H62V22H54V30H46V22H38V15H46Z M25 67C12 54 11 33 25 31Q35 28 42 39Q39 28 50 26Q61 28 58 39Q65 28 75 31C89 33 88 54 75 67L77 76Q84 79 82 88H18Q16 79 23 76Z M25 67Q50 60 75 67 M23 76Q50 70 77 76 M42 39L50 57L58 39"),
    rook: new Path2D("M19 15H32V27H43V15H57V27H68V15H81V36L70 45H30L19 36Z M30 45Q32 61 24 72H76Q68 61 70 45Z M24 72L18 80V88H82V80L76 72Z M18 80H82 M19 36H81"),
    pawn: new Path2D("M42 44A16 16 0 1 1 58 44C67 49 69 57 65 64Q78 69 78 83H22Q22 69 35 64C31 57 33 49 42 44Z M35 64H65")
  };

  function flatPiece(piece, x, y, scale) {
    const size = layout.unit * scale / 100;
    ctx.save();
    ctx.translate(x, y);
    if (piece.kind === "pawn") ctx.rotate((piece.dir + rotation) * Math.PI / 2);
    ctx.scale(size, size);
    ctx.translate(-50, -50);
    const shape = shapes[piece.kind];
    ctx.lineJoin = "round";
    if (piece.owner && piece.kind === "pawn") {
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#eeeedd";
      ctx.stroke(shape);
    }
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = "#282622";
    ctx.fillStyle = piece.owner ? "#484540" : "#fff";
    ctx.fill(shape);
    ctx.stroke(shape);
    ctx.restore();
  }

  // The head leads the flight. Keep lighting and shadow fixed in screen space.
  function flyingPawn(p, x, y, scale) {
    const c = palette[p.owner];
    const dir = (p.dir + rotation) % 4;
    const horizontal = dir % 2;
    const u = layout.unit * scale;
    const length = horizontal ? u : Math.min(u, layout.rowHeight * 1.68 * scale);
    const r = u * .118;
    circle(x + u * .035, y + u * .095, u * (horizontal ? .31 : .19), u * .103, "#06111d65");
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(dir * Math.PI / 2);
    const width = u * .17;
    const fill = ctx.createLinearGradient(-width, 0, width, 0);
    fill.addColorStop(0, c.dark);
    fill.addColorStop(.33, c.middle);
    fill.addColorStop(.56, c.light);
    fill.addColorStop(1, c.dark);
    const foot = length * .22;
    circle(0, foot + .025 * u, width, u * .047, c.dark, c.edge);
    circle(0, foot, width, u * .045, fill, c.edge);
    ctx.beginPath();
    ctx.moveTo(-width * .84, foot);
    ctx.quadraticCurveTo(-u * .048, u * .08, -u * .061, -u * .06);
    ctx.lineTo(u * .061, -u * .06);
    ctx.quadraticCurveTo(u * .048, u * .08, width * .84, foot);
    ctx.quadraticCurveTo(0, foot + .045 * u, -width * .84, foot);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = c.edge;
    ctx.lineWidth = .85;
    ctx.stroke();
    circle(0, -u * .052, u * .112, u * .034, fill, c.edge);
    ctx.restore();
    const [dx, dy] = R.directions[dir];
    const hx = x + dx * length * .166, hy = y + dy * length * .166;
    const head = ctx.createRadialGradient(hx - r * .38, hy - r * .4, 0, hx, hy, r);
    head.addColorStop(0, c.light);
    head.addColorStop(.68, c.middle);
    head.addColorStop(1, c.dark);
    circle(hx, hy, r, r, head, c.edge);
    circle(hx - .35 * r, hy - .4 * r, .18 * r, .13 * r, "#ffffff91");
  }

  function body(p, x, y, scale) {
    const u = layout.unit * scale;
    const c = palette[p.owner];
    const base = .25 * u;
    // Keep the crown inside the sky margin even on tall screens.
    const tall = .53 * u;
    const fill = ctx.createLinearGradient(x - base, y, x + base, y);
    fill.addColorStop(0, c.dark);
    fill.addColorStop(.38, c.middle);
    fill.addColorStop(.62, c.light);
    fill.addColorStop(1, c.dark);
    circle(x + u * .07, y + u * .055, base * 1.48, base * .45, "#0a1a1b77");
    circle(x, y, base, base * .33, c.shadow);
    circle(x, y - .055 * u, base, base * .34, fill, c.edge);
    polygon([[x - base * .76, y - .07 * u], [x - base * .46, y - tall * .69], [x + base * .46, y - tall * .69], [x + base * .76, y - .07 * u]], fill, c.edge, .8);
    circle(x, y - .13 * u, base * .74, base * .24, fill);
    circle(x, y - tall * .66, base * .68, base * .24, fill, c.edge);
    if (p.kind === "rook") {
      const top = y - tall * .9;
      polygon([[x - base * .78, top - u * .095], [x - base * .39, top - u * .095], [x - base * .39, top - u * .025],
        [x - base * .13, top - u * .025], [x - base * .13, top - u * .12], [x + base * .17, top - u * .12],
        [x + base * .17, top - u * .025], [x + base * .42, top - u * .025], [x + base * .42, top - u * .095],
        [x + base * .77, top - u * .095], [x + base * .77, top + u * .114], [x - base * .77, top + u * .114]], fill, c.edge);
    } else {
      const top = y - tall;
      polygon([[x - base * .65, top - u * .035], [x - base * .43, top + u * .15], [x + base * .43, top + u * .15],
        [x + base * .65, top - u * .035], [x + base * .23, top + u * .018], [x, top - u * .08], [x - base * .23, top + u * .018]], fill, c.edge);
      ctx.fillStyle = p.owner === 1 ? c.edge : c.light;
      ctx.fillRect(x - u * .025, top - u * .18, u * .05, u * .13);
      ctx.fillRect(x - u * .074, top - u * .145, u * .148, u * .039);
    }
  }

  function drawMarkers() {
    const radius = Math.max(3, layout.rowHeight * .13);
    for (const [x, y] of view.targets) {
      const [px, py] = project(x + .5, y + .5);
      if (view.opening) {
        const options = view.opening.get(R.key(x, y));
        const occupied = R.at(state, x, y).length > 0;
        const r = Math.max(7, Math.min(13, layout.rowHeight * .32));
        const cx = occupied ? px - layout.unit * .24 : px;
        const cy = occupied ? py + layout.rowHeight * .15 : py;
        const label = [...options.keys()].join("/");
        ctx.save();
        circle(cx, cy, options.size > 1 ? r * 1.35 : r, r, occupied || !R.land(state, x, y) ? "#ff957d" : "#ffd166", "#362917");
        ctx.fillStyle = "#182532";
        ctx.font = `bold ${Math.round(r * (options.size > 1 ? 1 : 1.35))}px system-ui`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, cx, cy);
        ctx.restore();
      } else if (!R.land(state, x, y)) {
        ctx.save();
        ctx.fillStyle = "#ffb08d";
        ctx.font = `bold ${Math.max(14, radius * 4)}px system-ui`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("×", px, py);
        ctx.restore();
      } else if (!R.at(state, x, y).length) {
        circle(px, py, radius + 1.5, radius + 1.5, "#362917");
        circle(px, py, radius, radius, "#ffd166");
        circle(px, py, radius * .53, radius * .53, "#463722");
      }
    }
  }

  function drawRoutes(cursor) {
    const radius = Math.max(3, layout.rowHeight * .13);
    const route = cursor && view.routes.get(R.key(...cursor));
    if (!route) return;
    const origin = view.selected;
    const centers = route.map(([x, y]) => project(x + .5, y + .5));
    ctx.save();
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(...project(origin.x + .5, origin.y + .5));
    for (const point of centers) ctx.lineTo(...point);
    ctx.strokeStyle = "#172a37";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = "#ffe4a8";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    for (const point of centers.slice(0, -1)) circle(...point, radius, radius, "#ffe4a8", "#172a37");
    ctx.restore();
  }

  // Each destination can belong to two opposite assignments. Use the same
  // screen-space slots for drawing and clicks, including after camera rotation.
  function splitSlots({ item, options, picking, first }) {
    const cells = new Map();
    for (const option of options) {
      [option.a, option.b].forEach((cell, i) => {
        if (picking && i === 1) return;
        if (first && i === 0 && option !== options[0]) return;
        if (!R.inside(state, ...cell)) return;
        const key = R.key(...cell);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ cell, piece: item.group[i], option, fixed: first && i === 0 });
      });
    }
    return [...cells.values()].flatMap(entries => entries.map((entry, i) => {
      const [x, y] = entry.cell;
      const [cx, cy] = project(x + .5, y + .5);
      const width = layout.unit / entries.length;
      return { ...entry, x: cx + (i - (entries.length - 1) / 2) * width, y: cy, width };
    }));
  }

  let hoveredPair = null;
  function splitAt(event) {
    if (!view.split) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.x, y = event.clientY - rect.y;
    return splitSlots(view.split).find(slot =>
      !slot.fixed && Math.abs(x - slot.x) <= slot.width / 2 && Math.abs(y - slot.y) <= layout.rowHeight / 2
    )?.option || null;
  }

  function drawSplit(split) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const { piece, option, cell, x, y, width, fixed } of splitSlots(split)) {
      const size = Math.min(width, layout.rowHeight) * .9;
      const active = option === hoveredPair;
      const falls = piece.kind !== "pawn" && !R.land(state, ...cell);
      const color = fixed ? "#fff" : option.color;
      ctx.beginPath();
      ctx.roundRect(x - size / 2, y - size / 2, size, size, size * .2);
      ctx.fillStyle = falls ? "#692637" : active ? "#354f62" : "#102336";
      ctx.fill();
      ctx.strokeStyle = active ? "#ffffff" : color;
      ctx.lineWidth = active ? 3 : 1.6;
      ctx.stroke();
      const scale = size / layout.unit;
      if (atlas) flatPiece(piece, x, y, scale);
      else if (piece.kind === "pawn") flyingPawn(piece, x, y, scale * 1.42);
      else body(piece, x, y + size * .31, scale);
      if (fixed) continue;
      const r = size * .21;
      const nx = x - size * .34, ny = y - size * .34;
      circle(nx, ny, r, r, color, "#102336");
      ctx.fillStyle = "#102336";
      ctx.font = `bold ${Math.max(8, r * 1.55)}px system-ui`;
      ctx.fillText(option.number, nx, ny);
    }
    ctx.restore();
  }

  function draw() {
    if (!state || !layout) return;
    const { unit: u } = layout;
    // Reserve room on the right when a blocked direction can be explained.
    const margin = (layout.w - layout.columns * u) / 2;
    layout.x = view.launch?.explain && view.launch.options.length < 4 && margin >= 132
      ? Math.min(margin, 2 * margin - 222) : margin;
    backdrop();
    // Draw the sky first so the front faces of floating tiles stay visible.
    for (const solid of [false, true]) {
      for (let y = 0; y < layout.rows; y++) for (let x = 0; x < layout.columns; x++) {
        const cell = toBoardCell(x, y);
        if (R.land(state, ...cell) === solid) terrain(...cell);
      }
    }

    const drawBoundary = (a, b) => {
      if (atlas) return line(a, b, "#28292180", 1.4, true);
      line(a, b, "#182f3bd9", 3.2);
      line(a, b, "#c2d5e0bb", 1.2, true);
    };
    for (let x = 0; x <= boardWidth; x += 4) drawBoundary(project(x, 0), project(x, boardHeight));
    for (let y = 0; y <= boardHeight; y += 4) drawBoundary(project(0, y), project(boardWidth, y));
    for (const [x, y] of view.targets || []) {
      if (!view.routes || R.land(state, x, y)) {
        tint(x, y, "#ffd16640", "#392b18", 3.6);
        tint(x, y, null, "#ffd166", 2);
      }
    }
    for (const [x, y] of view.danger || []) {
      if (!view.routes || R.land(state, x, y)) tint(x, y, "#ff795f85", "#ff957d", 2.5);
    }
    for (const [x, y] of view.marked || []) tint(x, y, "#b3f1ed88", "#e4fffa");
    if (view.forecast) {
      for (const p of state.pieces) {
        if (p.kind === "pawn" && !p.frozen) tint(p.x, p.y, "#ffd16640", "#ffd166", 2);
      }
    }
    const collisions = state.phase === "clashes" && !view.forecast ? R.playableClashes(state) : [];
    for (const item of collisions) tint(item.x, item.y, "#ff795f85", "#ff957d", 2.5);
    const cursor = hover || keyboard;
    if (!view.split && collisions.length && view.targets?.length) {
      const blasts = collisions.filter(c => c.type === "blast" && (view.blastPreview
        ? view.blastPreview === "all" || view.blastPreview === R.coordinate(c.x, c.y)
        : cursor?.[0] === c.x && cursor[1] === c.y));
      if (blasts.length) {
        for (let y = 0; y < boardHeight; y++) {
          for (let x = 0; x < boardWidth; x++) {
            if (blasts.some(c => c.x === x || c.y === y)) tint(x, y, "#ff532b73", "#ffae6a", 1.8);
          }
        }
        for (const { x, y } of blasts) tint(x, y, "#ff411999", "#ffe29a", 3);
      }
    }
    for (const x of R.cataclysmTargets(state)) {
      const focused = cursor?.[0] === x;
      for (let y = 0; y < boardHeight; y++) {
        tint(x, y, focused ? "#ff4a24aa" : "#c82d2366", focused ? "#ffe39b" : "#ff9271", focused ? 3 : 1.5);
      }
    }
    if (cursor) tint(...cursor, "#def0d62b", "#e4f0dbab");

    if (view.selected) {
      const { x, y, dir } = view.selected;
      tint(x, y, "#ffd16652", "#392b18");
      const corners = cellTop(...toCameraCell(x, y), .06, projectView);
      corners.forEach(([px, py], i) => {
        const dx = (i === 0 || i === 3 ? 1 : -1) * u * .18;
        const dy = (i < 2 ? 1 : -1) * layout.rowHeight * .26;
        line([px, py], [px + dx, py], "#ffe390", 3);
        line([px, py], [px, py + dy], "#ffe390", 3);
      });
      if (dir != null) {
        const [dx, dy] = R.directions[dir];
        for (let i = 1; i < 3 && R.inside(state, x + dx * i, y + dy * i); i++) tint(x + dx * i, y + dy * i, "#c2e9db39", "#bee4d29a");
      }
    }
    if (view.routes) drawRoutes(cursor);
    const pieces = [...state.pieces].sort((a, b) => project(a.x, a.y)[1] - project(b.x, b.y)[1] || Number(a.kind === "pawn") - Number(b.kind === "pawn"));
    const motion = view.motion;
    if (motion) {
      for (const p of motion.before.pieces) {
        if (!R.piece(state, p.id)) pieces.push(p);
      }
    }
    pieceHits = [];
    for (const p of pieces) {
      const stack = R.at(state, p.x, p.y);
      const offset = stack.length > 1 ? (stack.findIndex(item => item.id === p.id) - (stack.length - 1) / 2) * Math.min(.4, .8 / stack.length) : 0;
      const [file, rank] = toCameraCell(p.x, p.y);
      const [cx, cy] = toBoard(file + .5 + offset, rank + .5);
      let [px, py] = project(cx, cy);
      if (motion) {
        ctx.save();
        const { before, launcher, t } = motion;
        const old = R.piece(before, p.id) || launcher;
        if (!R.piece(state, p.id)) ctx.globalAlpha *= 1-t;
        else if (!old) ctx.globalAlpha *= t;
        else if (old.x !== p.x || old.y !== p.y) {
          const [sx, sy] = project(old.x + .5, old.y + .5);
          px = sx + (px-sx)*t;
          py = sy + (py-sy)*t - Math.sin(Math.PI*t)*u*(p.kind === "pawn" ? .19 : .07);
        }
      }
      if (atlas) {
        flatPiece(p, px, py, stack.length > 1 ? .65 : 1);
      } else if (p.kind === "pawn") {
        const scale = stack.length > 1 ? .65 : (p.dir + rotation) % 2 ? 1 : Math.min(1, layout.rowHeight * 1.48 / u);
        flyingPawn(p, px, py, scale);
      } else {
        const behindPawn = view.launch?.crossingDir === 0 && rotation === 0 && p.id === view.launch.piece.id;
        const scale = stack.length > 1 ? .79 : behindPawn ? .78 : 1;
        if (behindPawn) py += layout.rowHeight * .24;
        body(p, px, py, scale);
        pieceHits.push({ position: [p.x, p.y], px, py, radius: u * scale * .19, height: u * scale * .71 });
      }
      if (motion) ctx.restore();
    }

    if (view.routes) drawMarkers();
    const danger = [...collisions.map(p => [p.x, p.y]), ...(view.danger || [])];
    for (const [x, y] of danger) {
      if (!R.land(state, x, y)) continue;
      const [cx, cy] = toCameraCell(x, y);
      const [px, py] = projectView(cx + .82, cy + .25);
      const r = Math.max(3, layout.rowHeight * .14);
      polygon([[px, py-r], [px+r, py], [px, py+r], [px-r, py]], "#ff795f", "#562331", 1.4);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (view.split) drawSplit(view.split);
    ctx.font = `700 ${clamp(u * .21, 9, 18)}px system-ui`;
    ctx.fillStyle = atlas ? "#e4e3db" : "#dce9f3de";
    const label = ([x, y], numeric) => numeric ? String(y + 1) : "ABCDEFGH"[x];
    const sideways = rotation % 2 === 1;
    for (let x = 0; x < layout.columns; x++) {
      const [px, py] = projectView(x + .5, layout.rows);
      ctx.fillText(label(toBoardCell(x, 0), sideways), px, py + (atlas ? 14 : u * .2 + 11));
    }
    for (let y = 0; y < layout.rows; y++) {
      const [px, py] = projectView(0, y + .5);
      ctx.fillText(label(toBoardCell(0, y), !sideways), px - Math.min(px / 2, Math.max(13, u * .33)), py);
    }
  }

  function renderBoardArrows() {
    arrowLayer.hidden = !view.launch && !view.maneuver;
    arrowLayer.replaceChildren();
    if (!layout) return;
    if (view.maneuver) {
      const { pieces, directions, turn } = view.maneuver;
      const single = pieces.length === 1;
      const size = single ? Math.min(40, Math.max(32, layout.unit * .55))
        : Math.min(28, layout.unit * .36, layout.rowHeight * .85);
      for (const piece of pieces) {
        const [x, y] = project(piece.x + .5, piece.y + .5);
        for (const dir of directions) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "maneuver-arrow";
          button.title = `Повернуть пешку ${R.coordinate(piece.x, piece.y)} ${dir < 0 ? "влево" : "вправо"}`;
          button.setAttribute("aria-label", button.title);
          const offset = single ? Math.max(size, layout.unit * .69) : (layout.unit - size - 2) / 2;
          button.style.left = `${clamp(x + dir * offset, size/2 + 1, layout.w - size/2 - 1)}px`;
          button.style.top = `${y - (single ? 0 : layout.rowHeight * .43)}px`;
          button.style.setProperty("--size", `${size}px`);
          button.textContent = dir < 0 ? "↶" : "↷";
          button.addEventListener("click", () => turn(piece.id, dir));
          arrowLayer.append(button);
        }
      }
      return;
    }
    if (!view.launch) return;
    const { piece, options, explain } = view.launch;
    const center = project(piece.x + .5, piece.y + .5);
    const note = document.getElementById("launch-explanation");
    if (note) {
      const space = layout.w - layout.x - layout.columns * layout.unit;
      const arena = canvas.parentElement;
      if (space >= 214) {
        note.style.maxWidth = `${space - 24}px`;
        if (note.parentElement !== arena) arena.append(note);
      } else {
        note.style.removeProperty("max-width");
        if (note.parentElement === arena) arena.after(note);
      }
    }
    for (const dir of explain ? [0, 1, 2, 3] : options) {
      const blocked = !options.includes(dir);
      const [dx, dy] = R.directions[dir];
      const along = project(piece.x + .5 + dx, piece.y + .5 + dy);
      const angle = Math.atan2(along[1] - center[1], along[0] - center[0]);
      // Keep the crossing pawn visible in the launch lesson, including after rotation.
      const crossing = dir === view.launch.crossingDir;
      const radius = crossing ? Math.max(46, 2 * Math.hypot(along[0] - center[0], along[1] - center[1]))
        : Math.max(34, layout.unit * .69);
      const offset = crossing && layout.rowHeight < 34 ? Math.max(36, layout.unit * .84) : 0;
      const button = document.createElement("button");
      button.type = "button";
      button.className = blocked ? "launch-arrow blocked" : "launch-arrow";
      button.title = blocked ? `Почему нельзя запустить пешку? · ${launchLabels[dir]}` : `Запустить пешку · ${launchLabels[dir]}`;
      button.setAttribute("aria-label", button.title);
      button.style.left = `${clamp(center[0] + Math.cos(angle) * radius - Math.sin(angle) * offset, 21, layout.w - 21)}px`;
      button.style.top = `${clamp(center[1] + Math.sin(angle) * radius + Math.cos(angle) * offset, 21, layout.h - 21)}px`;
      button.style.setProperty("--angle", `${angle + Math.PI / 2}rad`);
      const icon = document.createElement("span");
      icon.textContent = blocked ? "×" : "↑";
      icon.setAttribute("aria-hidden", "true");
      button.append(icon);
      button.addEventListener("click", () => blocked ? explain(dir) : onLaunch(piece.id, dir));
      arrowLayer.append(button);
    }
  }

  function resize() {
    const { width: w, height: h } = canvas.getBoundingClientRect();
    // ResizeObserver may report a collapsed canvas during navigation.
    if (w <= 56 || h <= 116) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * pixelRatio);
    canvas.height = Math.round(h * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (atlas && !layout && w > h) {
      rotation = 1;
      document.getElementById("controls").style.setProperty("--camera", "90deg");
    }
    const columns = rotation % 2 ? boardHeight : boardWidth;
    const rows = rotation % 2 ? boardWidth : boardHeight;
    let unit, rowHeight, top;
    if (atlas) {
      // Keep space for file labels and the legend below the board.
      unit = rowHeight = Math.min((w - 44) / columns, (h - 66) / rows);
      top = 8 + (h - 66 - rows * unit) / 2;
    } else {
      // Leave room for the camera controls above and the coordinates and key below.
      const maxWidth = columns * (h - 100) / (rows * .58 + .2);
      const padding = Math.max((w - maxWidth) / 2 < 100 ? 56 : 40, Math.ceil(maxWidth / columns * .42 + 7));
      const available = h - padding - 60;
      unit = Math.min((w - 56) / columns, available / (rows * .58 + .2));
      rowHeight = Math.min(unit * .86, (available - unit * .2) / rows);
      top = padding + (available - rows * rowHeight - unit * .2) / 2;
    }
    layout = { w, h, unit, rowHeight, columns, rows,
      x: (w - columns * unit) / 2, y: top };
    draw();
    renderBoardArrows();
  }

  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.x, py = event.clientY - rect.y;
    const x = (px - layout.x) / layout.unit;
    const y = (py - layout.y) / layout.rowHeight;
    const position = toBoard(x, y).map(Math.floor);
    if ((view.split || view.opening?.has(R.key(...position))) && R.inside(state, ...position)) return position;
    const center = project(position[0] + .5, position[1] + .5);
    if (R.inside(state, ...position) && Math.hypot(center[0] - px, center[1] - py) < layout.unit * .17) return position;
    const figureHit = pieceHits.findLast(piece => Math.abs(px - piece.px) <= piece.radius && py <= piece.py && py >= piece.py - piece.height);
    if (figureHit) return figureHit.position;
    return R.inside(state, ...position) ? position : null;
  }

  function showCoordinate() {
    const current = hover || keyboard;
    document.getElementById("coordinate").textContent = current ? R.coordinate(...current) : "";
  }

  canvas.addEventListener("pointermove", event => {
    const next = hit(event);
    const pair = splitAt(event);
    if (String(next) === String(hover) && pair === hoveredPair) return;
    hoveredPair = pair;
    hover = next;
    canvas.style.cursor = hover ? "pointer" : "default";
    showCoordinate();
    draw();
  });
  canvas.addEventListener("pointerleave", () => { hoveredPair = null; hover = null; showCoordinate(); draw(); });
  canvas.addEventListener("click", event => {
    const pair = splitAt(event);
    if (pair) return view.split.play(pair.dir);
    const position = hit(event);
    if (position) onCell(...position);
  });
  canvas.addEventListener("blur", () => { keyboard = null; showCoordinate(); draw(); });
  canvas.addEventListener("keydown", event => {
    const dir = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(event.key);
    if (dir < 0 && !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    if (dir >= 0 && view.launch) {
      const boardDirection = (dir - rotation + 4) % 4;
      if (view.launch.options.includes(boardDirection)) onLaunch(view.launch.piece.id, boardDirection);
      else view.launch.explain?.(boardDirection);
      return;
    }
    keyboard ||= [boardWidth / 2 - 1, boardHeight / 2 - 1];
    hover = null;
    if (dir < 0) {
      const pair = view.split?.options.find(o => {
        const cell = view.split.first ? o.b : o.a;
        return cell[0] === keyboard[0] && cell[1] === keyboard[1];
      });
      if (pair) view.split.play(pair.dir);
      else onCell(...keyboard);
    }
    else {
      const [x, y] = toCameraCell(...keyboard);
      const [dx, dy] = R.directions[dir];
      keyboard = toBoardCell(clamp(x + dx, 0, layout.columns - 1), clamp(y + dy, 0, layout.rows - 1));
      draw();
    }
    showCoordinate();
  });
  function rotate(step) {
    rotation = (rotation + step + 4) % 4;
    document.getElementById("controls").style.setProperty("--camera", rotation * 90 + "deg");
    hoveredPair = null;
    hover = null;
    showCoordinate();
    resize();
  }
  document.getElementById("rotate-left").addEventListener("click", () => rotate(-1));
  document.getElementById("rotate-right").addEventListener("click", () => rotate(1));
  new ResizeObserver(resize).observe(canvas);
  resize();
  return (next, highlights) => {
    state = next;
    view = highlights;
    if (boardWidth !== state.board[0].length || boardHeight !== state.board.length) {
      boardWidth = state.board[0].length;
      boardHeight = state.board.length;
      hover = keyboard = hoveredPair = null;
      showCoordinate();
      return resize();
    }
    draw();
    renderBoardArrows();
  };
}
