export const MUNICIPIOS_PRIORITARIOS: Record<
  string,
  {
    nome: string;
    estado: string;
    url: string;
    instrucao: string;
  }
> = {
  "BELO HORIZONTE/MG": {
    nome: "Belo Horizonte",
    estado: "MG",
    url: "",
    instrucao:
      "Acesse o portal da Prefeitura de Belo Horizonte, procure por Certidao Negativa de Debitos Municipais, informe o CNPJ e emita o documento."
  },
  "SAO PAULO/SP": {
    nome: "Sao Paulo",
    estado: "SP",
    url: "",
    instrucao:
      "Acesse o portal da Prefeitura de Sao Paulo, procure por certidao de tributos mobiliarios/imobiliarios, informe o CNPJ e emita o documento."
  }
};

export function normalizeKey(input: string) {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

export function municipioKey(municipio?: string, estado?: string) {
  if (!municipio || !estado) {
    return null;
  }

  return `${normalizeKey(municipio)}/${estado.toUpperCase().trim()}`;
}
