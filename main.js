import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm";

const chess            = new Chess();

const board            = document.getElementById("chessboard");
const status           = document.getElementById("gamestatus");
const undobtn          = document.getElementById("undobtn");
const restartbtn       = document.getElementById("restartbtn");
const difficultyselect = document.getElementById("difficulty");
const gameoverpopup    = document.getElementById("gameoverpopup");
const popuptitle       = document.getElementById("popuptitle");
const popupmessage     = document.getElementById("popupmessage");
const clocktimeselect  = document.getElementById("clocktime");
const boardthemeselect = document.getElementById("boardtheme");

const piecevalues      = {
    p: 100, n: 320, b: 330,
    r: 500, q: 900, k: 20000
};

let selectedsquare     = null;
let possiblemove       = [];
let isbotthinking      = false;
let premove            = null;
let bottimer           = null;
let statistics         = {wins: 0, losses: 0, draws: 0};
let recordedgame       = false;
let whitetime          = 300;
let blacktime          = 300;
let timerinterval      = null;
let lasttimerupdate    = Date.now();
let timerrunning       = false;
let timedout           = false;
let previousevaluation = 0;
let moveanalysis       = [];
let completedgamehistory = [];
let analysismoves = [];
let savedgame = false;

const pieces = {
    wk: "♚", wq: "♛", wr: "♜",
    wb: "♝", wn: "♞", wp: "♟",

    bk: "♔", bq: "♕", br: "♖",
    bb: "♗", bn: "♘", bp: "♙",
};

function applyboardtheme() {
    board.classList.remove("themeclassic", "themeblue", "themegreen", "themepurple", "themegray");

    board.classList.add("theme" + boardthemeselect.value);
}

boardthemeselect.addEventListener("change", applyboardtheme);

function updatestatistics() {
    document.getElementById("wincount").textContent = statistics.wins;

    document.getElementById("losecount").textContent = statistics.losses;

    document.getElementById("drawcount").textContent = statistics.draws;
}

function recordresult() {
    if (recordedgame || timedout || !chess.isGameOver()) return;

    recordedgame = true;

    if (chess.isCheckmate()) {
        if (chess.turn() === "b") {
            statistics.wins++;
        }

        else {
            statistics.losses++;
        }
    }

    else {
        statistics.draws++;
    }

    updatestatistics();
}

function setclocktime() {
    const selectedtime = Number(clocktimeselect.value);

    whitetime = selectedtime;
    blacktime = selectedtime;

    updatetimer();
}

function renderboard() {
    board.innerHTML = "";

    const position = chess.board();
    const lastmove = chess.history({ verbose: true }).at(-1);

    position.forEach((row, rowindex) => {
        row.forEach((piece, colindex) => {

            const square = document.createElement("button");
            const squarename = "abcdefgh"[colindex] + (8 - rowindex);

            square.classList.add("square");

            const islight = (rowindex + colindex) % 2 === 0;
            square.classList.add(islight ? "light" : "dark");

            if (selectedsquare === squarename) {
                square.classList.add("selected");
            }

            if (possiblemove.includes(squarename)) {
                square.classList.add("validmove");
            }

            if (piece) {
                const pieceelement = document.createElement("div");

                pieceelement.classList.add("piece", piece.color === "w" ? "whitepiece" : "blackpiece", "chesspiece");
                pieceelement.textContent = pieces[piece.color + piece.type];

                const candrag = piece.color === "w" && chess.turn() === "w";
                pieceelement.draggable = candrag;

                pieceelement.addEventListener("dragstart", (event) => {
                    if (!candrag) {
                        event.preventDefault();
                        return;
                    }

                    event.dataTransfer.setData("text/plain", squarename);
                });

                square.appendChild(pieceelement);
            }

            square.addEventListener("dragover", (event) => {
                event.preventDefault();
            });

            square.addEventListener("drop", (event) => {
                event.preventDefault();

                const from = event.dataTransfer.getData("text/plain");
                const to = squarename;

                if (!from || from === to) return;

                if (chess.moves({ square: from, verbose: true }).some(move => move.to === to)) {
                    handlesquareclick(from);
                    handlesquareclick(to);
                }
            });

            if (lastmove && (lastmove.from === squarename || lastmove.to === squarename)) {
                square.classList.add("lastmove");
            }

            square.addEventListener("click", () => {
                handlesquareclick(squarename);
            });

            board.appendChild(square);

            if (premove && premove.to === squarename) {
                square.classList.add("premovetarget");
            }
        });
    });

    updatestatus();
    showgameover();
    updatemovehistory();
    updatecapturedpieces();
    updatetimeropacity();
    updateevaluationbar();
}

function showgameover() {
    if (!chess.isGameOver() || timedout) return;

    gameoverpopup.classList.add("show");

    if (chess.isCheckmate()) {
        popuptitle.textContent = "CHECKMATE!";

        popupmessage.textContent = chess.turn() === "w" ? "You got checkmated by Roy (Bot)! 🥀" : "You win!";
    }

    else if (chess.isStalemate()) {
        popuptitle.textContent = "STALEMATE";

        popupmessage.textContent = "the game is ended in a draw!";
    }

    else if (chess.isDraw()) {
        popuptitle.textContent = "ITS A DRAW!";
        popupmessage.textContent = "no player wins. ";
    } 

    savecompletedgame();
    recordresult();
}

function getmoverating(loss) {
    if (loss <= 10) return "brilliant";
    if (loss <= 40) return "good";
    if (loss <= 120) return "innacurate";
    return "blunder";
}

function calculategameanalysis() {
    const replaygame = new Chess();
    const results = [];

    const history = chess.history({ verbose: true });

    history.forEach((move, index) => {
        const beforeevaluation = evaluateboard(replaygame);

        const legalmove = replaygame.moves({ verbose: true});

        let bestevaluation = move.color === "b" ? -Infinity : Infinity;

        legalmove.forEach(candidate => {
            const testgame = new Chess(replaygame.fen());

            testgame.move({
                from: candidate.from,
                to: candidate.to,
                promotion: candidate.promotion
            });

            const score = evaluateboard(testgame);

            if (move.color === "b") {
                bestevaluation = Math.max(bestevaluation, score);
            }

            else {
                bestevaluation = Math.min(bestevaluation, score);
            }
        });

        replaygame.move({
            from: move.from, to: move.to, promotion: move.promotion
        });

        const actualevaluation = evaluateboard(replaygame);

        const loss = move.color === "b" ? bestevaluation - actualevaluation : actualevaluation - bestevaluation;

        results.push({
            move: move.san, color: move.color, rating: getmoverating(Math.max(0, loss)), evaluation: actualevaluation 
        });
    });

    return results;
}

function renderanalysis() {
    const list = document.getElementById("analysislist");

    list.innerHTML = "";

    let whitegood = 0;
    let blackgood = 0;

    if (analysismoves.length === 0) {
        list.textContent = "error, no game analysis available";
        return;
    }

    analysismoves.forEach((item, index) => {
        const row = document.createElement("div");

        row.classList.add("analysismove");

        const movenumber = Math.floor(index / 2) + 1;
        const movename = document.createElement("span");
        const movetext = item.move || item.san || "?";

        movename.textContent = `${movenumber}${item.color === "w" ? ". white" : ". black"} ${movetext}`;

        const rating = document.createElement("span");
        rating.classList.add("analysisrating");

        rating.textContent = item.rating;

        rating.classList.add("rating-" + item.rating.toLowerCase());

        if (item.rating === "brilliant" || item.rating === "good") {
            if (item.color === "w") {
                whitegood++;
            }

            else {
                blackgood++;
            }
        }

        const whitescore = -item.evaluation / 100;
        const evaluation = document.createElement("span");

        evaluation.textContent = (whitescore > 0 ? " +" : " ") + whitescore.toFixed(1);

        row.appendChild(movename);
        row.appendChild(rating);
        row.appendChild(evaluation);

        list.appendChild(row);
    });

    document.getElementById("whiteaccuracy").textContent = whitegood;
    document.getElementById("blackaccuracy").textContent = blackgood;
}

function handlesquareclick(square) {
    if (chess.isGameOver()) return;

    const piece = chess.get(square);

    if (isbotthinking) {

        if (piece && piece.color === "w") {
            
            selectedsquare = square;
            possiblemove = [];

            premove = null;

            renderboard();
            return;
        }

        if (selectedsquare) {

            premove = {
                from: selectedsquare, to: square
            };

            selectedsquare = null;
            
            renderboard();
            return;
        }

        return;
    }

    if (chess.turn() !== "w") return;

    if (piece && piece.color === "w") {

        selectedsquare = square;

        possiblemove = chess.moves({
            square : square,
            verbose: true
        }).map(move => move.to);

        renderboard();
        return;
    }

    if (selectedsquare && possiblemove.includes(square)) {

        chess.move({
            from     : selectedsquare,
            to       : square,
            promotion: "q",
        });

        selectedsquare = null;
        possiblemove = [];

        renderboard();

        if (!chess.isGameOver()) {
            starttimer();
            isbotthinking = true;

            bottimer = setTimeout(botmove, 1000);
        }

        return;
    }

    selectedsquare = null;
    possiblemove   = [];
    //starttimer();
    //removeddd
    renderboard();
}

function classifymove(before, after) {
    const improvement = before - after;

    if (improvement <= -150) return "brilliant move";
    if (improvement <= -30) return "good move";
    if (improvement <= 100) return "mistake";

    return "blunder";
}

function analyzemove(move) {//fix

    const before = evaluateboard(chess);

    const copy = new Chess(chess.fen());
    copy.undo();

    const previous = evaluateboard(copy);
    const after = evaluateboard(chess);

    const classification = classifymove(previous, after);

    moveanalysis.push({
        move: move.san, classification: classification, evaluation: after
    });                              

    previousevaluation = after;
    
    console.log(move.san, classification);//temp
}

function botmove() {
    //starttimer();
    
    if (chess.isGameOver() || timedout) return;

    const moves = chess.moves({ verbose: true });

    if (moves.length === 0) return;

    const difficulty = difficultyselect.value;

    let chosenmove;

    if (difficulty === "easy") {
        chosenmove = moves[Math.floor(Math.random() * moves.length)];
    }

    else if (difficulty === "medium") {

        let bestscore = -Infinity;
        let bestmoves = [];

        for (const move of moves) {
            
            const copy = new Chess(chess.fen());

            copy.move({
                from: move.from,
                to: move.to,
                promotion: move.promotion
            });

            const score = evaluateboard(copy);

            if (score > bestscore) {
                bestscore = score;
                bestmoves = [move];
            }

            else if (score === bestscore) {
                bestmoves.push(move);
            }
        }

        chosenmove = bestmoves[Math.floor(Math.random() * bestmoves.length)];
    }

    else if (difficulty === "hard") {
        let bestscore = -Infinity;
        let bestmoves = [];

        moves.sort((a, b) => movepriority(b) - movepriority(a) );

        for (const move of moves) {

            const copy = new Chess(chess.fen());

            copy.move({
                from: move.from,
                to: move.to,
                promotion: move.promotion
            });

            const score = minimax(
                copy, 2, -Infinity, Infinity, false
            );

            if (score > bestscore) {
                bestscore = score;
                bestmoves = [move];
            } else if (score === bestscore) {
                bestmoves.push(move);
            }
        }

        chosenmove = bestmoves[Math.floor(Math.random() * bestmoves.length)];
    }

    chess.move({
        from: chosenmove.from,
        to  : chosenmove.to,
        promotion : chosenmove.promotion || "q"
    });

    isbotthinking = false;
    let premoveexecuted = false;

    if (premove && !chess.isGameOver() && chess.turn() === "w") {
        const legalmoves = chess.moves({ verbose:true });
        const matchedmove = legalmoves.find(m => m.from === premove.from && m.to === premove.to);

        if (matchedmove) {
            chess.move({
                from: premove.from,
                to: premove.to,
                promotion: matchedmove.promotion ? "q" : undefined
            });
            
            premoveexecuted = true;
        }
    }

    premove = null;
    selectedsquare = null;
    possiblemove = [];
    //starttimer();
    if (!chess.isGameOver() && !timedout) {
        starttimer();
    }

    renderboard();

    if (premoveexecuted && !chess.isGameOver()) {
        isbotthinking = true;
        clearTimeout(bottimer);
        bottimer = setTimeout(botmove, 1000);
    }
}

function updatetimeropacity() {//for timer : fixed
    const whitetimer = document.getElementById("whitetimer");
    const blacktimer = document.getElementById("blacktimer");

    if (!whitetimer || !blacktimer) return;

    if (chess.isGameOver()) {
        whitetimer.style.opacity = "1";
        blacktimer.style.opacity = "1";
        return;
    }
    
    const iswhiteturn = chess.turn() === "w";
    whitetimer.style.opacity = iswhiteturn ? "1" : "0.3";
    blacktimer.style.opacity = iswhiteturn ? "0.3" : "1";
}
 
function updatestatus() {
    if (chess.isCheckmate()) {
        status.textContent = chess.turn() === "w" ? "checkmate! bot wins." : "checkmate! you wins";
    }

    else if (chess.isDraw()) {
        status.textContent = "DRAW!";
    }

    else if (chess.isCheck()) {
        status.textContent = chess.turn() === "w" ? "your king is in check!" : "you checked bots king";
    }

    else {
        status.textContent = chess.turn() === "w" ? "your turn" : "bot is thinking........";
    }
}

function updateevaluationbar() {
    const score = evaluateboard(chess);

    let blackpercent = 50 + (score / 40);

    blackpercent = Math.max(5, Math.min(95, blackpercent));

    let whitepercent = 100 - blackpercent;

    document.getElementById("blackadvantage").style.height = `${blackpercent}%`;
    document.getElementById("whiteadvantage").style.height = `${whitepercent}%`;
}

function evaluateboard(game) {

    let score = 0;

    const position = game.board();

    position.forEach((row, r) => {
        row.forEach((piece, c) => {

            if (!piece) return;

            let value = piecevalues[piece.type];

            const center = 3.5 - (Math.abs(3.5 - r) + Math.abs(3.5 - c)) / 2;

            if (piece.type !== "k") {
                value += center * 8;
            }

            if (piece.color === "b") {
                score += value;
            }

            else {
                score -= value;
            }
        });
    });

    return score;
}

function savecompletedgame() {
    //if (recordedgame) return;
    if (savedgame) return;

    completedgamehistory = chess.history({ verbose: true});
    analysismoves = [];

    const replaygame = new Chess();

    completedgamehistory.forEach((move, index) => {
        const beforefen = replaygame.fen();
        const beforeevaluation = evaluateboard(replaygame);

        const playedmove = replaygame.move({
            from: move.from,
            to: move.to,
            promotion: move.promotion
        });

        const afterevaluation = evaluateboard(replaygame);

        analysismoves.push({
            number: index + 1,
            san: playedmove.san,
            color: move.color,
            beforefen: beforefen,
            afterfen: replaygame.fen(),
            beforeevaluation: beforeevaluation,
            afterevaluation: afterevaluation,
            rating: "pending"
        });
    });

    analysismoves = calculategameanalysis();
    recordedgame = true;
    savedgame = true;
}

function movepriority(move) {

    let score = 0;

    if (move.captured) {
        score += piecevalues[move.captured] * 10;
        score -= piecevalues[move.piece];
    }

    if (move.promotion) {
        score += piecevalues[move.promotion];
    }

    return score;
}

function minimax(game, depth, alpha, beta, maximizing) {

    if (game.isCheckmate()) {
        return game.turn() === "b" ? -100000 : 100000;
    }

    if (game.isDraw()) {
        return 0;
    }

    if (depth === 0) {
        return evaluateboard(game);
    }

    const moves = game.moves({ verbose: true });

    moves.sort((a, b) => 
        movepriority(b) - movepriority(a)
    );

    if (maximizing) {
        let bestscore = -Infinity;

        for (const move of moves) {
            const copy = new Chess(game.fen());

            copy.move(move);

            const score = minimax(
                copy, depth - 1, alpha,
                beta, false
            );

            bestscore = Math.max(bestscore, score);

            alpha = Math.max(alpha, bestscore);

            if (beta <= alpha) break;
        }

        return bestscore;
    }

    else {
        let bestscore = Infinity;
        
        for (const move of moves) {
            const copy = new Chess(game.fen());

            copy.move(move);

            const score = minimax(copy, depth - 1, alpha, beta, true);

            bestscore = Math.min(bestscore, score);

            beta = Math.min(beta, bestscore);

            if (beta <= alpha) break;
        }

        return bestscore;
    }
}

function updatetimer() {
    if (timerrunning && !chess.isGameOver() && !timedout) {
        const now = Date.now();
        const elapsed = (now - lasttimerupdate) / 1000;
        lasttimerupdate = now;

        if (isbotthinking) {
            blacktime = Math.max(0, blacktime - elapsed);
        } else if (chess.turn() === "w") {
            whitetime = Math.max(0, whitetime - elapsed);
        } else {
            blacktime = Math.max(0, blacktime - elapsed);
        }
    }

    function formattime(seconds) {
        const safesecond = Math.max(0, seconds);
        const minutes = Math.floor(safesecond / 60);
        const remainings = Math.floor(safesecond % 60);
        return `${String(minutes).padStart(2, "0")}:${String(remainings).padStart(2, "0")}`;
    }

    document.getElementById("whitetimer").textContent = formattime(whitetime);
    document.getElementById("blacktimer").textContent = formattime(blacktime);

    if ((whitetime <= 0 || blacktime <= 0) && !timedout) {
        timedout = true;
        timerrunning = false;
        clearInterval(timerinterval);
        timerinterval = null;
        isbotthinking = false;
        clearTimeout(bottimer);
        bottimer = null;

        if (!recordedgame) {
            recordedgame = true;
            if (whitetime <= 0) {
                statistics.losses++;
            } else {
                statistics.wins++;
            }
            updatestatistics();
        }

        popuptitle.textContent = "TIMES UP!";
        popupmessage.textContent = whitetime <= 0 ? "Roy (Bot) win at time!" : "You win at time!";
        gameoverpopup.classList.add("show");
    }
}

function starttimer() {

    if (timedout || chess.isGameOver()) return;
    //if (timerrunning) return;

    //timerrunning = true;

    //lasttimerupdate = Date.now();

    //timerinterval = setInterval(updatetimer, 250);

    clearInterval(timerinterval);
    timerrunning = true;
    lasttimerupdate = Date.now();
    timerinterval = setInterval(updatetimer, 250);
}

function updatemovehistory() {

    const historyelement = document.getElementById("movehistory");
    const history = chess.history();

    historyelement.innerHTML = "";

    if (history.length === 0) {
        const nomove = document.createElement("p");
        nomove.id = "nomovefirst";
        nomove.textContent = "- no move -";
        historyelement.appendChild(nomove);
        return;
    }

    historyelement.innerHTML = "";

    for (let i = 0; i < history.length; i += 2) {
        const number = document.createElement("span");
        const whitemove = document.createElement("span");
        const blackmove = document.createElement("span");

        number.className = "historynumber";

        number.textContent = `${Math.floor(i / 2) + 1}.`;

        whitemove.textContent = history[i];
        blackmove.textContent = history[i + 1] || "...";

        historyelement.append(number, whitemove, blackmove);
    }

    historyelement.scrollTop = historyelement.scrollHeight;
}

function updatecapturedpieces() {

    const whitecaptured = document.getElementById("whitetakes");
    const blackcaptured = document.getElementById("blacktakes");

    const history = chess.history({ verbose: true });

    const whitepieces = [];
    const blackpieces = [];

    const symbols = {p: "♙", n: "♘", b: "♗", r: "♖", q: "♕"};

    history.forEach(move => {

        if (!move.captured) return;

        const capturedsymbols = symbols[move.captured];

        if (move.color === "w") {
            whitepieces.push(capturedsymbols);
        }

        else {
            blackpieces.push(capturedsymbols);
        }
    });

    whitecaptured.textContent = whitepieces.length ? whitepieces.join(" ") : "";

    blackcaptured.textContent = blackpieces.length ? blackpieces.join(" ") : "";
}

function opensonion() {
    document.getElementById("gamecontainer").style.display = "none";
    document.getElementById("sonscreen").style.display = "block";
}

function resetmatchstate() {
    chess.reset();


    selectedsquare = null;
    possiblemove = [];
    premove = null;
    isbotthinking = false;
    recordedgame = false;
    moveanalysis = [];
    savedgame = false;
    analysismoves = [];
    completedgamehistory = [];

    clearTimeout(bottimer);
    bottimer = null;

    clearInterval(timerinterval);
    timerinterval = null;
    timerrunning = false;

    whitetime = 300;
    blacktime = 300;
    lasttimerupdate = Date.now();
    timedout = false;

    document.getElementById("whitetimer").textContent = "05:00";
    document.getElementById("blacktimer").textContent = "05:00";
    gameoverpopup.classList.remove("show");

    renderboard();
}//test

clocktimeselect.addEventListener("change", () => {
    if (timerrunning) {
        clearInterval(timerinterval);
        timerrunning = false;
    }

    setclocktime();
});

undobtn.addEventListener("click", () => {

    if (chess.history().length === 0) return;

    chess.undo();

    if (chess.turn() === "b") {
        chess.undo();
    }

    selectedsquare = null;
    possiblemove = [];

    clearTimeout(bottimer);
    isbotthinking = false;
    premove = null;
    renderboard();
});

document.getElementById("analysisbtn").addEventListener("click", () => {
    renderanalysis();

    gameoverpopup.classList.remove("show");

    document.getElementById("analysisscreen").classList.add("show");
});

document.getElementById("backtogame").addEventListener("click", () => {
    document.getElementById("analysisscreen").classList.remove("show");
});

document.getElementById("sonbtn").addEventListener("click", () => {
    opensonion();
});

restartbtn.addEventListener("click", () => {
    const restartalert = confirm("restart game?");
    if (!restartalert) return;

    resetmatchstate();
});

document.getElementById("popuprestart").addEventListener("click", () => {
    resetmatchstate();
});

document.getElementById("popupclose").addEventListener("click", () => {

    gameoverpopup.classList.remove("show");
});

document.getElementById("resignbtn").addEventListener("click", () => {

    const conf = confirm("resign now?");
    if (!conf) return;

    if (chess.isGameOver()) return;

    timerrunning = false;
    clearInterval(timerinterval);

    statistics.losses++;
    recordedgame = true;

    updatestatistics();

    popuptitle.textContent = "You resign!";
    popupmessage.textContent = "Roy (bot) wins 🥀";

    gameoverpopup.classList.add("show");
});

renderboard();
setclocktime();