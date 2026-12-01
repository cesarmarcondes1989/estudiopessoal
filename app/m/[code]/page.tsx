import Montar from "@/components/mentimeter/Montar";
export const metadata = { title: "Participar · Estúdio Pessoal" };
// Público: entra com o código, sem login.
export default function Participar() { return <Montar tela="publico" />; }
