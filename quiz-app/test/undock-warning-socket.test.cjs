const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

test("undock warning survives page changes until explicitly dismissed", async () => {
    const source = fs.readFileSync(
        path.join(__dirname, "..", "server", "sockets", "socketHandler.js"),
        "utf8",
    ).replace(/^import .*;\s*$/gm, "")
        .replace("export function registerSocketHandlers", "function registerSocketHandlers");
    const context = {
        logger: { info() {}, error() {} },
        console: { log() {} },
        setInterval() {},
    };
    vm.runInNewContext(source, context);
    let connect;
    context.registerSocketHandlers({ on: (_name, handler) => { connect = handler; } });

    function client(id) {
        const listeners = new Map();
        const sent = [];
        const broadcast = [];
        connect({
            id,
            on: (name, handler) => listeners.set(name, handler),
            emit: (...args) => sent.push(args),
            broadcast: { emit: (...args) => broadcast.push(args) },
        });
        return { listeners, sent, broadcast };
    }

    const robot = client("robot");
    await robot.listeners.get("robot-error-undock")();
    assert.deepEqual(robot.broadcast.at(-1), ["robot-error-undock", 1]);
    const screen = client("screen-after-admin");
    screen.listeners.get("robot-undock-warning-request")();
    assert.deepEqual(screen.sent.at(-1), ["robot-error-undock", 1]);
    await robot.listeners.get("robot-error-undock")();
    let result;
    screen.listeners.get("robot-undock-warning-dismiss")(1, (value) => { result = value; });
    assert.equal(result.dismissed, false);
    screen.listeners.get("robot-undock-warning-request")();
    assert.deepEqual(screen.sent.at(-1), ["robot-error-undock", 2]);
    screen.listeners.get("robot-undock-warning-dismiss")(2, (value) => { result = value; });
    assert.equal(result.dismissed, true);
    const laterScreen = client("screen-reloaded");
    laterScreen.listeners.get("robot-undock-warning-request")();
    assert.equal(laterScreen.sent.length, 0);
});
