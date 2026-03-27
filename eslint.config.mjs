import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [".next/**", ".repo-research/**", "node_modules/**", "storage/**"]
  },
  ...nextVitals
];

export default config;
