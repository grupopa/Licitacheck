import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [
      ".next/**",
      ".repo-research/**",
      "Licitacheck/**",
      "Licitacheck_Monitor/**",
      "node_modules/**",
      "storage/**"
    ]
  },
  ...nextVitals
];

export default config;
