const test = require("node:test");
const assert = require("node:assert/strict");
const Klondike = require("../game.js");

test("creates a reproducible deal from a deal seed", () => {
  const first = Klondike.createGame({ seed: "OWL-001", drawMode: 1 });
  const second = Klondike.createGame({ seed: "OWL-001", drawMode: 1 });

  assert.equal(first.state.seed, "OWL-001");
  assert.deepEqual(
    first.state.tableau.map((pile) => pile.map((card) => card.id)),
    second.state.tableau.map((pile) => pile.map((card) => card.id))
  );
  assert.equal(first.state.stock.length, 24);
  assert.deepEqual(
    first.state.tableau.map((pile) => pile.length),
    [1, 2, 3, 4, 5, 6, 7]
  );
});

test("draws one or three cards according to draw mode and only exposes the top waste card", () => {
  const drawOne = Klondike.createGame({ seed: "DRAW-1", drawMode: 1 });
  const drawThree = Klondike.createGame({ seed: "DRAW-3", drawMode: 3 });

  Klondike.draw(drawOne, 1000);
  Klondike.draw(drawThree, 1000);

  assert.equal(drawOne.state.waste.length, 1);
  assert.equal(drawThree.state.waste.length, 3);
  assert.equal(drawThree.state.waste.at(-1).faceUp, true);
});

test("recycles waste back into stock when stock is empty", () => {
  const game = Klondike.createGame({ seed: "RECYCLE", drawMode: 3 });
  while (game.state.stock.length) {
    Klondike.draw(game, 1000);
  }
  const wasteIds = game.state.waste.map((card) => card.id);

  Klondike.draw(game, 1000);

  assert.equal(game.state.waste.length, 0);
  assert.equal(game.state.stock.length, wasteIds.length);
  assert.equal(game.state.stock.every((card) => !card.faceUp), true);
});

test("allows only a king or king-led run onto an empty tableau", () => {
  const game = Klondike.createGame({ seed: "EMPTY", drawMode: 1 });
  game.state.tableau = [
    [],
    [{ id: "KC", suit: "C", rank: "K", faceUp: true }],
    [{ id: "QS", suit: "S", rank: "Q", faceUp: true }],
    [],
    [],
    [],
    []
  ];
  game.state.stock = [];
  game.state.waste = [];

  assert.equal(Klondike.move(game, "QS", { area: "tableau", pileIndex: 0 }, 1000), false);
  assert.equal(Klondike.move(game, "KC", { area: "tableau", pileIndex: 0 }, 1000), true);
});

test("reveals the next face-down tableau card as part of an undoable move", () => {
  const game = Klondike.createGame({ seed: "REVEAL", drawMode: 1 });
  game.state.tableau = [
    [
      { id: "9C", suit: "C", rank: "9", faceUp: false },
      { id: "8H", suit: "H", rank: "8", faceUp: true }
    ],
    [{ id: "9S", suit: "S", rank: "9", faceUp: true }],
    [],
    [],
    [],
    [],
    []
  ];
  game.state.stock = [];
  game.state.waste = [];

  assert.equal(Klondike.move(game, "8H", { area: "tableau", pileIndex: 1 }, 1000), true);
  assert.equal(game.state.tableau[0][0].faceUp, true);
  assert.equal(Klondike.undo(game), true);
  assert.equal(game.state.tableau[0][0].faceUp, false);
});

test("auto-finish waits until tableau choices are exhausted", () => {
  const game = Klondike.createGame({ seed: "AUTOFINISH", drawMode: 1 });
  game.state.tableau = [
    [{ id: "KS", suit: "S", rank: "K", faceUp: true }],
    [{ id: "QH", suit: "H", rank: "Q", faceUp: true }],
    [],
    [],
    [],
    [],
    []
  ];
  game.state.stock = [];
  game.state.waste = [];

  assert.equal(Klondike.canAutoFinish(game), false);
  assert.equal(Klondike.autoFinish(game, 1000), false);
  assert.equal(game.state.status, "Auto-Finish is available only when tableau choices are exhausted.");
});

test("restores missing saves and saves without undo history", () => {
  const fresh = Klondike.restoreGame(null);
  assert.equal(fresh.state.stock.length, 24);
  const game = Klondike.restart({ seed: "RESTORED", drawMode: 3 });
  assert.equal(game.state.seed, "RESTORED");
  assert.equal(Klondike.restart().state.stock.length, 24);
  const restored = Klondike.restoreGame({ state: game.state });
  assert.deepEqual(restored.state, game.state);
  assert.deepEqual(restored.undoStack, []);
  assert.equal(Klondike.undo(restored), false);
  assert.equal(restored.state.status, "Nothing to undo.");
});

test("rejects missing cards and stops cleanly when no legal play exists", () => {
  const game = Klondike.createGame({seed: "NO PLAY", drawMode: 3});
  game.state.stock = [];
  game.state.waste = [];
  game.state.tableau = [[], [], [], [], [], [], []];
  assert.equal(Klondike.draw(game), false);
  assert.equal(game.state.status, "No stock cards to draw.");
  assert.deepEqual(Klondike.legalDestinations(game, "missing"), []);
  assert.equal(Klondike.autoMove(game, "missing"), false);
  assert.equal(Klondike.autoFinish(game), false);
  assert.equal(game.state.status, "No safe auto-finish available.");
  assert.equal(game.undoStack.length, 0);
});

test("blocks auto-finish for a covered tableau and rejects a non-ace on an empty foundation", () => {
  const game = Klondike.createGame({seed: "COVERED"});
  game.state.stock = [];
  game.state.waste = [{id: "2S", suit: "S", rank: "2", faceUp: true}];
  game.state.tableau = [[{id: "9S", suit: "S", rank: "9", faceUp: false}], [], [], [], [], [], []];
  assert.equal(Klondike.canAutoFinish(game), false);
  assert.equal(Klondike.autoMove(game, "2S"), false);
  assert.equal(game.state.status, "No foundation move available.");
  assert.equal(game.state.moveCount, 0);
  assert.equal(game.state.waste[0].id, "2S");
});

test("draw starts the clock and a final partial Draw 3 uses only remaining cards", () => {
  const game = Klondike.createGame({seed: "LAST TWO", drawMode: 3});
  const ids = game.state.stock.slice(0, 2).map(card => card.id);
  game.state.stock = game.state.stock.slice(0, 2);
  assert.equal(Klondike.draw(game), true);
  assert.equal(game.state.stock.length, 0);
  assert.deepEqual(game.state.waste.map(card => card.id).sort(), ids.sort());
  assert.ok(game.state.startedAt > 0);
});
