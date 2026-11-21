const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

test("login opens and closes without requesting a timed stop", () => {
    const events = [];
    let click;
    let removed = false;
    const context = {
        console,
        document: {},
        socket: {
            emit: (...args) => events.push(args),
            on: () => {},
        },
        Quiz: { abortByScreenChange: () => {} },
        $: (selector) => {
            if (selector === context.document) {
                return { ready: (callback) => callback() };
            }
            if (selector === ".easy-get") {
                return { on: (_event, callback) => { click = callback; } };
            }
            if (selector === "body") {
                return { append: () => {} };
            }
            if (selector === "#easy-numpad-frame") {
                return { remove: () => { removed = true; } };
            }
            throw new Error(`Unexpected selector: ${selector}`);
        },
    };

    vm.runInNewContext(
        fs.readFileSync(path.join(__dirname, "../app/js/numpad.js"), "utf8"),
        context,
    );

    click();
    assert.deepEqual(events, [["robot-login-open"]]);

    let prevented = false;
    context.easy_numpad_cancel({ preventDefault: () => { prevented = true; } });
    assert.deepEqual(events, [
        ["robot-login-open"],
        ["login-canceled"],
        ["robot-login-closed"],
    ]);
    assert.equal(prevented, true);
    assert.equal(removed, true);
});
