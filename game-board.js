function createChessBoard(canvas, onCell, onLaunch) {
  const R = ChessRules;
  const ctx = canvas.getContext("2d");
  let state, view = {}, hover = null, keyboard = null, layout;
  let pieceHits = [];
  let boardWidth = R.width, boardHeight = R.height;
  const arrowLayer = document.getElementById("launch-arrows");
  const launchLabels = ["Север", "Восток", "Юг", "Запад"];

  const palette = [
    { light: "#ffffff", middle: "#f2f1e9", dark: "#a6acb4", shadow: "#283039", edge: "#404653" },
    { light: "#575e68", middle: "#20242b", dark: "#06080c", shadow: "#050609", edge: "#c5ccd3" }
  ];
  const atlas = document.body?.dataset?.theme === "atlas";
  const edgeDepth = atlas ? .15 : .2;
  const grass = ["#559080", "#599582", "#619c89", "#508d7b", "#5a9685", "#56937e"];
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

  // White starts at the bottom. A1 is the upper left corner on a full board.
  const toCamera = (x, y) => [x, y];
  const toBoard = toCamera;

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
    const gradient = ctx.createLinearGradient(0, 0, w * .55, h);
    gradient.addColorStop(0, atlas ? "#899ca1" : "#385978");
    gradient.addColorStop(.35, atlas ? "#637e89" : "#304b69");
    gradient.addColorStop(.75, atlas ? "#385466" : "#1c3656");
    gradient.addColorStop(1, atlas ? "#304049" : "#101a30");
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
    const top = cellTop(cx, cy, .017, projectView);
    if (type === ".") {
      polygon(top, atlas ? "#ebecd0" : "#10243ed4", "#98bee72e", .8);
      return;
    }
    const u = layout.unit;
    const depth = u * edgeDepth;
    const [a, b, c, d] = top;
    const [,, belowC, belowD] = top.map(([sx, sy]) => [sx, sy + depth]);
    if (!R.land(state, ...toBoardCell(cx, cy + 1))) {
      polygon([d, c, belowC, belowD], atlas ? "#405732" : "#1b4848", atlas ? "#33432a" : "#0f2834");
      polygon([d, c, [c[0], c[1] + depth * .23], [d[0], d[1] + depth * .27]], atlas ? "#59733e" : "#397567");
      for (let i = 0; i < 4; i++) {
        const k = .06 + i * .235;
        const qx = d[0] + (c[0] - d[0]) * k, qy = d[1] + (c[1] - d[1]) * k;
        polygon([[qx, qy + depth * .3], [qx + u * .13, qy + depth * .49], [qx + u * .045, qy + depth * .91]], atlas ? "#344829" : i % 2 ? "#285754" : "#17383e");
      }
    }
    let surface = "#779556";
    if (!atlas) {
      const colorIndex = Math.floor(noise(x + 11, y + 19) * grass.length);
      surface = ctx.createLinearGradient(...a, ...d);
      surface.addColorStop(0, grass[colorIndex]);
      surface.addColorStop(1, grass[(colorIndex + 2) % grass.length]);
    }
    polygon(top, surface, "#193e43", 1);
    line(a, b, "#d5ffe454", 1.4);
    line(d, c, "#17494175", 1.6);
    if (type === "A" || type === "B") {
      const row = type === "A" ? y + .14 : y + .86;
      const start = project(x + .13, row), end = project(x + .87, row);
      const thickness = atlas && state.phase !== "draft" ? 2 : Math.max(3, layout.rowHeight * .11);
      line(start, end, type === "A" ? "#b4d2cb" : "#345450", thickness + 2);
      line(start, end, type === "A" ? "#10151e" : "#fffef3", thickness);
    }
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

  // The head leads the flight. Keep lighting and shadow fixed in screen space.
  function flyingPawn(p, x, y, scale) {
    const c = palette[p.owner];
    const dir = p.dir;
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
  // screen-space slots for drawing and clicks.
  function splitSlots({ item, options }) {
    return options.filter(o => R.inside(state, ...o.a)).map(option => {
      const [x, y] = project(option.a[0] + .5, option.a[1] + .5);
      return { cell: option.a, piece: item.group[0], option, x, y, width: layout.unit };
    });
  }

  let hoveredPair = null;
  function splitAt(event) {
    if (!view.split) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.x, y = event.clientY - rect.y;
    return splitSlots(view.split).find(slot =>
      Math.abs(x - slot.x) <= slot.width / 2 && Math.abs(y - slot.y) <= layout.rowHeight / 2
    )?.option || null;
  }

  function drawSplit(split) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const { piece, option, cell, x, y, width } of splitSlots(split)) {
      const size = Math.min(width, layout.rowHeight) * .9;
      const active = option === hoveredPair;
      const falls = split.item.group.some((p,i) =>
        p.kind !== "pawn" && !R.land(state, ...(i ? option.b : option.a)));
      const color = option.color;
      ctx.beginPath();
      ctx.roundRect(x - size / 2, y - size / 2, size, size, size * .2);
      ctx.fillStyle = falls ? "#692637" : active ? "#354f62" : "#102336";
      ctx.fill();
      ctx.strokeStyle = active ? "#ffffff" : color;
      ctx.lineWidth = active ? 3 : 1.6;
      ctx.stroke();
      const scale = size / layout.unit;
      if (piece.kind === "pawn") flyingPawn(piece, x, y, scale * 1.42);
      else body(piece, x, y + size * .31, scale);
      if (falls) {
        const d = size * .34, r = Math.max(5, size * .2);
        circle(x+d, y-d, r, r, "#9d321a", "#ffe4c9");
        for (const sign of [-1,1]) line([x+d-r*.42,y-d+sign*r*.42],[x+d+r*.42,y-d-sign*r*.42],"white",1.5);
      }
      const r = Math.max(5,size * .21);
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
      if (atlas && state.phase !== "draft") return line(a,b,"#18363e55",1.3);
      line(a, b, "#182f3bd9", 3.2);
      line(a, b, "#c2d5e0bb", 1.2, true);
    };
    for (let x = 0; x <= boardWidth; x += 4) drawBoundary(project(x, 0), project(x, boardHeight));
    for (let y = 0; y <= boardHeight; y += 4) drawBoundary(project(0, y), project(boardWidth, y));
    for (const [x, y] of view.targets || []) {
      if (atlas && (view.opening || view.split)) continue;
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
    const collisions = !view.split && state.phase === "clashes" && !view.forecast ? R.playableClashes(state) : [];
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
    if (view.marchBefore) {
      for (const old of view.marchBefore.pieces) {
        if (old.kind !== "pawn") continue;
        const pawn = R.piece(state, old.id);
        if (!pawn || (pawn.x === old.x && pawn.y === old.y)) continue;
        const start = project(old.x + .5, old.y + .5);
        const end = project(pawn.x + .5, pawn.y + .5);
        ctx.save();
        ctx.globalAlpha = .45;
        flyingPawn(old, ...start, .86);
        ctx.restore();
        const point = t => start.map((v, i) => v + (end[i] - v) * t);
        line(point(.18), point(.82), "#28362f", u * .085);
        line(point(.18), point(.82), "#ffdc80", u * .044);
        const [x, y] = point(.57);
        const [dx, dy] = R.directions[old.dir];
        for (const sign of [-1, 1]) {
          const wing = [x + sign * dy * u * .11, y - sign * dx * u * .11];
          line(wing, point(.68), "#28362f", u * .09);
          line(wing, point(.68), "#ffdc80", u * .045);
        }
      }
    }
    const pieces = [...state.pieces].sort((a, b) => project(a.x, a.y)[1] - project(b.x, b.y)[1] || Number(a.kind === "pawn") - Number(b.kind === "pawn"));
    const motion = view.motion;
    if (motion) {
      for (const p of motion.before.pieces) {
        if (!R.piece(state, p.id)) pieces.push(p);
      }
    }
    const targets = view.launch?.targets ?? [];
    pieceHits = [];
    for (const p of pieces) {
      const stack = R.at(state, p.x, p.y);
      const offset = stack.length > 1 ? (stack.findIndex(item => item.id === p.id) - (stack.length - 1) / 2) * Math.min(.4, .8 / stack.length) : 0;
      const [file, rank] = toCameraCell(p.x, p.y);
      const incoming = targets.some(t => !t.blocked && t.x === p.x && t.y === p.y);
      const [cx, cy] = toBoard(file + .5 + offset + (incoming && stack.length === 1 ? .13 : 0), rank + .5);
      let [px, py] = project(cx, cy);
      if (motion) {
        ctx.save();
        const { before, launcher } = motion;
        const t = p.kind === "pawn" ? motion.pawnTime ?? motion.t : motion.t;
        const old = R.piece(before, p.id) || launcher;
        if (!R.piece(state, p.id)) ctx.globalAlpha *= 1-t;
        else if (!old) ctx.globalAlpha *= t;
        else if (old.x !== p.x || old.y !== p.y) {
          const [sx, sy] = project(old.x + .5, old.y + .5);
          px = sx + (px-sx)*t;
          py = sy + (py-sy)*t - Math.sin(Math.PI*t)*u*(p.kind === "pawn" ? .19 : .07);
        }
      }
      if (p.kind === "pawn") {
        const scale = stack.length > 1 ? .65 : p.dir % 2 ? 1 : Math.min(1, layout.rowHeight * 1.48 / u);
        flyingPawn(p, px, py, scale);
      } else {
        const scale = stack.length > 1 ? .79 : 1;
        body(p, px, py, scale);
        pieceHits.push({ position: [p.x, p.y], px, py, radius: u * scale * .19, height: u * scale * .71 });
      }
      if (motion) ctx.restore();
    }

    for (const target of targets) {
      if (target.blocked) continue;
      const [x, y] = launchPosition(target);
      const occupied = R.at(state, target.x, target.y).length;
      const scale = !R.inside(state, target.x, target.y) ? Math.min(1, 42 / u)
        : occupied ? .72 : Math.min(1, layout.rowHeight * 1.48 / u);
      ctx.save();
      ctx.globalAlpha = .74;
      flyingPawn({ owner: view.launch.piece.owner, dir: target.dir }, x - (occupied ? .24 * u : 0), y, scale);
      ctx.restore();
    }
    if (view.routes) drawMarkers();
    const danger = [...collisions.map(p => [p.x, p.y]), ...(view.danger || [])];
    for (const [x, y] of danger) {
      if (view.split) continue;
      const [cx, cy] = toCameraCell(x, y);
      const [px, py] = projectView(cx + .82, cy + .25);
      const r = Math.max(3, layout.rowHeight * .14);
      polygon([[px, py-r], [px+r, py], [px, py+r], [px-r, py]], "#ff795f", "#562331", 1.4);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (view.split) drawSplit(view.split);
    ctx.font = `700 ${clamp(u * .21, 9, 18)}px system-ui`;
    ctx.fillStyle = "#dce9f3de";
    for (let x = 0; x < layout.columns; x++) {
      const [px, py] = projectView(x + .5, layout.rows);
      ctx.fillText("ABCDEFGH"[x], px, py + u * edgeDepth + 11);
    }
    for (let y = 0; y < layout.rows; y++) {
      const [px, py] = projectView(0, y + .5);
      ctx.fillText(String(y + 1), px - Math.min(px / 2, Math.max(13, u * .33)), py);
    }
  }

  function launchPosition(target) {
    const [x, y] = project(target.x + .5, target.y + .5);
    // Shots leaving the board remain selectable in the margin.
    return [clamp(x, 15, layout.w - 15), clamp(y, 15, layout.h - 15)];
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
    const { piece, targets, explain } = view.launch;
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
    for (const target of targets) {
      const { x, y, dir, blocked } = target;
      const [left, top] = launchPosition(target);
      const inside = R.inside(state, x, y);
      const button = document.createElement("button");
      button.type = "button";
      button.className = blocked ? "launch-arrow blocked" : "launch-arrow";
      const label = blocked ? "Почему запрещён запуск?" : "Запустить пешку";
      button.title = `${label} · ${inside ? R.coordinate(x, y) : "за край"} · ${launchLabels[dir]}`;
      button.setAttribute("aria-label", button.title);
      button.style.left = `${left}px`;
      button.style.top = `${top}px`;
      button.style.width = `${inside ? layout.unit - 3 : 28}px`;
      button.style.height = `${inside ? Math.max(24, layout.rowHeight - 3) : 28}px`;
      button.addEventListener("click", () => blocked ? explain(target) : onLaunch(piece.id, dir));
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
    const columns = boardWidth;
    const rows = boardHeight;
    let unit, rowHeight, top;
    if (atlas) {
      // Keep the crown, front edge of the islands and labels inside the canvas.
      const crown = .43;
      // Use the side gutters only if the enlarged grid still clears the key.
      const fullUnit = (h - 32) / (rows * .58 + crown + edgeDepth);
      const sideKey = (w - columns * fullUnit) / 2 >= 160;
      canvas.parentElement.classList.toggle("side-key", sideKey);
      const available = h - (sideKey ? 32 : 62);
      unit = Math.min((w - 44) / columns, available / (rows * .58 + crown + edgeDepth));
      const gridHeight = available - unit * (crown + edgeDepth);
      rowHeight = Math.min(unit * .86, gridHeight / rows);
      top = 6 + unit * crown + (gridHeight - rows * rowHeight) / 2;
    } else {
      // Leave room for the crowns above and the coordinates and key below.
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
    const label = document.getElementById("coordinate");
    const spent = current && !view.forecast && !view.split && state.phase === "clashes" &&
      state.usedClashes?.includes("resonance") && R.clashes(state).some(c =>
        c.type === "resonance" && c.x === current[0] && c.y === current[1]);
    label.className = spent ? "coordinate has-hint" : "coordinate";
    label.textContent = current ? R.coordinate(...current) + (spent ? " · «Размен» уже сыгран в этом ходу." : "") : "";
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
      if (view.launch.options.includes(dir)) onLaunch(view.launch.piece.id, dir);
      else view.launch.explain(view.launch.targets[dir]);
      return;
    }
    keyboard ||= [boardWidth / 2 - 1, boardHeight / 2 - 1];
    hover = null;
    if (dir < 0) {
      const pair = view.split?.options.find(o => {
        const cell = o.a;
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
  new ResizeObserver(resize).observe(canvas);
  resize();
  return (next, highlights) => {
    state = next;
    view = highlights;
    if (view.marchBefore && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const start = performance.now();
      function animateMarch() {
        if (view !== highlights) return;
        const elapsed = performance.now() - start;
        view.motion = elapsed < 1000 ? {
          before: view.marchBefore, t: Math.min(1, elapsed / 350),
          pawnTime: Math.max(0, (elapsed - 350) / 650)
        } : null;
        if (view.motion) requestAnimationFrame(animateMarch);
        draw();
      }
      animateMarch();
    }
    if (boardWidth !== state.board[0].length || boardHeight !== state.board.length) {
      boardWidth = state.board[0].length;
      boardHeight = state.board.length;
      hover = keyboard = hoveredPair = null;
      showCoordinate();
      return resize();
    }
    showCoordinate();
    draw();
    renderBoardArrows();
  };
}
