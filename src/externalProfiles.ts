export interface ExternalProfile {
  id: string;
  root: string;
  runtimePath: string;
  modelPath: string;
  projectorPath: string | null;
  sizeBytes: number;
  modelKind?: "bonsai1" | "bonsai2";
  discovered?: boolean;
}

export function externalChatModel(profile: ExternalProfile) {
  const original = profile.modelKind === "bonsai1";
  return {
    id: profile.id,
    name: original ? "Bonsai 4B · Q1_0" : "Bonsai 2 4B · PQ2_0",
    description: "",
    baseModelName: original ? "Qwen3-4B" : "Bonsai 2",
    baseModelUrl: original ? "https://huggingface.co/Qwen/Qwen3-4B" : "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
    bonsaiUrl: original ? "https://huggingface.co/prism-ml/Bonsai-4B-gguf" : "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
    filename: profile.modelPath.split(/[\\/]/).pop() || profile.modelPath,
    sizeBytes: profile.sizeBytes,
    estimatedMemoryBytes: 0,
    contextSize: original ? 8192 : 4096,
    installed: true,
    installedPath: profile.modelPath,
    projectorPath: profile.projectorPath,
    visionCapable: Boolean(profile.projectorPath),
    externalProfileId: profile.id,
    runtimePath: profile.runtimePath,
  };
}
