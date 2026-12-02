import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { definePluginApp, useRealtime, useRpc, useZccNavigate } from "@zana-ai/zcc-plugin-sdk/app";
import type { Activity, ApprovalRequest, Settings, Status } from "./src/controller.ts";
import { INSTALL_COMMAND, WINDOWS_INSTALL_COMMAND } from "./src/constants.ts";
import type { SetupInfo } from "./src/bundled.ts";
import { OUTCOME_COLORS, STATE_COLORS, ago, menuFor, type MenuAction } from "./src/view.ts";

type Overview = { status: Status; activity: Activity[]; settings: Settings; setup?: SetupInfo };
type ThreadView = {
  holdsLease: boolean;
  lease: Status["lease"];
  activity: Activity[];
  screenshot: { tool: string; at: number } | null;
};

const muted: CSSProperties = { color: "var(--text-muted)", fontSize: 12 };
const card: CSSProperties = {
  border: "1px solid var(--border, rgba(127,127,127,.25))",
  borderRadius: 8,
  padding: 12,
  display: "grid",
  gap: 8,
};
const row: CSSProperties = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" };

function Dot({ color }: { color: string }) {
  return <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: color, flex: "none" }} />;
}

function useOverview() {
  const rpc = useRpc();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const value = await rpc.call("status");
      if (id !== request.current) return;
      setData(value as Overview);
      setError("");
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : String(err));
    }
  }, [rpc]);
  useEffect(() => { void load(); }, [load]);
  useRealtime("cua.status", load);
  useRealtime("cua.activity", load);
  return { data, error, reload: load, rpc };
}

function useAction(rpc: ReturnType<typeof useRpc>, after: () => Promise<void>) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const run = async (method: string, args?: unknown) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(method);
    setMessage("");
    setError("");
    try {
      const result = await rpc.call(method, args) as (Partial<Status> & { output?: string }) | null;
      if (method === "openPermission") setMessage("System Settings opened.");
      else if (result?.output) setMessage(result.output);
      else if (method === "checkPermissions" && result?.state === "permissions-needed" && !result.setupLaunchTimedOut) {
        setMessage("Computer Use is still waiting for both permissions.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      await after();
      inFlight.current = false;
      setBusy(null);
    }
  };
  return { busy, message, error, run };
}

function ActivityList({ rows, showThread }: { rows: Activity[]; showThread: boolean }) {
  if (rows.length === 0) return <p style={muted}>No agent calls yet.</p>;
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
      {rows.map((entry) => (
        <li key={entry.id} style={{ display: "grid", gap: 2 }}>
          <div style={row}>
            <Dot color={OUTCOME_COLORS[entry.outcome]} />
            <code style={{ fontSize: 12 }}>{entry.tool}</code>
            <span style={muted}>
              {entry.outcome}
              {entry.code ? ` · ${entry.code}` : ""} · {entry.durationMs} ms · {ago(entry.at)}
              {showThread ? ` · ${entry.threadTitle}` : ""}
            </span>
          </div>
          {entry.summary ? <div style={{ ...muted, paddingLeft: 16 }}>{entry.summary}</div> : null}
        </li>
      ))}
    </ol>
  );
}

function Permission({
  label,
  value,
  words = ["granted", "missing"],
}: {
  label: string;
  value: boolean | null;
  words?: [string, string];
}) {
  const color = value === true ? STATE_COLORS.ready : value === false ? STATE_COLORS["not-installed"] : STATE_COLORS.stopped;
  return (
    <div style={row}>
      <Dot color={color} />
      <span>{label}</span>
      <span style={muted}>{value === null ? "unknown" : value ? words[0] : words[1]}</span>
    </div>
  );
}

const setupStyles = `
  .cua-setup { display: grid; gap: 10px; padding: 20px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-panel); }
  .cua-setup h2 { margin: 0; font-size: 16px; font-weight: 650; }
  .cua-setup h2:focus { outline: none; }
  .cua-setup p { margin: 0; color: var(--text-muted); line-height: 1.55; }
  .cua-setup p[role="alert"] { color: var(--danger, #b42318); }
  .cua-setup-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .cua-permission-list { display: grid; border: 1px solid var(--border); border-radius: 8px; }
  .cua-permission-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px 14px; padding: 10px 12px; }
  .cua-permission-row + .cua-permission-row { border-top: 1px solid var(--border); }
  .cua-permission-row strong { display: block; font-size: 13px; }
  .cua-setup-path { display: block; margin-top: 4px; font-size: 11px; color: var(--text-muted); overflow-wrap: anywhere; user-select: text; }
  .cua-test-prompt { width: 100%; min-width: 0; min-height: 62px; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg-input); color: var(--text-primary); font: inherit; line-height: 1.5; resize: vertical; }
  .cua-driver-details { padding: 12px 14px; border: 1px solid var(--border); border-radius: 9px; }
  .cua-driver-details > summary { width: fit-content; cursor: pointer; font-weight: 650; }
  .cua-driver-details-content { display: grid; gap: 12px; margin-top: 12px; }
  .cua-driver-details code { font-size: 11px; overflow-wrap: anywhere; user-select: text; }
  .cua-driver-overview { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 16px; }
  .cua-driver-selection { display: grid; flex: 1 1 200px; gap: 4px; min-width: 0; }
  .cua-troubleshooting { padding-top: 10px; border-top: 1px solid var(--border); }
  .cua-troubleshooting > summary { width: fit-content; cursor: pointer; }
  .cua-setup-footer { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 12px; }
  .cua-setup-footer a { color: var(--accent-blue, #2563eb); }
  @media (max-width: 500px) { .cua-setup { padding: 14px; } }
`;

const TEST_PROMPT = "Use Zana’s Computer Use plugin (cua_driver) to open Calculator. Start a new calculation, enter 47 × 23 using Calculator’s controls, and press Equals. Read the result from the Calculator window and tell me what it displays.";
const MAC_PERMISSIONS = { accessibility: "Accessibility", screenRecording: "Screen & System Audio Recording" } as const;
const MAC_PERMISSION_KEYS = Object.keys(MAC_PERMISSIONS) as Array<keyof typeof MAC_PERMISSIONS>;

function TestPrompt() {
  const navigate = useZccNavigate();
  const prompt = useRef<HTMLTextAreaElement>(null);
  const [clipboard, setClipboard] = useState<"copied" | "manual" | null>(null);
  const selectPrompt = useCallback(() => {
    prompt.current?.focus();
    prompt.current?.select();
  }, []);

  useEffect(() => {
    if (clipboard === "manual") selectPrompt();
  }, [clipboard, selectPrompt]);

  const openTestChat = () => {
    if (navigate.openPanelAgent?.({ draft: { prompt: TEST_PROMPT }, title: "Computer Use test" })) return;
    navigate.toCompose({ initialPrompt: TEST_PROMPT, focusPrompt: true });
  };

  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(TEST_PROMPT);
      setClipboard("copied");
    } catch {
      setClipboard("manual");
      selectPrompt();
    }
  };

  return <>
    <p>Send the test prompt to have your agent open Calculator, run a calculation, and read the result.</p>
    <div className="cua-setup-actions">
      <button type="button" className="btn primary" onClick={openTestChat}>Try in a chat</button>
      <button type="button" className="btn" onClick={() => void copy()}>Copy prompt</button>
    </div>
    {clipboard === "manual" ? <textarea className="cua-test-prompt" aria-label="Test prompt" ref={prompt} value={TEST_PROMPT} readOnly rows={2} /> : null}
    {clipboard ? <p role="status">{clipboard === "copied" ? "Test prompt copied." : "The prompt is selected. Copy it using your keyboard."}</p> : null}
  </>;
}

function MacPermissions({
  status,
  action,
  proceed,
}: {
  status: Status;
  action: ReturnType<typeof useAction>;
  proceed: (method: "setup" | "checkPermissions") => void;
}) {
  const path = status.macAppPath ?? status.binary?.match(/^(.*\.app)\/Contents\/MacOS\//)?.[1];

  return <>
    <p>{status.setupLaunchTimedOut
      ? "Use the links below if macOS asks you to grant access."
      : "In System Settings, allow CuaDriver to control apps and read their windows."}</p>
    <div className="cua-permission-list" role="group" aria-label="macOS permissions">
      {MAC_PERMISSION_KEYS.map((permission) => {
        const value = status.permissions[permission];
        const label = MAC_PERMISSIONS[permission];
        return <div className="cua-permission-row" key={permission}>
          <div>
            <strong>{label}</strong>
            <span style={{ ...muted, color: value === true ? STATE_COLORS.ready : undefined }}>
              {value === true ? "Granted" : value === false ? "Required" : "Check required"}
            </span>
          </div>
          {value !== true ? (
            <button
              type="button"
              className="btn"
              aria-label={"Open " + label + " in System Settings"}
              disabled={action.busy !== null}
              onClick={() => void action.run("openPermission", { permission })}
            >
              Open System Settings
            </button>
          ) : null}
        </div>;
      })}
    </div>
    {path ? <p>If CuaDriver is missing, add this app in System Settings.<code className="cua-setup-path">{path}</code></p> : null}
    <div className="cua-setup-actions">
      <button type="button" className="btn primary" disabled={action.busy !== null} onClick={() => proceed("checkPermissions")}>
        {action.busy === "checkPermissions" ? "Checking permissions…" : "Check permissions"}
      </button>
      {status.setupLaunchTimedOut ? (
        <button type="button" className="btn" disabled={action.busy !== null} onClick={() => proceed("setup")}>
          {action.busy === "setup" ? "Starting driver…" : "Retry starting driver"}
        </button>
      ) : null}
    </div>
    {status.setupLaunchTimedOut ? <p>Retry the start if CuaDriver has closed.</p> : null}
  </>;
}

function guidedStep({ status, settings, setup }: Overview) {
  const platform = status.platform ?? setup?.platform ?? "darwin";
  if (platform !== "darwin" && platform !== "win32") return "unsupported";
  if (settings.permissionMode === "bounded" && !settings.capabilityManifest) return "manifest";
  if (status.lease || status.state === "busy") return "busy";
  if (status.daemon.running && status.daemon.permissionMode && status.daemon.permissionMode !== settings.permissionMode) return "mode";
  if (status.screenLocked || status.state === "locked") return "locked";
  if (platform === "darwin" && status.setupLaunchTimedOut) return "startup";
  if (platform === "darwin" && status.state === "permissions-needed") return "permissions";
  if (status.state === "ready") return "try";
  const source = settings.driverSource ?? setup?.source ?? "automatic";
  const explicitPath = source === "custom" || (source === "automatic" && Boolean(settings.binaryPath?.trim()));
  if (!status.binary && explicitPath) return "custom";
  if (!status.binary && setup?.includedAvailable === false) return "unavailable";
  return "connect";
}

const SETUP_TITLES: Record<ReturnType<typeof guidedStep>, string> = {
  unsupported: "Computer Use requires macOS or Windows",
  manifest: "Choose a capability manifest",
  busy: "The desktop is in use",
  mode: "Apply your driver settings",
  locked: "Unlock this desktop",
  startup: "Finish starting CuaDriver",
  permissions: "Grant macOS permissions",
  try: "Test with Calculator",
  custom: "Check your driver path",
  unavailable: "Choose an existing driver",
  connect: "Connect this desktop",
};

function GuidedSetup({ data, action }: { data: Overview; action: ReturnType<typeof useAction> }) {
  const { status, setup, settings } = data;
  const step = guidedStep(data);
  const windows = (status.platform ?? setup?.platform) === "win32";
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfterAction = useRef<typeof step | null>(null);

  useEffect(() => {
    if (focusAfterAction.current === null) return;
    if (focusAfterAction.current !== step) {
      const active = document.activeElement;
      if (active === document.body || (active && heading.current?.parentElement?.contains(active))) {
        heading.current?.focus();
      }
      focusAfterAction.current = null;
    } else if (action.busy === null) {
      focusAfterAction.current = null;
    }
  }, [step, action.busy]);

  const proceed = (method: "setup" | "checkPermissions") => {
    focusAfterAction.current = step;
    void action.run(method);
  };

  let content: ReactNode;
  switch (step) {
    case "unsupported":
      content = <p>Open the plugin on a supported desktop to set up Computer Use.</p>;
      break;
    case "manifest":
      content = <p>In Configuration, provide a capability manifest for bounded mode.</p>;
      break;
    case "busy":
      content = <p>{status.label}. Try Computer Use when that thread releases the desktop.</p>;
      break;
    case "mode":
      content = <p>Restart the driver from Driver details to apply the selected permission mode.</p>;
      break;
    case "locked":
      content = <p>Sign in and unlock the screen to use Computer Use.</p>;
      break;
    case "startup":
    case "permissions":
      content = <MacPermissions status={status} action={action} proceed={proceed} />;
      break;
    case "try":
      content = <TestPrompt />;
      break;
    case "custom":
      content = <p>In Configuration, set the driver path to an existing {windows ? "cua-driver.exe" : "CuaDriver.app"}.
        {settings.binaryPath ? <code className="cua-setup-path">{settings.binaryPath}</code> : null}
      </p>;
      break;
    case "unavailable":
      content = <p>The included driver is unavailable for this computer. Choose an existing driver in Configuration.</p>;
      break;
    case "connect":
      content = <>
        <p>{status.binary
          ? "Zana will start the selected driver on this computer."
          : "Zana will prepare and start the included driver on this computer."}</p>
        <div className="cua-setup-actions">
          <button type="button" className="btn primary" disabled={action.busy !== null} onClick={() => proceed("setup")}>
            {action.busy === "setup" ? "Setting up…" : "Set up Computer Use"}
          </button>
        </div>
      </>;
      break;
  }

  return (
    <section className="cua-setup" aria-labelledby={titleId}>
      <h2 id={titleId} tabIndex={-1} ref={heading}>{SETUP_TITLES[step]}</h2>
      {content}
      {action.error ? <p role="alert">{action.error}</p> : null}
      {action.message ? <p role="status">{action.message}</p> : null}
    </section>
  );
}

function selectedDriverSource({ status, setup, settings }: Overview) {
  if (!status.binary) return null;
  const source = settings.driverSource ?? setup?.source ?? "automatic";
  const bundledPath = setup?.includedPath;
  if (source === "included" || status.binary === bundledPath || (
    status.macAppPath && bundledPath?.startsWith(status.macAppPath + "/Contents/MacOS/")
  )) {
    return "Included with plugin";
  }
  if (source === "custom" || settings.binaryPath?.trim()) return "Configured path";
  return "Detected installation";
}

function DriverDetails({ data, action }: { data: Overview; action: ReturnType<typeof useAction> }) {
  const { status, activity, settings, setup } = data;
  const windows = (status.platform ?? setup?.platform) === "win32";
  const source = selectedDriverSource(data);
  const button = (method: string, label: string, args?: unknown) => (
    <button type="button" className="btn" disabled={action.busy !== null} onClick={() => void action.run(method, args)}>
      {action.busy === method ? "…" : label}
    </button>
  );

  return <details className="cua-driver-details" open>
    <summary>Driver details</summary>
    <div className="cua-driver-details-content">
      <div className="cua-driver-overview">
        <div className="cua-driver-selection">
          <div style={row}>
            <Dot color={STATE_COLORS[status.state]} />
            <strong data-testid="cua-state">{status.label}</strong>
          </div>
          {source ? (
            <>
              <span style={muted}>Selected driver · {source}{status.version ? " · v" + status.version : ""}</span>
              <code>{status.macAppPath ?? status.binary}</code>
            </>
          ) : (
            <span style={muted}>The selected Cua Driver is unavailable.</span>
          )}
        </div>
        {status.binary ? (
          <div style={row}>
            {status.daemon.running ? <>{button("restart", "Restart")}{button("stop", "Stop")}</> : button("start", "Start")}
          </div>
        ) : null}
      </div>

      <details className="cua-troubleshooting">
        <summary>Troubleshooting</summary>
        <div className="cua-driver-details-content">
          <div style={row}>{button("refresh", "Refresh status")}</div>

          <section style={card}>
            <strong>Installation</strong>
            {setup?.includedReady ? (
              <span style={muted}>Included driver ready · v{setup.includedVersion}</span>
            ) : setup?.includedAvailable ? (
              <div style={row}>{button("prepareIncluded", "Prepare included copy")}</div>
            ) : null}
            <span style={muted}>Choose a driver source in Configuration. Restart a running driver after changing the source or path.</span>
            <details>
              <summary>Install Cua Driver yourself</summary>
              <p style={muted}>Run in {windows ? "PowerShell" : "Terminal"}, then select the installation in Configuration.</p>
              <code>{windows ? WINDOWS_INSTALL_COMMAND : INSTALL_COMMAND}</code>
            </details>
          </section>

          {status.binary ? <>
            <section style={card}>
              <strong>Daemon</strong>
              <span style={muted}>
                {status.daemon.running ? <>Running (pid {status.daemon.pid ?? "unknown"}, {status.daemon.permissionMode ?? "unknown"} mode)</> : "Stopped"}{" "}
                · plugin mode: {settings.permissionMode}
              </span>
            </section>

            {!windows ? <section style={card}>
              <strong>macOS permissions</strong>
              <Permission label="Accessibility" value={status.permissions.accessibility} />
              <Permission label="Screen & System Audio Recording" value={status.permissions.screenRecording} />
              <Permission
                label="Screen"
                value={status.screenLocked === null ? null : !status.screenLocked}
                words={["unlocked", "locked, unlock it to let agents work"]}
              />
            </section> : <section style={card}>
              <strong>Windows desktop</strong>
              <span style={muted}>Keep this desktop signed in and unlocked. Zana and Cua Driver must run in the same user session.</span>
            </section>}

            <section style={card}>
              <strong>Desktop lease</strong>
              {status.lease ? (
                <div style={row}>
                  <span>
                    In use by <b>{status.lease.title}</b> since {ago(status.lease.acquiredAt)}, last action{" "}
                    {ago(status.lease.lastUsedAt)}
                  </span>
                  {button("release", "Release")}
                </div>
              ) : (
                <span style={muted}>Free. The next thread that acts on an app takes it.</span>
              )}
            </section>

            <section style={card}>
              <strong>Telemetry</strong>
              <div style={row}>
                <span style={muted}>
                  Cua Driver's own product telemetry is{" "}
                  {status.telemetry === null ? "unknown" : status.telemetry ? "enabled" : "disabled"}.
                </span>
                {status.telemetry === null
                  ? null
                  : button("telemetry", status.telemetry ? "Disable" : "Enable", { enabled: !status.telemetry })}
              </div>
            </section>
          </> : null}

          <section style={card}>
            <strong>Recent agent calls</strong>
            <ActivityList rows={activity} showThread />
          </section>
          <footer className="cua-setup-footer">
            <a href="https://cua.ai/docs/cua-driver/quickstart">Driver setup documentation</a>
            <a href="https://cua.ai/docs/cua-driver/concepts/platform-support">Platform requirements</a>
            {setup ? <a href={setup.releaseUrl}>Release &amp; license</a> : null}
          </footer>
        </div>
      </details>
    </div>
  </details>;
}

function DesktopSettings() {
  const { data, error, reload, rpc } = useOverview();
  const action = useAction(rpc, reload);
  if (error) return <div style={card}>
    <p role="alert">Could not load Computer Use status. {error}</p>
    <div style={row}><button type="button" className="btn" onClick={() => void reload()}>Try again</button></div>
  </div>;
  if (!data) return <div role="status" style={{ padding: 24, ...muted }}>Loading Computer Use…</div>;

  return (
    <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
      <style>{setupStyles}</style>
      <GuidedSetup data={data} action={action} />
      {data.status.warnings.map((warning) => (
        <div key={warning} role="alert" style={{ ...card, borderColor: STATE_COLORS.locked }}>
          {warning}
        </div>
      ))}
      <DriverDetails data={data} action={action} />
    </div>
  );
}

function ThreadDesktopPanel({ threadId }: { threadId: string }) {
  const rpc = useRpc();
  const [view, setView] = useState<ThreadView | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [shotAt, setShotAt] = useState<number | null>(null);
  const load = useCallback(() => {
    rpc.call("thread", { threadId }).then((value) => setView(value as ThreadView)).catch(() => undefined);
  }, [rpc, threadId]);
  useEffect(load, [load]);
  useRealtime("cua.status", load);
  useRealtime("cua.activity", (payload) => {
    if ((payload as Activity | undefined)?.threadId === threadId) load();
  });
  // Keyed on the whole view so a failed fetch is retried on the next reload.
  useEffect(() => {
    const at = view?.screenshot?.at ?? null;
    if (at === null || at === shotAt) return;
    rpc
      .call("screenshot", { threadId })
      .then((value) => {
        setImage((value as { dataUrl: string | null }).dataUrl);
        setShotAt(at);
      })
      .catch(() => undefined);
  }, [rpc, threadId, view, shotAt]);
  if (!view) return <div style={{ padding: 16, ...muted }}>Loading…</div>;
  const lease = view.holdsLease
    ? "This thread controls the desktop."
    : view.lease
      ? `The desktop is in use by ${view.lease.title}.`
      : "The desktop is free.";
  return (
    <div style={{ padding: 16, display: "grid", gap: 12, alignContent: "start", height: "100%", boxSizing: "border-box", overflow: "auto" }}>
      <div style={row}>
        <Dot color={view.holdsLease ? STATE_COLORS.busy : STATE_COLORS.stopped} />
        <span>{lease}</span>
        {view.holdsLease ? (
          <button type="button" className="btn" onClick={() => void rpc.call("release", { threadId }).then(load)}>
            Take it back
          </button>
        ) : null}
      </div>
      {image && view.screenshot ? (
        <figure style={{ margin: 0, display: "grid", gap: 4 }}>
          <img
            src={image}
            alt={`Latest ${view.screenshot.tool} capture`}
            style={{ maxWidth: "100%", borderRadius: 6, border: "1px solid var(--border, rgba(127,127,127,.25))" }}
          />
          <figcaption style={muted}>
            Latest {view.screenshot.tool} capture, {ago(view.screenshot.at)}
          </figcaption>
        </figure>
      ) : (
        <p style={muted}>No screenshot from this thread yet.</p>
      )}
      <ActivityList rows={view.activity} showThread={false} />
    </div>
  );
}

function StatusChip(props: {
  pluginId: string;
  openMenu: (items: Array<{ id: string; label: string; run: () => void }>) => boolean;
}) {
  const rpc = useRpc();
  const [status, setStatus] = useState<Status | null>(null);
  const load = useCallback(() => {
    rpc
      .call("status")
      .then((value) => setStatus((value as Overview).status))
      .catch(() => undefined);
  }, [rpc]);
  useEffect(load, [load]);
  useRealtime("cua.status", (payload) => setStatus(payload as Status));
  const run = (method: MenuAction) => () => void rpc.call(method).catch(() => undefined).finally(load);
  const actions: Record<MenuAction, () => void> = {
    start: run("start"),
    stop: run("stop"),
    restart: run("restart"),
    grant: run("grant"),
    release: run("release"),
  };
  const label = status ? `Computer Use: ${status.label}` : "Computer Use";
  return (
    <button
      type="button"
      className="statusbar-item"
      title={status?.warnings[0] ?? `Computer Use: ${status?.label ?? "loading"}`}
      aria-label={label}
      onClick={() => props.openMenu(menuFor(status).map((item) => ({ ...item, run: actions[item.id] })))}
    >
      <Dot color={status ? STATE_COLORS[status.state] : STATE_COLORS.stopped} />
      <span>{label}</span>
    </button>
  );
}

function ApprovalForm(props: {
  interaction: { payload: unknown };
  submit: (value: unknown) => void;
  cancel: () => void;
}) {
  const request = (props.interaction.payload ?? {}) as Partial<ApprovalRequest>;
  const choose = (decision: string) => () => props.submit({ decision });
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <p style={{ margin: 0 }}>
        <b>{request.threadTitle || "This thread"}</b> wants to {request.reason || "run a sensitive Computer Use action"}.
      </p>
      <code style={muted}>{request.tool}</code>
      <pre style={{ ...muted, margin: 0, maxHeight: 240, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        {request.args}
      </pre>
      <div style={row}>
        <button type="button" className="btn primary" onClick={choose("allow-once")}>
          Allow once
        </button>
        <button type="button" className="btn" onClick={choose("allow-thread")}>
          Allow for this thread
        </button>
        <button type="button" className="btn" onClick={choose("deny")}>
          Deny
        </button>
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.settingsSection({
    id: "desktop",
    component: DesktopSettings,
  });
  app.slots.projectStatusbarItem({
    id: "desktop",
    align: "right",
    tooltip: "Computer Use",
    icon: "MousePointerClick",
    item: StatusChip as (props: never) => ReactNode,
  });
  app.slots.threadPanelAction({
    id: "desktop",
    title: "Desktop",
    icon: "MousePointerClick",
    layout: "flush",
    component: ThreadDesktopPanel,
  });
  app.slots.pendingInteraction({
    id: "cua-driver-approval",
    component: ApprovalForm,
  });
});
