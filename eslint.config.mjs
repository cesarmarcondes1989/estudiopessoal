import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Ferramentas isoladas e protótipo: código pronto, fora do lint
    "public/**",
    "docs/**",
  ]),
  {
    // Telas do Mentimeter trazidas como estão do repositório original (já funcionam em produção).
    // As regras novas de pureza do React acusam padrões antigos (refs e Date.now no render) que
    // não quebram nada sem o React Compiler. Se essas telas forem reescritas, remova este bloco.
    files: ["components/mentimeter/**"],
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/exhaustive-deps": "off",
      "react/no-unescaped-entities": "off",
      "react/use": "off",
    },
  },
]);

export default eslintConfig;
