// A raiz (/) serve a landing pública v3.0.
// `revalidate` precisa ser declarado estaticamente (Turbopack não aceita re-export).
export { default, metadata } from "./enterprise-landing-v3/page";

export const revalidate = 120;
