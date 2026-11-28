let robotActive = null;
let pendingRobotStatus = null;
const ROBOT_STATUS_CONFIRM_TIMEOUT_MS = 35000;

socket.on("robot-isActive", (data) => {
    robotActive = data;
    updatePowerButtonUI();

    if (pendingRobotStatus !== null && data !== pendingRobotStatus) {
        const subtext = document.getElementById("powerToggleSubText");
        subtext.textContent = pendingRobotStatus
            ? "Wachten op activiteitsbevestiging..."
            : "Wachten op bevestiging dat de robot is uitgeschakeld...";
        return;
    }

    if (data === pendingRobotStatus) {
        pendingRobotStatus = null;
    }
});

document.addEventListener('DOMContentLoaded', () => {
    // Vraag enkel de status op, de wijziging gebeurt via socket.on
    socket.emit("robot-askIsActive");
    updatePowerButtonUI();
});


function updatePowerButtonUI(UIRobotActive = robotActive) {
    const btn = document.getElementById("powerToggleBtn"); 
    const text = document.getElementById("powerToggleText");
    const subtext = document.getElementById("powerToggleSubText");
    const iconWake = document.getElementById("iconWake");
    const iconSleep = document.getElementById("iconSleep");

    if (UIRobotActive === true) {
        text.textContent = "Hugoo is aan het werk";
        subtext.textContent = "Klik om Hugoo uit te schakelen";
        text.classList.remove("power-text-shutdown", "power-text-inactive");
        text.classList.add("power-text-activate");
        
        btn.classList.remove("power-border-shutdown", "power-border-inactive");
        btn.classList.add("power-border-activate");
        
        iconWake.className = "power-icon icon-active-wake";
        iconSleep.className = "power-icon icon-inactive";
        
    } else if (UIRobotActive === false) {
        text.textContent = "Hugoo slaapt";
        subtext.textContent = "Klik om Hugoo in te schakelen";
        text.classList.remove("power-text-activate", "power-text-inactive");
        text.classList.add("power-text-shutdown");
        
        btn.classList.remove("power-border-activate", "power-border-inactive");
        btn.classList.add("power-border-shutdown");
        
        iconWake.className = "power-icon icon-inactive";
        iconSleep.className = "power-icon icon-active-sleep"; 
        
    } else { // Dit vangt null of undefined op
        text.textContent = "Status wordt opgehaald";
        subtext.textContent = "Even geduld...";
        text.classList.remove("power-text-activate", "power-text-shutdown");
        text.classList.add("power-text-inactive");
        
        btn.classList.remove("power-border-activate", "power-border-shutdown");
        btn.classList.add("power-border-inactive");
        
        iconWake.className = "power-icon icon-inactive";
        iconSleep.className = "power-icon icon-inactive"; 
    }
}

function waitForRobotStatus(expectedStatus) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (callback, value) => {
            if (settled) return;
            settled = true;
            clearTimeout(askTimer);
            clearTimeout(timeoutTimer);
            socket.off("robot-isActive", responseHandler);
            callback(value);
        };

        const responseHandler = (data) => {
            if (data === expectedStatus) {
                finish(resolve, data);
            }
        };

        const askTimer = setTimeout(() => {
            socket.emit("robot-askIsActive");
        }, 1000);
        const timeoutTimer = setTimeout(() => {
            finish(
                reject,
                new Error("Robotstatus niet op tijd bevestigd."),
            );
        }, ROBOT_STATUS_CONFIRM_TIMEOUT_MS);

        socket.on("robot-isActive", responseHandler);
        try {
            socket.emit("robot-activeButtonToggled", expectedStatus);
        } catch (error) {
            finish(reject, error);
        }
    });
}

async function toggleRobotPower() {
    const btn = document.getElementById("powerToggleBtn");
    
    if (robotActive === null || btn.disabled) return;

    if (robotActive) {
        const confirmShutdown = confirm("Weet je zeker dat je Hugoo wilt uitschakelen? Hij zal de huidige taken afbreken en naar het laadstation rijden.");
        if (!confirmShutdown) return; 
    }

    btn.disabled = true;
    const previousStatus = robotActive;
    const expectedStatus = !robotActive;
    pendingRobotStatus = expectedStatus;
    
    updatePowerButtonUI(expectedStatus); // Optimistische UI update (we doen alsof het al gelukt is)
    
    try {
        const newActualStatus = await waitForRobotStatus(expectedStatus);
        robotActive = newActualStatus;
        window.backToQuiz();
    } catch (error) {
        pendingRobotStatus = null;
        alert(
            "De robot heeft de gevraagde status niet bevestigd. "
            + "Controleer de robotstatus en lokalisatie; het adminpaneel blijft open.",
        );
        if (robotActive === null) {
            robotActive = previousStatus;
        }
        updatePowerButtonUI();
    } finally {
        btn.disabled = false;
    }
}

/**
 * Logica voor batterijniveau
 */

document.addEventListener("DOMContentLoaded", () => {
    socket.emit("robot-get-battery-percentage"); 
});
// Update de batterijspanning iedere minuut
setInterval(() => {
    socket.emit("robot-get-battery-percentage");
}, 60000);

// 2. Luister naar het antwoord van de robot/server
socket.on("robot-update-battery-percentage", (data) => {
    console.log(data);
    const batteryText = document.getElementById("batteryPercentage");

    if (data.battery === null) {
    batteryText.textContent = "Loading...";
    batteryText.style.color = "var(--darkGreen)";
    batteryIcon.style.color = "var(--darkGreen)"; // Icoon kleur aangepast

} else {
    batteryText.textContent = data.battery + " Volt";

    if (data.battery >= data.batteryHigh) {
        batteryText.style.color = "var(--green)";
        batteryIcon.style.color = "var(--green)";
    } else if (data.battery >= data.batteryLow) {
        batteryText.style.color = "var(--orange)";
        batteryIcon.style.color = "var(--orange)";
    } else {
        batteryText.style.color = "var(--red)";
        batteryIcon.style.color = "var(--red)";
    }
}
});
