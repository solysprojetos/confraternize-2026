import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, PartyPopper, RotateCcw, Trash2, X } from "lucide-react";
import {
  cartao,
  entrada,
  GRUPOS,
  NOME_GRUPO,
  SEM_SETOR,
  type Grupo,
  type Inscricao,
} from "@/components/admin/comum";

type Publico = "principal" | "reserva" | "todos";

/** Índice aleatório sem viés perceptível, com o gerador seguro do navegador. */
function indiceAleatorio(tamanho: number): number {
  const aleatorio = new Uint32Array(1);
  crypto.getRandomValues(aleatorio);
  return (aleatorio[0] ?? 0) % tamanho;
}

export function Sorteio({
  principal,
  reserva,
  setores,
}: {
  principal: Inscricao[];
  reserva: Inscricao[];
  setores: string[];
}) {
  const [publico, setPublico] = useState<Publico>("principal");
  const [empresa, setEmpresa] = useState<"todas" | Grupo>("todas");
  const [setor, setSetor] = useState("todos");
  const [semRepetir, setSemRepetir] = useState(true);
  const [ganhadores, setGanhadores] = useState<Inscricao[]>([]);
  const [sorteado, setSorteado] = useState<Inscricao | null>(null);
  /** Nome que passa na tela enquanto o sorteio "gira". */
  const [girando, setGirando] = useState<string | null>(null);
  const temporizador = useRef<number | null>(null);
  /** Tela exclusiva para espelhar no telão: só o palco, em tela cheia. */
  const [telao, setTelao] = useState(false);
  const palcoTelao = useRef<HTMLDivElement | null>(null);

  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearInterval(temporizador.current);
    },
    [],
  );

  const setorDe = (i: Inscricao) => (i.setor && setores.includes(i.setor) ? i.setor : SEM_SETOR);

  const base = useMemo(
    () =>
      publico === "principal"
        ? principal
        : publico === "reserva"
          ? reserva
          : [...principal, ...reserva],
    [principal, reserva, publico],
  );

  // Os filtros só oferecem o que existe: empresas com gente na lista escolhida
  // e, dentro da empresa, os setores que têm alguém.
  const empresasDisponiveis = useMemo(
    () => GRUPOS.filter((g) => base.some((i) => i.grupo === g)),
    [base],
  );
  const empresaAtiva =
    empresa !== "todas" && empresasDisponiveis.includes(empresa) ? empresa : "todas";

  const setoresDisponiveis = useMemo(() => {
    const comGente = new Set(
      base.filter((i) => empresaAtiva === "todas" || i.grupo === empresaAtiva).map(setorDe),
    );
    return [...setores, SEM_SETOR].filter((s) => comGente.has(s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, empresaAtiva, setores]);
  const setorAtivo = setor !== "todos" && setoresDisponiveis.includes(setor) ? setor : "todos";

  const participantes = useMemo(() => {
    const jaSorteados = new Set(ganhadores.map((g) => g.id));
    return base.filter((i) => {
      if (empresaAtiva !== "todas" && i.grupo !== empresaAtiva) return false;
      if (setorAtivo !== "todos" && setorDe(i) !== setorAtivo) return false;
      if (semRepetir && jaSorteados.has(i.id)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, empresaAtiva, setorAtivo, semRepetir, ganhadores, setores]);

  function sortear() {
    if (participantes.length === 0 || girando !== null) return;
    const escolhido = participantes[indiceAleatorio(participantes.length)];
    if (!escolhido) return;
    const concluir = () => {
      setGirando(null);
      setSorteado(escolhido);
      setGanhadores((atual) => [escolhido, ...atual]);
    };
    const semAnimacao =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (semAnimacao || participantes.length === 1) {
      concluir();
      return;
    }
    // Os nomes passam rápido por uns 2 segundos antes de revelar o sorteado
    setSorteado(null);
    let voltas = 0;
    temporizador.current = window.setInterval(() => {
      voltas += 1;
      setGirando(participantes[indiceAleatorio(participantes.length)]?.nome_completo ?? "");
      if (voltas >= 26) {
        if (temporizador.current !== null) window.clearInterval(temporizador.current);
        temporizador.current = null;
        concluir();
      }
    }, 80);
  }

  function abrirTelao() {
    setTelao(true);
  }

  function fecharTelao() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setTelao(false);
  }

  // Ao abrir, pede tela cheia ao navegador; se ele recusar, o palco ainda
  // cobre a janela inteira. Sair da tela cheia (Esc) fecha o telão.
  useEffect(() => {
    if (!telao) return;
    const palco = palcoTelao.current;
    let entrou = false;
    palco
      ?.requestFullscreen?.()
      .then(() => {
        entrou = true;
      })
      .catch(() => {});
    const aoMudar = () => {
      if (entrou && !document.fullscreenElement) setTelao(false);
    };
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, [telao]);

  // No telão: espaço ou Enter sorteia, Esc fecha.
  useEffect(() => {
    if (!telao) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        fecharTelao();
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        sortear();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  const quemParticipa = [
    publico === "principal"
      ? "Lista principal"
      : publico === "reserva"
        ? "Cadastro reserva"
        : "Lista principal + reserva",
    empresaAtiva === "todas" ? "Todas as empresas" : NOME_GRUPO[empresaAtiva],
    setorAtivo === "todos" ? null : setorAtivo,
  ]
    .filter(Boolean)
    .join(" · ");

  const detalhe = (i: Inscricao) =>
    [NOME_GRUPO[i.grupo], i.setor && setores.includes(i.setor) ? i.setor : null]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        {/* Quem participa */}
        <section className={`${cartao} p-4`}>
          <p className="text-sm font-semibold text-foreground">Quem participa</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <select
              value={publico}
              onChange={(e) => setPublico(e.target.value as Publico)}
              aria-label="Lista que participa"
              className={entrada}
            >
              <option value="principal">Lista principal</option>
              <option value="reserva">Cadastro reserva</option>
              <option value="todos">Lista principal + reserva</option>
            </select>
            <select
              value={empresaAtiva}
              onChange={(e) => setEmpresa(e.target.value as "todas" | Grupo)}
              aria-label="Empresa que participa"
              className={entrada}
            >
              <option value="todas">Todas as empresas</option>
              {empresasDisponiveis.map((g) => (
                <option key={g} value={g}>
                  {NOME_GRUPO[g]}
                </option>
              ))}
            </select>
            <select
              value={setorAtivo}
              onChange={(e) => setSetor(e.target.value)}
              aria-label="Setor que participa"
              className={entrada}
            >
              <option value="todos">Todos os setores</option>
              {setoresDisponiveis.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={semRepetir}
              onChange={(e) => setSemRepetir(e.target.checked)}
              className="size-4 accent-[var(--gold-deep)]"
            />
            Não repetir quem já foi sorteado
          </label>
        </section>

        {/* Palco do sorteio */}
        <section className="rounded-xl bg-navy-deep px-5 py-10 text-center text-primary-foreground sm:py-14">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">
            {girando !== null ? "Sorteando..." : sorteado ? "Sorteado" : "Pronto para sortear"}
          </p>
          <div
            className="mt-5 flex min-h-[8.5rem] flex-col items-center justify-center"
            aria-live="polite"
          >
            {girando !== null ? (
              <p className="font-display text-[clamp(2rem,6vw,3.75rem)] leading-tight text-primary-foreground/50">
                {girando}
              </p>
            ) : sorteado ? (
              <>
                <p className="font-display text-[clamp(2.25rem,7vw,4.5rem)] leading-[1.05] text-gold">
                  {sorteado.nome_completo}
                </p>
                <p className="mt-3 text-sm text-primary-foreground/70">{detalhe(sorteado)}</p>
              </>
            ) : (
              <p className="max-w-sm text-sm text-primary-foreground/60">
                Escolha quem participa e clique em sortear. O nome aparece aqui, grande, para
                mostrar no telão.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={sortear}
            disabled={participantes.length === 0 || girando !== null}
            className="mt-6 inline-flex h-12 items-center justify-center gap-2.5 rounded-lg bg-gold px-8 text-base font-semibold text-navy-deep transition-transform hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
          >
            <PartyPopper className="size-5" aria-hidden="true" />
            {sorteado ? "Sortear de novo" : "Sortear"}
          </button>
          <p className="mt-4 text-xs text-primary-foreground/50">
            {participantes.length === 0
              ? "Ninguém participa com esses filtros."
              : `${participantes.length} ${participantes.length === 1 ? "pessoa participa" : "pessoas participam"}`}
          </p>
          <button
            type="button"
            onClick={abrirTelao}
            className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/20 px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-white/10"
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            Abrir no telão
          </button>
        </section>
      </div>

      {/* Ganhadores desta sessão */}
      <section className={`${cartao} self-start`}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Sorteados</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Some ao sair ou recarregar a página.
            </p>
          </div>
          {ganhadores.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm("Limpar a lista de sorteados?")) return;
                setGanhadores([]);
                setSorteado(null);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Limpar
            </button>
          )}
        </div>
        {ganhadores.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            Nenhum sorteio ainda.
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {ganhadores.map((g, n) => (
              <li key={`${g.id}-${n}`} className="flex items-center gap-3 px-4 py-2.5">
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-semibold tabular-nums text-navy-deep">
                  {ganhadores.length - n}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{g.nome_completo}</p>
                  <p className="truncate text-xs text-muted-foreground">{detalhe(g)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setGanhadores((atual) => atual.filter((_, i) => i !== n))}
                  aria-label={`Tirar ${g.nome_completo} dos sorteados`}
                  title="Tirar da lista (volta a participar)"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {telao && (
        <div
          ref={palcoTelao}
          role="dialog"
          aria-modal="true"
          aria-label="Sorteio no telão"
          className="fixed inset-0 z-50 flex flex-col bg-navy-deep text-primary-foreground"
        >
          <header className="flex items-start justify-between gap-4 px-[4vw] pt-[4vh]">
            <div>
              <p className="text-[clamp(0.75rem,1.2vw,1.25rem)] font-semibold uppercase tracking-[0.35em] text-gold">
                Confraternização 2026
              </p>
              <p className="mt-1 font-display text-[clamp(1.5rem,3.2vw,3.5rem)] leading-none">
                Sorteio
              </p>
            </div>
            <button
              type="button"
              onClick={fecharTelao}
              aria-label="Fechar o telão"
              title="Fechar (Esc)"
              className="inline-flex size-10 items-center justify-center rounded-full text-primary-foreground/40 transition-colors hover:bg-white/10 hover:text-primary-foreground"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <main
            className="flex flex-1 flex-col items-center justify-center px-[4vw] text-center"
            aria-live="polite"
          >
            <p className="text-[clamp(0.875rem,1.6vw,1.75rem)] font-semibold uppercase tracking-[0.35em] text-gold">
              {girando !== null ? "Sorteando..." : sorteado ? "Sorteado" : "Pronto para sortear"}
            </p>
            <div className="mt-[3vh] flex min-h-[38vh] w-full flex-col items-center justify-center">
              {girando !== null ? (
                <p className="font-display text-[clamp(2.5rem,8.5vw,10rem)] uppercase leading-[1.02] text-primary-foreground/45 [overflow-wrap:anywhere]">
                  {girando}
                </p>
              ) : sorteado ? (
                <>
                  <p className="font-display text-[clamp(2.75rem,9.5vw,11rem)] uppercase leading-[1.02] text-gold [overflow-wrap:anywhere]">
                    {sorteado.nome_completo}
                  </p>
                  <p className="mt-[3vh] text-[clamp(1rem,2.4vw,2.5rem)] text-primary-foreground/75">
                    {detalhe(sorteado)}
                  </p>
                </>
              ) : (
                <p className="font-display text-[clamp(2rem,6vw,6.5rem)] leading-tight text-primary-foreground/30">
                  Quem será?
                </p>
              )}
            </div>
          </main>

          <footer className="flex flex-col items-center gap-[1.5vh] px-[4vw] pb-[4vh]">
            <button
              type="button"
              onClick={sortear}
              disabled={participantes.length === 0 || girando !== null}
              className="inline-flex h-[clamp(3rem,7vh,5rem)] items-center justify-center gap-3 rounded-xl bg-gold px-[clamp(2rem,5vw,5rem)] text-[clamp(1rem,2vw,2rem)] font-semibold text-navy-deep transition-transform hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
            >
              <PartyPopper className="size-[1.2em]" aria-hidden="true" />
              {sorteado ? "Sortear de novo" : "Sortear"}
            </button>
            <p className="text-[clamp(0.75rem,1.1vw,1.125rem)] text-primary-foreground/50">
              {quemParticipa} ·{" "}
              {participantes.length === 0
                ? "ninguém participa com esses filtros"
                : `${participantes.length} ${participantes.length === 1 ? "pessoa participa" : "pessoas participam"}`}
              {ganhadores.length > 0 &&
                ` · ${ganhadores.length} já ${ganhadores.length === 1 ? "sorteado" : "sorteados"}`}
            </p>
          </footer>
        </div>
      )}
    </div>
  );
}
