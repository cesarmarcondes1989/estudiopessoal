// Módulo vindo do estudio-ia. As cores originais (tema claro azul) ficam isoladas em .mod-estudio (globals.css).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="mod-estudio">{children}</div>;
}
