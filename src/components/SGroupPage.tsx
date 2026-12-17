import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/components/admin/comum";
import { evento } from "@/config/evento";
import { digitosDoTelefone, formatarTelefone } from "@/lib/telefone";
import sgroupPng from "@/assets/logos/sgroup.png";
import sgroupWebp from "@/assets/logos/sgroup.webp";
import solysPng from "@/assets/logos/solys.png";
import solysWebp from "@/assets/logos/solys.webp";

/**
 * Inscrição própria de cada empresa, só o formulário, sem vídeo: a SGroup na
 * raiz do site (e em #/sgroup) e a Solys em #/solys. As regras de cargo e de
 * acompanhante também são conferidas no banco (sgroup_inscrever e
 * solys_inscrever).
 */
const EMPRESAS = {
  sgroup: {
    nome: "SGroup Nacional",
    png: sgroupPng,
    webp: sgroupWebp,
    rpc: "sgroup_inscrever",
    cargos: ["Administrativo", "Consultor", "Coordenador", "Gerente", "Diretor"],
  },
  solys: {
    nome: "Solys Gestão Administrativa",
    png: solysPng,
    webp: solysWebp,
    rpc: "solys_inscrever",
    cargos: [
      "Administrativo",
      "Influenciador",
      "Jurídico",
      "Coordenador",
      "Gerente",
      "Diretor",
      "Parceiros",
      "Convidados",
    ],
  },
};
export type EmpresaDoLink = keyof typeof EMPRESAS;

/** Só estes cargos podem levar acompanhante. */
const PODE_ACOMPANHANTE = ["Coordenador", "Gerente", "Diretor"];

const rotulo = "block text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground/70";
const campo =
  "mt-2.5 w-full border-0 border-b bg-transparent px-0 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-gold-deep";
const opcao = (ativa: boolean) =>
  `flex min-h-12 cursor-pointer items-center justify-center border px-3 py-2.5 text-center text-sm transition-colors ${
    ativa
      ? "border-foreground bg-foreground text-background"
      : "border-border text-foreground hover:border-foreground/50"
  }`;

type Erros = Partial<
  Record<"nome" | "telefone" | "email" | "cargo" | "acompanhante" | "form", string>
>;

export function SGroupPage({ empresa = "sgroup" }: { empresa?: EmpresaDoLink }) {
  const { nome: nomeEmpresa, png, webp, rpc, cargos } = EMPRESAS[empresa];
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [cargo, setCargo] = useState("");
  const [leva, setLeva] = useState(false);
  const [acompanhante, setAcompanhante] = useState("");
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ id: string; qr: string } | null>(null);

  const podeLevar = cargo !== "" && PODE_ACOMPANHANTE.includes(cargo);
  const comAcompanhante = podeLevar && leva;

  function conferir(): Erros {
    const e: Erros = {};
    if (nome.trim().length < 3) e.nome = "Informe seu nome completo";
    const digitos = digitosDoTelefone(telefone).length;
    if (digitos < 10 || digitos > 11) e.telefone = "Informe um telefone com DDD";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) e.email = "Informe um e-mail válido";
    if (!cargo) e.cargo = "Selecione o seu cargo";
    if (comAcompanhante && acompanhante.trim().length < 3)
      e.acompanhante = "Informe o nome completo do acompanhante";
    return e;
  }

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    if (enviando) return;
    const problemas = conferir();
    setErros(problemas);
    const primeiro = (["nome", "telefone", "email", "cargo", "acompanhante"] as const).find(
      (c) => problemas[c],
    );
    if (primeiro) {
      document
        .querySelector<HTMLElement>(
          primeiro === "cargo" ? 'input[name="cargo"]' : `#sg-${primeiro}`,
        )
        ?.focus();
      return;
    }
    setEnviando(true);
    const id = crypto.randomUUID();
    const { error } = await db.rpc(rpc, {
      p_id: id,
      p_nome: nome.trim(),
      p_telefone: telefone.trim(),
      p_email: email.trim(),
      p_cargo: cargo,
      p_acompanhante: comAcompanhante ? acompanhante.trim() : null,
    });
    if (error) {
      setEnviando(false);
      setErros({
        form:
          error.code === "23505"
            ? "Este e-mail já foi usado em uma inscrição."
            : error.code === "P0001"
              ? "As inscrições estão encerradas."
              : "Não foi possível registrar sua inscrição agora. Tente novamente.",
      });
      return;
    }
    // O convite com QR code também vai por e-mail; se falhar, o robô diário reenvia
    supabase.functions.invoke("enviar-convite", { body: { id } }).catch(() => {});
    let qr: string;
    try {
      const { default: QRCode } = await import("qrcode");
      qr = await QRCode.toDataURL(`CONFRA2026:${id}`, { width: 480, margin: 2 });
    } catch {
      qr = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&margin=10&data=${encodeURIComponent(`CONFRA2026:${id}`)}`;
    }
    setEnviando(false);
    setFeito({ id, qr });
    window.scrollTo({ top: 0 });
  }

  const erro = (c: keyof Erros) =>
    erros[c] ? (
      <p role="alert" className="mt-2 text-sm text-destructive">
        {erros[c]}
      </p>
    ) : null;
  const borda = (c: keyof Erros) => (erros[c] ? "border-b-destructive/70" : "border-b-border");

  return (
    <main className="min-h-screen bg-background px-6 pb-16 text-foreground sm:px-10">
      <div className="mx-auto w-full max-w-xl">
        <header className="border-b border-border py-6 text-center">
          <picture>
            <source srcSet={webp} type="image/webp" />
            <img src={png} alt={nomeEmpresa} className="mx-auto h-16 object-contain" />
          </picture>
          <h1 className="mt-6 font-display text-[clamp(2rem,8vw,3.2rem)] font-normal uppercase leading-[1] tracking-[0.01em]">
            Confraternização <span className="italic text-gold-texto">2026</span>
          </h1>
          <p className="mt-4 text-[11px] uppercase leading-[2] tracking-[0.2em] text-muted-foreground">
            <span className="block">
              {evento.dataExtenso} · {evento.horario}
            </span>
            <span className="block">{evento.bairro}</span>
          </p>
        </header>

        {feito ? (
          <section className="pt-10 text-center" aria-live="polite">
            <p className="text-[10px] font-medium uppercase tracking-[0.36em] text-gold-texto">
              Presença confirmada
            </p>
            <h2 className="mt-3 font-display text-3xl font-normal uppercase">Te esperamos lá!</h2>
            <img
              src={feito.qr}
              alt="QR code do convite"
              className="mx-auto mt-8 w-56 border border-border bg-white p-2"
            />
            <p className="mt-5 text-base font-semibold uppercase">{nome.trim()}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {cargo === "Parceiros" || cargo === "Convidados"
                ? cargo
                : `${nomeEmpresa} · ${cargo}`}
            </p>
            {comAcompanhante && (
              <p className="mt-1 text-sm text-muted-foreground">
                Acompanhante:{" "}
                <span className="uppercase text-foreground">{acompanhante.trim()}</span>
              </p>
            )}
            <p className="mx-auto mt-6 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Apresente este QR code na entrada. Guarde uma captura da tela — o convite também foi
              enviado para {email.trim()}.
            </p>
            <a
              href={feito.qr}
              download="convite-confraternizacao-2026.png"
              className="mt-7 inline-flex min-h-12 items-center justify-center bg-foreground px-7 text-[12px] font-semibold uppercase tracking-[0.18em] text-background"
            >
              Baixar QR code
            </a>
          </section>
        ) : (
          <form onSubmit={enviar} noValidate className="space-y-8 pt-10">
            <div className="text-center">
              <p className="text-[10px] font-medium uppercase tracking-[0.36em] text-gold-texto">
                {nomeEmpresa}
              </p>
              <h2 className="mt-3 font-display text-3xl font-normal uppercase">
                Confirme sua presença
              </h2>
            </div>

            <div>
              <label htmlFor="sg-nome" className={rotulo}>
                Nome completo
              </label>
              <input
                id="sg-nome"
                className={`${campo} ${borda("nome")}`}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                maxLength={120}
                autoComplete="name"
              />
              {erro("nome")}
            </div>

            <div>
              <label htmlFor="sg-telefone" className={rotulo}>
                Telefone ou WhatsApp
              </label>
              <input
                id="sg-telefone"
                className={`${campo} ${borda("telefone")}`}
                inputMode="tel"
                placeholder="(85) 99999-8888"
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
                autoComplete="tel"
              />
              {erro("telefone")}
            </div>

            <div>
              <label htmlFor="sg-email" className={rotulo}>
                E-mail
              </label>
              <input
                id="sg-email"
                type="email"
                className={`${campo} ${borda("email")}`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={255}
                autoComplete="email"
              />
              {erro("email")}
            </div>

            <fieldset>
              <legend className={rotulo}>Qual é o seu cargo</legend>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {cargos.map((c) => (
                  <label key={c} className={opcao(cargo === c)}>
                    <input
                      type="radio"
                      name="cargo"
                      value={c}
                      checked={cargo === c}
                      onChange={() => {
                        setCargo(c);
                        setErros(({ cargo: _c, acompanhante: _a, ...resto }) => resto);
                      }}
                      className="sr-only"
                    />
                    {c}
                  </label>
                ))}
              </div>
              {erro("cargo")}
            </fieldset>

            {podeLevar && (
              <fieldset>
                <legend className={rotulo}>Vai levar acompanhante?</legend>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {[
                    { valor: false, texto: "Não" },
                    { valor: true, texto: "Sim" },
                  ].map((o) => (
                    <label key={o.texto} className={opcao(leva === o.valor)}>
                      <input
                        type="radio"
                        name="leva"
                        checked={leva === o.valor}
                        onChange={() => setLeva(o.valor)}
                        className="sr-only"
                      />
                      {o.texto}
                    </label>
                  ))}
                </div>
                {leva && (
                  <div className="mt-7">
                    <label htmlFor="sg-acompanhante" className={rotulo}>
                      Nome completo do acompanhante
                    </label>
                    <input
                      id="sg-acompanhante"
                      className={`${campo} ${borda("acompanhante")}`}
                      value={acompanhante}
                      onChange={(e) => setAcompanhante(e.target.value)}
                      maxLength={120}
                    />
                    {erro("acompanhante")}
                  </div>
                )}
              </fieldset>
            )}

            {erro("form")}

            <button
              type="submit"
              disabled={enviando}
              className="flex min-h-14 w-full items-center justify-center bg-foreground px-7 text-[12px] font-semibold uppercase tracking-[0.2em] text-background transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {enviando ? "Enviando…" : "Confirmar presença"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
