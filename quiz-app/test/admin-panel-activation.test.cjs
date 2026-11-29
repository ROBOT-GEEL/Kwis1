const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadPanel() {
    const listeners = new Map();
    const emitted = [];
    const elements = new Map();
    const storage = new Map([["adminToken", "test-token"]]);
    const timers = new Map();
    const alerts = [];
    const socket = {
        connected: true,
        on(name, handler) {
            listeners.set(name, [...(listeners.get(name) || []), handler]);
        },
        once(name, handler) {
            const wrapper = (data) => {
                socket.off(name, wrapper);
                handler(data);
            };
            wrapper.original = handler;
            socket.on(name, wrapper);
        },
        off(name, handler) {
            listeners.set(name, (listeners.get(name) || []).filter(
                (item) => item !== handler && item.original !== handler,
            ));
        },
        emit(...args) { emitted.push(args); },
    };
    const location = { href: "admin-panel/" };
    const context = {
        io: () => socket,
        window: { location },
        location,
        sessionStorage: {
            getItem: (key) => storage.get(key),
            setItem: (key, value) => storage.set(key, value),
            removeItem: (key) => storage.delete(key),
        },
        document: {
            addEventListener() {},
            getElementById(id) {
                if (!elements.has(id)) {
                    elements.set(id, {
                        classList: { add() {}, remove() {} },
                        className: "",
                        disabled: false,
                        textContent: "",
                    });
                }
                return elements.get(id);
            },
        },
        alert: (message) => alerts.push(message),
        confirm: () => true,
        console,
        setInterval() {},
        setTimeout(callback, delay) {
            const id = Symbol();
            timers.set(id, { callback, delay });
            return id;
        },
        clearTimeout: (id) => timers.delete(id),
    };
    vm.createContext(context);
    for (const file of ["shared/scripts/admin-session.js", "admin-panel/admin-panel.js"]) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
    }
    return {
        context, emitted, location, storage, timers, alerts, socket,
        publish(name, data) {
            for (const handler of [...(listeners.get(name) || [])]) handler(data);
        },
    };
}

test("activation closes admin immediately without waiting for robot status", async () => {
        const panel = loadPanel();
        panel.publish("connect");
        assert.deepEqual(panel.emitted[0].slice(0, 2), ["admin-panel-open", "test-token"]);
        panel.publish("robot-isActive", false);
        const toggle = panel.context.toggleRobotPower();
        assert.deepEqual(panel.emitted.at(-2), ["robot-activeButtonToggled", true]);
        const close = panel.emitted.at(-1);
        assert.equal(close[0], "admin-panel-closed");
        assert.equal(close[1], "test-token");
        panel.publish("robot-isActive", false);
        await toggle;

        assert.equal(panel.location.href, "admin-panel/");
        close[2]();
        assert.equal(panel.location.href, "../");
        assert.equal(panel.storage.has("adminToken"), false);
        assert.ok(Number(panel.storage.get("activationRequestedAt")) > 0);
});

test("activation without server connection leaves the admin panel open", async () => {
    const panel = loadPanel();
    panel.publish("robot-isActive", false);
    panel.socket.connected = false;
    await panel.context.toggleRobotPower();
    assert.equal(panel.alerts.length, 1);
    assert.equal(panel.emitted.some(([event]) => event === "robot-activeButtonToggled"), false);
    assert.equal(panel.emitted.some(([event]) => event === "admin-panel-closed"), false);
    assert.equal(panel.location.href, "admin-panel/");
});

test("deactivation closes admin after confirmation", async () => {
    const panel = loadPanel();
    panel.publish("robot-isActive", true);
    const toggle = panel.context.toggleRobotPower();
    assert.deepEqual(panel.emitted.at(-1), ["robot-activeButtonToggled", false]);
    assert.equal(panel.emitted.some(([event]) => event === "admin-panel-closed"), false);
    panel.publish("robot-isActive", false);
    await toggle;
    const close = panel.emitted.at(-1);
    assert.equal(close[0], "admin-panel-closed");
    close[2]();
    assert.equal(panel.location.href, "../");
    assert.equal(panel.storage.has("activationRequestedAt"), false);
});

test("unchanged deactivation status keeps the admin panel open", async () => {
    const panel = loadPanel();
    panel.publish("robot-isActive", true);
    const toggle = panel.context.toggleRobotPower();
    panel.publish("robot-isActive", true);
    await toggle;
    assert.equal(panel.emitted.some(([event]) => event === "admin-panel-closed"), false);
    assert.equal(panel.location.href, "admin-panel/");
});

test("deactivation timeout keeps the admin panel open", async () => {
    const panel = loadPanel();
    panel.publish("robot-isActive", true);
    const toggle = panel.context.toggleRobotPower();
    const timeout = [...panel.timers.values()].find((timer) => timer.delay === 5000);
    timeout.callback();
    await toggle;
    assert.equal(panel.alerts.length, 1);
    assert.equal(panel.emitted.some(([event]) => event === "admin-panel-closed"), false);
    assert.equal(panel.location.href, "admin-panel/");
});
