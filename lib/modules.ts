// Registro dos módulos: o menu lateral, a busca (Ctrl+K) e as páginas "em migração" leem daqui.
export type Modulo = {
  id: string;
  nome: string;
  grupo: "Visão" | "Criar" | "Ferramentas" | "Carreira";
  cor: string;
  href: string;
  pronto: boolean;
  origem?: string; // repositório de onde vem o backend
  resumo: string;
};

export const MODULOS: Modulo[] = [
  { id: "inicio", nome: "Início", grupo: "Visão", cor: "#4fc1c6", href: "/", pronto: true, resumo: "Tudo o que está rodando, num lugar só." },
  { id: "agente", nome: "Agente", grupo: "Visão", cor: "#f7e463", href: "/agente", pronto: true, resumo: "Supervisor que lê todos os módulos, faz o briefing do dia e propõe ações." },
  { id: "tarefas", nome: "Tarefas", grupo: "Visão", cor: "#5fd39a", href: "/tarefas", pronto: true, resumo: "Escreva do jeito que vier; o Studio guarda no lugar certo." },
  { id: "saude", nome: "Saúde", grupo: "Visão", cor: "#e8452c", href: "/saude", pronto: true, resumo: "Refeições, crises de asma, remédios e ar: os gatilhos cruzados." },
  { id: "atividades", nome: "Atividades", grupo: "Visão", cor: "#FC5200", href: "/atividades", pronto: true, resumo: "Pedais do Strava: zonas, forma e plano da semana." },
  { id: "patrimonio", nome: "Patrimônio", grupo: "Visão", cor: "#f7e463", href: "/patrimonio", pronto: true, resumo: "Evolução, previsão até a meta e fechamento do mês." },
  { id: "mentimeter", nome: "Mentimeter", grupo: "Criar", cor: "#3b4fd8", href: "/mentimeter", pronto: true, origem: "mentimeter", resumo: "Apresentações com votação ao vivo pelo celular." },
  { id: "video", nome: "Vídeos", grupo: "Criar", cor: "#e8452c", href: "/video", pronto: true, origem: "estudio-ia", resumo: "Tema → roteiro → cenas com juiz → trilha → MP4." },
  { id: "filmes", nome: "Filmes", grupo: "Criar", cor: "#ff7a9c", href: "/filmes", pronto: true, resumo: "Uma frase vira vídeo com as suas fotos do Drive (Remotion)." },
  { id: "imagem", nome: "Imagens", grupo: "Criar", cor: "#f39c4a", href: "/imagem", pronto: true, origem: "estudio-ia", resumo: "Texto ou referência vira imagem." },
  { id: "3d", nome: "Modelos 3D", grupo: "Criar", cor: "#a17ef0", href: "/3d", pronto: true, origem: "estudio-ia", resumo: "Foto ou texto vira .glb com textura." },
  { id: "biblioteca", nome: "Biblioteca", grupo: "Criar", cor: "#9aa5cf", href: "/biblioteca", pronto: true, resumo: "Tudo o que você gerou, num só lugar." },
  { id: "drive", nome: "Drive", grupo: "Ferramentas", cor: "#4fc1c6", href: "/drive", pronto: true, resumo: "Fotos e documentos com busca por IA." },
  { id: "pdf", nome: "PDF", grupo: "Ferramentas", cor: "#5fd39a", href: "/pdf", pronto: true, origem: "pdfcompressor", resumo: "Comprimir, separar, juntar e imagens → PDF." },
  { id: "vagas", nome: "Vagas", grupo: "Carreira", cor: "#4fc1c6", href: "/vagas", pronto: true, origem: "vagascesar", resumo: "Busca com IA, CV sob medida e quadro de candidaturas." },
];

export const GRUPOS = ["Visão", "Criar", "Ferramentas", "Carreira"] as const;

// destinos aceitos pela captura
export const DESTINOS = ["Tarefas", "Patrimônio", "Vagas", "Mentimeter", "Vídeos", "Imagens", "Modelos 3D", "PDF"] as const;
export type Destino = (typeof DESTINOS)[number];
