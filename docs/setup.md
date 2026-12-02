# Set up Computer Use

Open **Plugins → Installed plugins → Computer Use → Settings** in Zana. On the **Plugin settings** tab, click **Set up Computer Use**. Setup runs on the computer hosting Zana. With the default **Automatic** source, Zana detects and starts an existing driver, or prepares and starts the included copy.

**Driver details** starts expanded so you can see the selected driver, its status, and its controls. Expand **Troubleshooting** for permissions, recent calls, and other diagnostics.

## Choose a different driver

The **Configuration** tab has the driver source and path preferences.

| Source | How it works |
| --- | --- |
| **Automatic** | Uses the path field when filled. With an empty field, Zana checks common installation locations and prepares the included copy if needed. |
| **Included with plugin** | Setup verifies and unpacks Cua Driver 0.33.4 from the local plugin package. |
| **Custom path** | Enter the full path in **Existing Cua Driver path**. Select CuaDriver.app on macOS or cua-driver.exe on Windows. A missing path produces a setup error. |

The included releases support Intel and Apple Silicon Macs and Windows x64 and ARM64. Setup unpacks them into `~/.cua-driver/computer-use-plugin/0.33.4/<platform>-<architecture>` under your user profile and keeps each release's companion files together.

To switch an already running daemon after a source or path change, use **Restart** in the driver controls. The displayed version comes from the selected executable.

## macOS

1. Click **Set up Computer Use**. Zana launches the selected CuaDriver.app so macOS applies grants to that copy. A custom executable path must resolve to an executable inside CuaDriver.app.
2. Use the permission links in Zana to open **System Settings → Privacy & Security**. Enable that app in **Accessibility** and **Screen & System Audio Recording**, called **Screen Recording** on older macOS versions. If the app is absent, use the + button and select the app from the path in the driver details.
3. Return to the plugin and click **Check permissions**. Once both grants are ready, click **Try in a chat**. Review and send the draft from the right panel to have your agent open Calculator, enter 47 × 23, and read the result. Use **Copy prompt** to try it in an existing chat.

Keep the Mac unlocked. Some apps and background operations may refuse input; the agent will report those refusals.

## Windows

1. Sign in and unlock Windows. Run Zana and Cua Driver in the **same account and interactive desktop session**.
2. Click **Set up Computer Use**. A typical custom installation path is `%LOCALAPPDATA%\Programs\Cua\cua-driver\bin\cua-driver.exe`. Keep its companion files beside the executable.
3. When the driver is running, click **Try in a chat**. Review and send the draft to have your agent open Calculator, enter 47 × 23, and read the result. Applications running as administrator and UAC prompts may refuse input.

Included Windows setup uses Windows' `tar.exe` to unpack the release. If extraction reports that it is missing, use an existing installation or install the driver through Cua's official installer.

## Troubleshooting

**Show the agent cursor during desktop work** is enabled by default in the plugin's configuration. The plugin places Cua's separate cursor on the window the agent inspects, then follows its actions without moving your own mouse pointer. It disables the idle fade while the thread holds the desktop and removes the session when the thread releases it. You can turn this setting off if you prefer.

On macOS, Cua Driver 0.33.3 and the included 0.33.4 draw their overlay on the main monitor only. A target on another monitor can have a valid cursor position without displaying the overlay. The plugin setting cannot extend Cua's native overlay to other monitors. This limitation is visible in the [upstream macOS overlay implementation](https://github.com/trycua/cua/blob/cua-driver-rs-v0.33.4/libs/cua-driver/rust/crates/platform-macos/src/cursor/overlay.rs).

| What you see | What to do |
| --- | --- |
| Selected driver unavailable | Correct the path in **Configuration** or choose **Included with plugin** and run setup again. Select the app bundle on macOS or the executable on Windows. |
| Included archive checksum failed | Reinstall the plugin package. The plugin refuses to unpack a modified archive. |
| Permissions needed on macOS | Grant both permissions to the selected app, then click **Check permissions**. If switching between copies, check which app System Settings lists. |
| Version changed but behavior did not | Restart the daemon. Switching the selected executable does not switch an already-running daemon. |
| Daemon mode mismatch | Restart from the plugin to apply its standard or bounded mode. Bounded mode also needs a reviewed capability manifest. |
| Windows cannot access the desktop | Check the account and interactive session, unlock Windows, and try a normal, non-elevated app. |
| Desktop busy | Another thread holds the desktop lease. Finish that task or release its lease from the plugin. |

The plugin's agent tools share one desktop lease and apply Zana's approval prompts. Leave macOS permission dialogs and other OS security decisions to the user.

For manual installation or platform details, see Cua's [quickstart](https://cua.ai/docs/cua-driver/quickstart), [permissions guide](https://cua.ai/docs/cua-driver/guides/permissions), and [platform support](https://cua.ai/docs/cua-driver/concepts/platform-support). The bundled archive is pinned to the official [0.33.4 release](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.33.4).
