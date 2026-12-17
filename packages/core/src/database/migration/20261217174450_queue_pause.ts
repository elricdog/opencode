import type { DatabaseMigration } from "../migration.js"

const migration: DatabaseMigration.Migration = {
  id: "20261217174450_queue_pause",
  statements: [
    `ALTER TABLE \`session_inbox\` ADD \`paused\` integer DEFAULT false NOT NULL;`,
    `ALTER TABLE \`session_v2\` ADD \`queue_paused\` integer DEFAULT false NOT NULL;`,
  ],
}

export default migration
