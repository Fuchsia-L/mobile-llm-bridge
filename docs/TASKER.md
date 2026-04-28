# Tasker setup (Android)

> Goal: when one of `<your target apps>` enters the foreground,
> auto-POST to `https://your-bridge.example.com/phone-event`.

## 0. Install Tasker

- Tasker is paid (~$3-4 USD) but the official site offers a 7-day
  free trial APK: https://tasker.joaoapps.com/download.html

## 1. Background-whitelist Tasker (most important step)

Tasker gets aggressive-killed by default on most Chinese Android
skins (MIUI, MagicOS, ColorOS, EMUI, OneUI). Run through *all three*
of these or you'll lose events 30 min after the screen locks.

### Path A — App startup management
**Settings → Apps → App startup management → Tasker**
- Turn off "Auto-manage"
- Enable all three:
  - Allow auto-launch
  - Allow secondary launch
  - Allow background activity

### Path B — Battery optimization
**Settings → Battery → Battery optimization**
- Set Tasker to **Don't optimize**

### Path C — Recent-tasks lock
- Long-press Tasker in recents → tap the lock icon
- Prevents the "clear all" gesture from killing it

> All three. Otherwise the first event after every reboot works,
> then nothing.

## 2. Grant permissions

On first launch, Tasker will prompt for several permissions; **grant
all**:
- Accessibility (core — required to detect foreground apps)
- Background activity
- Notifications
- Display over other apps (optional)

Then: **Settings → Accessibility → Installed services → Tasker → ON**

## 3. Create the profile (foreground listener)

1. Open Tasker → bottom-right **+** (New Profile)
2. Choose **Application**
3. Tick `<your target apps>`
4. Top-left back arrow to exit selection
5. "Select Task" → **New Task** → name it `BridgeLog` → OK

## 4. Build the task (HTTP POST)

In the BridgeLog editor, bottom-right **+** → add Action:

### Action 1: HTTP Request

- **Category**: Net
- **Action**: HTTP Request

Fields:

| Field | Value |
|---|---|
| Method | `POST` |
| URL | `https://your-bridge.example.com/phone-event` |
| Headers | `Content-Type: application/json` |
| Body | `{"app":"%PAPP","event":"foreground","ts":%TIMES000}` |
| Timeout | `10` |
| Trust Any Certificate | OFF (use system trust store) |

> `%PAPP` = Tasker built-in: current foreground app package
> `%TIMES` = seconds since epoch; we suffix `000` to match JS
> `Date.now()` (ms).

### Action 2 (optional): retry on failure

Add below Action 1:
- **Category**: Task → **Wait** → 30 seconds
- Long-press → add condition → **If** → `%HTTPR` ≠ `200`

Then duplicate Action 1 to retry once.

---

## 5. Save + enable

- Back to home
- Confirm the profile is highlighted (enabled)
- Long-press → **Export → Description** to back it up

## 6. Verify

1. Clear recents → reopen one of your target apps
2. SSH the bridge host:
   ```bash
   ssh -p 22 user@your-vps.example.com \
     'sqlite3 /path/to/your/install/data/bridge.db \
        "SELECT * FROM events ORDER BY ts DESC LIMIT 3"'
   ```
3. You should see a fresh `foreground` event whose `app` field is the
   target package name (or, on some vendor builds, a localized display
   name — both are fine; the agent matches package names).

**Critical reboot test**: power-cycle the phone, do NOT open anything,
wait 5 minutes, then open a target app. If the event lands, the
background whitelist is genuinely sticking.

## 7. Common gotchas

- **First event lands, later events vanish**: Tasker got killed by the
  OS. Re-do step 1.
- **`%PAPP` returns the package name (`com.foo.bar`) not a friendly
  name**: that's expected. The agent uses package names. If you want a
  friendly label, swap to `%PAPPNAME`, but that variable is unreliable
  on some vendor builds — package name is safer.
- **HTTPS errors**: with a Let's Encrypt cert you should not need
  "Trust Any Certificate". Confirm the host is reachable in a browser:
  `https://your-bridge.example.com/health` should return JSON.
- **Cross-region latency to your VPS**: 10s timeout is usually fine;
  use the optional retry action for spotty networks.

## 8. Adding more apps later

- Tasker → long-press Profile → Edit Application → tick the new app → save

No code changes required.
