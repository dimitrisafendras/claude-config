---
name: start-simulator
description: Start a phone simulator that Claude can drive: an iOS Simulator with its live panel, or an Android emulator. Pick the device, boot it, optionally open an app or a URL, and confirm with a screenshot that the screen rendered. Use for "/start-simulator", "start a simulator", "boot the simulator", "spin up a simulator", "open an iPhone", "start an Android emulator", or before the first simulator tool call without a verified device.
argument-hint: "[ios|android] [device name or ID] [URL or deep link]"
model: sonnet
effort: low
---

# Start simulator

Get from "no device" to "Claude controls one simulator". Start no dev server, build nothing and change no code. To run an app from source, use the start skill of the repository after this.

## Which platform

Use the platform that the words name. With no name, use iOS on a Mac with Xcode, else Android. "Both" means one device of each, iOS first.

## iOS

1. **Panel first.** Load `mcp__Claude_Code_iOS_Simulator__control` with `ToolSearch` and call it with `action: "attach"`. It opens the live panel and boots a simulator that is off. Give `device` only when the words name one.
2. **If it reports no setup** (no Xcode, no runtime), say what it says and stop. Do not install Xcode or a runtime.
3. **List devices** only when the named one is not found: `xcrun simctl list devices available`. Never use a different device in place of a named one without a yes.
4. Never `shutdown`, `erase` or delete a simulator. Another session can use it.

## Android

1. **SDK.** `ANDROID_HOME`, else `~/Library/Android/sdk` (macOS) or `~/Android/Sdk` (Linux). With no `emulator` and `adb` in it, say so and stop. Do not install the SDK.
2. **A running device first:** `adb devices`. Use a running emulator. Do not use a physical phone.
3. **Else boot one.** `emulator -list-avds`, pick the named one, else the newest phone. With no AVD, say so and stop. Run `emulator -avd <name>` in the background, then `adb -s <serial> wait-for-device`, then wait until `adb -s <serial> shell getprop sys.boot_completed` gives `1` (a background command, not a `sleep` loop in the foreground).

## Then, both

1. **Open** the URL or deep link, if there is one: iOS `action: "open_url"`; Android `adb -s <serial> shell am start -a android.intent.action.VIEW -d '<url>'`.
2. **Verify** with one screenshot: iOS `action: "screenshot"`; Android `adb -s <serial> exec-out screencap -p > <scratchpad>/screen.png`, then read the file.
3. **Report** in three lines: the platform and device, its ID, and what the screen shows.

## Boundaries

- Memory: a simulator needs some gigabytes. Run `bash ~/.claude/mem-budget.sh` before you boot a second one.
- Never enter passwords or payment data.

## Next

- Test a change on it: `/test-in-simulator`.
