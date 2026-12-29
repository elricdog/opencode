import { ArtifactEndpoints } from "./artifact.js"
import { BlobEndpoints } from "./blob.js"
import { BrowserTunnelEndpoint } from "./experimental/browser-tunnel.js"
import { AutomationEndpoints } from "./automation.js"
import { EnvSecretEndpoints } from "./env-secret.js"
import { DocsExtractEndpoint } from "./experimental/docs.js"
import { MailSendEndpoint } from "./experimental/mail.js"
import { AiRefineEndpoint } from "./experimental/ai.js"
import {
  RepositoryDeleteEndpoint,
  RepositoryGetEndpoint,
  RepositoryListEndpoint,
  RepositoryPublishEndpoint,
} from "./experimental/repository.js"
import {
  BugReportDeleteEndpoint,
  BugReportListEndpoint,
  BugReportPollEndpoint,
  BugReportPublishEndpoint,
  BugReportUpdateEndpoint,
  BugReportVerifyEndpoint,
} from "./experimental/bugreport.js"
import { JobEndpoints } from "./job.js"
import { MachineEndpoints } from "./machine.js"
import { SpaceEndpoints } from "./space.js"
import { MediaGetEndpoint } from "./media.js"
import { PersistentPtyGroup } from "./persistent-pty.js"
import { PushEndpoints } from "./push.js"
import { StressTestEndpoints } from "./experimental/stress-test.js"

/** `server.experimental`: routes under /api/experimental, without compatibility guarantees. */
export const ExperimentalGroup = PersistentPtyGroup.add(
  MediaGetEndpoint,
  ...BlobEndpoints,
  BrowserTunnelEndpoint,
  MailSendEndpoint,
  AiRefineEndpoint,
  RepositoryListEndpoint,
  RepositoryGetEndpoint,
  RepositoryPublishEndpoint,
  RepositoryDeleteEndpoint,
  BugReportListEndpoint,
  BugReportPublishEndpoint,
  BugReportUpdateEndpoint,
  BugReportDeleteEndpoint,
  BugReportVerifyEndpoint,
  BugReportPollEndpoint,
  DocsExtractEndpoint,
  ...AutomationEndpoints,
  ...ArtifactEndpoints,
  ...EnvSecretEndpoints,
  ...JobEndpoints,
  ...MachineEndpoints,
  ...PushEndpoints,
  ...SpaceEndpoints,
  ...StressTestEndpoints,
)
