// Registro dos módulos: o menu lateral, a busca (Ctrl+K) e as páginas "em migração" leem daqui.
export type Modulo = {
  id: string;
  nome: string;
  grupo: "Visão" | "Criar" | "Ferramentas" | "Carreira" | "Em breve";
  cor: string;
  href: string;
  pronto: boolean;
  origem?: string; // repositório de onde vem o backend
  resumo: string;
};

export const MODULOS: Modulo[] = [
  { id: "inicio", nome: "Início", grupo: "Visão", cor: "#4fc1c6", href: "/", pronto: true, resumo: "Tudo o que está rodando, num lugar só." },
  { id: "tarefas", nome: "Tarefas", grupo: "Visão", cor: "#5fd39a", href: "/tarefas", pronto: true, resumo: "Escreva do jeito que vier; o Studio guarda no lugar certo." },
  { id: "patrimonio", nome: "Patrimônio", grupo: "Visão", cor: "#f7e463", href: "/patrimonio", pronto: true, resumo: "Evolução, previsão até a meta e fechamento do mês." },
  { id: "mentimeter", nome: "Mentimeter", grupo: "Criar", cor: "#3b4fd8", href: "/mentimeter", pronto: false, origem: "mentimeter", resumo: "Apresentações com votação ao vivo pelo celular." },
  { id: "video", nome: "Vídeos", grupo: "Criar", cor: "#e8452c", href: "/video", pronto: false, origem: "estudio-ia", resumo: "Tema → roteiro → cenas com juiz → trilha → MP4." },
  { id: "imagem", nome: "Imagens", grupo: "Criar", cor: "#f39c4a", href: "/imagem", pronto: false, origem: "estudio-ia", resumo: "Texto ou referência vira imagem." },
  { id: "3d", nome: "Modelos 3D", grupo: "Criar", cor: "#a17ef0", href: "/3d", pronto: false, origem: "estudio-ia", resumo: "Foto ou texto vira .glb com textura." },
  { id: "biblioteca", nome: "Biblioteca", grupo: "Criar", cor: "#9aa5cf", href: "/biblioteca", pronto: false, resumo: "Tudo o que você gerou, num só lugar." },
  { id: "pdf", nome: "PDF", grupo: "Ferramentas", cor: "#5fd39a", href: "/pdf", pronto: false, origem: "pdfcompressor", resumo: "Comprimir, separar, juntar e imagens → PDF." },
  { id: "vagas", nome: "Vagas", grupo: "Carreira", cor: "#4fc1c6", href: "/vagas", pronto: false, origem: "vagascesar", resumo: "Busca com IA, CV sob medida e quadro de candidaturas." },
  { id: "curriculo", nome: "Currículo", grupo: "Carreira", cor: "#7f9cf5", href: "/curriculo", pronto: false, origem: "cv", resumo: "Currículo mestre otimizado para ATS." },
  { id: "agente", nome: "Agente supervisor", grupo: "Em breve", cor: "#f7e463", href: "/agente", pronto: false, resumo: "Supervisor que coordena agentes por módulo e propõe ações." },
];

export const GRUPOS = ["Visão", "Criar", "Ferramentas", "Carreira", "Em breve"] as const;

// destinos aceitos pela captura
export const DESTINOS = ["Tarefas", "Patrimônio", "Vagas", "Currículo", "Mentimeter", "Vídeos", "Imagens", "Modelos 3D", "PDF"] as const;
export type Destino = (typeof DESTINOS)[number];
