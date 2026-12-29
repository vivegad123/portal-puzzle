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

  // Tile legend:
  // '#' = Reinforced lab wall (non-portalable)
  // 'W' = Portalable ceramic wall
  // '.' = Lab floor plating
  // '=' = Hover tech platform (walkable bridge over plasma/abyss)
  // 'X' = Plasma abyss / hazard pit (blocks walking, portals shoot across)
  // 'D' = Energy barrier (blocks walking & portals until button is active)
  // 'P' = Player start
  // 'E' = Exit airlock
  // 'B' = Floor pressure button
  // 'C' = Weighted companion cube
  const LEVELS = [
    {
      name: "Chamber 01 — Lab Entry",
      map: [
        "####################",
        "#P.....#...........#",
        "#......#...........#",
        "#..WW..#.....WW....#",
        "#......#...........#",
        "#......#...........#",
        "########...........#",
        "#..........==......#",
        "#....WW....XX......#",
        "#..........XX..E...#",
        "#..........==......#",
        "#..................#",
        "#..................#",
        "####################"
      ]
    },
    {
      name: "Chamber 02 — Laser Barrier",
      map: [
        "####################",
        "#P.....#...........#",
        "#..C...#...........#",
        "#......#.....WW....#",
        "#..WW..#...........#",
        "#......#...........#",
        "########DDD#########",
        "#..........#.......#",
        "#....B.....D...E...#",
        "#..........#.......#",
        "#....WW....#..WW...#",
        "#..........#.......#",
        "#..................#",
        "####################"
      ]
    },
    {
      name: "Chamber 03 — Plasma Bridge",
      map: [
        "####################",
        "#P.....XXXX........#",
        "#......XXXX........#",
        "#..WW..====...WW...#",
        "#......XXXX........#",
        "#......XXXX........#",
        "#......XXXX..#######",
        "#......XXXX..D.....#",
        "#..C...====..D.B...#",
        "#......XXXX..D.....#",
        "#..WW..XXXX..#..E..#",
        "#......XXXX..#.....#",
        "#............#.....#",
        "####################"
      ]
    }
  ];

  // Ambient floating particles for the science-lab atmosphere
  const particles = Array.from({ length: 32 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    r: 1 + Math.random() * 2,
    vy: -8 - Math.random() * 14,
    alpha: 0.15 + Math.random() * 0.35,
    color: Math.random() > 0.5 ? "#00e5ff" : "#a855f7"
  }));

  const state = {
    levelIndex: 0,
    grid: [],
    player: { x: 0, y: 0, dirX: 1, dirY: 0 },
    cube: null,
    button: null,
    barriers: [],
    exit: { col: 0, row: 0 },
    portals: {
      blue: null,
      orange: null
    },
    mouse: { x: canvas.width / 2, y: canvas.height / 2 },
    completed: false,
    moveCooldown: 0,
    keys: new Set(),
    time: 0
  };

  function loadLevel(index) {
    state.levelIndex = (index + LEVELS.length) % LEVELS.length;
    const level = LEVELS[state.levelIndex];
    state.grid = [];
    state.cube = null;
    state.button = null;
    state.barriers = [];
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
        } else if (ch === "D") {
          state.barriers.push({ col: c, row: r });
          row.push("D");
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

  function isButtonActive() {
    if (!state.button) return true;
    if (state.cube && state.cube.x === state.button.x && state.cube.y === state.button.y) {
      return true;
    }
    return state.player.x === state.button.x && state.player.y === state.button.y;
  }

  function isBarrierActive(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    return state.grid[row][col] === "D" && !isButtonActive();
  }

  function isWall(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    const tile = state.grid[row][col];
    return tile === "#" || tile === "W";
  }

  function isWalkable(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    const tile = state.grid[row][col];
    if (tile === "." || tile === "=") return true;
    if (tile === "D") return isButtonActive();
    return false;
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
      isButtonActive()
    ) {
      state.completed = true;
      const isLast = state.levelIndex === LEVELS.length - 1;
      overlayTitle.textContent = isLast ? "All Chambers Complete!" : "Chamber Complete";
      overlaySubtitle.textContent = isLast
        ? "All futuristic test chambers cleared."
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

    for (let i = 0; i < 320; i++) {
      rx += stepX;
      ry += stepY;
      const col = Math.floor(rx / TILE);
      const row = Math.floor(ry / TILE);

      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) break;

      // Active energy barriers block portal shots
      if (isBarrierActive(col, row)) {
        break;
      }

      if (isWall(col, row)) {
        const tile = state.grid[row][col];
        if (tile === "W") {
          let nx = prevCol - col;
          let ny = prevRow - row;
          if (Math.abs(nx) + Math.abs(ny) !== 1) {
            if (Math.abs(stepX) > Math.abs(stepY)) {
              nx = stepX > 0 ? -1 : 1;
              ny = 0;
            } else {
              nx = 0;
              ny = stepY > 0 ? -1 : 1;
            }
          }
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

  // --- 2D Futuristic Science-Lab Rendering ---

  function drawLabBackground(t) {
    // Deep futuristic lab gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, "#070c18");
    bgGrad.addColorStop(0.5, "#0b1426");
    bgGrad.addColorStop(1, "#08101e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle holographic blueprint grid
    ctx.strokeStyle = "rgba(0, 229, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += TILE) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += TILE) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Distant lab observation pods / containment cylinders along top & bottom backdrop
    const podPositions = [110, 260, 540, 690];
    podPositions.forEach((px, idx) => {
      const py = 56;
      ctx.save();
      ctx.fillStyle = "rgba(0, 229, 255, 0.045)";
      ctx.strokeStyle = "rgba(0, 229, 255, 0.14)";
      ctx.fillRect(px - 18, py, 36, 72);
      ctx.strokeRect(px - 18, py, 36, 72);

      // Animated fluid/energy level inside lab tank
      const wave = Math.sin(t * 2 + idx) * 4;
      ctx.fillStyle = idx % 2 === 0 ? "rgba(0, 229, 255, 0.1)" : "rgba(168, 85, 247, 0.1)";
      ctx.fillRect(px - 15, py + 24 + wave, 30, 44 - wave);

      // Blinking telemetry LED
      ctx.fillStyle = Math.sin(t * 3 + idx * 1.7) > 0 ? "#10b981" : "#334155";
      ctx.beginPath();
      ctx.arc(px, py - 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Floating ambient lab particles
    for (const p of particles) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawGrid(t) {
    const active = isButtonActive();

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;
        const tile = state.grid[r][c];

        if (tile === ".") {
          // Metallic lab floor plating
          ctx.fillStyle = (r + c) % 2 === 0 ? "rgba(17, 26, 46, 0.88)" : "rgba(22, 33, 56, 0.88)";
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else if (tile === "=") {
          // Abyss under platform
          ctx.fillStyle = "#040811";
          ctx.fillRect(x, y, TILE, TILE);

          // Hover Tech Platform with 2D depth and cyan trim
          ctx.fillStyle = "rgba(0, 229, 255, 0.16)";
          ctx.fillRect(x + 2, y + 5, TILE - 4, TILE - 6);

          const platGrad = ctx.createLinearGradient(x, y, x, y + TILE);
          platGrad.addColorStop(0, "#334155");
          platGrad.addColorStop(1, "#1e293b");
          ctx.fillStyle = platGrad;
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 8);

          // Glowing cyan platform rail
          ctx.fillStyle = "#00e5ff";
          ctx.fillRect(x + 4, y + TILE - 8, TILE - 8, 2.5);
          ctx.strokeStyle = "#64748b";
          ctx.strokeRect(x + 2.5, y + 2.5, TILE - 5, TILE - 9);
        } else if (tile === "X") {
          // Glowing plasma/abyss pit
          ctx.fillStyle = "#05070e";
          ctx.fillRect(x, y, TILE, TILE);

          const pulse = 0.12 + 0.08 * Math.sin(t * 3 + c * 0.6 + r * 0.4);
          ctx.fillStyle = `rgba(244, 63, 94, ${pulse})`;
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);

          // Energy grid lines inside pit
          ctx.strokeStyle = "rgba(244, 63, 94, 0.25)";
          ctx.beginPath();
          ctx.moveTo(x + 6, y + TILE / 2);
          ctx.lineTo(x + TILE - 6, y + TILE / 2);
          ctx.stroke();
        } else if (tile === "#") {
          // Reinforced dark steel lab wall with 2D bevel
          const wallGrad = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
          wallGrad.addColorStop(0, "#273449");
          wallGrad.addColorStop(1, "#151e2e");
          ctx.fillStyle = wallGrad;
          ctx.fillRect(x, y, TILE, TILE);

          // Top/Left highlight & Bottom/Right shadow
          ctx.fillStyle = "rgba(148, 163, 184, 0.18)";
          ctx.fillRect(x, y, TILE, 3);
          ctx.fillRect(x, y, 3, TILE);
          ctx.fillStyle = "rgba(2, 6, 23, 0.5)";
          ctx.fillRect(x, y + TILE - 3, TILE, 3);

          // Corner rivets
          ctx.fillStyle = "#475569";
          ctx.fillRect(x + 5, y + 5, 3, 3);
          ctx.fillRect(x + TILE - 8, y + 5, 3, 3);
          ctx.fillRect(x + 5, y + TILE - 8, 3, 3);
          ctx.fillRect(x + TILE - 8, y + TILE - 8, 3, 3);
        } else if (tile === "W") {
          // Portalable luminous ceramic Aperture panel
          const cerGrad = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
          cerGrad.addColorStop(0, "#f8fafc");
          cerGrad.addColorStop(1, "#cbd5e1");
          ctx.fillStyle = cerGrad;
          ctx.fillRect(x, y, TILE, TILE);

          ctx.strokeStyle = "#94a3b8";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);

          // Subtle inner panel seam
          ctx.strokeStyle = "rgba(0, 229, 255, 0.35)";
          ctx.strokeRect(x + 5, y + 5, TILE - 10, TILE - 10);
        } else if (tile === "D") {
          // Floor underneath barrier
          ctx.fillStyle = "rgba(17, 26, 46, 0.9)";
          ctx.fillRect(x, y, TILE, TILE);

          if (!active) {
            // Active Laser Barrier
            ctx.save();
            ctx.shadowColor = "#f43f5e";
            ctx.shadowBlur = 12;
            ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
            ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);

            const flicker = 0.7 + 0.3 * Math.sin(t * 14 + c + r);
            ctx.strokeStyle = `rgba(251, 113, 133, ${flicker})`;
            ctx.lineWidth = 2.5;
            for (let i = 10; i <= 30; i += 10) {
              ctx.beginPath();
              ctx.moveTo(x + 4, y + i);
              ctx.lineTo(x + TILE - 4, y + i);
              ctx.stroke();
            }
            ctx.restore();
          } else {
            // Deactivated barrier pad
            ctx.strokeStyle = "rgba(16, 185, 129, 0.35)";
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
            ctx.setLineDash([]);
          }

          // Emitter pylons on edges
          ctx.fillStyle = active ? "#10b981" : "#f43f5e";
          ctx.fillRect(x + 2, y + 2, 5, 5);
          ctx.fillRect(x + TILE - 7, y + TILE - 7, 5, 5);
        }
      }
    }
  }

  function drawCircuitLink() {
    if (!state.button) return;
    const active = isButtonActive();
    const bx = (state.button.x + 0.5) * TILE;
    const by = (state.button.y + 0.5) * TILE;
    const ex = (state.exit.col + 0.5) * TILE;
    const ey = (state.exit.row + 0.5) * TILE;

    ctx.save();
    ctx.strokeStyle = active ? "rgba(16, 185, 129, 0.45)" : "rgba(244, 63, 94, 0.28)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(ex, by);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();
  }

  function drawEntities(t) {
    const active = isButtonActive();

    // Floor Pressure Button
    if (state.button) {
      const bx = state.button.x * TILE + TILE / 2;
      const by = state.button.y * TILE + TILE / 2;
      ctx.save();
      ctx.shadowColor = active ? "#10b981" : "#f43f5e";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(bx, by, TILE * 0.36, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = active ? "#10b981" : "#f43f5e";
      ctx.beginPath();
      ctx.arc(bx, by, TILE * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Exit Airlock Door
    const ex = state.exit.col * TILE;
    const ey = state.exit.row * TILE;
    ctx.save();
    ctx.shadowColor = active ? "#10b981" : "#f43f5e";
    ctx.shadowBlur = 14;
    ctx.fillStyle = active ? "rgba(16, 185, 129, 0.2)" : "rgba(244, 63, 94, 0.16)";
    ctx.fillRect(ex + 4, ey + 4, TILE - 8, TILE - 8);
    ctx.strokeStyle = active ? "#10b981" : "#f43f5e";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(ex + 4, ey + 4, TILE - 8, TILE - 8);

    // Inner airlock chevrons
    ctx.beginPath();
    ctx.arc(ex + TILE / 2, ey + TILE / 2, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Animated Portals
    for (const [color, portal] of Object.entries(state.portals)) {
      if (!portal) continue;
      const px = portal.col * TILE + TILE / 2 + portal.nx * (TILE * 0.36);
      const py = portal.row * TILE + TILE / 2 + portal.ny * (TILE * 0.36);
      const pulse = 1 + 0.12 * Math.sin(t * 7);
      const hex = color === "blue" ? "#00e5ff" : "#ff7b00";

      ctx.save();
      ctx.shadowColor = hex;
      ctx.shadowBlur = 18;
      ctx.fillStyle = hex;
      ctx.beginPath();
      if (portal.nx !== 0) {
        ctx.ellipse(px, py, 5 * pulse, TILE * 0.38 * pulse, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(px, py, TILE * 0.38 * pulse, 5 * pulse, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      if (portal.nx !== 0) {
        ctx.ellipse(px, py, 2, TILE * 0.22, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(px, py, TILE * 0.22, 2, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    // Weighted Companion Cube
    if (state.cube) {
      const cx = state.cube.x * TILE + 6;
      const cy = state.cube.y * TILE + 6;
      const size = TILE - 12;

      ctx.save();
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(cx, cy, size, size);
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, size, size);

      // Glowing core emblem
      ctx.fillStyle = "#ff7b00";
      ctx.shadowColor = "#ff7b00";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(cx + size / 2, cy + size / 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Laser Sight Aim Line
    const pCenterX = (state.player.x + 0.5) * TILE;
    const pCenterY = (state.player.y + 0.5) * TILE;
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = "rgba(0, 229, 255, 0.28)";
    ctx.beginPath();
    ctx.moveTo(pCenterX, pCenterY);
    ctx.lineTo(state.mouse.x, state.mouse.y);
    ctx.stroke();
    ctx.restore();

    // Futuristic Test-Subject Bot
    const hover = Math.sin(t * 5) * 1.5;
    ctx.save();
    ctx.shadowColor = "#00e5ff";
    ctx.shadowBlur = 12;

    // Outer chassis
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(pCenterX, pCenterY + hover, TILE * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Directional glowing visor
    ctx.fillStyle = "#00e5ff";
    ctx.beginPath();
    ctx.arc(
      pCenterX + state.player.dirX * 5,
      pCenterY + hover + state.player.dirY * 5,
      4.5,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  function updateParticles(dt) {
    for (const p of particles) {
      p.y += p.vy * dt;
      if (p.y < -4) {
        p.y = canvas.height + 4;
        p.x = Math.random() * canvas.width;
      }
    }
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
    state.time += dt;

    handleHeldMovement(dt);
    updateParticles(dt);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLabBackground(state.time);
    drawGrid(state.time);
    drawCircuitLink();
    drawEntities(state.time);

    requestAnimationFrame(loop);
  }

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
