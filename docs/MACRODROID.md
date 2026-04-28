# MacroDroid setup (Android)

> Goal: when one of `<your target apps>` enters the foreground, send an
> HTTPS POST to `https://your-bridge.example.com/phone-event` so the
> bridge / LLM agent can react.
>
> The free version of MacroDroid caps you at 5 macros — we only need 1.

## 0. Install MacroDroid

- Play Store: **MacroDroid - Device Automation** (free version is fine)
- Side-load alternative: APKMirror / APKPure → search `MacroDroid`,
  install the regular (non-Pro) APK

## 1. Background-whitelist MacroDroid (most important step)

Aggressive Android skins (MIUI, ColorOS, MagicOS, EMUI, OneUI, etc.)
will silently kill MacroDroid in the background. You **must** whitelist
it or events stop firing minutes after a reboot.

The exact paths vary by vendor; check all of these:

**Settings → Apps → App startup management → MacroDroid**
- Disable "auto-manage"
- Enable all three: Allow auto-launch / Allow secondary launch /
  Allow background activity

**Settings → Battery → Battery optimization → MacroDroid → Don't optimize**

**Recent tasks → swipe MacroDroid → tap the lock icon** so the OS
doesn't evict it on memory pressure.

**Settings → Accessibility → MacroDroid → ON** — required for
foreground-app monitoring.

## 2. Build the macro (one is enough)

1. Open MacroDroid → bottom-right **+ Add macro**

### Trigger

- **Applications → Application launched / opened**
- Tick: `<your target apps>` (e.g. social apps you want to monitor)
- Save

### Action

Tap + → **Connectivity → HTTP Request**

| Field | Value |
|---|---|
| URL | `https://your-bridge.example.com/phone-event` |
| Method | `POST` |
| Content-Type | `application/json` |
| Body | see below |
| Timeout | `10` seconds |

**Body**:
```json
{"app":"[package_name]","event":"foreground","ts":[system_time]}
```

> **Important**: `[package_name]` and `[system_time]` are MacroDroid
> *magic strings* — insert them via the body field's variable picker
> button (the `{...}` icon), don't type them by hand.
>
> In the picker, look for:
> - **"Triggered App - Package Name"**
> - **"System Time (milliseconds)"**
>
> If only the seconds variant exists, append `000` to the body:
> ```
> {"app":"[package_name]","event":"foreground","ts":[system_seconds]000}
> ```

### Constraint (optional)

Skip this for the default setup. If you only want to fire after a
specific hour:
- **Time constraint → Hour range → 23 to 7**

But it's better to let the agent decide — the phone just reports facts,
the server makes policy.

### Save

- Name it e.g. `BridgeLog`
- Save, confirm it's enabled on the home screen

## 3. Verify

1. Force-stop MacroDroid → swipe it from recents
2. Reboot the phone
3. **Wait 5 minutes** (simulates real-world idle eviction)
4. Open one of your target apps
5. Check the server DB:
   ```bash
   ssh -p 22 user@your-vps.example.com \
     'sqlite3 /path/to/your/install/data/bridge.db \
        "SELECT * FROM events ORDER BY ts DESC LIMIT 3"'
   ```
6. You should see one row with `event=foreground` and `app` set to the
   target's package name.

If the row is missing, your background whitelist isn't sticking — go
back to step 1.

## 4. Adding / removing target apps

- Home → tap the macro → edit Trigger → tick / untick → save

No server-side code changes needed.
