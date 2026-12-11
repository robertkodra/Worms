export function canvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  return [el, el.getContext("2d")!];
}

// 112px square, right-facing, foot pivot at (56, 101). Render each pose once
// and reuse it in the arena, crew badges, and underwater animation.
export function wormArt(
  team: number,
  hurt = false,
  blink = false,
  talking = false,
): HTMLCanvasElement {
  const [el, c] = canvas(112, 112);
  const ink = "#1b1326",
    pink = "#ff8499",
    blush = "#de4362",
    paper = "#fffefa";
  const red = team === 0;
  c.lineCap = c.lineJoin = "round";
  function path(
    d: string,
    fill: string | CanvasGradient,
    stroke = ink,
    width = 4,
  ) {
    const p = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(p);
    }
    if (stroke) {
      c.lineWidth = width;
      c.strokeStyle = stroke;
      c.stroke(p);
    }
  }
  function dot(x: number, y: number, rx: number, ry: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    c.fill();
  }
  if (red) {
    path(
      "M42 34Q30 8 18 15Q9 21 3 19L10 28L4 33Q17 36 23 29Q27 26 36 40Z",
      "#ff2331",
    );
    path("M38 31Q19 27 16 41L5 49L16 50L14 56Q24 54 28 44L42 38Z", "#f82127");
    path("M15 25L27 19Q20 16 15 25Z", "#ff8c56", "");
  }
  const flesh = c.createLinearGradient(36, 93, 76, 34);
  flesh.addColorStop(0, "#ec4568");
  flesh.addColorStop(0.38, pink);
  flesh.addColorStop(1, "#ffb2b4");
  path(
    "M42 56C19 22 49 9 68 11C91 13 102 35 97 51C107 63 97 72 77 73Q62 76 72 95Q60 105 27 101C8 100 1 92 5 84C10 73 19 75 28 82Q47 91 42 56Z",
    flesh,
    ink,
    5,
  );
  path("M6 85Q16 76 24 83Q37 95 52 86L66 82L68 95Q26 108 6 85Z", blush, "");
  path(
    "M11 83Q16 78 24 85M32 87Q42 91 45 82M47 64Q48 73 47 77",
    "",
    "#ffe4da",
    3,
  );
  path(
    "M31 83Q23 88 23 97M45 79Q49 87 65 84M42 93Q45 101 61 100M39 59Q43 73 73 73",
    "",
    "#a22140",
    2.4,
  );
  path("M35 44Q37 18 59 14Q76 8 93 29Q77 12 60 20Q49 19 35 44Z", "#ffe2de", "");
  if (red) {
    path(
      "M30 31Q51 11 95 20L101 33Q60 19 34 47Q28 43 30 31Z",
      "#ff192f",
      ink,
      5,
    );
    path("M32 37Q64 14 99 32Q55 25 34 44Z", "#b50925", "");
    path("M38 31Q56 19 79 21Q59 22 43 31Z", "#ffd3ac", "");
    path("M64 11Q59 2 52 5M68 11Q71 4 80 5", "", ink, 3);
  } else {
    path(
      "M25 42C23 10 54 -1 76 7Q100 12 101 37Q103 43 96 44Q64 21 29 47Z",
      "#1677e7",
      ink,
      5,
    );
    path(
      "M29 36Q32 17 45 13L45 33L89 30Q96 17 77 9Q98 13 100 38Z",
      "#1143a0",
      "",
    );
    path("M37 21Q48 6 68 9L63 12Q52 12 37 25Z", "#94dfff", "");
    path(
      "M57 7L61 15L71 15L63 21L65 29L57 24L49 29L51 21L43 16L53 15Z",
      paper,
      "",
    );
    path(
      "M25 40Q60 20 104 33Q111 42 102 41Q59 31 27 50Q21 50 25 40Z",
      "#12468f",
      ink,
      4,
    );
    path("M29 41Q58 25 102 35", "", "#67c5ff", 2.2);
    path("M33 48L42 45L53 67L45 68Z", "#af7230", ink, 3);
  }
  if (blink) {
    path("M55 47L72 46M80 46L94 43", "", ink, 4);
  } else {
    path("M76 45Q84 28 95 34Q103 47 92 56Q78 59 76 45Z", paper, ink, 3);
    path("M76 45Q68 27 56 34Q46 42 57 53Q77 64 76 45Z", paper, ink, 3);
    if (hurt) {
      path("M59 40L68 49M60 49L68 40M84 39L92 48M84 48L92 39", "", ink, 4);
    } else {
      dot(70, 45, 4.6, 7, ink);
      dot(93, 44, 4.1, 6.6, ink);
      dot(71, 43, 1.3, 1.6, paper);
      dot(94, 42, 1.3, 1.6, paper);
      path(
        "M48 36Q55 20 78 40Q92 27 101 32Q96 34 79 47Q54 28 48 36Z",
        ink,
        ink,
        2,
      );
    }
  }
  path("M43 54L51 52M45 60L53 58", "", red ? "#dd0023" : "#114bc3", 3.9);
  if (hurt) dot(77, 65, 6, 5, ink);
  else if (talking) {
    // A compact open-mouth pose gives the voice line a little life without
    // changing the hand-drawn silhouette or requiring a second animation rig.
    path(
      red
        ? "M58 57Q73 64 88 58Q83 81 69 79Q59 72 58 57Z"
        : "M62 59Q79 66 90 56Q84 81 70 78Q64 72 62 59Z",
      "#27172a",
      ink,
      2.4,
    );
    path("M66 70Q74 66 82 70", "", "#ff6783", 2.2);
    path("M67 61Q75 65 82 61", "", paper, 2.2);
  } else if (red) {
    path("M58 57Q74 65 88 59Q68 83 58 57Z", paper, ink, 3);
    path("M67 61L67 66M80 63L79 66", "", blush, 1.5);
  } else {
    path("M62 59Q80 66 90 56Q78 85 62 59Z", ink, ink, 2.4);
    path("M69 66Q76 62 81 67Q76 74 69 66Z", "#ff5679", "");
  }
  return el;
}

/** Two poses for a tiny fruit with a very big voice. */
export function pearArt(singing = false): HTMLCanvasElement {
  const [el, c] = canvas(96, 96);
  const ink = "#211538";
  c.lineCap = c.lineJoin = "round";
  const draw = (d: string, color: string, border = 0) => {
    const path = new Path2D(d);
    if (color) {
      c.fillStyle = color;
      c.fill(path);
    }
    if (border) {
      c.strokeStyle = ink;
      c.lineWidth = border;
      c.stroke(path);
    }
  };
  c.beginPath();
  c.ellipse(46, 11, 24, 5, -0.1, 0, Math.PI * 2);
  c.strokeStyle = ink;
  c.lineWidth = 9;
  c.stroke();
  c.strokeStyle = "#ffec6e";
  c.lineWidth = 4;
  c.stroke();
  draw("M46 35Q46 23 37 21", "", 6);
  draw("M49 32Q53 13 77 19Q71 34 49 32Z", "#96ef35", 4);
  draw("M49 32Q58 25 67 24Q62 30 49 32", "#3aaa32");
  draw(
    "M48 29C31 29 34 43 23 52C3 74 25 95 48 90C73 95 94 74 73 52C63 42 65 29 48 29Z",
    "#ffa61c",
    5,
  );
  draw(
    "M47 32C34 32 36 44 24 55C4 83 63 98 76 63C75 54 62 49 59 39Q56 32 47 32",
    "#ffe34a",
  );
  draw(
    "M32 52Q40 30 50 36Q43 48 32 52M21 63Q22 54 29 55Q29 62 21 63",
    "#fffde6",
  );
  draw("M24 70q5 -7 12 0q-4 5 -12 0M60 70q5 -7 12 0q-6 5 -12 0", "#ff8668");
  if (singing) {
    draw("M29 61q5 -7 10 0M57 61q5 -7 10 0", "", 4.5);
    draw("M39 70C39 60 57 60 57 70C57 87 39 87 39 70Z", ink);
    draw("M42 75Q48 70 54 75Q48 83 42 75Z", "#ff6684");
  } else {
    draw("M34 58v5M62 58v5", "", 6);
    draw("M41 67Q48 76 55 67", "", 4);
  }
  return el;
}

export function weaponArt(kind: string): HTMLCanvasElement {
  const [el, c] = canvas(140, 62);
  const ink = "#16132b",
    white = "#fffbd7",
    gold = "#ffc716",
    light = "#91e636",
    green = "#4a8f0f",
    red = "#ff332e",
    blue = "#3e92ee";
  c.lineCap = c.lineJoin = "round";
  function shape(d: string, fill: string, stroke = ink, width = 4) {
    const p = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(p);
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke(p);
    }
  }
  function line(d: string, stroke: string, width = 3) {
    shape(d, "", stroke, width);
  }
  function dot(x: number, y: number, r: number, color: string, outline = true) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (outline) {
      c.strokeStyle = ink;
      c.lineWidth = 4;
      c.stroke();
    }
  }
  function fuse(x: number, y: number) {
    line(`M${x} ${y}q2 -8 14 -5`, ink, 6);
    line(`M${x} ${y}q2 -8 14 -5`, gold, 2.4);
    c.save();
    c.translate(x + 16, y - 5);
    shape(
      "M-9 -5L-2 -3L1 -8L4 -2L11 -2L5 2L8 9L1 5L-6 10L-5 3L-10 2L-5 0Z",
      gold,
      "#ef4e10",
      2,
    );
    dot(0, 0, 3, white, false);
    c.restore();
  }
  if (kind === "rocket") {
    shape("M50 38L76 32L71 53L54 57Z", "#a45f2e");
    shape("M14 11H110Q119 11 119 27Q119 42 110 42H14Z", "#85ba18");
    shape("M14 29H115V39H14Z", "#456814", "");
    shape("M14 14H107V21H14Z", "#dfff5b", "");
    shape("M8 9H24V44H8Z M88 9H101V44H88Z", gold);
    shape(
      "M39 11L52 11L43 22H30Z M57 11H70L61 22H48Z M75 11H87L79 22H66Z",
      ink,
      "",
    );
    shape("M111 12Q137 16 137 27Q132 38 111 42Z", red);
    shape("M113 32Q129 32 135 26Q131 35 113 39Z", "#c41424", "");
    line("M116 18L125 21M15 15V22M94 14V21", white, 3);
  } else if (kind === "pear") {
    c.drawImage(pearArt(), 39, 0, 62, 62);
    shape(
      "M28 34V15L44 20V28L34 24V38C34 50 13 48 18 39Q20 34 28 34Z",
      "#4fe2ec",
      ink,
      3.5,
    );
    shape(
      "M108 26V9L121 13V20L113 17V30C113 39 96 39 99 31Q101 26 108 26Z",
      "#ff97c7",
      ink,
      3.5,
    );
  } else if (kind === "grenade") {
    dot(67, 36, 23, "#262944");
    shape("M48 34Q47 15 68 16Q85 17 86 31Q77 24 48 34Z", "#575f78", "");
    shape("M59 16L60 8L77 10L76 18Z", "#929aba");
    fuse(72, 12);
    line("M54 31Q56 24 62 23", white, 5);
    dot(51, 37, 2, white, false);
    line("M82 42Q79 48 72 51", "#515676", 3);
  } else if (kind === "cluster") {
    for (const [x, y] of [
      [53, 39],
      [85, 39],
      [69, 22],
    ]) {
      dot(x, y, 17, "#e75709");
      dot(x - 2, y - 3, 13, "#ff9b0a", false);
      dot(x - 6, y - 7, 4, white, false);
    }
    fuse(77, 15);
  } else if (kind === "shotgun" || kind === "sniper") {
    const scoped = kind === "sniper";
    shape("M21 19H124V37H64L54 46L42 42L35 53L15 50Z", "#b66632");
    shape("M16 20H34L29 51L14 50Z", "#704028");
    shape("M45 19H118V37H66Q55 47 45 38Z", "#434760");
    shape("M108 16H125V39H108Z", "#636e89");
    line("M53 24H102M113 22H120", "#d4e5e9", 4);
    line("M22 25V35", gold, 3);
    if (scoped) {
      shape("M39 4H86V18H39Z", "#454868");
      shape("M78 4H90V19H78Z", blue);
      line("M49 8H69", white);
    } else {
      shape("M68 29H99V44H68Z", "#e9832a");
      line("M76 32V39M84 32V39M92 32V39", "#843520", 3);
    }
  } else if (kind === "mortar") {
    shape("M29 5L90 41L82 54L18 21Z", "#606983");
    shape("M24 5L44 14L33 33L14 23Z", gold);
    shape("M51 53L76 28L104 53ZM40 52H116V58H40Z", "#48566b");
    dot(71, 35, 7, "#adbcc9");
    line("M22 20L30 10M47 22L60 30", white, 3);
  } else if (kind === "airstrike") {
    shape("M64 5L93 20H49Z", "#8ab2ec");
    shape("M12 5H30L48 19H104Q124 18 132 30L113 36H55L19 28Z", "#a6c4ee");
    shape("M93 19L110 20L120 25H93Z", "#42639b", ink, 3);
    shape("M55 27L35 47L56 44L85 28Z", blue);
    line("M17 11L33 22", red, 5);
    for (const x of [72, 90, 108]) {
      shape(`M${x} 42l11 1l-6 14l-7 -3Z`, gold, ink, 3);
    }
  } else if (kind === "shove") {
    shape(
      "M44 21Q44 7 62 6H89Q111 6 111 25V35Q111 52 96 53H58Q43 52 43 41Z",
      "#ed1c38",
    );
    shape("M37 33Q59 7 70 27Q74 37 63 42Q47 54 37 41Z", "#ff3a27", ink, 3.8);
    shape("M27 21H46V50H27Z", gold);
    shape("M58 48Q94 45 108 30Q109 52 94 51H58Z", "#b4112b", "");
    line("M73 13Q94 10 101 19M33 26V38", white, 4);
  } else if (kind === "dynamite") {
    for (const x of [34, 56, 78]) {
      shape(`M${x} 20q0 -6 5 -6h12q6 0 6 6v31q0 6 -6 6h-12q-5 0 -5 -6Z`, red);
      line(`M${x + 6} 21v29`, "#ff9870", 4);
    }
    shape("M31 27H103V44H31Z", gold);
    line("M43 32H68", white);
    fuse(70, 13);
  } else if (kind === "medkit") {
    shape("M55 18V6H82V18Z", "#8ca3b1");
    shape(
      "M31 23Q31 14 40 14H99Q107 14 107 23V51Q107 57 99 57H40Q31 57 31 51Z",
      "#fff8da",
    );
    shape("M34 41L104 44V52H34Z", "#d0beb3", "");
    shape("M64 21H75V30H85V41H75V50H64V41H54V30H64Z", red, "#d01133", 1);
    line("M39 20H51", "#fff", 3);
  } else if (kind === "teleport") {
    shape("M32 36C25 8 103 0 107 26C110 53 41 65 32 36Z", "#23c5ed");
    shape("M41 34C39 20 95 11 98 27C100 44 43 49 41 34Z", "#694cc2", ink, 3);
    shape("M76 3L54 33L69 33L62 58L88 24L73 25Z", gold, ink, 3);
    line("M39 27L45 22M93 42L99 37", white);
  } else {
    shape("M19 48Q40 -5 121 14Q96 62 19 48Z", green);
    shape("M26 43Q43 4 113 16Q85 33 26 43Z", light, "");
    line("M15 52Q66 27 107 20M52 37L60 23M69 30L87 36", "#25492b", 3);
    line("M56 18Q71 13 83 14", "#ecfc69", 3);
  }
  return el;
}

/** Flight sprites are separate from the equipment illustrations in the dock. */
export function projectileArt(kind: string): HTMLCanvasElement {
  if (kind === "pear") return pearArt();
  const [el, c] = canvas(64, 32);
  c.lineWidth = 2;
  c.lineJoin = "round";
  c.strokeStyle = "#1f1232";
  if (kind === "rocket" || kind === "mortar" || kind === "airstrike") {
    c.fillStyle = kind === "rocket" ? "#ffeeb4" : "#ffa230";
    c.beginPath();
    c.moveTo(15, 9);
    c.lineTo(41, 9);
    c.quadraticCurveTo(53, 10, 57, 16);
    c.quadraticCurveTo(52, 22, 41, 23);
    c.lineTo(15, 23);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#e71f39";
    c.beginPath();
    c.moveTo(41, 9);
    c.quadraticCurveTo(53, 10, 57, 16);
    c.quadraticCurveTo(52, 22, 41, 23);
    c.closePath();
    c.fill();
    c.stroke();
    for (const y of [7, 25]) {
      c.beginPath();
      c.moveTo(12, y);
      c.lineTo(26, 16);
      c.lineTo(15, 16);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.strokeStyle = "#fff4c9";
    c.beginPath();
    c.moveTo(27, 12);
    c.lineTo(43, 12);
    c.stroke();
  } else if (kind === "dynamite") {
    c.fillStyle = "#eb3c23";
    c.fillRect(23, 8, 22, 17);
    c.strokeRect(23, 8, 22, 17);
    c.strokeStyle = "#f4d892";
    c.beginPath();
    c.moveTo(42, 8);
    c.quadraticCurveTo(46, 1, 52, 5);
    c.stroke();
    c.fillStyle = "#e9d3a4";
    c.fillRect(29, 8, 4, 17);
  } else {
    c.fillStyle =
      kind === "fragment"
        ? "#d4ac81"
        : kind === "cluster"
          ? "#b99cc9"
          : "#80ab28";
    c.beginPath();
    c.ellipse(33, 18, kind === "fragment" ? 8 : 12, 11, -0.2, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#6c8867";
    c.fillRect(28, 4, 11, 5);
    c.strokeStyle = "#f2edbf";
    c.beginPath();
    c.moveTo(27, 13);
    c.lineTo(34, 10);
    c.stroke();
  }
  return el;
}
