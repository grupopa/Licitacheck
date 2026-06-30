// A raiz (/) serve a landing pública. O domínio www.licitacheck.com.br exibe
// esta página + /login; após o login o usuário é direcionado ao app. (subdomínio app.).
// Reaproveita a implementação da enterprise-landing sem duplicar código.
// `revalidate` precisa ser declarado estaticamente (Turbopack não aceita re-export).
export { default, metadata } from "./enterprise-landing/page";

export const revalidate = 120;
