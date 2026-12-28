# Sprint 4 Mobile Guide

## Implemented stories

- **VA-S4-01:** Expo/React Native TypeScript foundation, environment config, native permissions and development build setup.
- **VA-S4-02:** Secure session token entry with `POST /v1/session/entry`, secure storage and agent mapping.
- **VA-S4-03:** WebSocket signaling, room join/leave, peer routing, bounded reconnect and app/network lifecycle handling.
- **VA-S4-04:** React Native WebRTC microphone capture, offer/answer/ICE negotiation and remote audio track.
- **VA-S4-05:** Mute/unmute, connection state, network state, remote track state and safe cleanup.
- **VA-S4-06:** Local/remote transcript separation, mobile speech recognition, AI chat response and speech output.
- **VA-S4-07:** Mobile business action panel, required fields, confirmation gate and idempotent trial enquiry.
- **VA-S4-08:** Android/iOS bundle checks, setup guide, validation matrix and known limitations.

## Run the mobile app

```powershell
cd D:\Project\ai-voice-agent-platform\apps\mobile
npm install
npx expo prebuild
npx expo run:android
```

For iOS:

```powershell
npx expo run:ios
```

## Run the platform services

Start the signaling server and AI service before the mobile app:

```powershell
cd D:\Project\ai-voice-agent-platform\services\signaling
npm run dev
```

```powershell
cd D:\Project\ai-voice-agent-platform\services\ai
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

## Acceptance checks

1. Enter valid session credentials and a room ID.
2. Join with a web participant.
3. Confirm microphone permission and mute/unmute.
4. Test background/foreground and network loss/reconnect.
5. Start speech recognition and verify local/remote transcript separation.
6. Run `gym_hours`, `gym_memberships`, and the confirmed `gym_trial_enquiry`.
7. Verify no write runs without confirmation.
8. Record Android/iOS target, OS, build type, result, and limitation.

## Repeatable release validation

```powershell
cd D:\Project\ai-voice-agent-platform\apps\mobile
npm run validate
```

The command runs TypeScript, Expo Doctor, Android export and iOS export. It writes `validation-output/validation-report.json`.

Record each manual device result:

```powershell
npm run record-validation -- "Android Physical Device" "Android 15" "development-build" pass "none"
```

The result is appended to `validation-matrix.json`. A release is accepted only when the required target matrix is recorded and the repeatable validation report passes.
