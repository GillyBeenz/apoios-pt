"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { registarInteresse } from "@/lib/profissionais/accoes.ts";
import type { EstadoFormulario } from "@/lib/conta/tipos.ts";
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
} from "@/lib/profissionais/opcoes.ts";

function Botao() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-marca px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto sm:px-6"
    >
      {pending ? "A guardar…" : "Inscrever-me"}
    </button>
  );
}

const legenda = "text-sm font-medium";
const ajuda = "mt-1 text-sm text-suave";
const caixa = "size-4 shrink-0 accent-marca";

export function FormularioProfissionais() {
  const [estado, accao] = useActionState<EstadoFormulario, FormData>(
    registarInteresse,
    {},
  );

  if (estado.guardado === true) {
    return (
      <p
        role="status"
        className="rounded-xl border border-marca/25 bg-marca-suave px-4 py-3 text-sm leading-relaxed"
      >
        Está inscrito. Não lhe vamos enviar alertas nem publicidade: quando
        tivermos alguma coisa para mostrar — ou se aceitou conversar —
        escrevemos-lhe uma vez, por uma pessoa. Se quiser corrigir alguma
        resposta, volte a preencher com o mesmo email.
      </p>
    );
  }

  return (
    <form action={accao} className="space-y-7">
      <div>
        <label htmlFor="email" className={legenda}>
          Email profissional
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1.5 w-full rounded-lg border border-linha bg-superficie px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label htmlFor="perfil" className={legenda}>
          Qual é a sua actividade?
        </label>
        <select
          id="perfil"
          name="perfil"
          required
          defaultValue=""
          className="mt-1.5 w-full rounded-lg border border-linha bg-superficie px-3 py-2 text-sm"
        >
          <option value="" disabled>
            Escolha uma opção
          </option>
          {PERFIS.map((p) => (
            <option key={p} value={p}>
              {ETIQUETAS_PERFIL[p]}
            </option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className={legenda}>Onde trabalha?</legend>
        <p className={ajuda}>Pode escolher vários, ou nenhum se trabalha no país todo.</p>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          {DISTRITOS.map((d) => (
            <label key={d} className="flex items-center gap-2">
              <input type="checkbox" name="distrito" value={d} className={caixa} />
              {ETIQUETAS_DISTRITO[d]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={legenda}>O que lhe seria útil?</legend>
        <div className="mt-3 space-y-2 text-sm">
          {INTERESSES.map((i) => (
            <label key={i} className="flex gap-3">
              <input type="checkbox" name="interesse" value={i} className={`mt-0.5 ${caixa}`} />
              {ETIQUETAS_INTERESSE[i]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={legenda}>Quantos clientes ou obras tem por ano?</legend>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {VOLUMES_CLIENTES.map((v) => (
            <label key={v} className="flex items-center gap-2">
              <input type="radio" name="volume_clientes" value={v} className={caixa} />
              {ETIQUETAS_VOLUME[v]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className={legenda}>Quanto pagaria por isto?</legend>
        <p className={ajuda}>
          Ainda não há preço. A resposta honesta é a que nos ajuda — incluindo «nada».
        </p>
        <div className="mt-3 space-y-2 text-sm">
          {DISPOSICOES_PAGAR.map((d) => (
            <label key={d} className="flex items-center gap-3">
              <input
                type="radio"
                name="disposicao_pagar"
                value={d}
                required
                className={caixa}
              />
              {ETIQUETAS_DISPOSICAO[d]}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="comentario" className={legenda}>
          O que lhe falta hoje? <span className="font-normal text-suave">(opcional)</span>
        </label>
        <textarea
          id="comentario"
          name="comentario"
          rows={3}
          maxLength={COMENTARIO_MAX}
          placeholder="Por exemplo: descubro os apoios quando o cliente já os conhece, ou quando já fecharam."
          className="mt-1.5 w-full rounded-lg border border-linha bg-superficie px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-3 border-t border-linha pt-5">
        <label className="flex gap-3 text-sm">
          <input
            type="checkbox"
            name="aceita_conversa"
            value="sim"
            className={`mt-0.5 ${caixa}`}
          />
          <span>
            Aceito uma conversa de 20 minutos para dizer o que precisaria.
          </span>
        </label>

        <label className="flex gap-3 text-sm">
          <input
            type="checkbox"
            name="consentimento"
            value="sim"
            required
            className={`mt-0.5 ${caixa}`}
          />
          <span className="text-suave">
            Aceito a{" "}
            <Link href="/privacidade" className="underline underline-offset-4">
              política de privacidade
            </Link>{" "}
            e que guardem estas respostas até 12 meses para me contactarem sobre o
            plano para profissionais.
          </span>
        </label>
      </div>

      {estado.erro !== undefined && (
        <p role="alert" className="text-sm text-aviso-tinta">
          {estado.erro}
        </p>
      )}

      <Botao />
    </form>
  );
}
