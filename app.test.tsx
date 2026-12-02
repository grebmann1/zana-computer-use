// @vitest-environment jsdom
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { collectTestPluginApp, renderSlot } from "@zana-ai/zcc-plugin-sdk/testing/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import definition from "./app.tsx";
import type { Settings, Status } from "./src/controller.ts";
import type { SetupInfo } from "./src/bundled.ts";

const navigation = vi.hoisted(() => ({
  openPanelAgent: undefined as ((options: { draft: { prompt: string }; title?: string }) => boolean) | undefined,
}));

vi.mock("@zana-ai/zcc-plugin-sdk/app", async (importOriginal) => {
  const sdk = await importOriginal<typeof import("@zana-ai/zcc-plugin-sdk/app")>();
  // The pinned SDK test runtime predates panel navigation.
  return { ...sdk, useZccNavigate: () => ({ ...sdk.useZccNavigate(), openPanelAgent: navigation.openPanelAgent }) };
});

const app = collectTestPluginApp(definition, "cua-driver-test") as ReturnType<typeof collectTestPluginApp> & {
  settingsSections: Array<{ id: string; component: unknown }>;
  projectStatusbarItems: Array<{ id: string; item: unknown }>;
  threadPanelActions: Array<{ id: string; title: string; component: unknown }>;
  pendingInteractions: Array<{ id: string; component: unknown }>;
};

function status(overrides: Partial<Status> = {}): Status {
  return {
    platform: "darwin",
    state: "ready",
    label: "Ready",
    binary: "/Applications/CuaDriver.app/Contents/MacOS/cua-driver",
    version: "0.33.3",
    daemon: { running: true, pid: 42, permissionMode: "standard" },
    permissions: { accessibility: true, screenRecording: true },
    screenLocked: false,
    telemetry: true,
    lease: null,
    warnings: [],
    checkedAt: 1,
    ...overrides,
  };
}

const settings: Settings = { permissionMode: "standard", leaseIdleMinutes: 10, autoStart: true, requireApproval: true };
const lease = { threadId: "t1", title: "Fix the report", acquiredAt: Date.now(), lastUsedAt: Date.now() };
const included: SetupInfo = {
  platform: "darwin",
  source: "automatic",
  includedVersion: "0.33.4",
  includedAvailable: true,
  includedReady: false,
  includedPath: "/private/CuaDriver.app/Contents/MacOS/cua-driver",
  releaseUrl: "https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.33.4",
};
const stopped = { running: false as const, pid: null, permissionMode: null };
const testPrompt = "Use Zana’s Computer Use plugin (cua_driver) to open Calculator. Start a new calculation, enter 47 × 23 using Calculator’s controls, and press Equals. Read the result from the Calculator window and tell me what it displays.";
const noDriver = {
  state: "not-installed" as const,
  label: "Not installed",
  binary: null,
  daemon: stopped,
  permissions: { accessibility: null, screenRecording: null },
};

afterEach(() => {
  cleanup();
  navigation.openPanelAgent = undefined;
});

describe("Computer Use app", () => {
  it("registers plugin settings, status chip, thread tab and approval renderer without a sidebar entry", () => {
    expect(app.navPanels).toEqual([]);
    expect(app.settingsSections.map((section) => section.id)).toEqual(["desktop"]);
    expect(app.projectStatusbarItems.map((item) => item.id)).toEqual(["desktop"]);
    expect(app.threadPanelActions.map((action) => action.title)).toEqual(["Desktop"]);
    expect(app.pendingInteractions.map((renderer) => renderer.id)).toEqual(["cua-driver-approval"]);
  });

  it("keeps the expanded driver summary compact and provides the lease under Troubleshooting", async () => {
    const release = vi.fn(() => ({ released: lease }));
    const view = renderSlot(
      app.settingsSections[0]!,
      { pluginId: "cua-driver-test" },
      { rpc: { status: () => ({
        status: status({ state: "busy", label: "In use by Fix the report", lease }),
        activity: [], settings, setup: { ...included, includedReady: true },
      }), release } },
    );
    const summary = await view.findByText("Driver details", { selector: "summary" });
    expect(summary.closest("details")?.open).toBe(true);
    expect(view.getByText("Selected driver · Detected installation · v0.33.3")).toBeTruthy();
    expect(view.getByText("/Applications/CuaDriver.app/Contents/MacOS/cua-driver")).toBeTruthy();
    expect(view.getByRole("button", { name: "Restart" })).toBeTruthy();
    expect(view.getByRole("button", { name: "Stop" })).toBeTruthy();
    const troubleshooting = view.getByText("Troubleshooting", { selector: "summary" });
    expect(troubleshooting.closest("details")?.open).toBe(false);
    expect(view.getByRole("button", { name: "Release" }).closest("details")).toBe(troubleshooting.parentElement);
    fireEvent.click(troubleshooting);
    expect(troubleshooting.closest("details")?.open).toBe(true);
    expect(view.getByText(/Running \(pid 42, standard mode\)/)).toBeTruthy();
    expect(view.getAllByText("granted")).toHaveLength(2);
    fireEvent.click(view.getByRole("button", { name: "Release" }));
    await waitFor(() => expect(release).toHaveBeenCalled());
  });

  it.each([
    { source: "Included with plugin", binary: included.includedPath, macAppPath: "/private/CuaDriver.app", binaryPath: undefined },
    { source: "Configured path", binary: "/usr/local/bin/custom-cua-driver", macAppPath: "/custom/CuaDriver.app", binaryPath: "~/bin/custom-cua-driver" },
  ])("shows $source for the selected binary in Automatic mode", async ({ source, binary, macAppPath, binaryPath }) => {
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({
        status: status({ binary, macAppPath }),
        activity: [], setup: { ...included, includedReady: true }, settings: { ...settings, binaryPath },
      }),
    } });
    expect(await view.findByText("Selected driver · " + source + " · v0.33.3")).toBeTruthy();
    expect(view.getByText(macAppPath)).toBeTruthy();
    expect(view.getByTestId("cua-state").textContent).toBe("Ready");
  });

  it("shows the install command when Cua Driver is missing", async () => {
    const view = renderSlot(
      app.settingsSections[0]!,
      { pluginId: "cua-driver-test" },
      { rpc: { status: () => ({ status: status(noDriver), activity: [], settings }) } },
    );
    fireEvent.click(await view.findByText("Troubleshooting", { selector: "summary" }));
    fireEvent.click(view.getByText("Install Cua Driver yourself", { selector: "summary" }));
    expect(view.getByText("The selected Cua Driver is unavailable.")).toBeTruthy();
    expect(view.getByText(/cua\.ai\/driver\/install\.sh/)).toBeTruthy();
  });

  it("toggles Cua Driver telemetry", async () => {
    const telemetry = vi.fn(() => status({ telemetry: false }));
    const view = renderSlot(
      app.settingsSections[0]!,
      { pluginId: "cua-driver-test" },
      { rpc: { status: () => ({ status: status(), activity: [], settings }), telemetry } },
    );
    fireEvent.click(await view.findByText("Troubleshooting", { selector: "summary" }));
    fireEvent.click(view.getByRole("button", { name: "Disable" }));
    await waitFor(() => expect(telemetry).toHaveBeenCalledWith({ enabled: false }));
  });

  it("sets up the included driver and guides the user through macOS permissions", async () => {
    let desktop = status(noDriver);
    const setup = vi.fn(() => {
      desktop = status({
        state: "permissions-needed",
        label: "Needs permissions",
        binary: "/usr/local/bin/cua-driver",
        macAppPath: "/private/CuaDriver.app",
        daemon: stopped,
        permissions: { accessibility: null, screenRecording: null },
      });
      return desktop;
    });
    const openPermission = vi.fn(() => ({ output: "System Settings opened.", status: desktop }));
    const checkPermissions = vi.fn()
      .mockImplementationOnce(() => {
        desktop = { ...desktop, permissions: { accessibility: true, screenRecording: false } };
        return desktop;
      })
      .mockImplementationOnce(() => {
        desktop = status();
        return desktop;
      });
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: desktop, activity: [], settings, setup: included }), setup, openPermission, checkPermissions,
    } });
    const start = await view.findByRole("button", { name: "Set up Computer Use" });
    expect(view.getByText(/prepare and start the included driver/)).toBeTruthy();
    start.focus();
    fireEvent.click(start);
    const heading = await view.findByRole("heading", { name: "Grant macOS permissions" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(setup).toHaveBeenCalledTimes(1);
    const permissions = within(view.getByRole("group", { name: "macOS permissions" }));
    expect(permissions.getAllByText("Check required")).toHaveLength(2);
    expect(within(view.getByRole("region", { name: "Grant macOS permissions" })).getByText("/private/CuaDriver.app")).toBeTruthy();
    const accessibility = permissions.getByRole("button", { name: "Open Accessibility in System Settings" });
    await waitFor(() => expect((accessibility as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(accessibility);
    await waitFor(() => expect(openPermission).toHaveBeenCalledWith({ permission: "accessibility" }));
    const check = view.getByRole("button", { name: "Check permissions" });
    await waitFor(() => expect((check as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(check);
    await view.findByText("Computer Use is still waiting for both permissions.");
    await waitFor(() => expect(permissions.getByText("Granted")).toBeTruthy());
    expect(permissions.queryByRole("button", { name: "Open Accessibility in System Settings" })).toBeNull();
    const recording = permissions.getByRole("button", { name: "Open Screen & System Audio Recording in System Settings" });
    await waitFor(() => expect((recording as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(recording);
    await waitFor(() => expect(openPermission).toHaveBeenLastCalledWith({ permission: "screenRecording" }));
    const recheck = view.getByRole("button", { name: "Check permissions" });
    await waitFor(() => expect((recheck as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(recheck);
    expect(await view.findByRole("heading", { name: "Test with Calculator" })).toBeTruthy();
    expect(checkPermissions).toHaveBeenCalledTimes(2);
    expect(view.queryByRole("button", { name: "Check permissions" })).toBeNull();
  });

  it("starts the selected Windows driver and goes straight to the test prompt", async () => {
    let desktop = status({
      platform: "win32", state: "stopped", label: "Stopped", daemon: stopped,
      binary: "C:\\Tools\\cua-driver.exe", permissions: { accessibility: null, screenRecording: null },
    });
    const setup = vi.fn(() => {
      desktop = { ...desktop, state: "ready", label: "Ready", daemon: status().daemon };
      return desktop;
    });
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: desktop, activity: [], settings }), setup,
    } });
    const start = await view.findByRole("button", { name: "Set up Computer Use" });
    expect(view.getByText(/start the selected driver/)).toBeTruthy();
    expect(view.getByRole("button", { name: "Start", exact: true })).toBeTruthy();
    fireEvent.click(start);
    expect(await view.findByRole("heading", { name: "Test with Calculator" })).toBeTruthy();
    expect(view.getByText(/have your agent open Calculator/)).toBeTruthy();
    expect(view.getByText("Windows desktop")).toBeTruthy();
    expect(view.queryByText("macOS permissions")).toBeNull();
    expect(view.getByRole("button", { name: "Restart" })).toBeTruthy();
  });

  it("checks an unconfirmed macOS launch without restarting it and offers an explicit retry", async () => {
    let desktop = status({
      state: "stopped", label: "Driver start unconfirmed", daemon: stopped,
      setupLaunchTimedOut: true, permissions: { accessibility: null, screenRecording: null },
      warnings: ["Zana could not confirm that CuaDriver started."],
    });
    const checkPermissions = vi.fn(() => desktop);
    const setup = vi.fn(() => {
      desktop = status();
      return desktop;
    });
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: desktop, activity: [], settings }), checkPermissions, setup,
    } });
    expect(await view.findByRole("heading", { name: "Finish starting CuaDriver" })).toBeTruthy();
    expect(view.getByRole("alert").textContent).toBe("Zana could not confirm that CuaDriver started.");
    fireEvent.click(view.getByRole("button", { name: "Check permissions" }));
    await waitFor(() => expect(checkPermissions).toHaveBeenCalledTimes(1));
    expect(setup).not.toHaveBeenCalled();
    fireEvent.click(await view.findByRole("button", { name: "Retry starting driver" }));
    expect(await view.findByRole("heading", { name: "Test with Calculator" })).toBeTruthy();
    expect(setup).toHaveBeenCalledTimes(1);
  });

  it("highlights the prompt for keyboard copying if the clipboard is unavailable", async () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockRejectedValueOnce(new Error("Permission denied")).mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
        status: () => ({ status: status(), activity: [], settings }),
      } });
      const copy = await view.findByRole("button", { name: "Copy prompt" });
      expect(view.queryByRole("textbox", { name: "Test prompt" })).toBeNull();
      fireEvent.click(copy);
      await view.findByText("The prompt is selected. Copy it using your keyboard.");
      const prompt = view.getByRole("textbox", { name: "Test prompt" }) as HTMLTextAreaElement;
      expect(document.activeElement).toBe(prompt);
      expect(prompt.selectionStart).toBe(0);
      expect(prompt.selectionEnd).toBe(prompt.value.length);
      expect(prompt.value).toBe(testPrompt);
      fireEvent.click(copy);
      await view.findByText("Test prompt copied.");
      expect(writeText).toHaveBeenLastCalledWith(prompt.value);
      expect(view.queryByRole("textbox", { name: "Test prompt" })).toBeNull();
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("opens the Calculator draft in the host's side panel when available", async () => {
    const openPanelAgent = vi.fn(() => true);
    navigation.openPanelAgent = openPanelAgent;
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: status(), activity: [], settings }),
    } });
    fireEvent.click(await view.findByRole("button", { name: "Try in a chat" }));
    expect(openPanelAgent).toHaveBeenCalledExactlyOnceWith({ draft: { prompt: testPrompt }, title: "Computer Use test" });
    expect(view.inspection.navigateCalls).toEqual([]);
    expect(view.inspection.rpcCalls.map((call) => call.method)).toEqual(["status"]);
  });

  it.each(["is unavailable", "declines the draft"])("opens a focused chat draft when the side panel %s", async (panelState) => {
    if (panelState === "declines the draft") navigation.openPanelAgent = vi.fn(() => false);
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: status(), activity: [], settings }),
    } });
    const tryChat = await view.findByRole("button", { name: "Try in a chat" });
    expect(view.queryByRole("textbox", { name: "Test prompt" })).toBeNull();
    fireEvent.click(tryChat);
    if (navigation.openPanelAgent) {
      expect(navigation.openPanelAgent).toHaveBeenCalledExactlyOnceWith({ draft: { prompt: testPrompt }, title: "Computer Use test" });
    }
    expect(view.inspection.navigateCalls).toEqual([{
      method: "toCompose",
      options: { initialPrompt: testPrompt, focusPrompt: true },
    }]);
    expect(view.inspection.rpcCalls.map((call) => call.method)).toEqual(["status"]);
  });

  it("offers another attempt when setup fails", async () => {
    const setup = vi.fn().mockRejectedValueOnce(new Error("Could not start the driver.")).mockResolvedValueOnce(status());
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({ status: status(noDriver), activity: [], settings, setup: included }), setup,
    } });
    fireEvent.click(await view.findByRole("button", { name: "Set up Computer Use" }));
    expect((await view.findByRole("alert")).textContent).toBe("Could not start the driver.");
    const retry = await view.findByRole("button", { name: "Set up Computer Use" });
    fireEvent.click(retry);
    await waitFor(() => expect(setup).toHaveBeenCalledTimes(2));
  });

  it("asks for a valid configured path instead of offering the bundled driver", async () => {
    const view = renderSlot(app.settingsSections[0]!, { pluginId: "cua-driver-test" }, { rpc: {
      status: () => ({
        status: status(noDriver), activity: [], setup: included,
        settings: { ...settings, driverSource: "automatic", binaryPath: "/tmp/missing.app" },
      }),
    } });
    expect(await view.findByRole("heading", { name: "Check your driver path" })).toBeTruthy();
    expect(view.getByText("/tmp/missing.app")).toBeTruthy();
    expect(view.queryByRole("button", { name: "Set up Computer Use" })).toBeNull();
  });

  it("status chip follows realtime status and offers state-specific actions", async () => {
    const openMenu = vi.fn(() => true);
    const start = vi.fn(() => status());
    const view = renderSlot(
      { component: app.projectStatusbarItems[0]!.item },
      { pluginId: "cua-driver-test", projectId: "p1", openMenu },
      { rpc: { status: () => ({ status: status({ state: "stopped", label: "Stopped", daemon: { running: false, pid: null, permissionMode: null } }), activity: [], settings }), start } },
    );
    fireEvent.click(await view.findByRole("button", { name: "Computer Use: Stopped" }));
    const items = (openMenu.mock.calls[0] as unknown as [Array<{ label: string; run: () => void }>])[0];
    expect(items.map((item) => item.label)).toEqual(["Start daemon"]);
    items[0]!.run();
    await waitFor(() => expect(start).toHaveBeenCalled());

    act(() => view.emitRealtime("cua.status", status({ state: "locked", label: "Screen locked" })));
    expect(view.getByRole("button", { name: "Computer Use: Screen locked" })).toBeTruthy();
  });

  it("thread tab shows this thread's lease, screenshot and activity", async () => {
    const at = Date.now();
    const view = renderSlot(
      app.threadPanelActions[0]!,
      { pluginId: "cua-driver-test", threadId: "t1" },
      {
        rpc: {
          thread: () => ({
            holdsLease: true,
            lease,
            activity: [{ id: 1, at, threadId: "t1", threadTitle: "Fix the report", tool: "click", outcome: "ok", summary: "Clicked Save", durationMs: 120 }],
            screenshot: { tool: "get_window_state", at },
          }),
          screenshot: () => ({ dataUrl: "data:image/png;base64,AAAA" }),
        },
      },
    );
    await view.findByText("This thread controls the desktop.");
    expect(((await view.findByRole("img")) as HTMLImageElement).src).toBe("data:image/png;base64,AAAA");
    expect(view.getByText("Clicked Save")).toBeTruthy();
  });

  it("approval renderer submits the user's decision", async () => {
    const submit = vi.fn(async () => undefined);
    const view = renderSlot(app.pendingInteractions[0]!, {
      interaction: {
        id: "i1",
        threadId: "t1",
        title: "Allow Computer Use action?",
        payload: { tool: "bring_to_front", keys: ["foreground"], reason: "bring an app to the front, taking focus away from you", threadTitle: "Fix the report", args: '{"pid":7}' },
        createdAt: 0,
        expiresAt: null,
      },
      submit,
      cancel: vi.fn(),
    });
    await view.findByText(/bring an app to the front/);
    fireEvent.click(view.getByRole("button", { name: "Allow for this thread" }));
    expect(submit).toHaveBeenCalledWith({ decision: "allow-thread" });
    fireEvent.click(view.getByRole("button", { name: "Deny" }));
    expect(submit).toHaveBeenLastCalledWith({ decision: "deny" });
  });
});
