const DATA = new URL("data/", document.baseURI);
const SCENARIOS = {
    forecast: "Forecast conditions",
    normal: "Normal conditions",
    heavy_rain: "Heavy rain",
    strong_wind: "Strong wind",
    heavy_rain_strong_wind: "Heavy rain + strong wind",
};
const TEAMS = {
    ARI: "Cardinals", ATL: "Falcons", BAL: "Ravens", BUF: "Bills", CAR: "Panthers",
    CHI: "Bears", CIN: "Bengals", CLE: "Browns", DAL: "Cowboys", DEN: "Broncos",
    DET: "Lions", GB: "Packers", HOU: "Texans", IND: "Colts", JAX: "Jaguars",
    KC: "Chiefs", LA: "Rams", LAR: "Rams", LAC: "Chargers", LV: "Raiders",
    MIA: "Dolphins", MIN: "Vikings", NE: "Patriots", NO: "Saints", NYG: "Giants",
    NYJ: "Jets", PHI: "Eagles", PIT: "Steelers", SEA: "Seahawks", SF: "49ers",
    TB: "Buccaneers", TEN: "Titans", WAS: "Commanders",
};
const kickoffFormat = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "America/New_York", timeZoneName: "short",
});
const timestampFormat = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const weekSelect = document.querySelector("#sim-week");
const status = document.querySelector("#sim-status");
const slate = document.querySelector("#sim-games");
const template = document.querySelector("#sim-game");
const label = document.querySelector("#sim-week-label");

function add(parent, tag, content) {
    const node = document.createElement(tag);
    node.textContent = content;
    parent.append(node);
    return node;
}

async function readJSON(path) {
    const response = await fetch(new URL(path, DATA), { cache: "no-cache" });
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.json();
}

function time(formatter, value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? formatter.format(date) : "";
}

function weekLabel(key) {
    const [season, week] = key.split("-");
    return `${season} Week ${Number(week)}`;
}

function validScore(score) {
    return score && [score.p10, score.p50, score.p90].every(Number.isFinite)
        && score.p10 >= 0 && score.p10 <= score.p50 && score.p50 <= score.p90;
}

function hasResult(game, key) {
    const result = game.scenarios?.[key];
    return result?.verified === true && Number.isInteger(result.count) && result.count > 0
        && time(timestampFormat, result.generated_at) && validScore(result.scores?.away)
        && validScore(result.scores?.home) && Array.isArray(result.scripts)
        && (key !== "forecast" || (game.forecast?.summary && time(timestampFormat, game.forecast.captured_at)));
}

function renderResult(parent, game, key) {
    parent.replaceChildren();
    const result = game.scenarios?.[key];
    if (!hasResult(game, key)) {
        add(parent, "p", result?.unavailable_reason || "Simulation unavailable for this scenario.");
        return;
    }

    if (key !== "forecast") {
        add(parent, "p", `What-if scenario · ${result.conditions || SCENARIOS[key]}`);
    }

    const scoreboard = add(parent, "section", "");
    scoreboard.className = "sim-scoreboard";
    const scriptLabel = add(parent, "label", "Game script");
    scriptLabel.className = "sim-scenario-label";
    const scriptSelect = add(scriptLabel, "select", "");
    scriptSelect.className = "sim-scenario";
    scriptSelect.add(new Option("All simulations", "all"));
    const scripts = result.scripts;
    for (const [i, script] of scripts.entries()) {
        scriptSelect.add(new Option(`${script.label} · ${percent.format(script.frequency)}`, i));
    }
    const detail = add(parent, "div", "");
    function showSelection() {
        const script = scripts[scriptSelect.value];
        const selection = script || result;
        scoreboard.replaceChildren();
        detail.replaceChildren();
        add(scoreboard, "h3", script ? `${script.label} · Median team scores` : "Median team scores");
        const scores = add(scoreboard, "div", "");
        scores.className = "sim-score-grid";
        for (const side of ["away", "home"]) {
            const team = add(scores, "div", "");
            const score = selection.scores?.[side];
            add(team, "span", TEAMS[game[side]] || game[side]);
            add(team, "strong", validScore(score) ? number.format(score.p50) : "—");
            if (validScore(score)) {
                add(team, "small", `${number.format(score.p10)}–${number.format(score.p90)} pts · 10th–90th percentile`);
            }
        }
        if (script) {
            const count = script.count ?? Math.round(script.frequency * result.count);
            add(detail, "p", `${script.definition} ${number.format(count)} of ${number.format(result.count)} simulations matched. Scripts can overlap.`);
        }
        if (!selection.scores) {
            add(detail, "p", script?.count === 0 ? "No simulations matched this script." : "Score breakdown unavailable for this script.");
        }
        if (selection.scores) {
            add(detail, "p", "Each team’s median is calculated separately. The two medians may come from different games. The range shows the middle 80% of scores.").className = "sim-meta";
        }
        if (selection.box_score) renderBoxScore(detail, game, selection.box_score);
        if (script?.workload?.length) {
            add(detail, "h3", "Workload vs. all runs in this weather scenario");
            const list = add(detail, "ul", "");
            for (const shift of script.workload) {
                const delta = shift.script_mean - shift.scenario_mean;
                const change = number.format(delta);
                add(list, "li", `${shift.player}, ${shift.team} · ${number.format(shift.script_mean)} ${shift.stat} per game (${delta > 0 && change !== "0" ? "+" : ""}${change})`);
            }
        }
    }
    scriptSelect.addEventListener("change", showSelection);
    showSelection();

    add(parent, "p", `${number.format(result.count)} simulations · Generated ${time(timestampFormat, result.generated_at)} ET`).className = "sim-meta";
}

const BOX_POSITIONS = [
    ["QB", 1, {pass_yd: "Pass yds", pass_td: "Pass TD", int: "INT"}],
    ["RB", 2, {carries: "Car", rush_yd: "Rush yds", rush_td: "Rush TD"}],
    ["WR", 3, {rec: "Rec", rec_yd: "Rec yds", rec_td: "Rec TD"}],
    ["TE", 1, {rec: "Rec", rec_yd: "Rec yds", rec_td: "Rec TD"}],
    ["K", 1, {fg_made: "FG made", xp: "XP made"}],
];

function renderBoxScore(parent, game, box) {
    add(parent, "h3", "Representative box score");
    add(parent, "p", `${TEAMS[game.away] || game.away} ${box.away}–${box.home} ${TEAMS[game.home] || game.home} · One simulated game nearest to the selected medians.`);
    const teamLabel = add(parent, "label", "Box score team");
    teamLabel.className = "sim-box-switch sim-scenario-label";
    const switcher = add(teamLabel, "select", "");
    switcher.className = "sim-scenario";
    const columns = add(parent, "div", "");
    columns.className = "sim-box-grid";
    for (const side of ["away", "home"]) {
        const name = TEAMS[game[side]] || game[side];
        switcher.add(new Option(name, side));
        const team = add(columns, "section", "");
        team.dataset.side = side;
        add(team, "h4", name);
        const players = box.players.filter(player => player.team === game[side]);
        const table = add(team, "table", "");
        table.setAttribute("aria-label", `${name} representative box score`);
        for (const [position, limit, stats] of BOX_POSITIONS) {
            const group = table.createTBody();
            const headings = group.insertRow();
            add(headings, "th", position).scope = "col";
            for (const label of Object.values(stats)) add(headings, "th", label).scope = "col";
            const rows = players.filter(player => player.position === position).slice(0, limit);
            if (!rows.length) {
                add(group.insertRow(), "td", "Unavailable").colSpan = headings.cells.length;
            }
            for (const player of rows) {
                const row = group.insertRow();
                add(row, "th", player.player).scope = "row";
                for (const key of Object.keys(stats)) {
                    add(row, "td", Number.isFinite(player.stats[key]) ? number.format(player.stats[key]) : "—");
                }
            }
        }
    }
    columns.dataset.team = "away";
    switcher.addEventListener("change", () => { columns.dataset.team = switcher.value; });
}

function renderGame(game) {
    const card = template.content.firstElementChild.cloneNode(true);
    const available = Object.keys(SCENARIOS).filter(key => hasResult(game, key));
    const kickoff = time(kickoffFormat, game.kickoff);
    card.querySelector(".sim-matchup").textContent =
        `${TEAMS[game.away] || game.away} at ${TEAMS[game.home] || game.home}`;
    const summary = card.querySelector(".sim-summary");
    summary.textContent = [kickoff, available.length ? "" : "Simulation unavailable"].filter(Boolean).join(" · ");

    const venue = card.querySelector(".sim-venue");
    venue.textContent = [game.venue, game.roof && `Roof: ${game.roof}`].filter(Boolean).join(" · ");
    venue.hidden = !venue.textContent;
    if (game.simulation_note) {
        const note = add(card.querySelector(".sim-body"), "details", "");
        note.className = "sim-meta sim-model-note";
        add(note, "summary", "Model notes");
        add(note, "p", game.simulation_note);
    }
    const captured = time(timestampFormat, game.forecast?.captured_at);
    card.querySelector(".sim-forecast").textContent = game.forecast?.summary && captured
        ? `Forecast used: ${game.forecast.summary} · Captured ${captured} ET`
        : (game.scenarios?.forecast?.unavailable_reason || "Forecast unavailable.");

    const select = card.querySelector(".sim-scenario");
    for (const [key, title] of Object.entries(SCENARIOS)) {
        const whatIf = key === "forecast" ? "" : " (what-if)";
        const supported = available.includes(key);
        const option = new Option(`${title}${whatIf}${supported ? "" : " · Unavailable"}`, key);
        option.disabled = !supported;
        select.add(option);
    }
    select.value = available[0] || "forecast";
    select.disabled = !available.length;
    function update() {
        const key = select.value;
        renderResult(card.querySelector(".sim-results"), game, key);
        if (hasResult(game, key)) {
            const { away, home } = game.scenarios[key].scores;
            summary.textContent = [kickoff, `Median ${number.format(away.p50)}–${number.format(home.p50)}`, SCENARIOS[key]].filter(Boolean).join(" · ");
        }
    }
    select.addEventListener("change", update);
    update();
    return card;
}

async function init() {
    const [site, manifest] = await Promise.all([
        readJSON("index.json").catch(() => null),
        readJSON("simulations/index.json"),
    ]);
    const weeks = new Map(manifest.weeks.map(week => [week.week_key, week]));
    const published = [...weeks.keys()].sort().reverse();
    const current = site?.current?.week_key || published[0];
    if (!current) throw new Error("No active week");
    const keys = [current, ...published.filter(key => key < current)];
    for (const key of keys) weekSelect.add(new Option(weekLabel(key), key));
    weekSelect.disabled = false;

    async function showWeek(key) {
        label.textContent = weekLabel(key);
        slate.replaceChildren();
        const entry = weeks.get(key);
        if (!entry) {
            status.textContent = `Week ${Number(key.split("-")[1])} simulations haven’t been published yet`;
            return;
        }
        status.textContent = "Loading weekly slate…";
        try {
            const week = await readJSON(`simulations/${entry.file}`);
            if (weekSelect.value !== key) return;
            if (week.schema_version !== 1 || week.week_key !== key || !Array.isArray(week.games)) {
                throw new Error("Invalid simulation export");
            }
            const ready = week.games.filter(game => Object.keys(SCENARIOS).some(scenario => hasResult(game, scenario))).length;
            const count = week.games.length;
            status.textContent = `${count} ${count === 1 ? "matchup" : "matchups"} · ${ready} with simulation results`;
            slate.replaceChildren(...week.games.map(renderGame));
        } catch {
            if (weekSelect.value === key) status.textContent = "This week’s simulation data could not be loaded.";
        }
    }

    weekSelect.addEventListener("change", () => showWeek(weekSelect.value));
    await showWeek(current);
}

init().catch(() => {
    status.textContent = "The simulation week list could not be loaded.";
});
