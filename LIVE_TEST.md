# Live verification: Computer Use

Use the intended running ZCC instance. Set `ZCC_SERVER_URL` and
`ZCC_DATA_DIR` to match that instance. Development often uses port 8781
with a separate data directory.
Do not change session credentials or edit installed-plugin records.

1. Run `zcc status --json`, then `zcc plugin install .` from this directory.
2. After edits run `zcc plugin dev --once`. It rebuilds the UI and reloads;
   a build or unhealthy reload must return a nonzero exit. Use
   `zcc plugin logs cua-driver-d68f -n 50` to diagnose backend failures.
3. Open **Plugins → Installed plugins → Computer Use → Settings**. Verify the guided setup appears in **Plugin settings** and the driver source and path appear in **Configuration**.
4. On the test desktop, click **Set up Computer Use**. On macOS, open System Settings through each missing permission, grant it to the selected app, and use **Check permissions**. On Windows, confirm **Try in a chat** appears after startup. Click **Try in a chat**, then review and send the draft. Confirm the agent opens Calculator, enters 47 × 23, and reports the displayed result of 1,081. Use an isolated desktop to exercise a fresh installation or missing grants.
5. Make a visible source edit, run `zcc plugin dev --once`, and observe the already-open panel update without restarting ZCC. Verify saved data survives the reload.

Use only test data you create. Keep a user's requested plugin installed; remove
an explicitly disposable probe with `zcc plugin remove cua-driver-d68f` when finished.
If UI control or the app is unavailable, report that limit instead of claiming
the panel passed. Record the command results and visible behavior in your handoff.
