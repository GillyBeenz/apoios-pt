import type { Metadata } from "next";
import { FormularioProfissionais } from "@/components/FormularioProfissionais.tsx";

export const metadata: Metadata = {
  title: "Para profissionais",
  description:
    "Para instaladores, peritos qualificados e administradores de condomínio: " +
    "saber quando abre financiamento para o que vende, na zona onde trabalha.",
};

/*
 * A waiting list, and it says so. Nothing on this page may describe the plan as
 * if it existed: no price, no feature list in the present tense, no customer
 * count. The point of the page is to measure demand, and a visitor who signs up
 * believing the thing is already built is a number that measures nothing — and a
 * person who was misled. See docs/plano-profissionais.md.
 */

const PROBLEMAS = [
  {
    titulo: "Os apoios abrem sem avisar",
    texto:
      "Fundo Ambiental, PT2030, PRR, avisos regionais — cada um no seu site, com " +
      "o seu calendário. Quem vende bombas de calor ou janelas costuma saber pelo " +
      "cliente, ou depois de fechar.",
  },
  {
    titulo: "E fecham antes do prazo",
    texto:
      "Quando a dotação se esgota, a janela acaba mais cedo. Um orçamento feito a " +
      "contar com um apoio esgotado é uma venda perdida e um cliente desconfiado.",
  },
  {
    titulo: "Nem todos servem ao seu cliente",
    texto:
      "Muitos avisos excluem particulares, ou só servem condomínios. Distinguir " +
      "um do outro obriga a ler o regulamento inteiro.",
  },
];

const JA_FAZ = [
  "Lê todos os dias as fontes públicas de financiamento ambiental e energético para habitação.",
  "Classifica cada aviso pelas medidas que apoia — solar, bomba de calor, janelas, isolamento e outras — e pela zona.",
  "Separa o que é certo do que está por confirmar, e liga sempre ao aviso oficial.",
];

export default function Profissionais() {
  return (
    <div className="space-y-14">
      <section className="relative overflow-hidden rounded-2xl border border-linha bg-superficie px-6 py-12 shadow-cartao sm:px-10 sm:py-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-marca-suave blur-3xl"
        />
        <div className="relative max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-marca">
            Para profissionais · em preparação
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl sm:leading-[1.15]">
            Saiba antes dos seus clientes quando abre apoio para o que vende
          </h1>
          <p className="mt-4 text-base leading-relaxed text-suave">
            Para instaladores, peritos qualificados, administradores de condomínio e
            quem projecta obras de reabilitação.{" "}
            <strong className="font-medium text-tinta">
              Este plano ainda não existe.
            </strong>{" "}
            Estamos a decidir se o construímos, e como — e preferimos perguntar a
            quem o usaria antes de escrever uma linha.
          </p>
          <a
            href="#inscricao"
            className="mt-7 inline-block rounded-lg bg-marca px-5 py-2.5 text-sm font-medium text-white shadow-cartao transition-colors hover:bg-marca-forte"
          >
            Dizer-nos o que precisa
          </a>
        </div>
      </section>

      <section>
        <ul className="grid gap-4 sm:grid-cols-3">
          {PROBLEMAS.map((p) => (
            <li
              key={p.titulo}
              className="rounded-xl border border-linha bg-superficie p-5 shadow-cartao"
            >
              <h2 className="font-semibold tracking-tight">{p.titulo}</h2>
              <p className="mt-2 text-sm leading-relaxed text-suave">{p.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">O que já existe</h2>
          <p className="text-sm leading-relaxed text-suave">
            O Appoios funciona hoje para proprietários. Por trás, o mesmo motor:
          </p>
          <ul className="space-y-3 text-sm leading-relaxed">
            {JA_FAZ.map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-marca" />
                {t}
              </li>
            ))}
          </ul>
          <p className="text-sm leading-relaxed text-suave">
            O que falta é a parte que serve a quem trabalha com muitos clientes. É
            isso que queremos ouvir de si.
          </p>
        </div>

        <div
          id="inscricao"
          className="scroll-mt-24 rounded-2xl border border-linha bg-superficie p-6 shadow-cartao sm:p-8"
        >
          <h2 className="text-xl font-semibold tracking-tight">Inscrição</h2>
          <p className="mt-1 mb-6 text-sm text-suave">
            Dois minutos. Sem compromisso e sem publicidade.
          </p>
          <FormularioProfissionais />
        </div>
      </section>
    </div>
  );
}
