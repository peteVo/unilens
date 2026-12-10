# UniLens desktop beta: privacy and local data

Use a fresh test profile and non-sensitive files for beta testing. The desktop workspace does not require an external UniLens account. You can organize courses and tasks, read imported PDFs, and import calendar files without enabling a university connection or an AI provider.

## What the desktop stores

The desktop profile holds a local account with a password hash, academic records, managed copies of imported PDFs, and related data such as extracted text, search indexes, annotations, study history and saved tutor conversations. Other copies may exist in the original import directory, an exported file or a backup. UniLens does not submit coursework or ask for your university SSO password.

## Features that can send or expose data

- **Local AI (Ollama):** If configured, UniLens sends the selected inputs to Ollama on the same computer. Installing or downloading a model is separate from local inference and can require internet access.
- **Optional OpenAI:** If you configure a supported API key in Settings and approve a cloud request, the provider receives the inputs identified in the consent preview, which can include course excerpts and conversation context. The packaged desktop uses supported OS-backed protection for saved keys and refuses plaintext fallback. Once sent, the data is outside your local profile.
- **University feeds and Moodle:** Live university connections are not part of desktop beta testing. Use manual calendar-file import instead. Connector tests used fixtures; do not enter a real university token or a private calendar URL to test them.
- **Private device preview:** The read-only preview is not a supported remote phone service in this beta. Do not expose the desktop gateway on your network or the internet. Revocation can stop future authorized reads; it cannot erase information already shown or copied.

## Exports, backups and deletion

A workspace export contains academic records and excludes credentials. It is not a full profile backup and does not replace the original PDFs. Study and tutor exports may include your notes, course content or conversation history; check what is in an export before sharing it.

Local backup snapshots are for recovery and can contain the workspace database, its associated local secrets and managed PDF copies. Treat those folders as sensitive. Verification checks the snapshot for recovery; it does not encrypt the folder, establish that it is currently recoverable after later changes, or protect against losing the disk that holds both the live profile and the backups.

Deleting records in UniLens changes the active profile; it does not remove previously created backups, exports, or original files imported from elsewhere. Disconnecting a source does not erase academic records already imported from it.
