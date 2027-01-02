# Telegram Drive

A Mac app and an Android app that use your own Telegram account as a drive. Upload photos, videos and files on the phone, see them on the Mac, and free up space.

**This is an unofficial, modified version.** It is not the original program and not affiliated with Telegram.

- Original program: [Xerife TeleDisco](https://github.com/XerifeTech-code/xerife-teledisco). Created by Xerife Tech.
- The Mac app is based on Tele2Drive, the English fork by dimzfrantic, with a new window, a gallery, move and copy, and its own updates.
- The Android app is new and uses [TDLib](https://github.com/tdlib/td).

Free to use, not for sale. See [LICENSE](LICENSE).

## Install

Get the newest files under [Releases](../../releases/latest).

- **Mac (Apple silicon):** unpack the `-mac.zip` and move the app to Applications. The app isn't checked by Apple, so the first time you have to allow it in System Settings, under Privacy & Security.
- **Android (64-bit):** get the `.apk`, open it and allow the install.

After that, both apps tell you when there is a new version.

You need your own free Telegram key (`api_id` and `api_hash`) from [my.telegram.org](https://my.telegram.org). Never share it or show it in screenshots.

Still in testing. Keep another copy of anything you can't lose.

## Build

- `mac/`: `npm install`, put rclone in `vendor/`, run `build/dedos.sh`, then `npx electron-builder --mac dir --arm64`. Tests: `npm test`.
- `android/`: run `native/install-sdk.sh` and `native/build-tdlib.sh`, then `gradle :app:assembleDebug`.
