const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "admin-panel", "admin-panel.js");

function createElement() {
    return {
        classList: {
            add() {},
            remove() {},
        },
        className: "",
        disabled: false,
        textContent: "",
    };
}

function loadAdminPanel() {
    const listeners = new Map();
    const elements = new Map();
    const emitted = [];
    let closeCount = 0;
    const socket = {
        emit: (name, data) => emitted.push([name, data]),
        off: (name, handler) => {
            listeners.set(
                name,
                (listeners.get(name) || []).filter((listener) => listener !== handler),
            );
        },
        on: (name, handler) => {
            const handlers = listeners.get(name) || [];
            handlers.push(handler);
            listeners.set(name, handlers);
        },
    };
    const context = {
        alert() {},
        confirm: () => true,
        console,
        document: {
            addEventListener() {},
            getElementById: (id) => {
                if (!elements.has(id)) elements.set(id, createElement());
                return elements.get(id);
            },
        },
        setInterval() {},
        setTimeout,
        clearTimeout,
        socket,
        window: {
            backToQuiz: () => { closeCount += 1; },
        },
    };

    vm.runInNewContext(fs.readFileSync(sourcePath, "utf8"), context);

    return {
        closeCount: () => closeCount,
        context,
        elements,
        emitted,
        publishStatus: (status) => {
            for (const handler of listeners.get("robot-isActive") || []) {
                handler(status);
            }
        },
    };
}

test("delayed activation ignores inactive status and closes admin after confirmation", async () => {
    const panel = loadAdminPanel();
    panel.publishStatus(false);

    let settled = false;
    const toggle = panel.context.toggleRobotPower().finally(() => {
        settled = true;
    });

    assert.deepEqual(panel.emitted.at(-1), ["robot-activeButtonToggled", true]);
    panel.publishStatus(false);
    await Promise.resolve();

    assert.equal(settled, false);
    assert.equal(panel.closeCount(), 0);
    assert.equal(
        panel.elements.get("powerToggleSubText").textContent,
        "Wachten op activiteitsbevestiging...",
    );

    panel.publishStatus(true);
    await toggle;

    assert.equal(panel.closeCount(), 1);
});
