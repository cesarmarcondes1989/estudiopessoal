// Módulo 3D: provedores, preços e arquivos de modelo.

export type Provider3D = "fal" | "runpod";

export type Options3D = {
  resolution: 512 | 1024 | 1536; // fal: detalhe da malha
  textureSize: 1024 | 2048 | 4096;
};

export const DEFAULT_OPTIONS_3D: Options3D = { resolution: 1024, textureSize: 2048 };

// fal-ai/trellis-2: preço fixo por geração conforme a resolução
export const FAL_TRELLIS_PRICE: Record<Options3D["resolution"], number> = { 512: 0.25, 1024: 0.3, 1536: 0.35 };

// Imagem a partir de texto (FLUX schnell no fal): centavos
export const TEXT_TO_IMAGE_COST = 0.003;

// RunPod Serverless: preço por hora da GPU escolhida no endpoint (ajuste em RUNPOD_PRICE_PER_HOUR)
export function runpodPricePerHour(): number {
  return Number(process.env.RUNPOD_PRICE_PER_HOUR || 2.72);
}
// tempo que o worker fica ligado depois de terminar (configuração "Idle timeout" do endpoint)
export function runpodIdleSeconds(): number {
  return Number(process.env.RUNPOD_IDLE_SECONDS || 5);
}

/** Custo estimado de um job do RunPod: partida a frio + execução + tempo ocioso, cobrados por segundo. */
export function runpodCost(queueMs: number, execMs: number): number {
  // delayTime inclui fila e partida a frio; limitamos a 3 min para não contar fila sem GPU
  const billedSec = Math.min(queueMs, 180_000) / 1000 + execMs / 1000 + runpodIdleSeconds();
  return (billedSec / 3600) * runpodPricePerHour();
}

// Arquivos que o workflow TRELLIS.2/Pixal3D do ComfyUI precisa (≈ 14 GB) — vão para o disco de rede do RunPod
const HF = "https://huggingface.co";
export const MODEL_FILES = [
  { dest: "models/vae/trellis_2_texture_vae_bf16.safetensors", url: `${HF}/Comfy-Org/Pixal3D/resolve/main/vae/trellis_2_texture_vae_bf16.safetensors` },
  { dest: "models/vae/trellis_2_shape_vae_bf16.safetensors", url: `${HF}/Comfy-Org/Pixal3D/resolve/main/vae/trellis_2_shape_vae_bf16.safetensors` },
  { dest: "models/clip_vision/dino_v3_L_naf_fp32.safetensors", url: `${HF}/Comfy-Org/Pixal3D/resolve/main/clip_vision/dino_v3_L_naf_fp32.safetensors` },
  { dest: "models/geometry_estimation/moge_2_vitl_normal_fp16.safetensors", url: `${HF}/Comfy-Org/MoGe/resolve/main/geometry_estimation/moge_2_vitl_normal_fp16.safetensors` },
  { dest: "models/background_removal/birefnet.safetensors", url: `${HF}/Comfy-Org/BiRefNet/resolve/main/background_removal/birefnet.safetensors` },
  { dest: "models/diffusion_models/trellis_2_int8_convrot.safetensors", url: `${HF}/Comfy-Org/TRELLIS.2/resolve/main/diffusion_models/trellis_2_int8_convrot.safetensors` },
  { dest: "models/diffusion_models/pixal3d_int8_convrot.safetensors", url: `${HF}/Comfy-Org/Pixal3D/resolve/main/diffusion_models/pixal3d_int8_convrot.safetensors` },
];
