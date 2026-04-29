import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [".next/**", ".repo-research/**", "Licitacheck/**", "node_modules/**", "storage/**"]
  },
  ...nextVitals
];

export default config;
