// Saúde: categorias de alimento que costumam importar em asma e alergia, e tipos de sintoma.
// (Fica num arquivo sem nada de servidor para a tela também usar.)

export const CATEGORIAS: Record<string, string> = {
  laticinio: "Laticínios",
  gluten: "Glúten",
  ovo: "Ovo",
  amendoim_castanhas: "Amendoim e castanhas",
  frutos_do_mar: "Frutos do mar",
  peixe: "Peixe",
  soja: "Soja",
  sulfitos: "Sulfitos (vinho, embutidos, frutas secas)",
  alcool: "Álcool",
  corantes_aditivos: "Corantes e aditivos",
  embutidos: "Embutidos e processados",
  fritura: "Fritura e gordura",
  acucar: "Açúcar e doces",
  picante: "Picante",
  cafeina: "Cafeína",
  gelado: "Bebida ou comida gelada",
  refeicao_pesada: "Refeição pesada",
  noite_tarde: "Comeu tarde da noite",
};
export type Categoria = keyof typeof CATEGORIAS;
export const nomeCategoria = (c: string) => CATEGORIAS[c] ?? c;

export const SINTOMAS: Record<string, string> = {
  asma: "Asma / falta de ar",
  alergia: "Alergia",
  nariz: "Nariz / rinite",
  pele: "Pele / coceira",
  estomago: "Estômago / refluxo",
  outro: "Outro",
};

export type Refeicao = { id: number; quando: string; descricao: string; itens: { nome: string; categorias: string[] }[]; categorias: string[]; arquivo_id: string | null };
export type Sintoma = { id: number; quando: string; tipo: string; intensidade: number; usou_remedio: boolean; notas: string | null };
export type Remedio = { id: number; quando: string; nome: string; dose: string | null; motivo: string | null };
export type Ambiente = { dia: string; cidade: string | null; temp_min: number | null; temp_max: number | null; umidade: number | null; pm25: number | null; pm10: number | null; ozonio: number | null };
export type Sono = { dia: string; horas: number | null; fc_repouso: number | null; spo2_media: number | null; resp_media: number | null;
  deitou?: string | null; acordou?: string | null; leve_min?: number | null; profundo_min?: number | null; rem_min?: number | null; acordado_min?: number | null };
