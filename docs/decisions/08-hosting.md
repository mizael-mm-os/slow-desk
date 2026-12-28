# 8. Hosting on one server (planned)

**Going back: easy.** The app needs only Node and PostgreSQL.

**Status.** Not online yet. Today it runs on one computer, with only the database in a container.

**Problem.** A demo should be cheap to run and simple to repair.

**Choice.** One server, with a memory limit for each container and nginx in front.

**Starting point.** The database container already has a limit. Next: containers for the app and the sender.

**If it fails today.** Nothing takes over. `npm run setup` prepares the store on another computer, without old orders.

**How it grows.** When an hour offline costs more than a month of managed hosting, move the database to a managed service and run the app on two servers.

**Proof.**
- [Database container](../../compose.yaml) and [public settings](../running.md#in-public)
- [Mode tests](../../tests/routes/modes.test.ts): "in public, an unset proxy or an example secret stops the start"
- Hosting itself: no proof yet.
