export interface ExternalProfile {
  id: string;
  root: string;
  runtimePath: string;
  modelPath: string;
  projectorPath: string | null;
  sizeBytes: number;
}

export function externalChatModel(profile: ExternalProfile) {
  return {
    id: profile.id,
    name: "Bonsai 2 4B · PQ2_0",
    description: "",
    baseModelName: "Bonsai 2",
    baseModelUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
    bonsaiUrl: "https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf",
    filename: profile.modelPath.split(/[\\/]/).pop() || profile.modelPath,
    sizeBytes: profile.sizeBytes,
    estimatedMemoryBytes: 0,
    contextSize: 4096,
    installed: true,
    installedPath: profile.modelPath,
    projectorPath: profile.projectorPath,
    visionCapable: Boolean(profile.projectorPath),
    externalProfileId: profile.id,
    runtimePath: profile.runtimePath,
  };
}
