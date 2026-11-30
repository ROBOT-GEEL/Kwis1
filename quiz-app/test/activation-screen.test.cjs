const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadScreen(requestedAt = "100000") {
    const listeners = new Map();
    const timers = new Map();
    const storage = new Map();
    if (requestedAt !== null) storage.set("activationRequestedAt", requestedAt);
    const screens = [];
    const emitted = [];
    const elements = new Map();
    const socket = {
        connected: true,
        on: (name, handler) => listeners.set(name, handler),
        emit: (name) => emitted.push(name),
        timeout: () => ({
            emit: (name, id, callback) => emitted.push([name, id, callback]),
        }),
    };
    const context = {
        socket,
        sessionStorage: {
            getItem: (key) => storage.get(key) ?? null,
            removeItem: (key) => storage.delete(key),
        },
        Date: { now: () => 101000 },
        setTimeout(callback, delay) {
            const id = Symbol();
            timers.set(id, { callback, delay });
            return id;
        },
        clearTimeout: (id) => timers.delete(id),
        changeScreen: (screen) => screens.push(screen),
        document: {
            querySelector: () => ({ innerHTML: "" }),
            getElementById(id) {
                if (!elements.has(id)) {
                    elements.set(id, {
                        hidden: true, textContent: "", focus() {},
                        addEventListener(name, handler) { this[name] = handler; },
                    });
                }
                return elements.get(id);
            },
        },
        awaitingFollowRobot: false,
        console: { log() {}, warn() {} },
    };
    const source = path.join(__dirname, "..", "app", "js", "socket-events.js");
    vm.runInNewContext(fs.readFileSync(source, "utf8"), context);
    return {
        emitted, screens, storage, timers, elements, socket,
        publish: (name, data) => listeners.get(name)(data),
    };
}

test("activation keeps even geduld until the next robot screen", () => {
    const screen = loadScreen();
    screen.publish("robot-charging");
    screen.publish("robot-charging");
    assert.deepEqual(screen.screens, []);
    screen.publish("robot-startup");
    assert.deepEqual(screen.screens, ["robot-startup-screen"]);
    assert.equal(screen.storage.has("activationRequestedAt"), false);
    assert.equal(screen.timers.size, 0);
    screen.publish("robot-charging");
    assert.equal(screen.screens.at(-1), "robot-charging-screen");
});

test("failure screens remain visible during activation", () => {
    for (const event of ["robot-error-drive", "robot-error-charge", "robot-disconnected"]) {
        const screen = loadScreen();
        screen.publish(event);
        assert.deepEqual(screen.screens, ["error-screen"]);
        assert.equal(screen.timers.size, 0);
    }
});

test("activation wait expires and requests the actual screen", () => {
    const screen = loadScreen();
    const timer = [...screen.timers.values()][0];
    assert.equal(timer.delay, 34000);
    timer.callback();
    assert.deepEqual(screen.emitted, ["robot-undock-warning-request", "robot-askScreen"]);
    screen.publish("robot-charging");
    assert.deepEqual(screen.screens, ["robot-charging-screen"]);
});

test("undock warning overlays normal screen changes until close is confirmed", () => {
    const screen = loadScreen();
    screen.publish("robot-error-undock", 7);
    const warning = screen.elements.get("undock-warning");
    assert.equal(warning.hidden, false);
    assert.equal(screen.timers.size, 0);
    screen.publish("robot-charging");
    screen.publish("robot-startup");
    assert.deepEqual(screen.screens, ["robot-charging-screen", "robot-startup-screen"]);
    assert.equal(warning.hidden, false);
    screen.elements.get("undock-warning-close").click();
    const [event, id, callback] = screen.emitted.at(-1);
    assert.equal(event, "robot-undock-warning-dismiss");
    assert.equal(id, 7);
    assert.equal(warning.hidden, false);
    callback(null, { dismissed: true });
    assert.equal(warning.hidden, true);
});

test("undock warning remains visible when dismissal is not confirmed", () => {
    const screen = loadScreen();
    screen.publish("robot-error-undock", 8);
    screen.socket.connected = false;
    screen.elements.get("undock-warning-close").click();
    assert.equal(screen.elements.get("undock-warning").hidden, false);
    assert.match(screen.elements.get("undock-warning-status").textContent, /Geen verbinding/);
    screen.socket.connected = true;
    screen.elements.get("undock-warning-close").click();
    screen.emitted.at(-1)[2](new Error("timeout"));
    assert.equal(screen.elements.get("undock-warning").hidden, false);
});

test("normal or expired navigation does not suppress the sleep screen", () => {
    for (const requestedAt of [null, "1"]) {
        const screen = loadScreen(requestedAt);
        screen.publish("robot-charging");
        assert.deepEqual(screen.screens, ["robot-charging-screen"]);
        assert.equal(screen.storage.has("activationRequestedAt"), false);
    }
});
