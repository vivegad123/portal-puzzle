(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelIndicator = document.getElementById("level-indicator");
  const blueStatus = document.getElementById("blue-status");
  const orangeStatus = document.getElementById("orange-status");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const btnOverlayAction = document.getElementById("btn-overlay-action");
  const btnPrev = document.getElementById("btn-prev");
  const btnReset = document.getElementById("btn-reset");
  const btnNext = document.getElementById("btn-next");

  const TILE = 40;
  const COLS = 20; // 800 / 40
  const ROWS = 14; // 560 / 40

  // Tile types:
  // '#' = Non-portalable dark wall
  // 'W' = Portalable white wall
  // '.' = Floor
  // 'P' = Player start
  // 'E' = Exit door
  // 'B' = Floor button (opens Exit when cube or player is on it, or keeps door open)
  // 'C' = Companion cube (pushable)
  // 'X' = Hazard / pit (blocks walking, portals can shoot across)
  const LEVELS = [
    {
      name: "Chamber 01 — First Aperture",
      map: [
        "####################",
        "#P.....#...........#",
        "#......#...........#",
        "#..WW..#.....WW....#",
        "#......#...........#",
        "#......#...........#",
        "########...........#",
        "#..................#",
        "#....WW............#",
        "#..................#",
        "#..............E...#",
        "#..................#",
        "#..................#",
        "####################"
      ]
    },
    {
      name: "Chamber 02 — Weighted Cube",
      map: [
        "####################",
        "#P.....#...........#",
        "#..C...#...........#",
        "#......#.....WW....#",
        "#..WW..#...........#",
        "#......#...........#",
        "########...#########",
        "#..........#.......#",
        "#....B.....#...E...#",
        "#..........#.......#",
        "#....WW....#..WW...#",
        "#..................#",
        "#..................#",
        "####################"
      ]
    },
    {
      name: "Chamber 03 — Mind the Gap",
      map: [
        "####################",
        "#P.....XXXX........#",
        "#......XXXX........#",
        "#..WW..XXXX...WW...#",
        "#......XXXX........#",
        "#......XXXX........#",
        "#......XXXX........#",
        "#......XXXX........#",
        "#..C...XXXX...B....#",
        "#......XXXX........#",
        "#..WW..XXXX...E....#",
        "#......XXXX........#",
        "#..................#",
        "####################"
      ]
    }
  ];

  const state = {
    levelIndex: 0,
    grid: [],
    player: { x: 0, y: 0, dirX: 1, dirY: 0 },
    cube: null,
    button: null,
    exit: { col: 0, row: 0 },
    portals: {
      blue: null,   // { col, row, nx, ny }
      orange: null
    },
    mouse: { x: canvas.width / 2, y: canvas.height / 2 },
    completed: false,
    moveCooldown: 0,
    keys: new Set()
  };

  function loadLevel(index) {
    state.levelIndex = (index + LEVELS.length) % LEVELS.length;
    const level = LEVELS[state.levelIndex];
    state.grid = [];
    state.cube = null;
    state.button = null;
    state.portals.blue = null;
    state.portals.orange = null;
    state.completed = false;
    overlay.classList.add("hidden");

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      const line = level.map[r];
      for (let c = 0; c < COLS; c++) {
        const ch = line[c] || "#";
        if (ch === "P") {
          state.player = { x: c, y: r, dirX: 1, dirY: 0 };
          row.push(".");
        } else if (ch === "C") {
          state.cube = { x: c, y: r };
          row.push(".");
        } else if (ch === "B") {
          state.button = { x: c, y: r };
          row.push(".");
        } else if (ch === "E") {
          state.exit = { col: c, row: r };
          row.push(".");
        } else {
          row.push(ch);
        }
      }
      state.grid.push(row);
    }

    levelIndicator.textContent = level.name;
    updatePortalUI();
  }

  function updatePortalUI() {
    blueStatus.textContent = state.portals.blue
      ? `Blue: (${state.portals.blue.col}, ${state.portals.blue.row})`
      : "Blue: --";
    orangeStatus.textContent = state.portals.orange
      ? `Orange: (${state.portals.orange.col}, ${state.portals.orange.row})`
      : "Orange: --";
  }

  function isWall(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    const tile = state.grid[row][col];
    return tile === "#" || tile === "W";
  }

  function isWalkable(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    const tile = state.grid[row][col];
    return tile === ".";
  }

  function isExitOpen() {
    if (!state.button) return true;
    if (state.cube && state.cube.x === state.button.x && state.cube.y === state.button.y) {
      return true;
    }
    return state.player.x === state.button.x && state.player.y === state.button.y;
  }

  function getPortalAt(col, row) {
    if (state.portals.blue && state.portals.blue.col === col && state.portals.blue.row === row) {
      return { color: "blue", portal: state.portals.blue, other: state.portals.orange };
    }
    if (state.portals.orange && state.portals.orange.col === col && state.portals.orange.row === row) {
      return { color: "orange", portal: state.portals.orange, other: state.portals.blue };
    }
    return null;
  }

  function tryMove(dx, dy) {
    if (state.completed) return;
    state.player.dirX = dx;
    state.player.dirY = dy;

    const targetX = state.player.x + dx;
    const targetY = state.player.y + dy;

    // Check if stepping into a portal on a wall
    const hitPortal = getPortalAt(targetX, targetY);
    if (hitPortal && hitPortal.other) {
      const dest = hitPortal.other;
      const outX = dest.col + dest.nx;
      const outY = dest.row + dest.ny;
      if (isWalkable(outX, outY) && !(state.cube && state.cube.x === outX && state.cube.y === outY)) {
        state.player.x = outX;
        state.player.y = outY;
        state.player.dirX = dest.nx;
        state.player.dirY = dest.ny;
        checkWin();
        return;
      }
    }

    // Check cube push
    if (state.cube && state.cube.x === targetX && state.cube.y === targetY) {
      const cubeNextX = state.cube.x + dx;
      const cubeNextY = state.cube.y + dy;
      const cubePortal = getPortalAt(cubeNextX, cubeNextY);

      if (cubePortal && cubePortal.other) {
        const dest = cubePortal.other;
        const outX = dest.col + dest.nx;
        const outY = dest.row + dest.ny;
        if (isWalkable(outX, outY)) {
          state.cube.x = outX;
          state.cube.y = outY;
          state.player.x = targetX;
          state.player.y = targetY;
          checkWin();
          return;
        }
      }

      if (isWalkable(cubeNextX, cubeNextY)) {
        state.cube.x = cubeNextX;
        state.cube.y = cubeNextY;
        state.player.x = targetX;
        state.player.y = targetY;
        checkWin();
      }
      return;
    }

    if (isWalkable(targetX, targetY)) {
      state.player.x = targetX;
      state.player.y = targetY;
      checkWin();
    }
  }

  function checkWin() {
    if (
      state.player.x === state.exit.col &&
      state.player.y === state.exit.row &&
      isExitOpen()
    ) {
      state.completed = true;
      const isLast = state.levelIndex === LEVELS.length - 1;
      overlayTitle.textContent = isLast ? "All Chambers Complete!" : "Chamber Complete";
      overlaySubtitle.textContent = isLast
        ? "You completed all starter test chambers."
        : "Proceeding to the next test chamber.";
      btnOverlayAction.textContent = isLast ? "Play Again" : "Next Chamber";
      overlay.classList.remove("hidden");
    }
  }

  function shootPortal(type) {
    if (state.completed) return;

    const startX = (state.player.x + 0.5) * TILE;
    const startY = (state.player.y + 0.5) * TILE;
    const dx = state.mouse.x - startX;
    const dy = state.mouse.y - startY;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;

    const stepX = (dx / len) * 4;
    const stepY = (dy / len) * 4;
    let rx = startX;
    let ry = startY;
    let prevCol = state.player.x;
    let prevRow = state.player.y;

    for (let i = 0; i < 300; i++) {
      rx += stepX;
      ry += stepY;
      const col = Math.floor(rx / TILE);
      const row = Math.floor(ry / TILE);

      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) break;

      if (isWall(col, row)) {
        const tile = state.grid[row][col];
        if (tile === "W") {
          let nx = prevCol - col;
          let ny = prevRow - row;
          if (Math.abs(nx) + Math.abs(ny) !== 1) {
            // Fallback to dominant axis
            if (Math.abs(stepX) > Math.abs(stepY)) {
              nx = stepX > 0 ? -1 : 1;
              ny = 0;
            } else {
              nx = 0;
              ny = stepY > 0 ? -1 : 1;
            }
          }
          // Ensure exit tile is walkable
          if (!isWalkable(col + nx, row + ny)) {
            return;
          }
          state.portals[type] = { col, row, nx, ny };
          updatePortalUI();
        }
        break;
      }

      prevCol = col;
      prevRow = row;
    }
  }

  function drawGrid() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;
        const tile = state.grid[r][c];

        if (tile === "#") {
          ctx.fillStyle = "#1c2128";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "#2b3240";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else if (tile === "W") {
          ctx.fillStyle = "#d0d7de";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "#8b949e";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else if (tile === "X") {
          ctx.fillStyle = "#160d10";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "rgba(248, 81, 73, 0.35)";
          ctx.beginPath();
          ctx.moveTo(x + 6, y + 6);
          ctx.lineTo(x + TILE - 6, y + TILE - 6);
          ctx.moveTo(x + TILE - 6, y + 6);
          ctx.lineTo(x + 6, y + TILE - 6);
          ctx.stroke();
        } else {
          ctx.fillStyle = (r + c) % 2 === 0 ? "#0f141b" : "#121821";
          ctx.fillRect(x, y, TILE, TILE);
        }
      }
    }
  }

  function drawEntities() {
    // Button
    if (state.button) {
      const bx = state.button.x * TILE + TILE / 2;
      const by = state.button.y * TILE + TILE / 2;
      ctx.fillStyle = isExitOpen() ? "#3fb950" : "#f85149";
      ctx.beginPath();
      ctx.arc(bx, by, TILE * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e6edf3";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // Exit Door
    const ex = state.exit.col * TILE;
    const ey = state.exit.row * TILE;
    const open = isExitOpen();
    ctx.fillStyle = open ? "rgba(63, 185, 80, 0.25)" : "rgba(248, 81, 73, 0.2)";
    ctx.fillRect(ex + 4, ey + 4, TILE - 8, TILE - 8);
    ctx.strokeStyle = open ? "#3fb950" : "#f85149";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(ex + 4, ey + 4, TILE - 8, TILE - 8);
    ctx.lineWidth = 1;

    // Portals
    for (const [color, portal] of Object.entries(state.portals)) {
      if (!portal) continue;
      const px = portal.col * TILE + TILE / 2 + portal.nx * (TILE * 0.35);
      const py = portal.row * TILE + TILE / 2 + portal.ny * (TILE * 0.35);
      ctx.save();
      ctx.shadowColor = color === "blue" ? "#00d2ff" : "#ff7b00";
      ctx.shadowBlur = 14;
      ctx.fillStyle = color === "blue" ? "#00d2ff" : "#ff7b00";
      ctx.beginPath();
      if (portal.nx !== 0) {
        ctx.ellipse(px, py, 5, TILE * 0.38, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(px, py, TILE * 0.38, 5, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    // Companion Cube
    if (state.cube) {
      const cx = state.cube.x * TILE + 6;
      const cy = state.cube.y * TILE + 6;
      const size = TILE - 12;
      ctx.fillStyle = "#adbac7";
      ctx.fillRect(cx, cy, size, size);
      ctx.strokeStyle = "#ff7b00";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx + 3, cy + 3, size - 6, size - 6);
      ctx.lineWidth = 1;
    }

    // Aim line
    const pCenterX = (state.player.x + 0.5) * TILE;
    const pCenterY = (state.player.y + 0.5) * TILE;
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = "rgba(230, 237, 243, 0.22)";
    ctx.beginPath();
    ctx.moveTo(pCenterX, pCenterY);
    ctx.lineTo(state.mouse.x, state.mouse.y);
    ctx.stroke();
    ctx.restore();

    // Player
    ctx.fillStyle = "#00d2ff";
    ctx.beginPath();
    ctx.arc(pCenterX, pCenterY, TILE * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  function handleHeldMovement(dt) {
    if (state.moveCooldown > 0) {
      state.moveCooldown -= dt;
      return;
    }
    let dx = 0;
    let dy = 0;
    if (state.keys.has("KeyW") || state.keys.has("ArrowUp")) dy = -1;
    else if (state.keys.has("KeyS") || state.keys.has("ArrowDown")) dy = 1;
    else if (state.keys.has("KeyA") || state.keys.has("ArrowLeft")) dx = -1;
    else if (state.keys.has("KeyD") || state.keys.has("ArrowRight")) dx = 1;

    if (dx !== 0 || dy !== 0) {
      tryMove(dx, dy);
      state.moveCooldown = 0.14;
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    handleHeldMovement(dt);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    drawEntities();

    requestAnimationFrame(loop);
  }

  // Input listeners
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "KeyR") {
      loadLevel(state.levelIndex);
      return;
    }
    state.keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    state.keys.delete(e.code);
    state.moveCooldown = 0;
  });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    state.mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  });

  canvas.addEventListener("mousedown", (e) => {
    if (e.button === 0) shootPortal("blue");
    if (e.button === 2) shootPortal("orange");
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  btnPrev.addEventListener("click", () => loadLevel(state.levelIndex - 1));
  btnReset.addEventListener("click", () => loadLevel(state.levelIndex));
  btnNext.addEventListener("click", () => loadLevel(state.levelIndex + 1));
  btnOverlayAction.addEventListener("click", () => loadLevel(state.levelIndex + 1));

  loadLevel(0);
  requestAnimationFrame(loop);
})();
