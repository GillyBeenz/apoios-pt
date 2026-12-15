import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COMENTARIO_MAX,
  DISPOSICOES_PAGAR,
  DISTRITOS,
  ETIQUETAS_DISPOSICAO,
  ETIQUETAS_DISTRITO,
  ETIQUETAS_INTERESSE,
  ETIQUETAS_PERFIL,
  ETIQUETAS_VOLUME,
  INTERESSES,
  PERFIS,
  VOLUMES_CLIENTES,
  validarInteresse,
  type LeitorFormulario,
} from "./opcoes.ts";

function formulario(campos: Record<string, string | string[]>): LeitorFormulario {
  return {
    get: (n) => {
      const v = campos[n];
      return v === undefined ? null : Array.isArray(v) ? (v[0] ?? null) : v;
    },
    getAll: (n) => {
      const v = campos[n];
      return v === undefined ? [] : Array.isArray(v) ? v : [v];
    },
  };
}

const MINIMO = {
  email: "Ana@Exemplo.pt",
  perfil: "instalador",
  disposicao_pagar: "de_20_a_50",
  consentimento: "sim",
};

describe("validarInteresse", () => {
  it("aceita o mínimo e normaliza o email", () => {
    const r = validarInteresse(formulario(MINIMO));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.email).toBe("ana@exemplo.pt");
    expect(r.valor.distritos).toEqual([]);
    expect(r.valor.volumeClientes).toBeNull();
    expect(r.valor.aceitaConversa).toBe(false);
    expect(r.valor.comentario).toBeNull();
  });

  /** Sem consentimento não se guarda nada, por mais completo que esteja o resto. */
  it("recusa sem consentimento", () => {
    const { consentimento: _, ...semConsentimento } = MINIMO;
    const r = validarInteresse(formulario(semConsentimento));
    expect(r.ok).toBe(false);
  });

  it("recusa um perfil fora da lista em vez de o gravar como «outro»", () => {
    expect(validarInteresse(formulario({ ...MINIMO, perfil: "canalizador" })).ok).toBe(
      false,
    );
  });

  it("exige uma resposta sobre quanto pagaria", () => {
    const { disposicao_pagar: _, ...semResposta } = MINIMO;
    expect(validarInteresse(formulario(semResposta)).ok).toBe(false);
  });

  it("deita fora distritos e interesses desconhecidos e repetidos", () => {
    const r = validarInteresse(
      formulario({
        ...MINIMO,
        distrito: ["porto", "porto", "atlantida", "faro"],
        interesse: ["por_confirmar", "bitcoin"],
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.distritos).toEqual(["porto", "faro"]);
    expect(r.valor.interesses).toEqual(["por_confirmar"]);
  });

  it("recusa um comentário acima do limite que a tabela também impõe", () => {
    const r = validarInteresse(
      formulario({ ...MINIMO, comentario: "a".repeat(COMENTARIO_MAX + 1) }),
    );
    expect(r.ok).toBe(false);
  });
});

describe("as listas do site e as da migração 0021", () => {
  const sql = readFileSync(
    fileURLToPath(
      new URL(
        "../../../../supabase/migrations/0021_interessados_profissionais.sql",
        import.meta.url,
      ),
    ),
    "utf8",
  );

  /**
   * The values in the `check` that follows `coluna` in the create table. Read from
   * the SQL itself, so a value added on one side only fails here instead of
   * failing every signup that carries it in production.
   */
  function listaDaColuna(coluna: string): string[] {
    const m = new RegExp(
      `\\n\\s*${coluna}\\s[^\\n]*\\n\\s*check \\(${coluna} (?:in \\(|<@ array\\[)([^\\])]*)`,
    ).exec(sql);
    if (m === null) throw new Error(`check de ${coluna} não encontrado na 0021`);
    return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!).sort();
  }

  it.each([
    ["perfil", PERFIS],
    ["distritos", DISTRITOS],
    ["interesses", INTERESSES],
    ["disposicao_pagar", DISPOSICOES_PAGAR],
    ["volume_clientes", VOLUMES_CLIENTES],
  ] as const)("%s coincide", (coluna, lista) => {
    expect(listaDaColuna(coluna)).toEqual([...lista].sort());
  });

  it("o limite do comentário é o mesmo", () => {
    expect(sql).toContain(`char_length(comentario) <= ${COMENTARIO_MAX}`);
  });

  it("todas as opções têm etiqueta", () => {
    for (const [lista, etiquetas] of [
      [PERFIS, ETIQUETAS_PERFIL],
      [DISTRITOS, ETIQUETAS_DISTRITO],
      [INTERESSES, ETIQUETAS_INTERESSE],
      [DISPOSICOES_PAGAR, ETIQUETAS_DISPOSICAO],
      [VOLUMES_CLIENTES, ETIQUETAS_VOLUME],
    ] as const) {
      expect(Object.keys(etiquetas).sort()).toEqual([...lista].sort());
    }
  });
});
