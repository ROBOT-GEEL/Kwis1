/**
 * Script for handling global Socket.IO events.
 * Depends on:
 * - app.js (socket)
 * - utils.js (changeScreen)
 * - quiz.js (Quiz)
 */

// ==========================================
// SOCKET LISTENERS
// ==========================================

const activationWaitMs = 35000;
const activationRequestedAt = Number(sessionStorage.getItem("activationRequestedAt"));
const activationWaitElapsed = Date.now() - activationRequestedAt;
let activationWaitTimer = null;
let awaitingActivationScreen = activationRequestedAt > 0
    && activationWaitElapsed >= 0
    && activationWaitElapsed < activationWaitMs;

function endActivationScreenWait() {
    awaitingActivationScreen = false;
    sessionStorage.removeItem("activationRequestedAt");
    clearTimeout(activationWaitTimer);
    activationWaitTimer = null;
}

if (awaitingActivationScreen) {
    activationWaitTimer = setTimeout(() => {
        endActivationScreenWait();
        console.warn("Wachten op het activatiescherm verlopen; robotstatus opnieuw opvragen.");
        socket.emit("robot-askScreen");
    }, activationWaitMs - activationWaitElapsed);
} else {
    sessionStorage.removeItem("activationRequestedAt");
}

socket.on('robot-startup', () => { 
    endActivationScreenWait();
    changeScreen('robot-startup-screen'); 
});

socket.on('robot-lost-charging', () => { 
    endActivationScreenWait();
    changeScreen('robot-lost-charging'); 
});

socket.on('robot-explore', () => { 
    if (awaitingFollowRobot) return;
    endActivationScreenWait();
    changeScreen('start-screen');
});

socket.on('robot-arrived-at-visitors', () => { 
    if (awaitingFollowRobot) return;
    endActivationScreenWait();
    changeScreen('start-screen');
});

socket.on('robot-arrived-at-quiz-location', async () => { 
    endActivationScreenWait();
    setAwaitingFollowRobot(false);
    console.log('Robot has arrived at the quiz location!');
    try {
        await Quiz.start();
    } catch (e) {
        error(e);
        return;
    }
});

socket.on('robot-go-charge', () => { 
    endActivationScreenWait();
    changeScreen('robot-go-charge-screen'); 
});

socket.on('admin-panel-open', () => { 
    Quiz.abortByScreenChange("Adminpaneel geopend");
});

socket.on('robot-docking', () => { 
    endActivationScreenWait();
    console.log('Docking ontvangen');
    changeScreen('robot-docking-screen');
});

socket.on('robot-charging', () => { 
    if (awaitingActivationScreen) return;
    changeScreen('robot-charging-screen'); 
});

socket.on('robot-error-drive', () => { 
    endActivationScreenWait();
    changeScreen('error-screen');
    document.querySelector('#error-container').innerHTML = `<h1>Hugoo is verdwaald...</h1><p>Open het admin-paneel, ga naar diagnose en volg daar de verdwaaldprocedure.</p>`;
});

socket.on('robot-error-charge', () => { 
    endActivationScreenWait();
    changeScreen('error-screen');
    document.querySelector('#error-container').innerHTML = `<h1>Hugoo kan het laadstation niet vinden.</h1><p>Open het admin-paneel, ga naar diagnose en volg daar de rebootprocedure.</p>`;
});

let undockWarningId = null;
const undockWarning = document.getElementById('undock-warning');
const undockWarningClose = document.getElementById('undock-warning-close');
const undockWarningStatus = document.getElementById('undock-warning-status');

function requestUndockWarning() {
    socket.emit('robot-undock-warning-request');
}

socket.on('connect', requestUndockWarning);
if (socket.connected) requestUndockWarning();

socket.on('robot-error-undock', (warningId) => {
    undockWarningId = warningId;
    endActivationScreenWait();
    undockWarning.hidden = false;
    undockWarningStatus.textContent = '';
    undockWarningClose.focus();
});

undockWarningClose.addEventListener('click', () => {
    if (!socket.connected) {
        undockWarningStatus.textContent = 'Geen verbinding. Probeer opnieuw zodra de verbinding hersteld is.';
        return;
    }
    const warningId = undockWarningId;
    socket.timeout(5000).emit('robot-undock-warning-dismiss', warningId, (err, result) => {
        if (err || !result?.dismissed) {
            undockWarningStatus.textContent = 'Sluiten niet bevestigd. Probeer opnieuw.';
        } else if (undockWarningId === warningId) {
            undockWarning.hidden = true;
            undockWarningId = null;
        }
    });
});

socket.on('robot-disconnected', () => { 
    endActivationScreenWait();
    changeScreen('error-screen');
    document.querySelector('#error-container').innerHTML = `<h1>De verbinding met het besturingssysteem is verloren gegaan.</h1><p>Even geduld aub...</p>`;
});

socket.on('robot-connected', () => { 
    endActivationScreenWait();
    changeScreen('robot-startup-screen'); 
});

socket.on('follow-robot-screen', () => { 
    endActivationScreenWait();
    setAwaitingFollowRobot(false);
    changeScreen('follow-robot-screen'); 
});

socket.on("robot-bumper-status", (status) => {    
    const allePijlen = [
        'voor', 'achter', 'links', 'rechts', 
        'linksboven', 'rechtsboven', 'linksonder', 'rechtsonder'
    ];

    if (status && status.msg && (status.msg !== "De bumper is niet ingedrukt")) {
        // 1. Toon het bumper-alert scherm
        document.getElementById('bumper-alert').style.display = 'block';
        
        // 2. Haal de 'actief' class weg bij alle pijlen (reset)
        allePijlen.forEach(richting => {
            const pijl = document.getElementById(`pijl-${richting}`);
            if (pijl) {
                pijl.classList.remove('actief');
            }
        });
        
        // Zet de tekst om naar kleine letters voor veilig zoeken
        const msg = status.msg.toLowerCase();
        
        // 3. Check welke woorden er precies in de status staan
        const voor = msg.includes("vooraan");
        const achter = msg.includes("achteraan");
        const links = msg.includes("links");
        const rechts = msg.includes("rechts");

        // Hulpfunctie om de code schoon te houden
        const activeerPijl = (richting) => {
            const pijl = document.getElementById(`pijl-${richting}`);
            if (pijl) pijl.classList.add('actief');
        };

        // 4. Bepaal welke pijlen moeten oplichten (meerdere tegelijk mogelijk!)
               
        if (voor) activeerPijl('achter');
        if (achter) activeerPijl('voor');
        if (links) activeerPijl('links');
        if (rechts) activeerPijl('rechts');

        // Schuine kanten (hoeken) omgedraaid
        if (voor && links) activeerPijl('linksonder');
        if (voor && rechts) activeerPijl('rechtsonder');
        if (achter && links) activeerPijl('linksboven');
        if (achter && rechts) activeerPijl('rechtsboven');

    } else {
        // De bumper is weer los: Verberg het alert
        document.getElementById('bumper-alert').style.display = 'none';
        
        // Reset ook alle pijlen weer
        allePijlen.forEach(richting => {
            const pijl = document.getElementById(`pijl-${richting}`);
            if (pijl) {
                pijl.classList.remove('actief');
            }
        });
    }
});