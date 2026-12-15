# Plano para profissionais — desenho e critério de decisão

**Escrito a 14 de dezembro de 2026.** Isto ainda não é um produto, é uma hipótese
com uma forma de a testar. A página `/profissionais` recolhe interessados; este
documento diz o que se constrói se a resposta for sim, o que se faz se for não, e
— a parte mais importante — **qual é o número que decide**.

---

## 1. Para quem, e porque não para quem parecia óbvio

A primeira ideia foi vender aos contabilistas. Não encaixa: o catálogo é de
**melhorias na habitação** (`TAXONOMIA_MEDIDAS`: solar, bomba de calor, janelas,
isolamento…), e quem paga a um contabilista é uma empresa à procura de apoios ao
investimento, com CAE, dimensão e regras de auxílios de Estado — nada que o modelo
de dados tenha, ou deva ter só por isso.

As pessoas certas são as que **vendem ao mesmo proprietário que o Appoios já
serve**, e para quem um apoio aberto é uma venda:

| Perfil | Porque lhe vale dinheiro | O que o modelo já tem para ele |
|---|---|---|
| **Instalador** (solar, bombas de calor, janelas, isolamento) | Um aviso aberto na sua zona é argumento de venda; um aviso esgotado é um orçamento que cai. | `medidas`, `ambito`/`municipios`, eventos de abertura, prazo e dotação esgotada |
| **Perito qualificado do SCE** | O certificado energético aparece como medida elegível ou como requisito; cada aviso destes gera trabalho. | `certificado_energetico`, `auditoria_energetica` na taxonomia |
| **Administração de condomínios** | Gere dezenas de prédios e é quem tem de propor obras à assembleia. | `condominio` já é um `TipoBeneficiario` |
| **Projectista / reabilitação** | Projecto e candidatura andam juntos. | `reabilitacao_integral`, `remocao_amianto` |
| **Consultor de candidaturas** | É literalmente o negócio dele; é também o concorrente mais provável. | tudo, e por isso o mais exigente |

O formulário pergunta o perfil para se saber qual destes responde. Se forem os
consultores a dominar a lista, o produto é outro (dados/API, não alertas) — e
isso também é uma resposta.

---

## 2. O que existe e o que falta

**Existe, e é o difícil:** a ingestão diária, a extracção com citação verificada,
a identidade entre fontes, os eventos (`abriu`, prazo a aproximar-se, dotação
esgotada), o emparelhamento por medida e o envio por email com cancelamento. É o
motor inteiro.

**Falta, e é o que um profissional precisa a mais:**

1. **Vários alvos por conta.** Um proprietário segue a sua casa. Um instalador
   segue «bombas de calor + solar em Braga, Porto e Viana»; um administrador de
   condomínios segue quarenta prédios. Hoje `profiles` + `subscriptions` é uma
   pessoa, um conjunto de medidas.
2. **Filtro por zona no alerta.** `PerfilUtilizador` tem `concelho` e `distrito`,
   mas o que o emparelhamento faz com eles para um profissional com várias zonas
   não existe.
3. **Uma decisão sobre o «por confirmar»** — ver a secção 3.
4. **Um resumo para reencaminhar ao cliente**, com o aviso oficial sempre
   ligado e sem nada que pareça garantia de elegibilidade.
5. **Faturação.** Hoje não há nada, e o responsável identificado em
   `/privacidade` é uma pessoa singular — ver a secção 6.

---

## 3. A decisão que não é técnica: o portão

**É a única coisa neste documento que precisa de uma decisão tua antes de
qualquer código.**

O sistema tem duas permissões: `publicado` (aparece no catálogo) e `alertavel`
(pode gerar email), e a segunda é estritamente mais forte. `desconhecido` em
`admite_particulares` bloqueia o email. Isto existe porque um proprietário que
recebe um alerta errado pode gastar dez mil euros num apoio a que nunca teve
direito.

O problema comercial: no instantâneo de 16/09/2026 de `como-funciona.html`, o
catálogo tinha **436 publicados e 6 alertáveis**. Um plano pago construído só
sobre os alertáveis vende muito pouco.

Um profissional não é um proprietário. Um instalador sabe ler um aviso, e o
«por confirmar» é exactamente o trabalho que ele faz pelo cliente. Daí as duas
hipóteses:

- **A. O mesmo portão para todos.** Honesto e sem risco novo. O plano vale pelo
  número de alertáveis, que hoje é pequeno, e cresce à medida que a extracção
  melhora (ver os 127 avisos multi-versão em `estado-actual.md`, que estão no
  catálogo e não alertam por lhes faltarem as medidas).
- **B. Um alerta à parte, «por confirmar», só para profissionais.** Um tipo de
  evento distinto, que o profissional tem de **ligar expressamente**, e que diz
  «por confirmar» no assunto e no corpo. Nunca entra num email de proprietário.
  Nunca se estende a `admite_particulares = nao`. O portão de `alertavel` fica
  exactamente como está; o que muda é que passa a haver um segundo destinatário
  com um contrato diferente.

**Recomendo a B, com estas quatro condições**, porque respeita o «em dúvida, não
passa» onde ele protege alguém — o proprietário que não sabe ler um regulamento —
e não o aplica a quem foi contratado precisamente para ler o regulamento. A opção
existe no formulário (`por_confirmar`) para medir se alguém a quer de facto,
antes de se decidir.

Se for escolhida, a página `como-funciona.html` tem de ganhar esse segundo
destinatário na terceira figura: é a distinção mais importante que ela explica.

---

## 4. Planos e preços — hipóteses, não decisões

O formulário pergunta quanto a pessoa pagaria em faixas de preço, e são essas as
faixas que se testam. Nenhum preço aparece na página até haver resposta.

| | Para quem | O que inclui | Faixa a testar |
|---|---|---|---|
| **Grátis** | Proprietários | O que existe hoje | 0 € |
| **Profissional** | Instalador, perito | Medidas × distritos, prazos e dotação, «por confirmar» opcional | 20–50 €/mês |
| **Carteira** | Administração de condomínios, projectistas | Vários edifícios ou clientes, resumo para reencaminhar, exportação | 50–100 €/mês |
| **Dados** | Consultores | Exportação ou API | só se a procura aparecer |

---

## 5. O critério: quando se constrói, e quando se desiste

**Antes de construir o plano**, durante os primeiros **60 dias** depois de a página
estar no ar e divulgada:

| Sinal | Limiar para avançar |
|---|---|
| Inscritos | ≥ 30 |
| Desses, com disposição ≥ «20 € a 50 €» | ≥ 10 |
| Conversas feitas (`aceita_conversa`) | ≥ 5 |
| **Pessoas que pagam um piloto adiantado** | **≥ 3** |

A última linha é a única que conta a sério. Dizer «pagava» num formulário não
custa nada; transferir 30 € por um mês de piloto custa. **Se ao fim de 60 dias
não houver três, não se constrói** — e o produto gratuito continua como está, sem
perda nenhuma.

O piloto não precisa de código novo: um email semanal por cliente, gerado por uma
consulta ao catálogo, revisto por uma pessoa e enviado à mão. Cinco clientes
cabem numa hora por semana. Só depois de haver clientes a pagar por isso feito à
mão é que vale a pena automatizar.

### Como ler as inscrições

No editor de SQL da Supabase (a tabela está fechada à API de propósito):

```sql
-- Quem respondeu, e quanto pagaria
select perfil, disposicao_pagar, count(*),
       count(*) filter (where aceita_conversa) as aceitam_conversa
from interessados_profissionais
group by 1, 2 order by 1, 2;

-- O que pedem, contado por opção
select unnest(interesses) as interesse, count(*)
from interessados_profissionais group by 1 order by 2 desc;

-- A lista para contactar
select email, perfil, distritos, disposicao_pagar, comentario
from interessados_profissionais
where aceita_conversa
order by registado_em;
```

---

## 6. O que tem de estar resolvido antes do primeiro euro

- **Actividade aberta nas Finanças.** Para passar fatura-recibo como pessoa
  singular. O regime de isenção de IVA do art. 53.º do CIVA aplica-se até ao
  limite de volume de negócios em vigor — **confirmar com um contabilista**, não
  com este documento.
- **Termos.** `/termos` não diz hoje nada sobre pagamento: são quatro parágrafos
  sobre informação prestada tal como está. Um plano pago precisa de condições de
  pagamento e de cancelamento, e — sobretudo — de dizer por escrito que um alerta
  não é parecer de elegibilidade. A cláusula de responsabilidade que lá está foi
  escrita a pensar num consumidor; com um profissional a pagar, merece ser revista
  por quem perceba de contratos.
- **Privacidade.** Os dados de faturação (NIF, morada) são uma categoria nova a
  acrescentar à política, como foi feito agora para a lista de espera.

---

## 7. Como divulgar a página sem fazer spam

- **Contacto um a um**, não envio em massa. A Lei 41/2004 exige consentimento
  prévio para comunicações comerciais electrónicas não solicitadas a pessoas
  singulares, e muitos instaladores e peritos trabalham em nome individual. Uma
  lista pública — como a de peritos qualificados — serve para encontrar pessoas,
  **não** para lhes enviar um email de campanha.
- **Associações do sector e grupos profissionais** (solar, climatização,
  administração de condomínios): uma publicação, ou uma conversa com quem as
  dirige, alcança mais gente do que cem emails frios e não tem o problema acima.
- **Os próprios proprietários.** Quem já usa o Appoios contrata instaladores; um
  rodapé «é profissional?» já está no site.

---

## 8. Riscos que vale a pena ter escritos

- **Responsabilidade.** Um profissional que perde uma venda por um alerta errado
  vai culpar o alerta. O texto do email e os termos têm de dizer, sem letra
  pequena, que o aviso oficial prevalece — como o site já diz.
- **Dependência da extracção.** O valor do plano é proporcional à cobertura do
  catálogo. Os fios em `estado-actual.md` (avisos multi-versão, artigos com vários
  avisos) deixam de ser só qualidade e passam a ser receita.
- **Concorrência dos consultores.** Para um consultor, o plano é uma ferramenta
  ou um concorrente. Se a lista mostrar muitos, vale a pena perguntar-lhes qual
  das duas.
