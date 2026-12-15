"use server";

import { criarClienteServidor } from "@/lib/supabase/servidor.ts";
import { VERSAO_CONSENTIMENTO, type EstadoFormulario } from "@/lib/conta/tipos.ts";
import { validarInteresse } from "./opcoes.ts";

/** Add (or update) one entry on the professionals' waiting list. */
export async function registarInteresse(
  _anterior: EstadoFormulario,
  dados: FormData,
): Promise<EstadoFormulario> {
  const validado = validarInteresse(dados);
  if (!validado.ok) return { erro: validado.erro };
  const v = validado.valor;

  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("registar_interesse_profissional", {
    p_email: v.email,
    p_perfil: v.perfil,
    p_distritos: v.distritos,
    p_interesses: v.interesses,
    p_disposicao_pagar: v.disposicaoPagar,
    p_volume_clientes: v.volumeClientes,
    p_aceita_conversa: v.aceitaConversa,
    p_comentario: v.comentario,
    p_consentimento_versao: VERSAO_CONSENTIMENTO,
  });

  if (error) {
    // Logged, not shown: the message would name constraints and columns, and the
    // person filling the form can do nothing with them.
    console.error("[profissionais] registar_interesse_profissional:", error.message);
    return { erro: "Não foi possível guardar a inscrição. Tente novamente daqui a pouco." };
  }

  return { guardado: true };
}
