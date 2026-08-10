const MODULE_ID = "rotd-codex-bridge";
const DEFAULT_HELPER_URL = "http://127.0.0.1:8765";
const DEFAULT_POLL_SECONDS = 3;

let pollHandle = null;
let runningJob = false;

function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

function tokenHeaders() {
  const token = setting("token");
  return {
    "Authorization": `Bearer ${token}`,
    "Content-Type": "application/json"
  };
}

function helperUrl(path) {
  return `${setting("helperUrl").replace(/\/+$/, "")}${path}`;
}

async function fetchJson(path, options = {}) {
  const response = await fetch(helperUrl(path), {
    ...options,
    headers: {
      ...tokenHeaders(),
      ...(options.headers ?? {})
    }
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    throw new Error(payload.error ?? `Bridge request failed: ${response.status}`);
  }
  return payload;
}

function jobExpired(job) {
  if (!job.expiresUtc) return false;
  return new Date(job.expiresUtc).getTime() < Date.now();
}

async function runTrustedScript(job, logs) {
  const script = String(job.script ?? "");
  if (!script.trim()) {
    throw new Error("Script job did not include a script body.");
  }

  const original = {
    log: console.log,
    warn: console.warn,
    error: console.error
  };

  const capture = (level, args) => {
    logs.push({
      level,
      message: args.map((arg) => {
        if (typeof arg === "string") return arg;
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }).join(" ")
    });
  };

  console.log = (...args) => {
    capture("log", args);
    original.log(...args);
  };
  console.warn = (...args) => {
    capture("warn", args);
    original.warn(...args);
  };
  console.error = (...args) => {
    capture("error", args);
    original.error(...args);
  };

  try {
    const runner = new Function("job", `"use strict"; return (async () => { ${script} })();`);
    return await runner(job);
  } finally {
    console.log = original.log;
    console.warn = original.warn;
    console.error = original.error;
  }
}

async function completeJob(job, result) {
  await fetchJson(`/jobs/${encodeURIComponent(job.id)}/result`, {
    method: "POST",
    body: JSON.stringify(result)
  });
}

function serializeError(error) {
  return {
    name: error?.name ?? "Error",
    message: error?.message ?? String(error),
    stack: error?.stack ?? ""
  };
}

async function executeJob(job) {
  const logs = [];
  ui.notifications.info(`ROTD Codex Bridge running: ${job.description ?? job.id}`);

  try {
    if (jobExpired(job)) {
      throw new Error(`Job expired before execution: ${job.id}`);
    }
    if (job.kind !== "script") {
      throw new Error(`Unsupported job kind: ${job.kind}`);
    }

    const result = await runTrustedScript(job, logs);
    await completeJob(job, {
      id: job.id,
      ok: true,
      completedUtc: new Date().toISOString(),
      logs,
      result
    });
    ui.notifications.info(`ROTD Codex Bridge completed: ${job.description ?? job.id}`);
  } catch (error) {
    await completeJob(job, {
      id: job.id,
      ok: false,
      completedUtc: new Date().toISOString(),
      logs,
      error: serializeError(error)
    });
    ui.notifications.error(`ROTD Codex Bridge failed: ${error.message ?? error}`);
  }
}

async function pollOnce() {
  if (runningJob || !game.user?.isGM || !setting("enabled")) return;
  runningJob = true;
  try {
    const payload = await fetchJson("/jobs/next");
    if (payload.job) {
      await executeJob(payload.job);
    }
  } catch (error) {
    if (setting("showConnectionErrors")) {
      console.warn(`${MODULE_ID}: ${error.message ?? error}`);
    }
  } finally {
    runningJob = false;
  }
}

function stopPolling() {
  if (pollHandle) {
    clearInterval(pollHandle);
    pollHandle = null;
  }
}

function startPolling() {
  stopPolling();
  if (!game.user?.isGM || !setting("enabled")) return;

  ui.notifications.info("ROTD Codex Bridge polling localhost for jobs.");
  pollOnce();
  pollHandle = setInterval(pollOnce, Math.max(1, setting("pollSeconds")) * 1000);
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "enabled", {
    name: "Enable bridge polling",
    hint: "Only enable while the local helper server is running and you want the active GM client to run queued jobs.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: startPolling
  });

  game.settings.register(MODULE_ID, "helperUrl", {
    name: "Helper server URL",
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_HELPER_URL,
    onChange: startPolling
  });

  game.settings.register(MODULE_ID, "token", {
    name: "Shared bridge token",
    hint: "Must match ROTD_FOUNDRY_BRIDGE_TOKEN used by the local helper server.",
    scope: "world",
    config: true,
    type: String,
    default: ""
  });

  game.settings.register(MODULE_ID, "pollSeconds", {
    name: "Poll interval seconds",
    scope: "world",
    config: true,
    type: Number,
    default: DEFAULT_POLL_SECONDS,
    range: {
      min: 1,
      max: 30,
      step: 1
    },
    onChange: startPolling
  });

  game.settings.register(MODULE_ID, "showConnectionErrors", {
    name: "Log connection errors",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });
});

Hooks.once("ready", () => {
  if (!game.user?.isGM) return;
  startPolling();
});
