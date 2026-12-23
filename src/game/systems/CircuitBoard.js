// Ports are north, east, south, west. Connections must match both ends.
export const INITIAL_BOARD = [0, 0, 0, 0, 0, 0, 0, 0, 0];
export const SHAPES = [[0,1],[1,3],[2,3],[0,2],[0,1],[0,2],[0,1],[1,3],[1,3]];
export function ports(index, rotation) { return SHAPES[index].map(p => (p + rotation) % 4); }
export function traceCircuit(rotations) {
  const visited = new Set();
  if (!ports(0, rotations[0]).includes(3)) return visited;
  const queue = [0];
  while (queue.length) {
    const index = queue.shift();
    if (visited.has(index)) continue;
    visited.add(index);
    for (const direction of ports(index, rotations[index])) {
      const row = Math.floor(index / 3) + [-1,0,1,0][direction];
      const col = index % 3 + [0,1,0,-1][direction];
      if (row < 0 || row > 2 || col < 0 || col > 2) continue;
      const next = row * 3 + col;
      if (ports(next, rotations[next]).includes((direction + 2) % 4)) queue.push(next);
    }
  }
  return visited;
}
export function circuitSolved(rotations) {
  return traceCircuit(rotations).has(8) && ports(8, rotations[8]).includes(1);
}
export default class CircuitBoard {
  constructor(scene) { this.scene = scene; }
  open() {
    const scene = this.scene;
    if (this.panel) return;
    scene.player.setInputEnabled(false);
    scene.puzzleOpen = true;
    this.rotations = [...(scene.state.circuitRotations || INITIAL_BOARD)];
    this.panel = scene.add.container(0, 0).setScrollFactor(0).setDepth(800);
    const add = object => { this.panel.add(object); return object; };
    add(scene.add.rectangle(640, 360, 1280, 720, 0x050b12, 0.94).setInteractive());
    const text = (x,y,value,size=18) => add(scene.add.text(x,y,value,{ fontFamily: "monospace", fontSize: `${size}px`, color: "#dce8e7" }));
    text(270, 70, "RELAY PATCHBOARD / RESTORE THE SETTLEMENT", 22);
    text(270, 112, "Click a tile to rotate it. Connect IN to OUT. Cyan shows the live path.", 14);
    text(270, 140, "The route must bend through the board. Nothing is consumed; try again freely.", 13);
    text(380, 220, "IN >"); text(810, 420, "> OUT");
    this.graphics = add(scene.add.graphics());
    for (let i=0; i<9; i++) {
      const tile = add(scene.add.rectangle(490+i%3*110, 235+Math.floor(i/3)*110, 94, 94, 0x1d3441).setStrokeStyle(2,0x526976).setInteractive({useHandCursor:true}));
      tile.on("pointerdown", () => {
        this.rotations[i] = (this.rotations[i]+1)%4;
        scene.state.circuitRotations = [...this.rotations]; scene.saveGame(); this.draw();
      });
    }
    this.graphics.setDepth(1);
    this.panel.bringToTop(this.graphics);
    this.feedback = text(270, 530, "Trace the cyan feed from the left-hand connector.", 15);
    const button = (x,label,action) => text(x,590,label).setInteractive({useHandCursor:true}).on("pointerdown",action);
    button(300,"[ TEST CIRCUIT ]", () => {
      if (!circuitSolved(this.rotations)) { this.feedback.setText("OPEN CIRCUIT / follow the cyan path to its missing connection."); return; }
      scene.state.relayRepaired = true; scene.refresh(); this.close();
      scene.talk("EVELYN", ["There. A continuous path. Route the transmitter to the roof and ask them a question the old recordings cannot answer."]);
    });
    button(570,"[ RESET ]", () => { this.rotations = [...INITIAL_BOARD]; scene.state.circuitRotations = [...this.rotations]; scene.saveGame(); this.draw(); });
    button(800,"[ CLOSE ]", () => this.close());
    this.draw();
  }
  draw() {
    const live = traceCircuit(this.rotations); const g = this.graphics; g.clear();
    for(let i=0;i<9;i++) {
      const x=490+i%3*110, y=235+Math.floor(i/3)*110;
      g.lineStyle(8,live.has(i)?0x65dfce:0x89959a);
      for(const d of ports(i,this.rotations[i])) g.lineBetween(x,y,x+[0,47,0,-47][d],y+[-47,0,47,0][d]);
      g.fillStyle(live.has(i)?0xcef9ed:0xabb7bd); g.fillCircle(x,y,7);
    }
  }
  close() { this.panel?.destroy(); this.panel=null; this.scene.puzzleOpen=false; this.scene.player.setInputEnabled(true); }
}

