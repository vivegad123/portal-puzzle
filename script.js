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

  // Physics constants tuned for smooth, responsive 2D platforming
  const PHYSICS = {
    gravity: 1350,
    maxFall: 680,
    moveSpeed: 245,
    groundAccel: 2600,
    groundDecel: 2800,
    airAccel: 1700,
    airDecel: 900,
    jumpVel: -505,
    jumpCutMultiplier: 0.48,
    coyoteTime: 0.1,
    jumpBufferTime: 0.12
  };

  // Tile legend:
  // '#' = Reinforced lab wall (non-portalable, solid)
  // 'W' = Portalable ceramic wall (solid, accepts portals)
  // '.' = Open lab air
  // '=' = Hover tech platform (solid walkable bridge)
  // 'X' = Plasma hazard pit (respawns character on touch)
  // 'D' = Energy barrier (solid & blocks portals until button is pressed)
  // '|' = Permanent containment glass barrier (blocks players & objects, allows portal shots)
  // '1' = Cyan Bot spawn (A/D + W)
  // '2' = Orange Bot spawn (Left/Right + Up)
  // 'E' = Exit airlock
  // 'B' = Floor pressure button
  // 'C' = Movable weighted box
  // 'O' = Movable energy sphere / puzzle orb
  const LEVELS = [
    {
      name: "Chamber 01 — Portal Divide",
      map: [
        "####################",
        "#........#.........#",
        "#........#.........#",
        "#........|.........#",
        "#........|.........#",
        "#........|....===..#",
        "#........|.........#",
        "#........|.........#",
        "#W.......|........W#",
        "#W.......|........W#",
        "#W.......|........W#",
        "#W1.2.C..|.......E.#",
        "####################",
        "####################"
      ]
    },
    {
      name: "Chamber 02 — Barrier Vault",
      map: [
        "####################",
        "#.......#..........#",
        "#.......#..........#",
        "#.......|..........#",
        "#.......|..........#",
        "#.......|...===....#",
        "#.......|..........#",
        "#.......|..........#",
        "#W......|.....W....#",
        "#W......|.....W.D..#",
        "#W......|.....W.D..#",
        "#W1.2.CO|..B....D.E#",
        "####################",
        "####################"
      ]
    },
    {
      name: "Chamber 03 — Containment Gauntlet",
      map: [
        "####################",
        "#........#.........#",
        "#........#.........#",
        "#........|.........#",
        "#........|........W#",
        "#........|........W#",
        "#........|........W#",
        "#........|...B.....#",
        "#W.......|..====..W#",
        "#W.......|......D.W#",
        "#W.......|......D.W#",
        "#W1.2.CO.|......D.E#",
        "#####XXXX###########",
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

  const teleportBursts = [];

  function spawnTeleportBurst(x, y, color) {
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const speed = 70 + Math.random() * 110;
      teleportBursts.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35,
        maxLife: 0.35,
        color
      });
    }
  }

  function createCharacter(id, name, color, w, h, controls) {
    return {
      id,
      name,
      color,
      w,
      h,
      controls,
      spawn: { x: 40, y: 440 },
      x: 40,
      y: 440,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      portalCooldown: 0,
      runCycle: 0,
      atExit: false
    };
  }

  const state = {
    levelIndex: 0,
    grid: [],
    characters: [
      createCharacter("cyan", "Cyan Bot", "#00e5ff", 24, 30, {
        left: "KeyA",
        right: "KeyD",
        jump: "KeyW"
      }),
      createCharacter("orange", "Orange Bot", "#ff7b00", 22, 36, {
        left: "ArrowLeft",
        right: "ArrowRight",
        jump: "ArrowUp"
      })
    ],
    activeShooterIndex: 0,
    objects: [],
    button: null,
    exit: { col: 0, row: 0 },
    portals: {
      blue: null,
      orange: null
    },
    mouse: { x: canvas.width / 2, y: canvas.height / 2 },
    completed: false,
    keys: new Set(),
    time: 0
  };

  function resetCharacter(char) {
    char.x = char.spawn.x;
    char.y = char.spawn.y;
    char.vx = 0;
    char.vy = 0;
    char.facing = 1;
    char.onGround = false;
    char.coyoteTimer = 0;
    char.jumpBufferTimer = 0;
    char.portalCooldown = 0;
    char.runCycle = 0;
    char.atExit = false;
  }

  function loadLevel(index) {
    state.levelIndex = (index + LEVELS.length) % LEVELS.length;
    const level = LEVELS[state.levelIndex];
    state.grid = [];
    state.objects = [];
    state.button = null;
    state.portals.blue = null;
    state.portals.orange = null;
    state.completed = false;
    state.activeShooterIndex = 0;
    overlay.classList.add("hidden");

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      const line = level.map[r];
      for (let c = 0; c < COLS; c++) {
        const ch = line[c] || "#";
        if (ch === "1") {
          const char = state.characters[0];
          char.spawn = {
            x: c * TILE + (TILE - char.w) / 2,
            y: r * TILE + (TILE - char.h)
          };
          resetCharacter(char);
          row.push(".");
        } else if (ch === "2") {
          const char = state.characters[1];
          char.spawn = {
            x: c * TILE + (TILE - char.w) / 2,
            y: r * TILE + (TILE - char.h)
          };
          resetCharacter(char);
          row.push(".");
        } else if (ch === "C") {
          state.objects.push({
            kind: "box",
            spawnX: c * TILE + 6,
            spawnY: r * TILE + 12,
            x: c * TILE + 6,
            y: r * TILE + 12,
            w: 28,
            h: 28,
            vx: 0,
            vy: 0,
            onGround: false,
            portalCooldown: 0,
            friction: 0.72,
            pushSpeed: 145
          });
          row.push(".");
        } else if (ch === "O") {
          state.objects.push({
            kind: "orb",
            spawnX: c * TILE + 8,
            spawnY: r * TILE + 16,
            x: c * TILE + 8,
            y: r * TILE + 16,
            w: 24,
            h: 24,
            vx: 0,
            vy: 0,
            onGround: false,
            portalCooldown: 0,
            friction: 0.88,
            pushSpeed: 195
          });
          row.push(".");
        } else if (ch === "B") {
          state.button = { col: c, row: r };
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

  function rectOverlap(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function isButtonActive() {
    if (!state.button) return true;
    const btnRect = {
      x: state.button.col * TILE + 6,
      y: state.button.row * TILE + TILE - 12,
      w: TILE - 12,
      h: 12
    };
    if (state.objects.some((obj) => rectOverlap(obj, btnRect))) return true;
    return state.characters.some((char) => rectOverlap(char, btnRect));
  }

  function isTileSolid(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    const tile = state.grid[row][col];
    if (tile === "#" || tile === "W" || tile === "=" || tile === "|") return true;
    if (tile === "D") return !isButtonActive();
    return false;
  }

  function isWall(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    const tile = state.grid[row][col];
    return tile === "#" || tile === "W";
  }

  function isBarrierActive(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return false;
    return state.grid[row][col] === "D" && !isButtonActive();
  }

  function getTileSolidRect(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) {
      return { x: col * TILE, y: row * TILE, w: TILE, h: TILE };
    }
    const tile = state.grid[row][col];
    if (tile === "#" || tile === "W") {
      return { x: col * TILE, y: row * TILE, w: TILE, h: TILE };
    }
    if (tile === "=") {
      return { x: col * TILE, y: row * TILE, w: TILE, h: 14 };
    }
    if (tile === "|") {
      return { x: col * TILE + 13, y: row * TILE, w: 14, h: TILE };
    }
    if (tile === "D" && !isButtonActive()) {
      return { x: col * TILE + 12, y: row * TILE, w: 16, h: TILE };
    }
    return null;
  }

  function resolveWorldAxis(entity, axis) {
    const minC = Math.max(0, Math.floor(entity.x / TILE) - 1);
    const maxC = Math.min(COLS - 1, Math.floor((entity.x + entity.w) / TILE) + 1);
    const minR = Math.max(0, Math.floor(entity.y / TILE) - 1);
    const maxR = Math.min(ROWS - 1, Math.floor((entity.y + entity.h) / TILE) + 1);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const rect = getTileSolidRect(c, r);
        if (!rect || !rectOverlap(entity, rect)) continue;

        if (axis === "x") {
          const entityCenter = entity.x + entity.w / 2;
          const rectCenter = rect.x + rect.w / 2;
          if (entityCenter < rectCenter) {
            entity.x = rect.x - entity.w;
          } else {
            entity.x = rect.x + rect.w;
          }
          entity.vx = 0;
        } else {
          const entityCenter = entity.y + entity.h / 2;
          const rectCenter = rect.y + rect.h / 2;
          if (entityCenter < rectCenter) {
            entity.y = rect.y - entity.h;
            entity.onGround = true;
          } else {
            entity.y = rect.y + rect.h;
          }
          entity.vy = 0;
        }
      }
    }

    // Clamp inside outer chamber bounds
    if (entity.x < TILE) {
      entity.x = TILE;
      entity.vx = 0;
    } else if (entity.x + entity.w > (COLS - 1) * TILE) {
      entity.x = (COLS - 1) * TILE - entity.w;
      entity.vx = 0;
    }
  }

  function moveAndCollide(entity, dt) {
    entity.x += entity.vx * dt;
    resolveWorldAxis(entity, "x");

    entity.y += entity.vy * dt;
    entity.onGround = false;
    resolveWorldAxis(entity, "y");
  }

  function updateCharacter(char, index, dt) {
    if (char.portalCooldown > 0) char.portalCooldown -= dt;

    const moveLeft = state.keys.has(char.controls.left);
    const moveRight = state.keys.has(char.controls.right);
    const inputDir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    if (inputDir !== 0) {
      state.activeShooterIndex = index;
      char.facing = inputDir;
      const accel = char.onGround ? PHYSICS.groundAccel : PHYSICS.airAccel;
      char.vx += inputDir * accel * dt;
      if (Math.abs(char.vx) > PHYSICS.moveSpeed) {
        char.vx = inputDir * PHYSICS.moveSpeed;
      }
    } else {
      const decel = char.onGround ? PHYSICS.groundDecel : PHYSICS.airDecel;
      if (Math.abs(char.vx) <= decel * dt) {
        char.vx = 0;
      } else {
        char.vx -= Math.sign(char.vx) * decel * dt;
      }
    }

    // Coyote time & jump buffer
    if (char.onGround) {
      char.coyoteTimer = PHYSICS.coyoteTime;
    } else {
      char.coyoteTimer = Math.max(0, char.coyoteTimer - dt);
    }

    if (char.jumpBufferTimer > 0) {
      char.jumpBufferTimer = Math.max(0, char.jumpBufferTimer - dt);
    }

    if (char.jumpBufferTimer > 0 && char.coyoteTimer > 0) {
      char.vy = PHYSICS.jumpVel;
      char.onGround = false;
      char.coyoteTimer = 0;
      char.jumpBufferTimer = 0;
    }

    char.vy = Math.min(PHYSICS.maxFall, char.vy + PHYSICS.gravity * dt);
    const preVx = char.vx;
    const preVy = char.vy;
    moveAndCollide(char, dt);

    if (char.onGround && Math.abs(char.vx) > 20) {
      char.runCycle += dt * (Math.abs(char.vx) / 22);
    } else {
      char.runCycle = 0;
    }

    // Interact with movable boxes & puzzle orbs (stand on top, bump underside, or push smoothly)
    for (const obj of state.objects) {
      if (!rectOverlap(char, obj)) continue;

      const prevBottom = char.y + char.h - preVy * dt;
      const prevTop = char.y - preVy * dt;
      if (preVy >= 0 && prevBottom <= obj.y + 8) {
        char.y = obj.y - char.h;
        char.vy = 0;
        char.onGround = true;
        char.coyoteTimer = PHYSICS.coyoteTime;
      } else if (preVy < 0 && prevTop >= obj.y + obj.h - 8) {
        char.y = obj.y + obj.h;
        char.vy = 0;
      } else {
        const pCenter = char.x + char.w / 2;
        const oCenter = obj.x + obj.w / 2;
        const pushDir = pCenter < oCenter ? 1 : -1;
        obj.vx = pushDir * obj.pushSpeed;
        if (pushDir > 0) {
          char.x = obj.x - char.w;
        } else {
          char.x = obj.x + obj.w;
        }
        resolveWorldAxis(char, "x");
      }
    }

    // Check plasma hazard pit
    const centerCol = Math.floor((char.x + char.w / 2) / TILE);
    const feetRow = Math.floor((char.y + char.h - 2) / TILE);
    if (
      centerCol >= 0 &&
      centerCol < COLS &&
      feetRow >= 0 &&
      feetRow < ROWS &&
      state.grid[feetRow][centerCol] === "X"
    ) {
      resetCharacter(char);
      return;
    }

    tryTeleportEntity(char, preVx, preVy);

    // Check if character is at the exit airlock
    const exitRect = {
      x: state.exit.col * TILE + 6,
      y: state.exit.row * TILE + 4,
      w: TILE - 12,
      h: TILE - 4
    };
    char.atExit = rectOverlap(char, exitRect) && isButtonActive();
  }

  function checkChamberComplete() {
    if (state.characters.every((char) => char.atExit)) {
      state.completed = true;
      const isLast = state.levelIndex === LEVELS.length - 1;
      overlayTitle.textContent = isLast ? "All Chambers Complete!" : "Chamber Complete";
      overlaySubtitle.textContent = isLast
        ? "Both bots cleared all futuristic test chambers."
        : "Both bots reached the airlock. Proceeding to the next chamber.";
      btnOverlayAction.textContent = isLast ? "Play Again" : "Next Chamber";
      overlay.classList.remove("hidden");
    }
  }

  function updateObjects(dt) {
    for (const obj of state.objects) {
      if (obj.portalCooldown > 0) obj.portalCooldown -= dt;

      obj.vy = Math.min(PHYSICS.maxFall, obj.vy + PHYSICS.gravity * dt);
      const preVx = obj.vx;
      const preVy = obj.vy;
      moveAndCollide(obj, dt);

      if (obj.onGround) {
        obj.vx *= obj.friction;
        if (Math.abs(obj.vx) < 4) obj.vx = 0;
      }

      // Respawn object if it falls into a plasma pit
      const centerCol = Math.floor((obj.x + obj.w / 2) / TILE);
      const feetRow = Math.floor((obj.y + obj.h - 2) / TILE);
      if (
        centerCol >= 0 &&
        centerCol < COLS &&
        feetRow >= 0 &&
        feetRow < ROWS &&
        state.grid[feetRow][centerCol] === "X"
      ) {
        obj.x = obj.spawnX;
        obj.y = obj.spawnY;
        obj.vx = 0;
        obj.vy = 0;
        continue;
      }

      tryTeleportEntity(obj, preVx, preVy);
    }

    resolveObjectOverlaps();
  }

  function resolveObjectOverlaps() {
    for (let i = 0; i < state.objects.length; i++) {
      for (let j = i + 1; j < state.objects.length; j++) {
        const a = state.objects[i];
        const b = state.objects[j];
        if (!rectOverlap(a, b)) continue;

        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);

        if (overlapX < overlapY) {
          const dir = a.x + a.w / 2 < b.x + b.w / 2 ? -1 : 1;
          a.x += (dir * overlapX) / 2;
          b.x -= (dir * overlapX) / 2;
          const avgVx = (a.vx + b.vx) * 0.5;
          a.vx = avgVx;
          b.vx = avgVx;
          resolveWorldAxis(a, "x");
          resolveWorldAxis(b, "x");
        } else {
          if (a.y + a.h / 2 < b.y + b.h / 2) {
            a.y = b.y - a.h;
            a.vy = 0;
            a.onGround = true;
          } else {
            b.y = a.y - b.h;
            b.vy = 0;
            b.onGround = true;
          }
          resolveWorldAxis(a, "y");
          resolveWorldAxis(b, "y");
        }
      }
    }
  }

  function tryTeleportEntity(entity, preVx = entity.vx, preVy = entity.vy) {
    if (entity.portalCooldown > 0) return;
    if (!state.portals.blue || !state.portals.orange) return;

    const pairs = [
      { entry: state.portals.blue, exit: state.portals.orange, entryColor: "#00e5ff", exitColor: "#ff7b00" },
      { entry: state.portals.orange, exit: state.portals.blue, entryColor: "#ff7b00", exitColor: "#00e5ff" }
    ];

    for (const { entry, exit, entryColor, exitColor } of pairs) {
      // Precise trigger strip along the entry portal's wall face
      const triggerRect = entry.nx !== 0
        ? {
            x: (entry.col + (entry.nx > 0 ? 1 : 0)) * TILE + (entry.nx > 0 ? -2 : -12),
            y: entry.row * TILE + 4,
            w: 14,
            h: TILE - 8
          }
        : {
            x: entry.col * TILE + 4,
            y: (entry.row + (entry.ny > 0 ? 1 : 0)) * TILE + (entry.ny > 0 ? -2 : -12),
            w: TILE - 8,
            h: 14
          };

      if (!rectOverlap(entity, triggerRect)) continue;

      // Ensure destination tile outside the exit portal is clear
      const destCol = exit.col + exit.nx;
      const destRow = exit.row + exit.ny;
      if (isTileSolid(destCol, destRow)) return;

      // Place entity cleanly just outside the exit portal
      const destX = destCol * TILE + (TILE - entity.w) / 2;
      const destY = destRow * TILE + (TILE - entity.h) / 2;

      const entryCenterX = entity.x + entity.w / 2;
      const entryCenterY = entity.y + entity.h / 2;

      entity.x = destX;
      entity.y = destY;

      // Preserve speed and maintain movement direction relative to exit portal
      const inSpeedAlongNormal = Math.abs(preVx * entry.nx + preVy * entry.ny);
      const exitSpeed = Math.max(190, inSpeedAlongNormal);

      if (exit.nx !== 0) {
        entity.vx = exit.nx * exitSpeed;
        entity.vy = preVy;
        if ("facing" in entity) entity.facing = exit.nx;
      } else {
        entity.vx = preVx;
        entity.vy = exit.ny * exitSpeed;
        if ("facing" in entity && Math.abs(preVx) > 5) {
          entity.facing = Math.sign(preVx);
        }
      }

      entity.portalCooldown = 0.25;

      spawnTeleportBurst(entryCenterX, entryCenterY, entryColor);
      spawnTeleportBurst(destX + entity.w / 2, destY + entity.h / 2, exitColor);
      break;
    }
  }

  function findPortalTarget() {
    const shooter = state.characters[state.activeShooterIndex];
    const startX = shooter.x + shooter.w / 2;
    const startY = shooter.y + shooter.h / 2;
    const dx = state.mouse.x - startX;
    const dy = state.mouse.y - startY;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;

    const stepX = (dx / len) * 4;
    const stepY = (dy / len) * 4;
    let rx = startX;
    let ry = startY;
    let prevCol = Math.floor(startX / TILE);
    let prevRow = Math.floor(startY / TILE);

    for (let i = 0; i < 320; i++) {
      rx += stepX;
      ry += stepY;
      const col = Math.floor(rx / TILE);
      const row = Math.floor(ry / TILE);

      if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
      if (isBarrierActive(col, row)) {
        return { hitX: rx, hitY: ry, valid: false };
      }

      if (isWall(col, row)) {
        const tile = state.grid[row][col];
        if (tile !== "W") {
          return { hitX: rx, hitY: ry, valid: false };
        }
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
        if (isTileSolid(col + nx, row + ny)) {
          return { hitX: rx, hitY: ry, valid: false };
        }
        return { col, row, nx, ny, hitX: rx, hitY: ry, valid: true };
      }

      prevCol = col;
      prevRow = row;
    }
    return null;
  }

  function shootPortal(type) {
    if (state.completed) return;
    const target = findPortalTarget();
    if (!target || !target.valid) return;

    const otherType = type === "blue" ? "orange" : "blue";
    const other = state.portals[otherType];
    if (other && other.col === target.col && other.row === target.row) {
      return;
    }

    state.portals[type] = {
      col: target.col,
      row: target.row,
      nx: target.nx,
      ny: target.ny,
      spawnTime: state.time
    };
    updatePortalUI();
  }

  // --- 2D Futuristic Science-Lab Rendering ---

  function drawLabBackground(t) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, "#070c18");
    bgGrad.addColorStop(0.55, "#0b1426");
    bgGrad.addColorStop(1, "#08101e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "rgba(0, 229, 255, 0.045)";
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

    const podPositions = [110, 260, 540, 690];
    podPositions.forEach((px, idx) => {
      const py = 56;
      ctx.save();
      ctx.fillStyle = "rgba(0, 229, 255, 0.045)";
      ctx.strokeStyle = "rgba(0, 229, 255, 0.14)";
      ctx.fillRect(px - 18, py, 36, 72);
      ctx.strokeRect(px - 18, py, 36, 72);

      const wave = Math.sin(t * 2 + idx) * 4;
      ctx.fillStyle = idx % 2 === 0 ? "rgba(0, 229, 255, 0.1)" : "rgba(168, 85, 247, 0.1)";
      ctx.fillRect(px - 15, py + 24 + wave, 30, 44 - wave);

      ctx.fillStyle = Math.sin(t * 3 + idx * 1.7) > 0 ? "#10b981" : "#334155";
      ctx.beginPath();
      ctx.arc(px, py - 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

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

        if (tile === "=") {
          ctx.fillStyle = "rgba(0, 229, 255, 0.14)";
          ctx.fillRect(x + 2, y + 6, TILE - 4, 14);

          const platGrad = ctx.createLinearGradient(x, y, x, y + 16);
          platGrad.addColorStop(0, "#475569");
          platGrad.addColorStop(1, "#1e293b");
          ctx.fillStyle = platGrad;
          ctx.fillRect(x, y, TILE, 14);

          ctx.fillStyle = "#00e5ff";
          ctx.fillRect(x + 2, y + 11, TILE - 4, 2.5);
          ctx.strokeStyle = "#64748b";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, 13);
        } else if (tile === "X") {
          ctx.fillStyle = "#05070e";
          ctx.fillRect(x, y, TILE, TILE);

          const pulse = 0.25 + 0.15 * Math.sin(t * 4 + c * 0.6);
          ctx.fillStyle = `rgba(244, 63, 94, ${pulse})`;
          ctx.fillRect(x, y + 10, TILE, TILE - 10);

          ctx.strokeStyle = "rgba(251, 113, 133, 0.6)";
          ctx.beginPath();
          ctx.moveTo(x, y + 12 + Math.sin(t * 5 + c) * 2);
          ctx.lineTo(x + TILE, y + 12 + Math.cos(t * 5 + c) * 2);
          ctx.stroke();
        } else if (tile === "#") {
          const wallGrad = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
          wallGrad.addColorStop(0, "#273449");
          wallGrad.addColorStop(1, "#151e2e");
          ctx.fillStyle = wallGrad;
          ctx.fillRect(x, y, TILE, TILE);

          ctx.fillStyle = "rgba(148, 163, 184, 0.18)";
          ctx.fillRect(x, y, TILE, 3);
          ctx.fillRect(x, y, 3, TILE);
          ctx.fillStyle = "rgba(2, 6, 23, 0.5)";
          ctx.fillRect(x, y + TILE - 3, TILE, 3);

          ctx.fillStyle = "#475569";
          ctx.fillRect(x + 5, y + 5, 3, 3);
          ctx.fillRect(x + TILE - 8, y + 5, 3, 3);
          ctx.fillRect(x + 5, y + TILE - 8, 3, 3);
          ctx.fillRect(x + TILE - 8, y + TILE - 8, 3, 3);
        } else if (tile === "W") {
          const cerGrad = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
          cerGrad.addColorStop(0, "#f8fafc");
          cerGrad.addColorStop(1, "#cbd5e1");
          ctx.fillStyle = cerGrad;
          ctx.fillRect(x, y, TILE, TILE);

          ctx.strokeStyle = "#94a3b8";
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
          ctx.strokeStyle = "rgba(0, 229, 255, 0.35)";
          ctx.strokeRect(x + 5, y + 5, TILE - 10, TILE - 10);
        } else if (tile === "|") {
          // Permanent containment glass barrier (blocks movement, allows portal shots)
          ctx.save();
          ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
          ctx.fillRect(x + 13, y, 14, TILE);

          ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 14, y);
          ctx.lineTo(x + 14, y + TILE);
          ctx.moveTo(x + 26, y);
          ctx.lineTo(x + 26, y + TILE);
          ctx.stroke();

          // Diagonal energy lattice
          ctx.strokeStyle = "rgba(186, 230, 253, 0.35)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + 15, y + 6);
          ctx.lineTo(x + 25, y + 16);
          ctx.moveTo(x + 15, y + 22);
          ctx.lineTo(x + 25, y + 32);
          ctx.stroke();
          ctx.restore();
        } else if (tile === "D") {
          if (!active) {
            ctx.save();
            ctx.shadowColor = "#f43f5e";
            ctx.shadowBlur = 12;
            ctx.fillStyle = "rgba(244, 63, 94, 0.22)";
            ctx.fillRect(x + 12, y, 16, TILE);

            const flicker = 0.7 + 0.3 * Math.sin(t * 14 + c + r);
            ctx.strokeStyle = `rgba(251, 113, 133, ${flicker})`;
            ctx.lineWidth = 2.5;
            for (let lx = 15; lx <= 25; lx += 5) {
              ctx.beginPath();
              ctx.moveTo(x + lx, y);
              ctx.lineTo(x + lx, y + TILE);
              ctx.stroke();
            }
            ctx.restore();
          } else {
            ctx.strokeStyle = "rgba(16, 185, 129, 0.3)";
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(x + 14, y + 2, 12, TILE - 4);
            ctx.setLineDash([]);
          }

          ctx.fillStyle = active ? "#10b981" : "#f43f5e";
          ctx.fillRect(x + 14, y, 12, 4);
          ctx.fillRect(x + 14, y + TILE - 4, 12, 4);
        }
      }
    }
  }

  function drawEntities(t) {
    const active = isButtonActive();

    // Floor Pressure Button
    if (state.button) {
      const bx = state.button.col * TILE + 4;
      const by = state.button.row * TILE + TILE - 8;
      ctx.save();
      ctx.shadowColor = active ? "#10b981" : "#f43f5e";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(bx, by, TILE - 8, 8);
      ctx.fillStyle = active ? "#10b981" : "#f43f5e";
      ctx.fillRect(bx + 4, by - (active ? 1 : 4), TILE - 16, active ? 3 : 5);
      ctx.restore();
    }

    // Exit Airlock Door
    const ex = state.exit.col * TILE;
    const ey = state.exit.row * TILE;
    const atExitCount = state.characters.filter((c) => c.atExit).length;
    ctx.save();
    ctx.shadowColor = active ? "#10b981" : "#f43f5e";
    ctx.shadowBlur = 14;
    ctx.fillStyle = active ? "rgba(16, 185, 129, 0.2)" : "rgba(244, 63, 94, 0.16)";
    ctx.fillRect(ex + 5, ey + 2, TILE - 10, TILE - 2);
    ctx.strokeStyle = active ? "#10b981" : "#f43f5e";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(ex + 5, ey + 2, TILE - 10, TILE - 2);
    ctx.beginPath();
    ctx.arc(ex + TILE / 2, ey + TILE / 2, 6, 0, Math.PI * 2);
    ctx.stroke();

    // Exit occupancy counter (e.g. 1/2)
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${atExitCount}/2`, ex + TILE / 2, ey - 4);
    ctx.restore();

    // Glowing Blue & Orange Portals with vortex rings, halo, sparks & placement ripple
    for (const [color, portal] of Object.entries(state.portals)) {
      if (!portal) continue;
      drawPortal(color, portal, t);
    }

    // Movable Boxes & Puzzle Orbs
    for (const obj of state.objects) {
      ctx.save();
      if (obj.kind === "box") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(obj.x, obj.y, obj.w, obj.h);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 2;
        ctx.strokeRect(obj.x, obj.y, obj.w, obj.h);

        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 1;
        ctx.strokeRect(obj.x + 4, obj.y + 4, obj.w - 8, obj.h - 8);

        ctx.fillStyle = "#ff7b00";
        ctx.shadowColor = "#ff7b00";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(obj.x + obj.w / 2, obj.y + obj.h / 2, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const ox = obj.x + obj.w / 2;
        const oy = obj.y + obj.h / 2;
        const r = obj.w / 2;
        ctx.shadowColor = "#a855f7";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#1e1b4b";
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#c084fc";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#00e5ff";
        ctx.beginPath();
        ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Laser Sight Aim Line & Wall Target Reticle from active shooter bot
    const shooter = state.characters[state.activeShooterIndex];
    const sx = shooter.x + shooter.w / 2;
    const sy = shooter.y + shooter.h / 2;
    const aimTarget = findPortalTarget();
    const endX = aimTarget ? aimTarget.hitX : state.mouse.x;
    const endY = aimTarget ? aimTarget.hitY : state.mouse.y;

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = aimTarget && aimTarget.valid
      ? "rgba(0, 229, 255, 0.42)"
      : "rgba(148, 163, 184, 0.2)";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (aimTarget) {
      ctx.strokeStyle = aimTarget.valid ? "#38bdf8" : "rgba(244, 63, 94, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(endX, endY, aimTarget.valid ? 6 : 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Draw both distinct playable characters
    drawCyanBot(state.characters[0], t);
    drawOrangeBot(state.characters[1], t);
  }

  function drawPortal(color, portal, t) {
    const isBlue = color === "blue";
    const mainHex = isBlue ? "#00e5ff" : "#ff7b00";
    const brightHex = isBlue ? "#bae6fd" : "#fed7aa";
    const glowRgba = isBlue ? "rgba(0, 229, 255, 0.32)" : "rgba(255, 123, 0, 0.32)";
    const vertical = portal.nx !== 0;

    const px = portal.col * TILE + TILE / 2 + portal.nx * (TILE * 0.44);
    const py = portal.row * TILE + TILE / 2 + portal.ny * (TILE * 0.44);
    const rx = vertical ? 7 : TILE * 0.44;
    const ry = vertical ? TILE * 0.44 : 7;
    const pulse = 1 + 0.08 * Math.sin(t * 7 + (isBlue ? 0 : Math.PI));

    ctx.save();

    // Soft ambient radial glow on the wall & air
    const halo = ctx.createRadialGradient(px, py, 2, px, py, 32);
    halo.addColorStop(0, glowRgba);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, 32, 0, Math.PI * 2);
    ctx.fill();

    // Placement ripple flash
    const age = t - (portal.spawnTime || 0);
    if (age >= 0 && age < 0.35) {
      const p = age / 0.35;
      ctx.strokeStyle = mainHex;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(px, py, rx * (1 + p * 1.4), ry * (1 + p * 1.4), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Outer glowing rim
    ctx.shadowColor = mainHex;
    ctx.shadowBlur = 22;
    ctx.fillStyle = mainHex;
    ctx.beginPath();
    ctx.ellipse(px, py, rx * pulse, ry * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swirling vortex ring arcs
    ctx.strokeStyle = brightHex;
    ctx.lineWidth = 2;
    const spin = (isBlue ? 1 : -1) * t * 5;
    for (let i = 0; i < 2; i++) {
      const a0 = spin + i * Math.PI;
      ctx.beginPath();
      ctx.ellipse(px, py, rx * 0.78, ry * 0.78, 0, a0, a0 + Math.PI * 0.65);
      ctx.stroke();
    }

    // Bright plasma core
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(px, py, rx * 0.42, ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting energy sparks
    for (let i = 0; i < 3; i++) {
      const angle = spin * 1.3 + (i * Math.PI * 2) / 3;
      const sx = px + Math.cos(angle) * (rx + 4);
      const sy = py + Math.sin(angle) * (ry + 4);
      ctx.fillStyle = brightHex;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Character 1: Compact rounded Cyan Bot
  function drawCyanBot(p, t) {
    ctx.save();
    const cx = p.x + p.w / 2;
    const legSwing = p.onGround ? Math.sin(p.runCycle) * 4 : 3;

    if (!p.onGround) {
      ctx.fillStyle = "rgba(0, 229, 255, 0.75)";
      ctx.beginPath();
      ctx.moveTo(cx - 5, p.y + p.h - 2);
      ctx.lineTo(cx + 5, p.y + p.h - 2);
      ctx.lineTo(cx, p.y + p.h + 8 + Math.sin(t * 30) * 3);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 4, p.y + p.h - 8);
    ctx.lineTo(cx - 4 - legSwing, p.y + p.h);
    ctx.moveTo(cx + 4, p.y + p.h - 8);
    ctx.lineTo(cx + 4 + legSwing, p.y + p.h);
    ctx.stroke();

    ctx.shadowColor = "#00e5ff";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.fillRect(p.x + 2, p.y + 10, p.w - 4, p.h - 16);
    ctx.strokeRect(p.x + 2, p.y + 10, p.w - 4, p.h - 16);

    // Rounded helmet
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(cx, p.y + 8, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing cyan visor
    ctx.fillStyle = "#00e5ff";
    ctx.fillRect(cx + (p.facing > 0 ? 1 : -7), p.y + 5, 6, 4);
    ctx.restore();
  }

  // Character 2: Taller, angular Orange Bot
  function drawOrangeBot(p, t) {
    ctx.save();
    const cx = p.x + p.w / 2;
    const legSwing = p.onGround ? Math.sin(p.runCycle) * 4.5 : 3.5;

    if (!p.onGround) {
      ctx.fillStyle = "rgba(255, 123, 0, 0.75)";
      ctx.beginPath();
      ctx.moveTo(cx - 5, p.y + p.h - 2);
      ctx.lineTo(cx + 5, p.y + p.h - 2);
      ctx.lineTo(cx, p.y + p.h + 9 + Math.cos(t * 30) * 3);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx - 4, p.y + p.h - 10);
    ctx.lineTo(cx - 4 - legSwing, p.y + p.h);
    ctx.moveTo(cx + 4, p.y + p.h - 10);
    ctx.lineTo(cx + 4 + legSwing, p.y + p.h);
    ctx.stroke();

    ctx.shadowColor = "#ff7b00";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#1c1917";
    ctx.strokeStyle = "#ff7b00";
    ctx.lineWidth = 2;

    // Sleek taller torso
    ctx.fillRect(p.x + 3, p.y + 12, p.w - 6, p.h - 20);
    ctx.strokeRect(p.x + 3, p.y + 12, p.w - 6, p.h - 20);

    // Angular visor head
    ctx.fillStyle = "#0c0a09";
    ctx.fillRect(p.x + 2, p.y + 1, p.w - 4, 11);
    ctx.strokeRect(p.x + 2, p.y + 1, p.w - 4, 11);

    // Glowing orange optical eye
    ctx.fillStyle = "#ff7b00";
    ctx.beginPath();
    ctx.arc(cx + (p.facing > 0 ? 4 : -4), p.y + 6.5, 3, 0, Math.PI * 2);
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

    for (let i = teleportBursts.length - 1; i >= 0; i--) {
      const b = teleportBursts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        teleportBursts.splice(i, 1);
      }
    }
  }

  function drawTeleportBursts() {
    for (const b of teleportBursts) {
      const alpha = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 3 * alpha + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    state.time += dt;

    if (!state.completed) {
      state.characters.forEach((char, idx) => updateCharacter(char, idx, dt));
      updateObjects(dt);
      checkChamberComplete();
    }
    updateParticles(dt);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLabBackground(state.time);
    drawGrid(state.time);
    drawEntities(state.time);
    drawTeleportBursts();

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
    if (e.code === "KeyQ") {
      shootPortal("blue");
      return;
    }
    if (e.code === "KeyE") {
      shootPortal("orange");
      return;
    }

    state.characters.forEach((char, idx) => {
      if (e.code === char.controls.jump && !state.keys.has(e.code)) {
        char.jumpBufferTimer = PHYSICS.jumpBufferTime;
        state.activeShooterIndex = idx;
      }
    });

    state.keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    state.keys.delete(e.code);
    state.characters.forEach((char) => {
      if (e.code === char.controls.jump && char.vy < 0) {
        char.vy *= PHYSICS.jumpCutMultiplier;
      }
    });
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
