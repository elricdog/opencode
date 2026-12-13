import { createApiForServer } from "@/runtime/server/api"
import { useServerSDK } from "@/runtime/server/client"

/** What the composer receives from a document extraction: markdown text and the images with their bytes. */
export type ExtractedDocument = {
  readonly text: string
  readonly images: ReadonlyArray<{ readonly filename: string; readonly mime: string; readonly data_b64: string }>
}

export function useDocumentExtract() {
  const serverSDK = useServerSDK()

  return async (
    file: File,
    report: (loaded: number) => void,
    signal: AbortSignal,
  ): Promise<ExtractedDocument | undefined> => {
    const data_b64 = await fileToBase64(file, report)
    const api = createApiForServer({ server: serverSDK.http })
    const result = await api.experimental.docs.extract({ name: file.name, data_b64, source: "opencode" }, { signal })
    const stem = file.name.slice(0, file.name.lastIndexOf(".")) || file.name

    return {
      text: result.text,
      images: (result.images ?? []).flatMap((image) =>
        image.data_b64 === undefined
          ? []
          : [
              {
                filename: `${stem}-${image.n}.${image.ext ?? "img"}`,
                mime: image.mime ?? "image/png",
                data_b64: image.data_b64,
              },
            ],
      ),
    }
  }
}

// btoa takes a binary string, and one spread over the whole file would overflow the stack, so the bytes go in chunks.
async function fileToBase64(file: File, report: (loaded: number) => void) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  report(bytes.length)
  let binary = ""

  for (let start = 0; start < bytes.length; start += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))

  return btoa(binary)
}