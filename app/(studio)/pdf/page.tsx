import Head from "@/components/Head";
import ModuloEmbutido from "@/components/ModuloEmbutido";

export default function Pdf() {
  return (
    <>
      <Head titulo="PDF" sub="Comprimir, separar, juntar e transformar imagens em PDF. Tudo roda no seu navegador: o arquivo não sai do computador." />
      <ModuloEmbutido src="/modulos/pdf/index.html" titulo="Ferramentas de PDF" />
    </>
  );
}
