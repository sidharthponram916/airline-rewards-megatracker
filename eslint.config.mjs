import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "scripts/.cache/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "out/**", "supabase/functions/**"] },
];
export default config;
