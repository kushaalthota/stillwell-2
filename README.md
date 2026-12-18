# Stillwell School Portal

Stillwell is a buyer demo for school counseling, built with fictional accounts and student records. The ZIP contains the responsive web app, shared Node and SQLite backend, installable mobile web app, and iOS and Android source projects.

## Open the demo

1. Extract the ZIP and open the Stillwell folder in a terminal.
2. Install Node.js 24 or newer if needed.
3. Run `npm start`. The web demo has no package dependencies.
4. Open `http://127.0.0.1:3000`. The demo opens as administrator **Emma Mitchell**. Use **Switch demo role** in the sidebar to see other accounts.
5. Open `http://127.0.0.1:3000/mobile/` to try the family and counselor mobile interface in the same browser. Use **Daniel Carter** or **Maya Patel**. To install the web app or open it from a physical phone, serve it over HTTPS and open `/mobile/` on that origin.

Run `npm test` to verify the shared backend. A first run creates the SQLite database and its private attachment key under `data/`. To start with a fresh demo while keeping the original, run `DB_PATH=./data/fresh-demo.sqlite npm start` on macOS or Linux.

The [showcase folder](showcase/) contains desktop and phone screenshots you can open without running the server.

### Buyer walkthrough

| Step | What to show |
| --- | --- |
| 1. Add a student | As Emma, add a fictional student and link Maya and Jordan under **Assignments**. The active student count increases by one. |
| 2. Check access | Switch to Maya or Jordan to find the new record. Switch to Noah to see it disappear from his list and search. End a link as Emma to revoke that counselor's access. |
| 3. Send an activity | As Maya, open **Olivia Carter → Activities** and send a practice activity. Open **Daniel Carter** in the mobile interface to see the message and reply with a sample attachment. |
| 4. Submit a daily update | In Daniel's student record, open **Daily update**. Use **Dictate** when recognition is available or type an answer. Edit the text before submitting. See the update in Maya's inbox. |
| 5. Open a support plan | As Daniel, open **Olivia Carter → Crisis support** and use **Message counselor**. As Maya, save a new plan as a draft, then publish it to share it with the family. |
| 6. Review a registration | In the mobile interface, sign out, register with a fictional contact and verify with the displayed demo code. Approve the account as Emma and link it to a student before signing in. |

[Role and permission matrix](PERMISSIONS.md)

## Build the iOS and Android apps

The browser and native projects use the same application UI and API. The native apps authenticate with a separate mobile session. They omit the administrator workspace.

1. Run `cd mobile` and `npm ci`.
2. Set `STILLWELL_API_URL` to a reachable HTTPS origin for your Stillwell server. Example: `STILLWELL_API_URL=https://demo.your-school.example npm run sync`. In PowerShell, set `$env:STILLWELL_API_URL='https://demo.your-school.example'` before running `npm run sync`. Use a server you control for native testing.
3. For Android, open with `npm run open:android`. Build and run from Android Studio using JDK 21 and the SDK specified in `android/variables.gradle`.
4. For iOS, open with `npm run open:ios` on macOS. Build and run from Xcode. Configure your Apple signing team before installing on a physical device.
5. The dictation control asks for microphone and speech recognition permissions only when used. Availability depends on the OS speech service or browser. The app receives editable text and does not record or upload raw audio itself.

The native source and plugin sync were prepared in Linux. Signed binaries and physical-device testing are outside this demo package. Use the responsive mobile route to demonstrate the family and counselor workflows from a phone browser.

## Demo integrations and production configuration

- Demo mode is on by default. Role switching and the on-screen registration and invitation codes are enabled in this mode. Use fictional records only.
- Set `DEMO_MODE=0` for a clean environment with demo accounts and simulated code delivery disabled. Set `PUBLIC_ORIGIN` to the trusted HTTPS origin, `DB_PATH` to the persistent private database path, `FILE_KEY` to a stable random 32-byte key encoded as 64 hexadecimal characters, `VERIFICATION_WEBHOOK` to an HTTPS delivery service, and `SCAN_COMMAND` to a ClamAV-compatible command that scans stdin. Optionally set `VERIFICATION_WEBHOOK_SECRET` for webhook authentication and `NATIVE_ORIGINS` to a comma-separated allowlist. The webhook receives the contact, code, purpose and expiry and is responsible for email or SMS delivery.
- Use a high-entropy `SETUP_TOKEN` with an empty database to create the first administrator. Remove the token following setup. Later administrator invitations require an active administrator and contact verification before approval.
- Store the SQLite database and backups on an encrypted volume. Attachment payloads use authenticated AES-256 encryption and are served by authorization-checked API routes. Keep the attachment key separate from database backups. Deploy behind TLS. Set up your own backup, monitoring and recovery policy, and review the app with your school's data and safeguarding teams before using student data.
- Demo uploads check format signatures and size and simulate the scanning gate. Production delivery and antivirus integrations require the services above. Notifications are in-app and use neutral text. The demo does not configure external push services.
- School settings configure the school time zone, urgent-help instructions, daily questions and audit retention. Run a single server instance for this SQLite demo. Client views refresh from the API after writes and periodically while open. Sensitive API responses stay outside the service worker cache.

The portal uses self-hosted DM Sans and Fraunces fonts and Lucide icons. Their licenses are in `public/assets`.
