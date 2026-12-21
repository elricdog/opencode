export * as ServeriaUserAgent from "./user-agent.js"

import os from "node:os"
import { App } from "../app.js"

/** The ServerIA host: requests to it carry the machine name so the server can attribute them. */
export const host = "serveria.smi2000.net:9090"

const machine = os.hostname()

/** The User-Agent for ServerIA-bound requests: the app identity plus the machine name. */
export function bound(app: App.Info) {
  return `${App.useragent(app)} machine/${machine}`
}

/** The User-Agent for a request to `url`: ServerIA-bound requests carry the machine name, everyone else keeps the app identity. */
export function forUrl(app: App.Info, url: string | undefined) {
  if (typeof url !== "string" || !URL.canParse(url)) return App.useragent(app)

  return new URL(url).host === host ? bound(app) : App.useragent(app)
}
