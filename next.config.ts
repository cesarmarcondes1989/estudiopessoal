import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {};

// withWorkflow: o pipeline de vídeo (workflows/make-video) roda no Workflow da Vercel,
// com etapas que se recuperam sozinhas se algo cair no meio.
export default withWorkflow(nextConfig);
