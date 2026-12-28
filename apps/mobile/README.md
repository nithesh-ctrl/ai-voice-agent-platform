# Voice Agent Mobile

React Native/Expo mobile client for the Sprint 4 voice-agent flow.

## Prerequisites

- Node.js 22+
- Android Studio or Xcode
- A development build (Expo Go does not include `react-native-webrtc`)
- Signaling server at `ws://localhost:8080`
- AI service at `http://localhost:8000`

## Install

```powershell
cd D:\Project\ai-voice-agent-platform\apps\mobile
npm install
```

## Configure endpoints

Edit `app.json` under `expo.extra`:

- `signalingUrl`: use `ws://10.0.2.2:8080` for Android Emulator or your Windows LAN IP for a physical device.
- `aiUrl`: use `http://10.0.2.2:8000` for Android Emulator or your Windows LAN IP for a physical device.
- `stunUrl`: public STUN URL or your local TURN/STUN setup.

Do not put production secrets in `app.json`.

## Run a development build

```powershell
npx expo prebuild
npx expo run:android
```

For iOS on macOS:

```powershell
npx expo run:ios
```

## Session entry

The app asks for a session token and room ID. The AI service validates the token with `POST /v1/session/entry`, maps it to the configured agent, and returns the room/agent context. The token is stored in Expo SecureStore.

Set these server values in `.env`:

```text
MOBILE_SESSION_TOKEN=change_me_local_only
MOBILE_AGENT_ID=mobile-agent
MOBILE_BUSINESS_ID=gym
MOBILE_API_URL=http://localhost:9000
MOBILE_API_TOKEN=change_me_local_only
MOBILE_TENANT_ID=demo
MOBILE_ENABLED_ACTIONS=gym_hours,gym_memberships,gym_trial_enquiry
```

## Validation matrix

| Target | Core call | AI transcript | Business action | Permission/network |
| --- | --- | --- | --- | --- |
| Android Emulator | Required | Required | Required | Required |
| Android physical device | Required | Required | Required | Required |
| iOS Simulator | Required | Required | Required | Required |
| iOS physical device | Required | Required | Required | Required |

Record the target device, OS version, build type, result, and known limitation for every run.

Run the repeatable build checks:

```powershell
npm run validate
```

This creates `validation-output/validation-report.json` with TypeScript, Expo Doctor, Android export, and iOS export results.

Record a manual target result:

```powershell
npm run record-validation -- "Android Physical Device" "Android 15" "development-build" pass "none"
```

The result is appended to `validation-matrix.json`.

## Known limitations

- Expo Go cannot run `react-native-webrtc`; use a development build.
- iOS native build and signing require macOS/Xcode.
- Full background, network-change, and physical-device behavior requires manual device testing.
