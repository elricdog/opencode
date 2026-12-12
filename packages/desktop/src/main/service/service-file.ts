import path from "node:path"

// The registration file the bundled CLI writes for this channel. The CLI's service-config filename()
// maps latest/dev/beta/next to the shared service.json and every other channel to service-<channel>.json.
// Desktop must read the file the CLI writes: reading the shared default instead makes ensure fight the
// service that owns service.json — another install's — and time out waiting for a registration that
// never lands in the file Desktop polls.
export function channelServiceFile(channel: string, home: string, env: NodeJS.ProcessEnv = process.env) {
  if (channel === "latest" || channel === "dev" || channel === "beta" || channel === "next") return undefined

  return path.join(env.XDG_STATE_HOME ?? path.join(home, ".local", "state"), "opencode", `service-${channel}.json`)
}