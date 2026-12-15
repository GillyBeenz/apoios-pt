-- ---------------------------------------------------------------------------
-- Lista de interessados no plano para profissionais
--
-- Antes de construir um plano pago para instaladores, peritos qualificados e
-- administradores de condomínio, é preciso saber se alguém o quer e quanto
-- pagaria. Esta tabela guarda só isso: quem se inscreveu em `/profissionais`, o
-- que disse que lhe interessa, e se aceita uma conversa. O desenho do plano e o
-- critério para decidir se se constrói estão em `docs/plano-profissionais.md`.
--
-- Não tem nada a ver com `profiles`. Um interessado não tem conta, não recebe
-- alertas e não passa pelo portão de `alertavel`: é uma linha numa lista de
-- espera, e mais nada.
-- ---------------------------------------------------------------------------

create table interessados_profissionais (
  -- Em minúsculas, escrito só pela função abaixo. É a chave porque uma pessoa que
  -- volta ao formulário está a corrigir o que disse, não a inscrever-se outra vez,
  -- e duas linhas da mesma pessoa contariam o mesmo interesse duas vezes.
  email                text primary key
                       check (email = lower(email) and char_length(email) <= 254),
  perfil               text not null
                       check (perfil in (
                         'instalador', 'perito_qualificado', 'administrador_condominio',
                         'projectista', 'consultor_candidaturas', 'outro'
                       )),
  distritos            text[] not null default '{}'
                       check (distritos <@ array[
                         'aveiro', 'beja', 'braga', 'braganca', 'castelo_branco',
                         'coimbra', 'evora', 'faro', 'guarda', 'leiria', 'lisboa',
                         'portalegre', 'porto', 'santarem', 'setubal',
                         'viana_do_castelo', 'vila_real', 'viseu', 'acores', 'madeira'
                       ]::text[]),
  interesses           text[] not null default '{}'
                       check (interesses <@ array[
                         'alertas_medida_regiao', 'prazos_e_dotacao', 'por_confirmar',
                         'resumo_para_clientes', 'varios_clientes', 'exportacao_api'
                       ]::text[]),
  disposicao_pagar     text not null
                       check (disposicao_pagar in (
                         'nada', 'ate_20', 'de_20_a_50', 'de_50_a_100', 'mais_de_100'
                       )),
  volume_clientes      text
                       check (volume_clientes in ('ate_20', 'de_20_a_100', 'mais_de_100')),
  -- O sinal mais forte da tabela inteira: dizer «pagava» não custa nada, aceitar
  -- meia hora de conversa custa.
  aceita_conversa      boolean not null default false,
  comentario           text check (char_length(comentario) <= 1000),
  consentimento_versao text not null,
  registado_em         timestamptz not null default now(),
  actualizado_em       timestamptz not null default now()
);

alter table interessados_profissionais enable row level security;

-- Explícito, e não só pela ausência de políticas: verificado em produção a
-- 15/12/2026, a Supabase ainda concedia SELECT, INSERT e o resto a `anon` e
-- `authenticated` nesta tabela ao criá-la. O RLS sem políticas já as anulava,
-- mas basta alguém acrescentar uma política para outra coisa e a tabela fica
-- aberta. Assim são precisos dois enganos, não um.
revoke all on table interessados_profissionais from anon, authenticated;

-- Sem políticas e sem concessões à tabela: negada a `anon` e a `authenticated`,
-- como as tabelas operacionais. Escreve-se só pela função abaixo e lê-se só a
-- partir do painel da Supabase. Se o site pudesse ler esta tabela, a chave
-- anónima — que vai no browser por desenho — chegava para a descarregar inteira.

-- ---------------------------------------------------------------------------
-- A única via de escrita
--
-- SECURITY DEFINER e com upsert, em vez de um `grant insert` com política, por
-- dois motivos:
--   • Um insert simples falharia com chave duplicada para quem já está inscrito,
--     e essa diferença na resposta transformava o formulário num oráculo de
--     «este email está na lista?».
--   • As listas fechadas ficam verificadas aqui também, não só no site, porque a
--     chave anónima chama esta função sem passar pelo site.
--
-- Não há confirmação por email, e é uma escolha: quem inscreve o endereço de
-- outra pessoa consegue, no máximo, que ela receba um contacto nosso a perguntar
-- se quer falar. Para uma lista de espera, um passo de dupla confirmação custaria
-- mais inscrições verdadeiras do que as falsas que evita.
-- ---------------------------------------------------------------------------
create or replace function registar_interesse_profissional(
  p_email                text,
  p_perfil               text,
  p_distritos            text[],
  p_interesses           text[],
  p_disposicao_pagar     text,
  p_volume_clientes      text,
  p_aceita_conversa      boolean,
  p_comentario           text,
  p_consentimento_versao text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
begin
  -- O mesmo padrão largo do formulário de entrada. Os `check` da tabela tratam do
  -- resto: um valor fora das listas fechadas rebenta o insert, e é o que deve
  -- acontecer — não há nada de legítimo a guardar.
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email inválido' using errcode = '22023';
  end if;
  if coalesce(p_consentimento_versao, '') = '' then
    raise exception 'consentimento em falta' using errcode = '22023';
  end if;

  insert into interessados_profissionais as i (
    email, perfil, distritos, interesses, disposicao_pagar, volume_clientes,
    aceita_conversa, comentario, consentimento_versao
  )
  values (
    e, p_perfil, coalesce(p_distritos, '{}'), coalesce(p_interesses, '{}'),
    p_disposicao_pagar, p_volume_clientes, coalesce(p_aceita_conversa, false),
    nullif(btrim(coalesce(p_comentario, '')), ''), p_consentimento_versao
  )
  on conflict (email) do update set
    perfil               = excluded.perfil,
    distritos            = excluded.distritos,
    interesses           = excluded.interesses,
    disposicao_pagar     = excluded.disposicao_pagar,
    volume_clientes      = excluded.volume_clientes,
    aceita_conversa      = excluded.aceita_conversa,
    comentario           = excluded.comentario,
    consentimento_versao = excluded.consentimento_versao,
    actualizado_em       = now();
end;
$$;

revoke all on function registar_interesse_profissional(
  text, text, text[], text[], text, text, boolean, text, text
) from public;
grant execute on function registar_interesse_profissional(
  text, text, text[], text[], text, text, boolean, text, text
) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Prazo de conservação
--
-- A política de privacidade promete que uma inscrição não dura mais de doze meses
-- sem ser renovada. Uma promessa dessas só é verdade se alguma coisa a cumprir
-- sozinha; escrita e esquecida, ao fim de um ano era uma mentira na página legal.
-- Conta a partir de `actualizado_em`: quem volta ao formulário renova o
-- consentimento, e o prazo recomeça com ele.
-- ---------------------------------------------------------------------------
create or replace function apagar_interessados_expirados()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from interessados_profissionais
  where actualizado_em < now() - interval '12 months';
$$;

-- Os três, não só o PUBLIC: a Supabase concede EXECUTE a `anon` e `authenticated`
-- explicitamente nas funções novas (ver 0012). Aberta, qualquer pessoa com a
-- chave anónima podia apagar a lista — hoje só o que já expirou, mas bastava
-- alguém mudar o intervalo para isso deixar de ser verdade.
revoke all on function apagar_interessados_expirados() from public, anon, authenticated;

select cron.schedule(
  'apagar-interessados-expirados',
  '40 3 * * *',
  $cron$select apagar_interessados_expirados()$cron$
);

comment on table interessados_profissionais is
  'Lista de espera do plano para profissionais. Escrita só por registar_interesse_profissional; apagada ao fim de 12 meses sem actualização.';
