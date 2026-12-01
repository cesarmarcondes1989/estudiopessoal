import VagasNav from "@/components/vagas/VagasNav";

// Módulo Vagas (vindo do vagascesar). As cores dele ficam isoladas em .mod-vagas (globals.css).
export default function VagasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mod-vagas">
      <VagasNav />
      {children}
    </div>
  );
}
