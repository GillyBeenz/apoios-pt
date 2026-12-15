/**
 * The closed option lists for the professionals' waiting list, and the validation
 * the server action runs before calling `registar_interesse_profissional`.
 *
 * Every list here is mirrored by a `check` in migration 0021. The database is the
 * one that refuses, because the anon key reaches the function without passing
 * through this site; this copy exists so a typo comes back as a sentence instead
 * of a 500. `opcoes.test.ts` reads the migration and fails if the two drift — and
 * drift here would not be silent in the usual way, it would be worse: every
 * signup carrying the drifted value would fail, on the one page whose whole job
 * is to collect them.
 *
 * Kept out of `accoes.ts` because a `"use server"` module may only export async
 * functions (see `lib/conta/tipos.ts`).
 */

export const PERFIS = [
  "instalador",
  "perito_qualificado",
  "administrador_condominio",
  "projectista",
  "consultor_candidaturas",
  "outro",
] as const;
export type Perfil = (typeof PERFIS)[number];

export const ETIQUETAS_PERFIL: Record<Perfil, string> = {
  instalador: "Instalador (solar, bombas de calor, janelas, isolamento…)",
  perito_qualificado: "Perito qualificado do SCE",
  administrador_condominio: "Administração de condomínios",
  projectista: "Arquitectura, engenharia ou reabilitação",
  consultor_candidaturas: "Consultoria de candidaturas",
  outro: "Outra actividade",
};

export const DISTRITOS = [
  "aveiro",
  "beja",
  "braga",
  "braganca",
  "castelo_branco",
  "coimbra",
  "evora",
  "faro",
  "guarda",
  "leiria",
  "lisboa",
  "portalegre",
  "porto",
  "santarem",
  "setubal",
  "viana_do_castelo",
  "vila_real",
  "viseu",
  "acores",
  "madeira",
] as const;
export type Distrito = (typeof DISTRITOS)[number];

export const ETIQUETAS_DISTRITO: Record<Distrito, string> = {
  aveiro: "Aveiro",
  beja: "Beja",
  braga: "Braga",
  braganca: "Bragança",
  castelo_branco: "Castelo Branco",
  coimbra: "Coimbra",
  evora: "Évora",
  faro: "Faro",
  guarda: "Guarda",
  leiria: "Leiria",
  lisboa: "Lisboa",
  portalegre: "Portalegre",
  porto: "Porto",
  santarem: "Santarém",
  setubal: "Setúbal",
  viana_do_castelo: "Viana do Castelo",
  vila_real: "Vila Real",
  viseu: "Viseu",
  acores: "Região Autónoma dos Açores",
  madeira: "Região Autónoma da Madeira",
};

export const INTERESSES = [
  "alertas_medida_regiao",
  "prazos_e_dotacao",
  "por_confirmar",
  "resumo_para_clientes",
  "varios_clientes",
  "exportacao_api",
] as const;
export type Interesse = (typeof INTERESSES)[number];

export const ETIQUETAS_INTERESSE: Record<Interesse, string> = {
  alertas_medida_regiao:
    "Saber quando abre um apoio para o que vendo, na zona onde trabalho",
  prazos_e_dotacao: "Lembretes de prazo e aviso quando a dotação se esgota",
  por_confirmar:
    "Ver também os avisos com elegibilidade por confirmar, para avaliar eu mesmo",
  resumo_para_clientes: "Um resumo pronto a enviar aos meus clientes",
  varios_clientes: "Acompanhar apoios para vários clientes ou edifícios",
  exportacao_api: "Exportar os dados ou recebê-los por API",
};

export const DISPOSICOES_PAGAR = [
  "nada",
  "ate_20",
  "de_20_a_50",
  "de_50_a_100",
  "mais_de_100",
] as const;
export type DisposicaoPagar = (typeof DISPOSICOES_PAGAR)[number];

export const ETIQUETAS_DISPOSICAO: Record<DisposicaoPagar, string> = {
  nada: "Só usaria uma versão gratuita",
  ate_20: "Até 20 € por mês",
  de_20_a_50: "20 € a 50 € por mês",
  de_50_a_100: "50 € a 100 € por mês",
  mais_de_100: "Mais de 100 € por mês, se me trouxer clientes",
};

export const VOLUMES_CLIENTES = ["ate_20", "de_20_a_100", "mais_de_100"] as const;
export type VolumeClientes = (typeof VOLUMES_CLIENTES)[number];

export const ETIQUETAS_VOLUME: Record<VolumeClientes, string> = {
  ate_20: "Até 20",
  de_20_a_100: "20 a 100",
  mais_de_100: "Mais de 100",
};

export const COMENTARIO_MAX = 1000;

/** What the action sends to the RPC, already checked against the lists above. */
export interface InteresseValido {
  readonly email: string;
  readonly perfil: Perfil;
  readonly distritos: readonly Distrito[];
  readonly interesses: readonly Interesse[];
  readonly disposicaoPagar: DisposicaoPagar;
  readonly volumeClientes: VolumeClientes | null;
  readonly aceitaConversa: boolean;
  readonly comentario: string | null;
}

export type ResultadoValidacao =
  | { readonly ok: true; readonly valor: InteresseValido }
  | { readonly ok: false; readonly erro: string };

/** The subset of `FormData` this reads. Narrow so tests need no DOM. */
export interface LeitorFormulario {
  get(nome: string): FormDataEntryValue | null;
  getAll(nome: string): FormDataEntryValue[];
}

function de<T extends string>(lista: readonly T[], valor: unknown): T | null {
  return typeof valor === "string" && (lista as readonly string[]).includes(valor)
    ? (valor as T)
    : null;
}

function todosDe<T extends string>(lista: readonly T[], valores: unknown[]): T[] {
  // Deduplicated: a doubled checkbox would otherwise count the same district twice
  // in the tallies the plan document is waiting for.
  return [...new Set(valores.map((v) => de(lista, v)).filter((v): v is T => v !== null))];
}

export function validarInteresse(dados: LeitorFormulario): ResultadoValidacao {
  const email = String(dados.get("email") ?? "").trim().toLowerCase();
  // The same loose pattern as the sign-in form, and the same one the SQL function
  // checks. Anything stricter only turns away addresses that work.
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
    return { ok: false, erro: "Escreva um endereço de email válido." };
  }

  const perfil = de(PERFIS, dados.get("perfil"));
  if (perfil === null) {
    return { ok: false, erro: "Diga-nos qual é a sua actividade." };
  }

  const disposicaoPagar = de(DISPOSICOES_PAGAR, dados.get("disposicao_pagar"));
  if (disposicaoPagar === null) {
    return {
      ok: false,
      erro: "Escolha uma das opções sobre quanto pagaria — «só gratuito» também conta.",
    };
  }

  const comentarioBruto = String(dados.get("comentario") ?? "").trim();
  if (comentarioBruto.length > COMENTARIO_MAX) {
    return {
      ok: false,
      erro: `O comentário tem mais de ${COMENTARIO_MAX} caracteres.`,
    };
  }

  if (dados.get("consentimento") !== "sim") {
    return {
      ok: false,
      erro: "Para guardarmos a sua inscrição é necessário aceitar a política de privacidade.",
    };
  }

  return {
    ok: true,
    valor: {
      email,
      perfil,
      distritos: todosDe(DISTRITOS, dados.getAll("distrito")),
      interesses: todosDe(INTERESSES, dados.getAll("interesse")),
      disposicaoPagar,
      volumeClientes: de(VOLUMES_CLIENTES, dados.get("volume_clientes")),
      aceitaConversa: dados.get("aceita_conversa") === "sim",
      comentario: comentarioBruto === "" ? null : comentarioBruto,
    },
  };
}
