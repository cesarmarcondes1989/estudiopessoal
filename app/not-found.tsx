import Link from "next/link";
export default function NaoEncontrado() {
  return <main className="min-h-full grid place-items-center p-6 text-center"><div><h1 className="h1">Página não encontrada</h1><Link href="/" className="btn inline-block mt-4">Voltar ao início</Link></div></main>;
}
