const CNPJ_LENGTH = 14;

export function normalizeCnpj(value: string) {
  return value.replace(/\D/g, "");
}

/**
 * Gera um hash curto e estável a partir de um CNPJ.
 * Útil para usar em URLs e filenames sem expor o CNPJ real.
 * O hash é determinístico (mesmo CNPJ = mesmo hash).
 */
export function cnpjToHash(cnpj: string, length = 8): string {
  const normalized = normalizeCnpj(cnpj);
  if (normalized.length !== CNPJ_LENGTH) {
    return cnpj; // Retorna original se inválido
  }
  // Hash simples e determinístico compatível com browser e Node sem node:crypto.
  let h = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0").substring(0, length);
}

/**
 * Mascara o CNPJ para exibição parcial.
 * Ex: "12.345.678/0001-**" ou "12.***.678/****-**"
 */
export function maskCnpj(cnpj: string, visibleDigits: number = 2): string {
  const formatted = formatCnpj(cnpj);
  if (formatted === cnpj) return cnpj; // Não conseguiu formatar

  const digits = normalizeCnpj(cnpj);
  if (digits.length !== CNPJ_LENGTH) return cnpj;

  // Mostra apenas os primeiros e últimos dígitos
  const firstPart = digits.substring(0, visibleDigits);
  const lastPart = digits.substring(digits.length - visibleDigits);
  const maskedMiddle = "*".repeat(digits.length - visibleDigits * 2);

  // Formata com máscara: XX.XXX.XXX/XXXX-XX
  const masked = firstPart + maskedMiddle + lastPart;
  return masked.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    "$1.$2.$3/$4-$5"
  );
}

export function formatCnpj(value: string) {
  const digits = normalizeCnpj(value);

  if (digits.length !== CNPJ_LENGTH) {
    return value;
  }

  return digits.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    "$1.$2.$3/$4-$5"
  );
}

export function isValidCnpj(value: string) {
  const cnpj = normalizeCnpj(value);

  if (cnpj.length !== CNPJ_LENGTH || /^(\d)\1+$/.test(cnpj)) {
    return false;
  }

  const digits = cnpj.split("").map(Number);

  const calculateDigit = (slice: number[], weights: number[]) => {
    const sum = slice.reduce((accumulator, digit, index) => {
      return accumulator + digit * weights[index];
    }, 0);

    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };

  const firstDigit = calculateDigit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const secondDigit = calculateDigit(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);

  return firstDigit === digits[12] && secondDigit === digits[13];
}
