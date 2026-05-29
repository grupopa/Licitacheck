type CatmatSeed = {
  label: string;
  keywords: string[];
  possibleCatmatCodes: number[];
  notes: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  needsVerification: boolean;
  source: "MANUAL_TEST_SEED";
};

export const itCatmatSeeds: CatmatSeed[] = [
  {
    label: "notebook",
    keywords: ["notebook", "laptop", "computador portatil", "i5", "i7"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > COMPUTADOR PORTATIL.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "monitor",
    keywords: ["monitor", "tela", "display", "24 polegadas", "led", "lcd"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > MONITOR DE VIDEO.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "scanner",
    keywords: ["scanner", "digitalizador", "de mesa"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > SCANNER.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "impressora multifuncional",
    keywords: ["impressora", "multifuncional", "laser", "jato de tinta", "impressora laser"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > IMPRESSORA MULTIFUNCIONAL.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "switch rede",
    keywords: ["switch", "switch gerenciavel", "24 portas", "switch rede"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > EQUIPAMENTO DE REDE.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "nobreak",
    keywords: ["nobreak", "ups", "1200va", "1500va", "estabilizador"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: EQUIPAMENTOS ELETRICOS > NOBREAK.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "computador desktop",
    keywords: ["computador", "desktop", "cpu", "gabinete", "workstation", "i5", "desktop i7"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > COMPUTADOR DESKTOP.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "projetor",
    keywords: ["projetor", "projetor multimidia", "datashow", "3000 lumens", "4000 lumens"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > PROJETOR MULTIMIDIA.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "access point",
    keywords: ["access point", "ponto de acesso", "ap", "wi-fi", "wireless", "802.11"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > EQUIPAMENTO DE REDE.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "servidor",
    keywords: ["servidor", "rack", "servidor torre", "1u", "2u", "xeon"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > SERVIDOR.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "roteador",
    keywords: ["roteador", "router", "roteador wi-fi", "roteador gerenciável"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > EQUIPAMENTO DE REDE.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  },
  {
    label: "tablet",
    keywords: ["tablet", "ipad", "tablet android", "10 polegadas"],
    possibleCatmatCodes: [],
    notes: "Buscar CATMAT no catalogo. Categoria provavel: INFORMATICA > TABLET.",
    confidence: "LOW",
    needsVerification: true,
    source: "MANUAL_TEST_SEED"
  }
];

export function findCatmatSeed(query: string): CatmatSeed | null {
  const normalized = query.toLowerCase().trim();
  if (!normalized) return null;

  for (const seed of itCatmatSeeds) {
    for (const keyword of seed.keywords) {
      if (normalized.includes(keyword.toLowerCase())) {
        return seed;
      }
    }
  }

  return null;
}
